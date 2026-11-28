import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { calculateBatchCogs } from "@/core/fefo";
import { todayIsoDate } from "@/core/format";

const batchActionSchema = z.object({
  action: z.enum([
    "PROMO",
    "RESTORE_ACTIVE",
    "DISPOSE",
    "RETURN_SUPPLIER",
    "ADJUST_QTY",
  ]),
  qtyBase: z.number().int().min(0).optional(), // untuk DISPOSE / RETURN_SUPPLIER / ADJUST_QTY
  resolution: z.enum(["EXCHANGE_GOODS", "CUT_DEBT", "REFUND_CASH"]).optional(),
  recordAsExpense: z.boolean().default(true),
  notes: z.string().trim().max(300).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { id } = await context.params;
    const batchId = Number(id);
    if (!Number.isInteger(batchId) || batchId <= 0) {
      return NextResponse.json({ error: "ID batch tidak valid." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = batchActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Aksi batch tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const batch = await tx.stockBatch.findUnique({
        where: { id: batchId },
        include: {
          product: true,
          purchaseItem: { include: { purchase: true } },
        },
      });
      if (!batch) {
        throw new Error("Batch tidak ditemukan.");
      }

      if (data.action === "PROMO" || data.action === "RESTORE_ACTIVE") {
        const nextStatus = data.action === "PROMO" ? "PROMO" : "ACTIVE";
        return tx.stockBatch.update({
          where: { id: batchId },
          data: {
            status: nextStatus,
            notes: data.notes ?? batch.notes,
          },
        });
      }

      const agg = await tx.stockBatch.aggregate({
        where: {
          productId: batch.productId,
          status: { in: ["ACTIVE", "PROMO"] },
        },
        _sum: { remainingQtyBase: true },
      });
      const currentTotal = agg._sum.remainingQtyBase ?? 0;

      if (data.action === "DISPOSE") {
        const removeQty = Math.min(
          batch.remainingQtyBase,
          data.qtyBase && data.qtyBase > 0 ? data.qtyBase : batch.remainingQtyBase
        );
        if (removeQty <= 0) throw new Error("Batch ini sudah kosong.");

        const newRem = batch.remainingQtyBase - removeQty;
        const lossValue = calculateBatchCogs(removeQty, batch.costPerBaseX1000);

        const res = await tx.stockBatch.update({
          where: { id: batchId },
          data: {
            remainingQtyBase: newRem,
            status: newRem <= 0 ? "DISPOSED" : batch.status,
            notes: data.notes || "Dibuang karena rusak/expired",
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: batch.productId,
            batchId: batch.id,
            movementType: "EXPIRED_DISPOSE",
            qtyChangeBase: -removeQty,
            balanceAfterBase: Math.max(0, currentTotal - removeQty),
            referenceType: "MANUAL",
            referenceId: batch.id,
            notes: data.notes || `Buang batch expired ${batch.batchCode}`,
            userId: user.id,
          },
        });

        if (data.recordAsExpense && lossValue > 0) {
          await tx.expense.create({
            data: {
              category: "Susut & Expired",
              description: `Buang expired/rusak: ${batch.product.name} (${batch.batchCode})`,
              amount: lossValue,
              paymentMethod: "CASH",
              expenseDate: todayIsoDate(),
              userId: user.id,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: "EXPIRED_DISPOSE",
            entityType: "STOCK_BATCH",
            entityId: batch.id,
            detailsJson: JSON.stringify({
              productName: batch.product.name,
              batchCode: batch.batchCode,
              removedQtyBase: removeQty,
              lossValue,
            }),
          },
        });

        return res;
      }

      if (data.action === "RETURN_SUPPLIER") {
        const returnQty = Math.min(
          batch.remainingQtyBase,
          data.qtyBase && data.qtyBase > 0 ? data.qtyBase : batch.remainingQtyBase
        );
        if (returnQty <= 0) throw new Error("Batch ini sudah kosong.");

        const newRem = batch.remainingQtyBase - returnQty;
        const returnValue = calculateBatchCogs(returnQty, batch.costPerBaseX1000);
        const resolution = data.resolution ?? "EXCHANGE_GOODS";

        const res = await tx.stockBatch.update({
          where: { id: batchId },
          data: {
            remainingQtyBase: newRem,
            status: newRem <= 0 ? "RETURNED" : batch.status,
            notes: data.notes || `Retur ke supplier (${resolution})`,
          },
        });

        const ret = await tx.return.create({
          data: {
            returnType: "SUPPLIER_RETURN",
            purchaseId: batch.purchaseItem?.purchaseId ?? null,
            supplierId:
              batch.purchaseItem?.purchase.supplierId ??
              batch.product.defaultSupplierId ??
              null,
            resolution,
            totalAmount: returnValue,
            notes: data.notes || `Retur batch ${batch.batchCode}`,
            userId: user.id,
            items: {
              create: {
                productId: batch.productId,
                batchId: batch.id,
                qtyBase: returnQty,
                amount: returnValue,
                condition: "EXPIRED",
              },
            },
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: batch.productId,
            batchId: batch.id,
            movementType: "RETURN_SUPPLIER",
            qtyChangeBase: -returnQty,
            balanceAfterBase: Math.max(0, currentTotal - returnQty),
            referenceType: "RETURN",
            referenceId: ret.id,
            notes: `Retur supplier (${resolution}): ${batch.batchCode}`,
            userId: user.id,
          },
        });

        // Jika potong hutang pada faktur beli terkait
        if (resolution === "CUT_DEBT" && batch.purchaseItem?.purchase) {
          const p = batch.purchaseItem.purchase;
          const nextPaid = Math.min(p.totalAmount, p.paidAmount + returnValue);
          await tx.purchase.update({
            where: { id: p.id },
            data: {
              paidAmount: nextPaid,
              paymentStatus: nextPaid >= p.totalAmount ? "PAID" : "PARTIAL",
            },
          });
        }

        return res;
      }

      // ADJUST_QTY: Koreksi fisik batch FEFO
      const targetQty = Math.max(0, data.qtyBase ?? 0);
      const diff = targetQty - batch.remainingQtyBase;
      if (diff === 0) return batch;

      const res = await tx.stockBatch.update({
        where: { id: batchId },
        data: {
          remainingQtyBase: targetQty,
          status: targetQty === 0 ? "DEPLETED" : "ACTIVE",
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: batch.productId,
          batchId: batch.id,
          movementType: "OPNAME_ADJUST",
          qtyChangeBase: diff,
          balanceAfterBase: Math.max(0, currentTotal + diff),
          referenceType: "MANUAL",
          referenceId: batch.id,
          notes:
            data.notes ||
            `Koreksi fisik batch ${batch.batchCode} (${batch.remainingQtyBase} -> ${targetQty})`,
          userId: user.id,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "STOCK_ADJUST",
          entityType: "STOCK_BATCH",
          entityId: batch.id,
          detailsJson: JSON.stringify({
            batchCode: batch.batchCode,
            oldQty: batch.remainingQtyBase,
            newQty: targetQty,
            diff,
            notes: data.notes,
          }),
        },
      });

      return res;
    });

    return NextResponse.json({ ok: true, batch: updated });
  } catch (error) {
    console.error("Error POST /api/inventory/batches/[id]/action:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Gagal memproses aksi batch.",
      },
      { status: 500 }
    );
  }
}
