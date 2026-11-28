"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Wallet,
  TrendingUp,
  BarChart3,
  Download,
  Loader2,
  Flame,
  Snowflake,
  Users,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import { formatDateIndo, formatRupiah } from "@/core/format";
import { useI18n } from "@/i18n/LanguageProvider";
import { ShiftKeuanganClient } from "./ShiftKeuanganClient";

interface ReportData {
  period: { days: number; startDate: string; endDate: string };
  profitLoss: {
    txCount: number;
    omzet: number;
    totalDiscount: number;
    totalCogs: number;
    grossProfit: number;
    grossMarginPct: number;
    totalExpenses: number;
    netProfit: number;
    netMarginPct: number;
    expenseByCategory: Array<{ category: string; amount: number }>;
  };
  cashflow: {
    cashIn: number;
    qrisIn: number;
    totalCashflowIn: number;
    newBonIssued: number;
    supplierPaymentsOut: number;
    expensesOut: number;
    netCashflow: number;
  };
  dailySeries: Array<{
    date: string;
    omzet: number;
    grossProfit: number;
    cashIn: number;
    qrisIn: number;
    txCount: number;
  }>;
  fastMoving: Array<{
    productId: number;
    sku: string;
    name: string;
    qtySoldLabel: string;
    revenue: number;
    profit: number;
    txCount: number;
  }>;
  deadStock: Array<{
    productId: number;
    sku: string;
    name: string;
    categoryName: string;
    rackLocation: string;
    stockLabel: string;
    modalTiedUp: number;
  }>;
  topCustomers: Array<{
    customerId: number;
    name: string;
    tier: string;
    totalSpent: number;
    txCount: number;
  }>;
}

