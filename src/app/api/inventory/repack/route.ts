import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { deductStockFefoTx } from "@/core/fefo";
import { generateInternalEan13 } from "@/core/barcode";
import { todayIsoDate } from "@/core/format";

const repackSchema = z.object({
  productId: z.number().int().positive(),
  repackUnitId: z.number().int().positive().optional(),
  newUnitName: z.string().trim().min(2).max(40).optional(),
  newUnitGrams: z.number().int().positive().optional(),
  newUnitSellPrice: z.number().int().positive().optional(),
  packCount: z.number().int().positive("Jumlah bungkus hasil repack minimal 1"),
  spillageGrams: z.number().int().min(0).default(0),
  notes: z.string().trim().max(300).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = repackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data repack tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: data.productId },
        include: {
          units: true,
          batches: {
            where: {
              remainingQtyBase: { gt: 0 },
              status: { in: ["ACTIVE", "PROMO"] },
            },
          },
        },
      });
      if (!product) throw new Error("Produk tidak ditemukan.");

      const totalStock = product.batches.reduce(
        (sum, b) => sum + b.remainingQtyBase,
        0
      );

      let targetUnit = data.repackUnitId
        ? product.units.find((u) => u.id === data.repackUnitId)
        : undefined;

      // Jika buat satuan kemasan repack baru sekaligus (misal Bungkus 1kg / 5kg)
      if (!targetUnit) {
        if (!data.newUnitName || !data.newUnitGrams || !data.newUnitSellPrice) {
          throw new Error(
            "Pilih satuan repack yang sudah ada atau isi nama, berat (gram), & harga jual kemasan baru."
          );
        }
        const barcode = generateInternalEan13();
        targetUnit = await tx.productUnit.create({
          data: {
            productId: product.id,
            unitName: data.newUnitName,
            conversionToBase: data.newUnitGrams,
            barcode,
            sellPrice: data.newUnitSellPrice,
            isRepackUnit: true,
          },
        });
      } else if (!targetUnit.barcode) {
        // Pastikan satuan repack punya barcode untuk dicetak
        targetUnit = await tx.productUnit.update({
          where: { id: targetUnit.id },
          data: {
            barcode: generateInternalEan13(),
            isRepackUnit: true,
          },
        });
      }

      const neededBase = data.packCount * targetUnit.conversionToBase + data.spillageGrams;
      if (neededBase > totalStock) {
        throw new Error(
          `Stok tidak cukup untuk repack (butuh ${neededBase} ${product.baseUnit}, tersedia ${totalStock} ${product.baseUnit}).`
        );
      }

      // Catat aktivitas Repack di Kartu Stok (qtyChange = 0 karena stok tetap tersimpan dalam base unit gram!)
      await tx.stockMovement.create({
        data: {
          productId: product.id,
          movementType: "REPACK",
          qtyChangeBase: 0,
          balanceAfterBase: totalStock,
          referenceType: "MANUAL",
          referenceId: product.id,
          notes:
            data.notes ||
            `Repack ${data.packCount} x ${targetUnit.unitName} (barcode ${targetUnit.barcode})`,
          userId: user.id,
        },
      });

      // Jika ada susut tumpah selama pengemasan, kurangi stok via FEFO + catat beban susut
      let spillageLoss = 0;
      if (data.spillageGrams > 0) {
        const fefo = await deductStockFefoTx(tx, {
          productId: product.id,
          qtyBase: data.spillageGrams,
          movementType: "SHRINKAGE",
          referenceType: "REPACK",
          referenceId: product.id,
          userId: user.id,
          notes: `Susut tumpah saat repack ${data.packCount} x ${targetUnit.unitName}`,
        });
        spillageLoss = fefo.totalCogs;
        if (spillageLoss > 0) {
          await tx.expense.create({
            data: {
              category: "Susut & Expired",
              description: `Susut repack ${product.name} (${data.spillageGrams} ${product.baseUnit})`,
              amount: spillageLoss,
              paymentMethod: "CASH",
              expenseDate: todayIsoDate(),
              userId: user.id,
            },
          });
        }
      }

      return {
        productName: product.name,
        sku: product.sku,
        unit: targetUnit,
        packCount: data.packCount,
        spillageGrams: data.spillageGrams,
        spillageLoss,
      };
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Error POST /api/inventory/repack:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Gagal memproses repack.",
      },
      { status: 500 }
    );
  }
}
