"use client";

import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  Wallet,
  HandCoins,
  Truck,
  CheckCircle2,
  Scale,
  Box,
  ShieldCheck,
  UserCheck,
  ArrowRight,
  TrendingUp,
  Banknote,
  MessageCircle,
  HardDriveDownload,
  PackagePlus,
} from "lucide-react";
import { formatDateLocalized, formatRupiah } from "@/core/format";
import { useI18n } from "@/i18n/LanguageProvider";

export interface DashboardViewProps {
  userName: string;
  isOwner: boolean;
  openShiftUser: string | null;
  todayOmzet: number;
  todaySalesCount: number;
  todayGrossProfit: number;
  todayCashIn: number;
  todayQrisIn: number;
  totalInventoryValue: number;
  productsCount: number;
  totalBarcodeCount: number;
  totalReceivable: number;
  activeDebtCount: number;
  overdueReceivableCount: number;
  totalPayable: number;
  unpaidPurchaseCount: number;
  warnDays: number;
  criticalDays: number;
  trend7: Array<{ label: string; date: string; omzet: number }>;
  expiryAlerts: Array<{
    batchId: number;
    batchCode: string;
    productName: string;
    rack: string | null;
    qtyLabel: string;
    expiredDate: string;
    level: "EXPIRED" | "CRITICAL" | "WARNING";
    daysLeft: number;
    valueAtRisk: number;
  }>;
  lowStockItems: Array<{
    id: number;
    name: string;
    rack: string | null;
    stockLabel: string;
    minLabel: string;
    supplierName: string;
  }>;
  catalogPreview: Array<{
    id: number;
    sku: string;
    name: string;
    rackLocation: string | null;
    productType: string;
    isLowStock: boolean;
    stockLabel: string;
    units: Array<{ id: number; unitName: string; sellPrice: number }>;
  }>;
}

