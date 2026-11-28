import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { deductStockFefoTx } from "@/core/fefo";
import { todayIsoDate } from "@/core/format";

const shrinkageSchema = z.object({
  productId: z.number().int().positive(),
  mode: z.enum(["CUSTOM", "EMPTY_REMAINDER"]).default("CUSTOM"),
  qtyBase: z.number().int().min(0).optional(),
  recordAsExpense: z.boolean().default(true),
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
    const parsed = shrinkageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data susut tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: data.productId },
        include: {
          units: { orderBy: { conversionToBase: "desc" } },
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
      if (totalStock <= 0) {
        throw new Error("Stok produk sudah 0.");
      }

      let deductQty = data.qtyBase ?? 0;

      if (data.mode === "EMPTY_REMAINDER") {
        // Ambil sisa pecahan dari karung/dus terbesar; jika < 1 karung, habiskan semuanya
        const bulkUnit = product.units.find((u) => u.conversionToBase > 1000) ?? product.units[0];
        if (bulkUnit && bulkUnit.conversionToBase > 1 && totalStock > bulkUnit.conversionToBase) {
          const remainder = totalStock % bulkUnit.conversionToBase;
          deductQty = remainder > 0 ? remainder : totalStock;
        } else {
          deductQty = totalStock;
        }
      }

      if (deductQty <= 0 || deductQty > totalStock) {
        throw new Error(
          `Jumlah susut harus antara 1 s.d. ${totalStock} ${product.baseUnit}.`
        );
      }

      const fefo = await deductStockFefoTx(tx, {
        productId: product.id,
        qtyBase: deductQty,
        movementType: "SHRINKAGE",
        referenceType: "MANUAL",
        referenceId: product.id,
        userId: user.id,
        notes:
          data.notes ||
          (data.mode === "EMPTY_REMAINDER"
            ? "Habiskan sisa timbangan / susut karung"
            : "Catat susut / barang rusak"),
      });

      if (data.recordAsExpense && fefo.totalCogs > 0) {
        await tx.expense.create({
          data: {
            category: "Susut & Expired",
            description: `Susut ${product.name}: ${deductQty} ${product.baseUnit}${data.notes ? ` (${data.notes})` : ""}`,
            amount: fefo.totalCogs,
            paymentMethod: "CASH",
            expenseDate: todayIsoDate(),
            userId: user.id,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "STOCK_SHRINKAGE",
          entityType: "PRODUCT",
          entityId: product.id,
          detailsJson: JSON.stringify({
            productName: product.name,
            mode: data.mode,
            qtyBase: deductQty,
            lossCogs: fefo.totalCogs,
            notes: data.notes,
          }),
        },
      });

      return {
        productName: product.name,
        deductedBase: deductQty,
        lossCogs: fefo.totalCogs,
      };
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Error POST /api/inventory/shrinkage:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Gagal mencatat susut stok.",
      },
      { status: 500 }
    );
  }
}
