import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { todayIsoDate } from "@/core/format";

const restockItemSchema = z.object({
  productId: z.number().int().positive(),
  productUnitId: z.number().int().positive(),
  qtyUnit: z.number().positive("Jumlah barang harus lebih dari 0"),
  unitCost: z.number().int().min(0, "Harga beli tidak boleh negatif"),
  expiredDate: z.string().trim().optional().nullable(),
  newSellPrice: z.number().int().positive().optional().nullable(),
});

const restockSchema = z.object({
  invoiceNumber: z.string().trim().max(60).optional(),
  supplierId: z.number().int().positive().optional().nullable(),
  purchaseDate: z.string().trim().default(() => todayIsoDate()),
  paymentStatus: z.enum(["PAID", "PARTIAL", "UNPAID"]).default("PAID"),
  paidAmount: z.number().int().min(0).optional(),
  paymentMethod: z.enum(["CASH", "TRANSFER", "QRIS"]).default("CASH"),
  dueDate: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
  items: z.array(restockItemSchema).min(1, "Minimal 1 barang masuk wajib diisi"),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const purchases = await prisma.purchase.findMany({
      take: 30,
      orderBy: { createdAt: "desc" },
      include: {
        supplier: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, baseUnit: true } },
            productUnit: { select: { id: true, unitName: true } },
          },
        },
      },
    });

    return NextResponse.json({ purchases });
  } catch (error) {
    console.error("Error GET /api/inventory/restock:", error);
    return NextResponse.json(
      { error: "Gagal memuat riwayat barang masuk." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = restockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data restok tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const invoiceNumber =
      data.invoiceNumber && data.invoiceNumber.length > 0
        ? data.invoiceNumber
        : `PO-${todayIsoDate().replace(/-/g, "")}-${Date.now().toString().slice(-4)}`;

    const existingInv = await prisma.purchase.findUnique({
      where: { invoiceNumber },
    });
    if (existingInv) {
      return NextResponse.json(
        { error: `Nomor faktur "${invoiceNumber}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      let totalAmount = 0;
      const fefoReminders: Array<{
        productName: string;
        oldRemainingBase: number;
        oldExpiredDate: string;
      }> = [];
      const priceUpdates: Array<{
        productName: string;
        unitName: string;
        oldSellPrice: number;
        newSellPrice: number;
      }> = [];

      const preparedItems: Array<{
        productId: number;
        productName: string;
        sku: string;
        trackExpiry: boolean;
        productUnitId: number;
        unitName: string;
        conversionToBase: number;
        qtyUnitX1000: number;
        qtyBase: number;
        unitCost: number;
        subtotal: number;
        costPerBaseX1000: number;
        expiredDate: string | null;
        newSellPrice: number | null;
        oldSellPrice: number;
      }> = [];

      for (const item of data.items) {
        const unit = await tx.productUnit.findUnique({
          where: { id: item.productUnitId },
          include: { product: true },
        });
        if (!unit || unit.productId !== item.productId) {
          throw new Error("Satuan produk tidak cocok dengan produk yang dipilih.");
        }

        const qtyUnitX1000 = Math.round(item.qtyUnit * 1000);
        const qtyBase = Math.round(item.qtyUnit * unit.conversionToBase);
        if (qtyBase <= 0) {
          throw new Error(`Jumlah konversi stok untuk ${unit.product.name} harus > 0.`);
        }

        const subtotal = Math.round((qtyUnitX1000 * item.unitCost) / 1000);
        const costPerBaseX1000 = Math.round(
          (item.unitCost * 1000) / Math.max(1, unit.conversionToBase)
        );
        totalAmount += subtotal;

        // Cek apakah masih ada stok batch lama dengan expired lebih dekat
        const expDate =
          unit.product.trackExpiry && item.expiredDate
            ? item.expiredDate
            : null;

        if (unit.product.trackExpiry) {
          const olderBatch = await tx.stockBatch.findFirst({
            where: {
              productId: item.productId,
              remainingQtyBase: { gt: 0 },
              status: { in: ["ACTIVE", "PROMO"] },
              expiredDate: { not: null },
            },
            orderBy: { expiredDate: "asc" },
          });
          if (olderBatch && olderBatch.expiredDate) {
            fefoReminders.push({
              productName: unit.product.name,
              oldRemainingBase: olderBatch.remainingQtyBase,
              oldExpiredDate: olderBatch.expiredDate,
            });
          }
        }

        preparedItems.push({
          productId: item.productId,
          productName: unit.product.name,
          sku: unit.product.sku,
          trackExpiry: unit.product.trackExpiry,
          productUnitId: unit.id,
          unitName: unit.unitName,
          conversionToBase: unit.conversionToBase,
          qtyUnitX1000,
          qtyBase,
          unitCost: item.unitCost,
          subtotal,
          costPerBaseX1000,
          expiredDate: expDate,
          newSellPrice: item.newSellPrice ?? null,
          oldSellPrice: unit.sellPrice,
        });
      }

      let paidAmount = totalAmount;
      if (data.paymentStatus === "UNPAID") {
        paidAmount = 0;
      } else if (data.paymentStatus === "PARTIAL") {
        paidAmount = Math.min(totalAmount, Math.max(0, data.paidAmount ?? 0));
      }

      const finalStatus =
        paidAmount >= totalAmount
          ? "PAID"
          : paidAmount > 0
            ? "PARTIAL"
            : "UNPAID";

      const purchase = await tx.purchase.create({
        data: {
          invoiceNumber,
          supplierId: data.supplierId ?? null,
          purchaseDate: data.purchaseDate,
          dueDate: finalStatus === "PAID" ? null : data.dueDate || null,
          totalAmount,
          paidAmount,
          paymentStatus: finalStatus,
          notes: data.notes || null,
          userId: user.id,
        },
      });

      if (paidAmount > 0) {
        await tx.purchasePayment.create({
          data: {
            purchaseId: purchase.id,
            amount: paidAmount,
            method: data.paymentMethod,
            notes:
              finalStatus === "PAID"
                ? "Pembayaran lunas saat barang masuk"
                : "DP pembayaran faktur masuk",
            userId: user.id,
          },
        });
      }

      for (let i = 0; i < preparedItems.length; i++) {
        const it = preparedItems[i];
        const purchaseItem = await tx.purchaseItem.create({
          data: {
            purchaseId: purchase.id,
            productId: it.productId,
            productUnitId: it.productUnitId,
            qtyUnitX1000: it.qtyUnitX1000,
            qtyBase: it.qtyBase,
            unitCost: it.unitCost,
            subtotal: it.subtotal,
            expiredDate: it.expiredDate,
          },
        });

        const currentAgg = await tx.stockBatch.aggregate({
          where: {
            productId: it.productId,
            status: { in: ["ACTIVE", "PROMO"] },
          },
          _sum: { remainingQtyBase: true },
        });
        const newBalance = (currentAgg._sum.remainingQtyBase ?? 0) + it.qtyBase;

        const batchCode = `B-${it.sku}-${todayIsoDate().replace(/-/g, "").slice(2)}-${String(
          i + 1
        ).padStart(2, "0")}`;

        const batch = await tx.stockBatch.create({
          data: {
            productId: it.productId,
            purchaseItemId: purchaseItem.id,
            batchCode,
            initialQtyBase: it.qtyBase,
            remainingQtyBase: it.qtyBase,
            costPerBaseX1000: it.costPerBaseX1000,
            expiredDate: it.expiredDate,
            status: "ACTIVE",
            notes: `Faktur ${invoiceNumber}`,
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: it.productId,
            batchId: batch.id,
            movementType: "PURCHASE",
            qtyChangeBase: it.qtyBase,
            balanceAfterBase: newBalance,
            referenceType: "PURCHASE",
            referenceId: purchase.id,
            notes: `Restok ${invoiceNumber} (${it.unitName})`,
            userId: user.id,
          },
        });

        // Update harga jual jika Owner memilih update langsung saat modal naik
        if (it.newSellPrice && it.newSellPrice !== it.oldSellPrice) {
          await tx.productUnit.update({
            where: { id: it.productUnitId },
            data: { sellPrice: it.newSellPrice },
          });
          priceUpdates.push({
            productName: it.productName,
            unitName: it.unitName,
            oldSellPrice: it.oldSellPrice,
            newSellPrice: it.newSellPrice,
          });
          await tx.auditLog.create({
            data: {
              userId: user.id,
              action: "PRICE_CHANGE",
              entityType: "PRODUCT_UNIT",
              entityId: it.productUnitId,
              detailsJson: JSON.stringify({
                reason: `Penyesuaian saat restok ${invoiceNumber}`,
                productName: it.productName,
                unitName: it.unitName,
                oldSellPrice: it.oldSellPrice,
                newSellPrice: it.newSellPrice,
              }),
            },
          });
        }
      }

      return { purchase, fefoReminders, priceUpdates };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/inventory/restock:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan barang masuk.",
      },
      { status: 500 }
    );
  }
}
