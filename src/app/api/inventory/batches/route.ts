import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { calculateBatchCogs, classifyExpiryStatus } from "@/core/fefo";
import { formatStockBreakdown } from "@/core/pricing";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { searchParams } = new URL(request.url);
    const levelFilter = searchParams.get("level") ?? "ALL";

    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });
    const warnDays = setting?.expiryWarnDays ?? 60;
    const criticalDays = setting?.expiryCriticalDays ?? 30;

    const batches = await prisma.stockBatch.findMany({
      where: {
        remainingQtyBase: { gt: 0 },
        status: { in: ["ACTIVE", "PROMO"] },
      },
      include: {
        product: {
          include: {
            category: true,
            defaultSupplier: true,
            units: { orderBy: { conversionToBase: "asc" } },
          },
        },
        purchaseItem: { select: { purchaseId: true } },
      },
      orderBy: [{ expiredDate: "asc" }, { receivedAt: "asc" }],
    });

    let expiredValue = 0;
    let criticalValue = 0;
    let warningValue = 0;
    const counts = { EXPIRED: 0, CRITICAL: 0, WARNING: 0, SAFE: 0, NONE: 0 };

    const items = batches
      .map((b) => {
        const exp = classifyExpiryStatus(b.expiredDate, warnDays, criticalDays);
        const value = calculateBatchCogs(b.remainingQtyBase, b.costPerBaseX1000);
        counts[exp.level] += 1;
        if (exp.level === "EXPIRED") expiredValue += value;
        if (exp.level === "CRITICAL") criticalValue += value;
        if (exp.level === "WARNING") warningValue += value;

        return {
          id: b.id,
          batchCode: b.batchCode,
          productId: b.productId,
          productName: b.product.name,
          sku: b.product.sku,
          baseUnit: b.product.baseUnit,
          productType: b.product.productType,
          rackLocation:
            b.product.rackLocation ?? b.product.category?.rackLocation ?? "-",
          supplierId: b.product.defaultSupplierId,
          supplierName: b.product.defaultSupplier?.name ?? "Belum diatur",
          purchaseId: b.purchaseItem?.purchaseId ?? null,
          remainingQtyBase: b.remainingQtyBase,
          initialQtyBase: b.initialQtyBase,
          qtyLabel: formatStockBreakdown(
            b.remainingQtyBase,
            b.product.baseUnit,
            b.product.units
          ),
          costPerBaseX1000: b.costPerBaseX1000,
          valueAtRisk: value,
          expiredDate: b.expiredDate,
          expiryLevel: exp.level,
          daysLeft: exp.daysLeft,
          status: b.status,
          notes: b.notes,
          receivedAt: b.receivedAt,
        };
      })
      .filter((item) => {
        if (levelFilter === "ALL") return true;
        if (levelFilter === "RISK") {
          return (
            item.expiryLevel === "EXPIRED" ||
            item.expiryLevel === "CRITICAL" ||
            item.expiryLevel === "WARNING"
          );
        }
        return item.expiryLevel === levelFilter;
      });

    return NextResponse.json({
      batches: items,
      summary: {
        counts,
        expiredValue,
        criticalValue,
        warningValue,
        warnDays,
        criticalDays,
      },
    });
  } catch (error) {
    console.error("Error GET /api/inventory/batches:", error);
    return NextResponse.json(
      { error: "Gagal memuat data batch expired." },
      { status: 500 }
    );
  }
}