export function KeuanganFullClient({ isOwner }: { isOwner: boolean }) {
  const { locale } = useI18n();
  const isEn = locale === "en";
  const [tab, setTab] = useState<"shift" | "pnl" | "analytics">("shift");
  const [days, setDays] = useState<number>(30);
  const [report, setReport] = useState<ReportData | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const loadReport = useCallback(async () => {
    if (!isOwner) return;
    setLoadingReport(true);
    try {
      const res = await fetch(`/api/reports?days=${days}`);
      const data = await res.json();
      if (res.ok) setReport(data);
    } finally {
      setLoadingReport(false);
    }
  }, [isOwner, days]);

  useEffect(() => {
    if (isOwner && (tab === "pnl" || tab === "analytics")) {
      void loadReport();
    }
  }, [isOwner, tab, loadReport]);

  // Pegawai hanya mengakses halaman Shift Kasir & Pengeluaran Laci (ZERO akses Laba Rugi!)
  if (!isOwner) {
    return <ShiftKeuanganClient isOwner={false} />;
  }

  const maxDaily = report
    ? Math.max(1, ...report.dailySeries.map((d) => Math.max(d.omzet, d.cashIn + d.qrisIn)))
    : 1;

  return (
    <div className="space-y-6">
      {/* Navigasi Tab Keuangan Owner */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("shift")}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 transition ${
              tab === "shift"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Wallet className="w-4 h-4" />{" "}
            {isEn ? "Cash Shifts & Daily Expenses" : "Shift Kasir & Biaya Harian"}
          </button>

          <button
            type="button"
            onClick={() => setTab("pnl")}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 transition ${
              tab === "pnl"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <TrendingUp className="w-4 h-4" />{" "}
            {isEn ? "Profit & Loss + Cashflow" : "Laba Rugi & Arus Kas"}
          </button>

          <button
            type="button"
            onClick={() => setTab("analytics")}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 transition ${
              tab === "analytics"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <BarChart3 className="w-4 h-4" /> Fast Moving vs Dead Stock
          </button>
        </div>

        {(tab === "pnl" || tab === "analytics") && (
          <div className="flex flex-wrap items-center gap-2">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  days === d
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-600 border-slate-200"
                }`}
              >
                {d} Hari
              </button>
            ))}
            <a
              href={`/api/reports/export?days=${days}`}
              className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export Excel (CSV)
            </a>
          </div>
        )}
      </div>

      {/* TAB 1: SHIFT & BIAYA */}
      {tab === "shift" && <ShiftKeuanganClient isOwner={true} />}

      {/* TAB 2: LABA RUGI & ARUS KAS */}
      {tab === "pnl" && (
        loadingReport || !report ? (
          <div className="p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" /> Menghitung laporan keuangan...
          </div>
        ) : (
          <div className="space-y-6">
            {/* 4 Kartu Utama Laba Rugi */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Total Omzet ({report.period.days} Hari)
                </div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                  {formatRupiah(report.profitLoss.omzet)}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {report.profitLoss.txCount} transaksi • HPP:{" "}
                  {formatRupiah(report.profitLoss.totalCogs)}
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Laba Kotor (Omzet - HPP)
                </div>
                <div className="mt-2 text-2xl font-extrabold text-emerald-700 tabular-nums">
                  {formatRupiah(report.profitLoss.grossProfit)}
                </div>
                <div className="mt-1 text-xs text-emerald-700 font-semibold">
                  Margin kotor: {report.profitLoss.grossMarginPct}%
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Biaya Operasional & Susut
                </div>
                <div className="mt-2 text-2xl font-extrabold text-rose-700 tabular-nums">
                  {formatRupiah(report.profitLoss.totalExpenses)}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {report.profitLoss.expenseByCategory.length} kategori pengeluaran
                </div>
              </div>

              <div className="bg-gradient-to-br from-emerald-700 to-teal-800 text-white p-5 rounded-2xl shadow-sm">
                <div className="text-xs font-semibold uppercase text-emerald-100">
                  Estimasi Laba Bersih
                </div>
                <div className="mt-2 text-2xl font-extrabold tabular-nums">
                  {formatRupiah(report.profitLoss.netProfit)}
                </div>
                <div className="mt-1 text-xs text-emerald-100">
                  Margin bersih: {report.profitLoss.netMarginPct}%
                </div>
              </div>
            </div>

            {/* Omzet vs Arus Kas Nyata + Rincian Pengeluaran */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">
                    Arus Kas Nyata (Uang Masuk vs Uang Keluar)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Memisahkan uang yang benar-benar diterima di tangan/rekening dari penjualan bon.
                  </p>
                </div>

                <div className="space-y-2.5 text-sm">
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <ArrowUpRight className="w-4 h-4 text-emerald-600" />
                      Uang Masuk Tunai (Jual + Cicilan Bon)
                    </span>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      +{formatRupiah(report.cashflow.cashIn)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <ArrowUpRight className="w-4 h-4 text-indigo-600" />
                      Uang Masuk QRIS & Transfer
                    </span>
                    <span className="font-bold text-indigo-700 tabular-nums">
                      +{formatRupiah(report.cashflow.qrisIn)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <ArrowDownRight className="w-4 h-4 text-rose-600" />
                      Bayar Kulakan / Hutang Supplier
                    </span>
                    <span className="font-bold text-rose-700 tabular-nums">
                      -{formatRupiah(report.cashflow.supplierPaymentsOut)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <ArrowDownRight className="w-4 h-4 text-rose-600" />
                      Biaya Operasional & Susut
                    </span>
                    <span className="font-bold text-rose-700 tabular-nums">
                      -{formatRupiah(report.cashflow.expensesOut)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-2 text-base">
                    <span className="font-bold text-slate-900">Arus Kas Bersih</span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        report.cashflow.netCashflow >= 0
                          ? "text-emerald-700"
                          : "text-rose-700"
                      }`}
                    >
                      {formatRupiah(report.cashflow.netCashflow)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex justify-between">
                    <span>Penjualan periode ini yang masih berupa Bon (belum cair):</span>
                    <strong className="tabular-nums">
                      {formatRupiah(report.cashflow.newBonIssued)}
                    </strong>
                  </div>
                </div>
              </section>

              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">
                    Rincian Pengeluaran per Kategori
                  </h2>
                  <p className="text-xs text-slate-500">
                    Periode {formatDateIndo(report.period.startDate)} –{" "}
                    {formatDateIndo(report.period.endDate)}
                  </p>
                </div>

                {report.profitLoss.expenseByCategory.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    Belum ada catatan biaya operasional atau susut pada periode ini.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {report.profitLoss.expenseByCategory.map((e) => {
                      const pct =
                        report.profitLoss.totalExpenses > 0
                          ? Math.round(
                              (e.amount / report.profitLoss.totalExpenses) * 100
                            )
                          : 0;
                      return (
                        <div key={e.category} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span className="text-slate-700">{e.category}</span>
                            <span className="text-slate-900 tabular-nums">
                              {formatRupiah(e.amount)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-rose-500 rounded-full"
                              style={{ width: `${Math.max(3, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Grafik Tren Harian (Pure CSS/HTML — 100% Offline) */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">
                    Tren Harian: Omzet vs Kas Masuk Nyata
                  </h2>
                  <p className="text-xs text-slate-500">
                    Arahkan kursor pada batang untuk melihat detail angka per hari.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block" />
                    Omzet
                  </span>
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span className="w-3 h-3 rounded-xs bg-indigo-500 inline-block" />
                    Kas Masuk
                  </span>
                </div>
              </div>

              <div className="h-52 flex items-end gap-1.5 pt-4 pb-2 overflow-x-auto">
                {report.dailySeries.slice(-30).map((d) => {
                  const omzetH = Math.round((d.omzet / maxDaily) * 100);
                  const cashH = Math.round(
                    ((d.cashIn + d.qrisIn) / maxDaily) * 100
                  );
                  return (
                    <div
                      key={d.date}
                      className="flex-1 min-w-[20px] h-full flex flex-col justify-end items-center group relative"
                      title={`${formatDateIndo(d.date)} | Omzet: ${formatRupiah(
                        d.omzet
                      )} | Kas Masuk: ${formatRupiah(
                        d.cashIn + d.qrisIn
                      )} | Laba Kotor: ${formatRupiah(d.grossProfit)} (${d.txCount} nota)`}
                    >
                      <div className="w-full flex items-end justify-center gap-0.5 h-40">
                        <div
                          className="w-2.5 bg-emerald-500 hover:bg-emerald-600 rounded-t-sm transition-all"
                          style={{
                            height: `${d.omzet > 0 ? Math.max(5, omzetH) : 2}%`,
                            opacity: d.omzet > 0 ? 1 : 0.15,
                          }}
                        />
                        <div
                          className="w-2.5 bg-indigo-500 hover:bg-indigo-600 rounded-t-sm transition-all"
                          style={{
                            height: `${
                              d.cashIn + d.qrisIn > 0 ? Math.max(5, cashH) : 2
                            }%`,
                            opacity: d.cashIn + d.qrisIn > 0 ? 1 : 0.15,
                          }}
                        />
                      </div>
                      <span className="text-[9px] text-slate-400 mt-1.5 font-mono">
                        {d.date.slice(8)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )
      )}

      {/* TAB 3: ANALISIS FAST MOVING VS DEAD STOCK */}
      {tab === "analytics" && (
        loadingReport || !report ? (
          <div className="p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" /> Menganalisis perputaran stok...
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Fast Moving */}
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <Flame className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-bold text-slate-900 text-sm">
                      Produk Terlaris (Fast Moving — {report.period.days} Hari)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Barang penyumbang omzet & perputaran modal tercepat
                    </p>
                  </div>
                </div>
                {report.fastMoving.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    Belum ada transaksi penjualan pada periode ini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {report.fastMoving.map((item, idx) => (
                      <div
                        key={item.productId}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            #{idx + 1} {item.name}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            Terjual: <strong>{item.qtySoldLabel}</strong> ({item.txCount}x nota)
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-extrabold text-slate-900 tabular-nums">
                            {formatRupiah(item.revenue)}
                          </div>
                          <div className="text-emerald-700 font-semibold tabular-nums">
                            Laba +{formatRupiah(item.profit)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Dead Stock */}
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
                      <Snowflake className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="font-bold text-slate-900 text-sm">
                        Barang Mengendap (Dead Stock — 0 Terjual)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Belum terjual dalam {report.period.days} hari — waspadai modal macet!
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold bg-sky-50 text-sky-800 px-2.5 py-1 rounded-full">
                    {report.deadStock.length} Item
                  </span>
                </div>

                {report.deadStock.length === 0 ? (
                  <div className="p-8 text-center text-sm text-emerald-700 font-medium">
                    Keren! Seluruh produk di gudang terjual pada periode ini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                    {report.deadStock.map((d) => (
                      <div
                        key={d.productId}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {d.name}
                          </div>
                          <div className="text-slate-500">
                            {d.categoryName} • Rak {d.rackLocation} • Sisa:{" "}
                            <strong>{d.stockLabel}</strong>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] text-slate-400">
                            Modal Mengendap
                          </div>
                          <div className="font-extrabold text-amber-800 tabular-nums">
                            {formatRupiah(d.modalTiedUp)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Top Pelanggan */}
            {report.topCustomers.length > 0 && (
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  Pelanggan Langganan Terbesar ({report.period.days} Hari)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {report.topCustomers.map((c) => (
                    <div
                      key={c.customerId}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs"
                    >
                      <span className="text-[10px] font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full">
                        {c.tier}
                      </span>
                      <div className="font-bold text-slate-900 text-sm mt-1">
                        {c.name}
                      </div>
                      <div className="mt-1 font-extrabold text-emerald-700 tabular-nums">
                        {formatRupiah(c.totalSpent)}
                      </div>
                      <div className="text-slate-500">{c.txCount} kali belanja</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )
      )}
    </div>
  );
}
