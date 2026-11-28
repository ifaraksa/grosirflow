import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { calculateBatchCogs, classifyExpiryStatus } from "@/core/fefo";
import { formatStockBreakdown } from "@/core/pricing";
import { todayIsoDate } from "@/core/format";
import { DashboardView } from "@/components/features/dashboard/DashboardView";

export const dynamic = "force-dynamic";

export default async function DashboardHomePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await ensureSqliteWal();
  const isOwner = user.role === "OWNER";

  const now = new Date();
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  );
  const sevenDaysAgo = new Date(todayStart);
  sevenDaysAgo.setDate(todayStart.getDate() - 6);
  const todayStr = todayIsoDate();

  const [
    setting,
    products,
    activeSalesDebt,
    unpaidPurchases,
    openShift,
    todaySales,
    todayPayments,
    weekSales,
  ] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { id: 1 } }),
    prisma.product.findMany({
      where: { isActive: true },
      include: {
        category: true,
        defaultSupplier: true,
        units: { orderBy: { conversionToBase: "asc" } },
        batches: {
          where: {
            remainingQtyBase: { gt: 0 },
            status: { in: ["ACTIVE", "PROMO"] },
          },
          orderBy: [{ expiredDate: "asc" }, { receivedAt: "asc" }],
        },
      },
      orderBy: { sku: "asc" },
    }),
    prisma.sale.findMany({
      where: {
        remainingDebt: { gt: 0 },
        status: { in: ["PARTIAL", "UNPAID"] },
      },
      orderBy: { dueDate: "asc" },
    }),
    isOwner
      ? prisma.purchase.findMany({
          where: { paymentStatus: { in: ["PARTIAL", "UNPAID"] } },
        })
      : Promise.resolve([]),
    prisma.cashShift.findFirst({
      where: { status: "OPEN" },
      include: { user: { select: { name: true } } },
      orderBy: { openedAt: "desc" },
    }),
    isOwner
      ? prisma.sale.findMany({
          where: { createdAt: { gte: todayStart }, status: { not: "VOID" } },
          select: { totalAmount: true, totalCogs: true },
        })
      : Promise.resolve([]),
    isOwner
      ? prisma.salePayment.findMany({
          where: {
            paidAt: { gte: todayStart },
            sale: { status: { not: "VOID" } },
          },
          select: { amount: true, method: true },
        })
      : Promise.resolve([]),
    isOwner
      ? prisma.sale.findMany({
          where: { createdAt: { gte: sevenDaysAgo }, status: { not: "VOID" } },
          select: { createdAt: true, totalAmount: true },
        })
      : Promise.resolve([]),
  ]);

  const warnDays = setting?.expiryWarnDays ?? 60;
  const criticalDays = setting?.expiryCriticalDays ?? 30;

  let totalInventoryValue = 0;
  let totalBarcodeCount = 0;

  const lowStockItems: Array<{
    id: number;
    name: string;
    rack: string | null;
    stockLabel: string;
    minLabel: string;
    supplierName: string;
  }> = [];

  const expiryAlerts: Array<{
    batchId: number;
    batchCode: string;
    productName: string;
    rack: string | null;
    qtyLabel: string;
    expiredDate: string;
    level: "EXPIRED" | "CRITICAL" | "WARNING";
    daysLeft: number;
    valueAtRisk: number;
  }> = [];

  const catalogPreview = products.slice(0, 8).map((product) => {
    const totalBase = product.batches.reduce(
      (sum, b) => sum + b.remainingQtyBase,
      0
    );
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      rackLocation: product.rackLocation ?? product.category?.rackLocation ?? null,
      productType: product.productType,
      isLowStock: totalBase <= product.minStockBase,
      stockLabel: formatStockBreakdown(totalBase, product.baseUnit, product.units),
      units: product.units.map((u) => ({
        id: u.id,
        unitName: u.unitName,
        sellPrice: u.sellPrice,
      })),
    };
  });

  for (const product of products) {
    totalBarcodeCount += product.units.filter((u) => Boolean(u.barcode)).length;
    const totalBase = product.batches.reduce(
      (sum, b) => sum + b.remainingQtyBase,
      0
    );

    if (totalBase <= product.minStockBase) {
      lowStockItems.push({
        id: product.id,
        name: product.name,
        rack: product.rackLocation ?? product.category?.rackLocation ?? null,
        stockLabel: formatStockBreakdown(totalBase, product.baseUnit, product.units),
        minLabel: formatStockBreakdown(
          product.minStockBase,
          product.baseUnit,
          product.units
        ),
        supplierName: product.defaultSupplier?.name ?? "-",
      });
    }

    for (const batch of product.batches) {
      const batchValue = calculateBatchCogs(
        batch.remainingQtyBase,
        batch.costPerBaseX1000
      );
      totalInventoryValue += batchValue;

      if (product.trackExpiry && batch.expiredDate) {
        const exp = classifyExpiryStatus(batch.expiredDate, warnDays, criticalDays);
        if (
          exp.level === "EXPIRED" ||
          exp.level === "CRITICAL" ||
          exp.level === "WARNING"
        ) {
          expiryAlerts.push({
            batchId: batch.id,
            batchCode: batch.batchCode,
            productName: product.name,
            rack: product.rackLocation ?? product.category?.rackLocation ?? null,
            qtyLabel: formatStockBreakdown(
              batch.remainingQtyBase,
              product.baseUnit,
              product.units
            ),
            expiredDate: batch.expiredDate,
            level: exp.level,
            daysLeft: exp.daysLeft ?? 0,
            valueAtRisk: batchValue,
          });
        }
      }
    }
  }
  expiryAlerts.sort((a, b) => a.daysLeft - b.daysLeft);

  const trend7: Array<{ label: string; date: string; omzet: number }> = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sevenDaysAgo);
    d.setDate(sevenDaysAgo.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
    const omz = weekSales
      .filter((s) => {
        const sd = s.createdAt;
        const sk = `${sd.getFullYear()}-${String(sd.getMonth() + 1).padStart(
          2,
          "0"
        )}-${String(sd.getDate()).padStart(2, "0")}`;
        return sk === key;
      })
      .reduce((sum, x) => sum + x.totalAmount, 0);
    trend7.push({
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      date: key,
      omzet: omz,
    });
  }

  return (
    <DashboardView
      userName={user.name}
      isOwner={isOwner}
      openShiftUser={openShift?.user.name ?? null}
      todayOmzet={todaySales.reduce((s, x) => s + x.totalAmount, 0)}
      todaySalesCount={todaySales.length}
      todayGrossProfit={todaySales.reduce(
        (s, x) => s + (x.totalAmount - x.totalCogs),
        0
      )}
      todayCashIn={todayPayments
        .filter((p) => p.method === "CASH")
        .reduce((s, p) => s + p.amount, 0)}
      todayQrisIn={todayPayments
        .filter((p) => p.method !== "CASH")
        .reduce((s, p) => s + p.amount, 0)}
      totalInventoryValue={totalInventoryValue}
      productsCount={products.length}
      totalBarcodeCount={totalBarcodeCount}
      totalReceivable={activeSalesDebt.reduce((s, x) => s + x.remainingDebt, 0)}
      activeDebtCount={activeSalesDebt.length}
      overdueReceivableCount={
        activeSalesDebt.filter((s) => s.dueDate && s.dueDate < todayStr).length
      }
      totalPayable={unpaidPurchases.reduce(
        (s, p) => s + Math.max(0, p.totalAmount - p.paidAmount),
        0
      )}
      unpaidPurchaseCount={unpaidPurchases.length}
      warnDays={warnDays}
      criticalDays={criticalDays}
      trend7={trend7}
      expiryAlerts={expiryAlerts}
      lowStockItems={lowStockItems}
      catalogPreview={catalogPreview}
    />
  );
}
