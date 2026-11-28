import type { Prisma } from "@prisma/client";
import { BATCH_STATUS, MOVEMENT_TYPES } from "./constants";

export interface FefoBatchCandidate {
  id: number;
  batchCode: string;
  remainingQtyBase: number;
  costPerBaseX1000: number;
  expiredDate: string | null;
  receivedAt: Date;
  status: string;
}

export interface FefoAllocation {
  batchId: number;
  batchCode: string;
  qtyBase: number;
  costPerBaseX1000: number;
  cogsAmount: number;
  expiredDate: string | null;
}

export interface FefoPlanResult {
  allocations: FefoAllocation[];
  totalAllocatedBase: number;
  shortfallBase: number;
  totalCogs: number;
}

export function calculateBatchCogs(
  qtyBase: number,
  costPerBaseX1000: number
): number {
  return Math.round((qtyBase * costPerBaseX1000) / 1000);
}

export function planFefoDeduction(
  batches: FefoBatchCandidate[],
  qtyBaseNeeded: number
): FefoPlanResult {
  if (qtyBaseNeeded <= 0) {
    return { allocations: [], totalAllocatedBase: 0, shortfallBase: 0, totalCogs: 0 };
  }

  const eligible = batches
    .filter(
      (b) =>
        b.remainingQtyBase > 0 &&
        (b.status === BATCH_STATUS.ACTIVE || b.status === BATCH_STATUS.PROMO)
    )
    .sort((a, b) => {
      if (a.expiredDate && b.expiredDate) {
        const cmp = a.expiredDate.localeCompare(b.expiredDate);
        if (cmp !== 0) return cmp;
      } else if (a.expiredDate && !b.expiredDate) {
        return -1;
      } else if (!a.expiredDate && b.expiredDate) {
        return 1;
      }
      return a.receivedAt.getTime() - b.receivedAt.getTime();
    });

  let remainingToTake = qtyBaseNeeded;
  const allocations: FefoAllocation[] = [];
  let totalCogs = 0;

  for (const batch of eligible) {
    if (remainingToTake <= 0) break;
    const taken = Math.min(batch.remainingQtyBase, remainingToTake);
    const cogsAmount = calculateBatchCogs(taken, batch.costPerBaseX1000);

    allocations.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      qtyBase: taken,
      costPerBaseX1000: batch.costPerBaseX1000,
      cogsAmount,
      expiredDate: batch.expiredDate,
    });

    totalCogs += cogsAmount;
    remainingToTake -= taken;
  }

  return {
    allocations,
    totalAllocatedBase: qtyBaseNeeded - remainingToTake,
    shortfallBase: remainingToTake,
    totalCogs,
  };
}

export async function deductStockFefoTx(
  tx: Prisma.TransactionClient,
  params: {
    productId: number;
    qtyBase: number;
    movementType?: string;
    referenceType: string;
    referenceId: number;
    userId: number;
    notes?: string;
  }
): Promise<FefoPlanResult> {
  const activeBatches = await tx.stockBatch.findMany({
    where: {
      productId: params.productId,
      remainingQtyBase: { gt: 0 },
      status: { in: [BATCH_STATUS.ACTIVE, BATCH_STATUS.PROMO] },
    },
  });

  const plan = planFefoDeduction(activeBatches, params.qtyBase);
  if (plan.shortfallBase > 0) {
    throw new Error(
      `Insufficient stock / Stok tidak mencukupi (shortfall: ${plan.shortfallBase}).`
    );
  }

  let currentTotalStock = activeBatches.reduce(
    (sum, b) => sum + b.remainingQtyBase,
    0
  );

  for (const alloc of plan.allocations) {
    const target = activeBatches.find((b) => b.id === alloc.batchId)!;
    const newRemaining = target.remainingQtyBase - alloc.qtyBase;
    const newStatus = newRemaining <= 0 ? BATCH_STATUS.DEPLETED : target.status;

    await tx.stockBatch.update({
      where: { id: alloc.batchId },
      data: { remainingQtyBase: newRemaining, status: newStatus },
    });

    currentTotalStock -= alloc.qtyBase;

    await tx.stockMovement.create({
      data: {
        productId: params.productId,
        batchId: alloc.batchId,
        movementType: params.movementType ?? MOVEMENT_TYPES.SALE,
        qtyChangeBase: -alloc.qtyBase,
        balanceAfterBase: currentTotalStock,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        notes: params.notes ?? `FEFO deduct batch ${alloc.batchCode}`,
        userId: params.userId,
      },
    });
  }

  return plan;
}

export async function restoreStockFromSaleVoidTx(
  tx: Prisma.TransactionClient,
  params: { saleId: number; userId: number; reason: string }
): Promise<void> {
  const saleItems = await tx.saleItem.findMany({
    where: { saleId: params.saleId },
    include: { batches: true },
  });

  for (const item of saleItems) {
    const agg = await tx.stockBatch.aggregate({
      where: {
        productId: item.productId,
        status: { in: [BATCH_STATUS.ACTIVE, BATCH_STATUS.PROMO] },
      },
      _sum: { remainingQtyBase: true },
    });
    let currentBalance = agg._sum.remainingQtyBase ?? 0;

    for (const allocation of item.batches) {
      const batch = await tx.stockBatch.findUnique({
        where: { id: allocation.batchId },
      });
      if (!batch) continue;

      const restoredRemaining = batch.remainingQtyBase + allocation.qtyBase;
      const restoredStatus =
        batch.status === BATCH_STATUS.DEPLETED
          ? BATCH_STATUS.ACTIVE
          : batch.status;

      await tx.stockBatch.update({
        where: { id: batch.id },
        data: { remainingQtyBase: restoredRemaining, status: restoredStatus },
      });

      currentBalance += allocation.qtyBase;

      await tx.stockMovement.create({
        data: {
          productId: item.productId,
          batchId: batch.id,
          movementType: MOVEMENT_TYPES.VOID_SALE,
          qtyChangeBase: allocation.qtyBase,
          balanceAfterBase: currentBalance,
          referenceType: "SALE",
          referenceId: params.saleId,
          notes: `Void sale: ${params.reason}`,
          userId: params.userId,
        },
      });
    }
  }
}

export type ExpiryLevel = "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE" | "NONE";

export function classifyExpiryStatus(
  expiredDate: string | null,
  warnDays = 60,
  criticalDays = 30,
  todayIso?: string
): { level: ExpiryLevel; daysLeft: number | null } {
  if (!expiredDate) return { level: "NONE", daysLeft: null };

  const now = todayIso ? new Date(`${todayIso}T00:00:00`) : new Date();
  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const expDate = new Date(`${expiredDate}T00:00:00`);
  const daysLeft = Math.floor(
    (expDate.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (daysLeft < 0) return { level: "EXPIRED", daysLeft };
  if (daysLeft <= criticalDays) return { level: "CRITICAL", daysLeft };
  if (daysLeft <= warnDays) return { level: "WARNING", daysLeft };
  return { level: "SAFE", daysLeft };
}
