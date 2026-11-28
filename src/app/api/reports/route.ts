import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { calculateBatchCogs } from "@/core/fefo";
import { formatStockBreakdown } from "@/core/pricing";
import { todayIsoDate } from "@/core/format";

function localIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { searchParams } = new URL(request.url);
    const daysParam = Math.min(365, Math.max(1, Number(searchParams.get("days") ?? 30)));

    const now = new Date();
    const startDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (daysParam - 1),
      0,
      0,
      0,
      0
    );
    const startIso = localIsoDate(startDate);
    const endIso = todayIsoDate();

    const [sales, salePayments, purchasePayments, expenses, activeProducts] =
      await Promise.all([
        prisma.sale.findMany({
          where: {
            createdAt: { gte: startDate },
            status: { not: "VOID" },
          },
          include: {
            customer: { select: { id: true, name: true, tier: true } },
            items: {
              include: {
                product: { select: { id: true, sku: true, name: true, baseUnit: true } },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        }),
        prisma.salePayment.findMany({
          where: {
            paidAt: { gte: startDate },
            sale: { status: { not: "VOID" } },
          },
          select: {
            amount: true,
            method: true,
            paidAt: true,
          },
        }),
        prisma.purchasePayment.findMany({
          where: { paidAt: { gte: startDate } },
          select: { amount: true, method: true, paidAt: true },
        }),
        prisma.expense.findMany({
          where: { expenseDate: { gte: startIso, lte: endIso } },
          select: {
            id: true,
            category: true,
            description: true,
            amount: true,
            paymentMethod: true,
            expenseDate: true,
          },
        }),
        prisma.product.findMany({
          where: { isActive: true },
          include: {
            category: { select: { name: true } },
            units: { orderBy: { conversionToBase: "asc" } },
            batches: {
              where: {
                remainingQtyBase: { gt: 0 },
                status: { in: ["ACTIVE", "PROMO"] },
              },
            },
          },
        }),
      ]);

    // 1. Laba Rugi (Profit & Loss)
    let omzet = 0;
    let totalDiscount = 0;
    let totalCogs = 0;
    let newBonIssued = 0;

    // Siapkan peta harian
    const dailyMap = new Map<
      string,
      {
        date: string;
        omzet: number;
        grossProfit: number;
        cashIn: number;
        qrisIn: number;
        txCount: number;
      }
    >();
    for (let i = 0; i < daysParam; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const iso = localIsoDate(d);
      dailyMap.set(iso, {
        date: iso,
        omzet: 0,
        grossProfit: 0,
        cashIn: 0,
        qrisIn: 0,
        txCount: 0,
      });
    }

    // Agregasi per produk & pelanggan
    const productSalesMap = new Map<
      number,
      {
        productId: number;
        sku: string;
        name: string;
        baseUnit: string;
        qtyBaseSold: number;
        revenue: number;
        cogs: number;
        txCount: number;
      }
    >();
    const customerMap = new Map<
      number,
      { customerId: number; name: string; tier: string; totalSpent: number; txCount: number }
    >();

    for (const s of sales) {
      omzet += s.totalAmount;
      totalDiscount += s.discountAmount;
      totalCogs += s.totalCogs;
      newBonIssued += s.remainingDebt;

      const dayKey = localIsoDate(s.createdAt);
      const bucket = dailyMap.get(dayKey);
      if (bucket) {
        bucket.omzet += s.totalAmount;
        bucket.grossProfit += s.totalAmount - s.totalCogs;
        bucket.txCount += 1;
      }

      if (s.customer) {
        const cur = customerMap.get(s.customer.id) ?? {
          customerId: s.customer.id,
          name: s.customer.name,
          tier: s.customer.tier,
          totalSpent: 0,
          txCount: 0,
        };
        cur.totalSpent += s.totalAmount;
        cur.txCount += 1;
        customerMap.set(s.customer.id, cur);
      }

      for (const it of s.items) {
        const cur = productSalesMap.get(it.productId) ?? {
          productId: it.productId,
          sku: it.product.sku,
          name: it.product.name,
          baseUnit: it.product.baseUnit,
          qtyBaseSold: 0,
          revenue: 0,
          cogs: 0,
          txCount: 0,
        };
        cur.qtyBaseSold += it.qtyBase;
        cur.revenue += it.subtotal;
        cur.cogs += it.cogsTotal;
        cur.txCount += 1;
        productSalesMap.set(it.productId, cur);
      }
    }

    // 2. Arus Kas Nyata (Uang yang benar-benar masuk & keluar)
    let cashIn = 0;
    let qrisIn = 0;
    for (const p of salePayments) {
      const dayKey = localIsoDate(p.paidAt);
      const bucket = dailyMap.get(dayKey);
      if (p.method === "CASH") {
        cashIn += p.amount;
        if (bucket) bucket.cashIn += p.amount;
      } else {
        qrisIn += p.amount;
        if (bucket) bucket.qrisIn += p.amount;
      }
    }

    const supplierPaymentsOut = purchasePayments.reduce(
      (sum, p) => sum + p.amount,
      0
    );

    const expenseByCategoryMap = new Map<string, number>();
    let totalExpenses = 0;
    for (const ex of expenses) {
      totalExpenses += ex.amount;
      expenseByCategoryMap.set(
        ex.category,
        (expenseByCategoryMap.get(ex.category) ?? 0) + ex.amount
      );
    }

    const grossProfit = omzet - totalCogs;
    const netProfit = grossProfit - totalExpenses;
    const totalCashflowIn = cashIn + qrisIn;
    const netCashflow = totalCashflowIn - supplierPaymentsOut - totalExpenses;

    // 3. Fast Moving vs Dead Stock
    const fastMoving = Array.from(productSalesMap.values())
      .map((item) => {
        const prod = activeProducts.find((p) => p.id === item.productId);
        return {
          ...item,
          profit: item.revenue - item.cogs,
          qtySoldLabel: prod
            ? formatStockBreakdown(item.qtyBaseSold, prod.baseUnit, prod.units)
            : `${item.qtyBaseSold} ${item.baseUnit}`,
        };
      })
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    const deadStock = activeProducts
      .filter((p) => !productSalesMap.has(p.id))
      .map((p) => {
        const totalBase = p.batches.reduce((s, b) => s + b.remainingQtyBase, 0);
        const modalTiedUp = p.batches.reduce(
          (s, b) => s + calculateBatchCogs(b.remainingQtyBase, b.costPerBaseX1000),
          0
        );
        return {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          categoryName: p.category?.name ?? "-",
          rackLocation: p.rackLocation ?? "-",
          totalBase,
          stockLabel: formatStockBreakdown(totalBase, p.baseUnit, p.units),
          modalTiedUp,
        };
      })
      .filter((d) => d.totalBase > 0)
      .sort((a, b) => b.modalTiedUp - a.modalTiedUp);

    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 8);

    const expenseByCategory = Array.from(expenseByCategoryMap.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);

    return NextResponse.json({
      period: {
        days: daysParam,
        startDate: startIso,
        endDate: endIso,
      },
      profitLoss: {
        txCount: sales.length,
        omzet,
        totalDiscount,
        totalCogs,
        grossProfit,
        grossMarginPct: omzet > 0 ? Number(((grossProfit / omzet) * 100).toFixed(1)) : 0,
        totalExpenses,
        netProfit,
        netMarginPct: omzet > 0 ? Number(((netProfit / omzet) * 100).toFixed(1)) : 0,
        expenseByCategory,
      },
      cashflow: {
        cashIn,
        qrisIn,
        totalCashflowIn,
        newBonIssued,
        supplierPaymentsOut,
        expensesOut: totalExpenses,
        netCashflow,
      },
      dailySeries: Array.from(dailyMap.values()),
      fastMoving,
      deadStock,
      topCustomers,
    });
  } catch (error) {
    console.error("Error GET /api/reports:", error);
    return NextResponse.json(
      { error: "Gagal menyusun laporan keuangan." },
      { status: 500 }
    );
  }
}