export function DashboardView(props: DashboardViewProps) {
  const { t, locale } = useI18n();
  const d = t.dashboard;
  const maxTrend7 = Math.max(1, ...props.trend7.map((item) => item.omzet));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
                props.isOwner
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-sky-100 text-sky-800"
              }`}
            >
              {props.isOwner ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {d.ownerBadge}
                </>
              ) : (
                <>
                  <UserCheck className="w-3.5 h-3.5" />
                  {d.cashierBadge}
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {props.openShiftUser
                ? `${d.shiftActive}: ${props.openShiftUser}`
                : d.shiftClosed}
            </span>
          </div>
          <h1 className="mt-2.5 text-2xl font-bold text-slate-900">
            {d.hello}, {props.userName}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {props.isOwner ? d.ownerSub : d.cashierSub}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/kasir"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition shadow-xs"
          >
            {d.openPos}
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/cek-barang"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition"
          >
            {d.scanLookup}
          </Link>
          {props.isOwner && (
            <>
              <Link
                href="/gudang"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition"
              >
                <PackagePlus className="w-4 h-4 text-emerald-600" />
                {d.restock}
              </Link>
              <Link
                href="/pengaturan"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition"
              >
                <HardDriveDownload className="w-4 h-4 text-indigo-600" />
                {d.backup}
              </Link>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      {props.isOwner ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          <div className="bg-gradient-to-br from-emerald-700 to-teal-800 text-white p-5 rounded-2xl shadow-xs">
            <div className="flex items-center justify-between text-emerald-100 text-xs font-semibold uppercase">
              <span>{d.todayOmzet}</span>
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums">
              {formatRupiah(props.todayOmzet)}
            </div>
            <p className="mt-1 text-xs text-emerald-100">
              {props.todaySalesCount} {d.notes} • {d.grossProfitEst} ~
              {formatRupiah(props.todayGrossProfit)}
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>{d.todayCashIn}</span>
              <Banknote className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatRupiah(props.todayCashIn + props.todayQrisIn)}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Cash {formatRupiah(props.todayCashIn)} • QRIS{" "}
              {formatRupiah(props.todayQrisIn)}
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>{d.inventoryAsset}</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatRupiah(props.totalInventoryValue)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {props.productsCount} SKUs • {props.totalBarcodeCount} barcodes
            </p>
          </div>

          <Link
            href="/mitra"
            className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-amber-300 shadow-xs transition"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>{d.receivables}</span>
              <HandCoins className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
              {formatRupiah(props.totalReceivable)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {props.activeDebtCount} {d.notes}
              {props.overdueReceivableCount > 0 && (
                <span className="ml-1 text-rose-600 font-bold">
                  ({props.overdueReceivableCount} {d.overdue})
                </span>
              )}
            </p>
          </Link>

          <Link
            href="/mitra"
            className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-rose-300 shadow-xs transition"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>{d.payables}</span>
              <Truck className="w-4 h-4 text-rose-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-rose-700 tabular-nums">
              {formatRupiah(props.totalPayable)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {props.unpaidPurchaseCount} PO
            </p>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-xs font-semibold uppercase text-slate-500">
              {d.activeProducts}
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {props.productsCount} SKUs
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {props.totalBarcodeCount} {d.readyScan}
            </p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-xs font-semibold uppercase text-slate-500">
              {d.fefoFront}
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-700">
              {props.expiryAlerts.length} Batches
            </div>
            <p className="mt-1 text-xs text-slate-500">{d.placeFront}</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-xs font-semibold uppercase text-slate-500">
              {d.activeBon}
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {props.activeDebtCount} {d.notes}
            </div>
            <p className="mt-1 text-xs text-slate-500">{d.checkLimit}</p>
          </div>
        </div>
      )}

      {/* 7-Day Revenue Trend */}
      {props.isOwner && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-bold text-slate-900 text-sm">{d.trend7Title}</h2>
              <p className="text-xs text-slate-500">{d.trend7Sub}</p>
            </div>
            <Link
              href="/keuangan"
              className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
            >
              {d.openFullReport} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-28 pt-3">
            {props.trend7.map((item) => {
              const pct = Math.round((item.omzet / maxTrend7) * 100);
              return (
                <div
                  key={item.date}
                  className="flex flex-col items-center h-full justify-end"
                  title={`${formatDateLocalized(item.date, locale)}: ${formatRupiah(
                    item.omzet
                  )}`}
                >
                  <div className="text-[10px] font-bold text-slate-600 tabular-nums mb-1 truncate max-w-full">
                    {item.omzet > 0
                      ? item.omzet >= 1_000_000
                        ? `${(item.omzet / 1_000_000).toFixed(1)}M`
                        : `${Math.round(item.omzet / 1000)}k`
                      : "-"}
                  </div>
                  <div
                    className="w-full max-w-[44px] rounded-t-lg bg-emerald-500 transition-all"
                    style={{
                      height: `${item.omzet > 0 ? Math.max(12, pct) : 4}%`,
                      opacity: item.omzet > 0 ? 1 : 0.2,
                    }}
                  />
                  <div className="text-[10px] text-slate-400 font-mono mt-1">
                    {item.label}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* FEFO Expiry & Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900 text-sm">{d.expiryTitle}</h2>
                <p className="text-xs text-slate-500">
                  ≤ {props.criticalDays}d / ≤ {props.warnDays}d
                </p>
              </div>
            </div>
            {props.isOwner ? (
              <Link
                href="/gudang"
                className="text-xs font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 hover:bg-rose-100"
              >
                {d.manageBatches} ({props.expiryAlerts.length}) →
              </Link>
            ) : (
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700">
                {props.expiryAlerts.length}
              </span>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {props.expiryAlerts.slice(0, 6).map((item) => {
              const isRed = item.level === "EXPIRED" || item.level === "CRITICAL";
              return (
                <div
                  key={item.batchId}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">
                      {item.productName}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                      <span className="font-mono">{item.batchCode}</span>
                      <span>
                        • {d.remaining}: {item.qtyLabel}
                      </span>
                      {item.rack && <span>• {item.rack}</span>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full ${
                        isRed
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {item.daysLeft < 0
                        ? `${d.expiredAgo} ${Math.abs(item.daysLeft)} ${d.daysShort}`
                        : `${item.daysLeft} ${d.daysLeft}`}
                    </span>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Exp: {formatDateLocalized(item.expiredDate, locale)}
                      {props.isOwner && (
                        <span className="ml-1 font-medium text-slate-700">
                          ({formatRupiah(item.valueAtRisk)})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900 text-sm">
                  {d.lowStockTitle}
                </h2>
              </div>
            </div>
            {props.isOwner && props.lowStockItems.length > 0 && (
              <Link
                href="/mitra"
                className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 hover:bg-emerald-100 inline-flex items-center gap-1"
              >
                <MessageCircle className="w-3.5 h-3.5" /> {d.orderWa} (
                {props.lowStockItems.length})
              </Link>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {props.lowStockItems.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">
                    {item.name}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {props.isOwner ? `Supplier: ${item.supplierName}` : ""}
                    {item.rack
                      ? `${props.isOwner ? " • " : ""}${item.rack}`
                      : ""}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold text-rose-700">
                    {d.remaining} {item.stockLabel}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {d.minLimit}: {item.minLabel}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Catalog Snapshot */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-slate-900 text-sm">{d.catalogTitle}</h2>
            <p className="text-xs text-slate-500">
              {props.productsCount} SKUs • SQLite WAL (`data/grosirflow.db`)
            </p>
          </div>
          {props.isOwner && (
            <Link
              href="/produk"
              className="text-xs font-bold text-emerald-700 hover:underline"
            >
              {d.manageProducts} →
            </Link>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-semibold">{d.colProduct}</th>
                <th className="px-5 py-3 font-semibold">{d.colType}</th>
                <th className="px-5 py-3 font-semibold">{d.colUnits}</th>
                <th className="px-5 py-3 font-semibold text-right">{d.colStock}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {props.catalogPreview.map((p) => {
                const isWeight = p.productType === "WEIGHT";
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 align-top">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{p.sku}</span>
                        {p.rackLocation && ` • ${p.rackLocation}`}
                      </div>
                    </td>
                    <td className="px-5 py-3 align-top">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                          isWeight
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {isWeight ? (
                          <>
                            <Scale className="w-3.5 h-3.5" /> {d.typeWeight}
                          </>
                        ) : (
                          <>
                            <Box className="w-3.5 h-3.5" /> {d.typePackaged}
                          </>
                        )}
                      </span>
                    </td>
                    <td className="px-5 py-3 align-top">
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {p.units.map((u) => (
                          <span key={u.id}>
                            <strong className="text-slate-700">{u.unitName}:</strong>{" "}
                            <span className="font-bold text-emerald-700 tabular-nums">
                              {formatRupiah(u.sellPrice)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3 align-top text-right">
                      <div
                        className={`font-bold tabular-nums ${
                          p.isLowStock ? "text-rose-700" : "text-slate-900"
                        }`}
                      >
                        {p.stockLabel}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
