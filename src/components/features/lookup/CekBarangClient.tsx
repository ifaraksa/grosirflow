"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  ScanBarcode,
  Search,
  Eye,
  EyeOff,
  MapPin,
  Box,
  Scale,
  CalendarClock,
  AlertTriangle,
  CheckCircle2,
  Tag,
  Plus,
  Loader2,
  Printer,
  Sparkles,
} from "lucide-react";
import { formatDateIndo, formatRupiah } from "@/core/format";
import { useI18n } from "@/i18n/LanguageProvider";
import { BarcodeSvg } from "@/components/shared/BarcodeSvg";
import { BarcodeLabelModal, type BarcodeLabelTarget } from "@/components/shared/BarcodeLabelModal";

interface LookupResult {
  found: boolean;
  multiple?: boolean;
  notFoundQuery?: string;
  isOwner?: boolean;
  matchedByBarcode?: boolean;
  matchedUnit?: {
    id: number;
    unitName: string;
    conversionToBase: number;
    barcode: string | null;
    sellPrice: number;
    estimatedCost?: number;
  } | null;
  product?: {
    id: number;
    sku: string;
    name: string;
    description: string | null;
    categoryName: string;
    supplierName?: string;
    productType: string;
    baseUnit: string;
    rackLocation: string;
    trackExpiry: boolean;
    minStockLabel: string;
  };
  stock?: {
    totalBase: number;
    stockLabel: string;
    isLowStock: boolean;
    nearestExpiry: {
      batchCode: string;
      expiredDate: string;
      expiryLevel: string;
      daysLeft: number | null;
    } | null;
  };
  units?: Array<{
    id: number;
    unitName: string;
    conversionToBase: number;
    barcode: string | null;
    sellPrice: number;
    isDefaultSell: boolean;
    isDefaultBuy: boolean;
    isRepackUnit: boolean;
    estimatedCost?: number;
    priceTiers: Array<{
      id: number;
      customerTier: string;
      minQtyBase: number;
      minQtyUnitLabel: string;
      unitPrice: number;
    }>;
  }>;
  batches?: Array<{
    id: number;
    batchCode: string;
    remainingQtyBase: number;
    qtyLabel: string;
    expiredDate: string | null;
    expiryLevel: string;
    daysLeft: number | null;
    status: string;
    costPerBaseX1000?: number;
    batchValue?: number;
  }>;
  suggestions?: Array<{
    id: number;
    sku: string;
    name: string;
    rackLocation: string | null;
    productType: string;
    defaultUnitName: string;
    defaultPrice: number;
    defaultBarcode: string | null;
    stockLabel: string;
  }>;
  quickSamples?: Array<{
    id: number;
    sku: string;
    name: string;
    productType: string;
    units: Array<{
      id: number;
      unitName: string;
      barcode: string | null;
      sellPrice: number;
    }>;
  }>;
}

export function CekBarangClient({ isOwner }: { isOwner: boolean }) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [quickSamples, setQuickSamples] = useState<
    NonNullable<LookupResult["quickSamples"]>
  >([]);
  const [showCost, setShowCost] = useState(false); // Default selalu tersembunyi (Mode Privasi)
  const [printTarget, setPrintTarget] = useState<BarcodeLabelTarget | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const performLookup = useCallback(async (searchText: string) => {
    const trimmed = searchText.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/products/lookup?q=${encodeURIComponent(trimmed)}`
      );
      const data = (await res.json()) as LookupResult;
      setResult(data);
    } catch {
      setResult({ found: false, notFoundQuery: trimmed });
    } finally {
      setLoading(false);
    }
  }, []);

  // Muat sampel barcode cepat saat halaman dibuka
  useEffect(() => {
    fetch("/api/products/lookup")
      .then((r) => r.json())
      .then((d: LookupResult) => {
        if (d.quickSamples) setQuickSamples(d.quickSamples);
      })
      .catch(() => {});
    inputRef.current?.focus();
  }, []);

  // Pintasan keyboard: "/" fokus ke scanner, "m" toggle privasi modal (Owner)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && targetTag !== "INPUT" && targetTag !== "TEXTAREA") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (
        (e.key === "m" || e.key === "M") &&
        isOwner &&
        targetTag !== "INPUT" &&
        targetTag !== "TEXTAREA"
      ) {
        e.preventDefault();
        setShowCost((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOwner]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(query);
    inputRef.current?.select();
  };

  return (
    <div className="space-y-6">
      {/* Header & Bar Scan Barcode */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <ScanBarcode className="w-6 h-6 text-emerald-600" />
              {t.pages.lookupTitle}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {t.pages.lookupSub}
            </p>
          </div>

          {isOwner && (
            <button
              type="button"
              onClick={() => setShowCost((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition self-start ${
                showCost
                  ? "bg-amber-50 border-amber-300 text-amber-900"
                  : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
              title="Tekan tombol M di keyboard untuk menyembunyikan/menampilkan modal"
            >
                  {showCost ? (
                <>
                  <Eye className="w-4 h-4 text-amber-700" />
                  {locale === "en" ? "COGS Visible (Click to Hide)" : "Modal Tampil (Klik untuk Sembunyikan)"}
                </>
              ) : (
                <>
                  <EyeOff className="w-4 h-4 text-slate-500" />
                  {locale === "en" ? "Privacy Mode Active (COGS Hidden)" : "Mode Privasi Aktif (Modal Tersembunyi)"}
                </>
              )}
            </button>
          )}
        </div>

        {/* Form Scan */}
        <form onSubmit={handleSubmit} className="mt-5 flex gap-2.5">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Scan barcode sekarang atau ketik nama barang / SKU (contoh: 8998866200579 atau beras)..."
              className="w-full pl-12 pr-4 h-13 rounded-2xl border-2 border-emerald-500/70 focus:border-emerald-600 focus:outline-none text-base font-medium bg-emerald-50/20 placeholder:text-slate-400"
              autoComplete="off"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-6 h-13 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center gap-2 disabled:opacity-50 shadow-xs transition shrink-0"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ScanBarcode className="w-4 h-4" />
            )}
            Cek
          </button>
        </form>

        {/* Tombol Uji Cepat (berguna sebelum scanner USB dicolok) */}
        {quickSamples.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              Coba cepat:
            </span>
            {quickSamples.slice(0, 5).flatMap((item) =>
              item.units
                .filter((u) => u.barcode)
                .slice(0, 2)
                .map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      const code = u.barcode ?? item.sku;
                      setQuery(code);
                      void performLookup(code);
                    }}
                    className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 text-slate-700 transition"
                  >
                    {item.name.split(" ").slice(0, 2).join(" ")} ({u.unitName})
                  </button>
                ))
            )}
          </div>
        )}
      </div>

      {/* Hasil Pencarian Ganda (Suggestions) */}
      {result?.multiple && result.suggestions && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 text-sm font-semibold text-slate-700">
            Ditemukan {result.suggestions.length} barang cocok — pilih salah satu:
          </div>
          <div className="divide-y divide-slate-100">
            {result.suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  const next = s.defaultBarcode || s.sku;
                  setQuery(next);
                  void performLookup(next);
                }}
                className="w-full text-left px-5 py-3.5 hover:bg-emerald-50/60 flex items-center justify-between gap-4 transition"
              >
                <div>
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {s.sku} {s.rackLocation ? `• ${s.rackLocation}` : ""} • Stok:{" "}
                    <span className="font-semibold text-slate-700">
                      {s.stockLabel}
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-emerald-700 tabular-nums">
                    {formatRupiah(s.defaultPrice)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    per {s.defaultUnitName}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Barang Tidak Ditemukan */}
      {result && !result.found && !result.multiple && result.notFoundQuery && (
        <div className="bg-white rounded-2xl border border-amber-200 p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Barang dengan kode &ldquo;{result.notFoundQuery}&rdquo; belum terdaftar
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Pastikan barcode sudah benar, atau jika ini barang baru, kamu bisa langsung mendaftarkannya ke Master Produk.
          </p>
          {isOwner && (
            <Link
              href={`/produk?newBarcode=${encodeURIComponent(result.notFoundQuery)}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              Daftarkan Barcode Ini Sekarang
            </Link>
          )}
        </div>
      )}

      {/* DETAIL LENGKAP BARANG DITEMUKAN */}
      {result?.found && result.product && result.stock && result.units && (
        <div className="space-y-5">
          {/* Banner Satuan Hasil Scan Barcode */}
          {result.matchedUnit && (
            <div className="bg-gradient-to-r from-emerald-700 to-teal-700 text-white rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-white/15 px-2.5 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {result.matchedByBarcode
                    ? `Barcode Satuan Terdeteksi: ${result.matchedUnit.unitName}`
                    : `Satuan Utama: ${result.matchedUnit.unitName}`}
                </div>
                <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
                  {result.product.name}
                </h2>
                <p className="mt-1.5 text-sm text-emerald-50/90 max-w-2xl">
                  {result.product.description || "Belum ada deskripsi tambahan."}
                </p>
              </div>

              <div className="bg-white/10 backdrop-blur-xs rounded-2xl p-4 sm:min-w-[210px] text-left sm:text-right border border-white/15">
                <div className="text-xs text-emerald-100 uppercase font-semibold">
                  Harga {result.matchedUnit.unitName}
                </div>
                <div className="text-3xl font-extrabold tabular-nums mt-0.5">
                  {formatRupiah(result.matchedUnit.sellPrice)}
                </div>
                {isOwner &&
                  showCost &&
                  result.matchedUnit.estimatedCost !== undefined && (
                    <div className="mt-1.5 text-xs text-amber-200 font-medium tabular-nums">
                      Modal ~{formatRupiah(result.matchedUnit.estimatedCost)} •
                      Margin{" "}
                      {formatRupiah(
                        result.matchedUnit.sellPrice -
                          result.matchedUnit.estimatedCost
                      )}
                    </div>
                  )}
              </div>
            </div>
          )}

          {/* Info Ringkas: Rak, Stok, Expired */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-600" />
                Identitas & Posisi Rak
              </div>
              <div className="mt-2 font-bold text-slate-900">
                {result.product.rackLocation}
              </div>
              <div className="mt-1 text-xs text-slate-500 flex flex-wrap gap-2">
                <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                  {result.product.sku}
                </span>
                <span>{result.product.categoryName}</span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                  {result.product.productType === "WEIGHT" ? (
                    <>
                      <Scale className="w-3.5 h-3.5 text-amber-600" /> Timbangan
                    </>
                  ) : (
                    <>
                      <Box className="w-3.5 h-3.5 text-indigo-600" /> Kemasan
                    </>
                  )}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Sisa Stok Gudang
              </div>
              <div
                className={`mt-2 text-xl font-extrabold tabular-nums ${
                  result.stock.isLowStock ? "text-rose-700" : "text-slate-900"
                }`}
              >
                {result.stock.stockLabel}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Batas minimum: {result.product.minStockLabel}
                {result.stock.isLowStock && (
                  <span className="ml-1.5 font-bold text-rose-600">
                    (Stok Menipis!)
                  </span>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-amber-600" />
                Expired Terdekat (FEFO)
              </div>
              {result.stock.nearestExpiry ? (
                <>
                  <div className="mt-2 text-lg font-bold text-slate-900">
                    {formatDateIndo(result.stock.nearestExpiry.expiredDate)}
                  </div>
                  <div className="mt-1 text-xs">
                    <span
                      className={`font-bold px-2 py-0.5 rounded-full ${
                        result.stock.nearestExpiry.expiryLevel === "CRITICAL" ||
                        result.stock.nearestExpiry.expiryLevel === "EXPIRED"
                          ? "bg-rose-100 text-rose-800"
                          : result.stock.nearestExpiry.expiryLevel === "WARNING"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {result.stock.nearestExpiry.daysLeft !== null
                        ? result.stock.nearestExpiry.daysLeft < 0
                          ? `Lewat ${Math.abs(result.stock.nearestExpiry.daysLeft)} hari`
                          : `${result.stock.nearestExpiry.daysLeft} hari lagi`
                        : "Aktif"}
                    </span>
                    <span className="ml-2 text-slate-400 font-mono">
                      {result.stock.nearestExpiry.batchCode}
                    </span>
                  </div>
                </>
              ) : (
                <div className="mt-2 text-sm font-medium text-slate-500">
                  {result.product.trackExpiry
                    ? "Belum ada batch bertanggal expired"
                    : "Tidak melacak expired date"}
                </div>
              )}
            </div>
          </div>

          {/* Tabel Seluruh Satuan, Barcode & Harga Bertingkat */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-sm">
                  Daftar Satuan, Barcode & Harga Grosir/Eceran
                </h3>
              </div>
              {isOwner && result.product.supplierName && (
                <span className="text-xs text-slate-500">
                  Supplier: <strong>{result.product.supplierName}</strong>
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {result.units.map((u) => {
                const isHighlighted = result.matchedUnit?.id === u.id;
                return (
                  <div
                    key={u.id}
                    className={`p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isHighlighted ? "bg-emerald-50/40" : ""
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-base">
                          {u.unitName}
                        </span>
                        <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                          1 {u.unitName} = {u.conversionToBase.toLocaleString("id-ID")}{" "}
                          {result.product!.baseUnit}
                        </span>
                        {u.isRepackUnit && (
                          <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md">
                            Kemasan Repack
                          </span>
                        )}
                      </div>

                      {/* Harga Bertingkat */}
                      {u.priceTiers.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {u.priceTiers.map((t) => (
                            <span
                              key={t.id}
                              className="text-xs px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-100 font-medium"
                            >
                              {t.customerTier === "ALL"
                                ? "Semua"
                                : t.customerTier}{" "}
                              ≥ {t.minQtyUnitLabel}:{" "}
                              <strong className="tabular-nums">
                                {formatRupiah(t.unitPrice)}
                              </strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-5">
                      {/* Mini Barcode Preview + Cetak */}
                      {u.barcode && (
                        <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                          <div className="w-28">
                            <BarcodeSvg value={u.barcode} height={28} />
                            <div className="text-[10px] font-mono text-center text-slate-600 mt-0.5">
                              {u.barcode}
                            </div>
                          </div>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() =>
                                setPrintTarget({
                                  productName: result.product!.name,
                                  unitName: u.unitName,
                                  barcode: u.barcode!,
                                  sellPrice: u.sellPrice,
                                  sku: result.product!.sku,
                                })
                              }
                              className="p-2 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-slate-700 hover:text-emerald-700 transition"
                              title="Cetak stiker barcode ini"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}

                      <div className="text-right min-w-[130px]">
                        <div className="text-xs text-slate-500">Harga Jual</div>
                        <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
                          {formatRupiah(u.sellPrice)}
                        </div>
                        {isOwner && showCost && u.estimatedCost !== undefined && (
                          <div className="text-xs text-amber-700 font-semibold mt-0.5 tabular-nums">
                            Modal ~{formatRupiah(u.estimatedCost)}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rincian Batch FEFO Aktif */}
          {result.batches && result.batches.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
                Rincian Batch Stok Aktif (Urutan Potong FEFO)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5">Kode Batch</th>
                      <th className="px-5 py-2.5">Sisa Stok</th>
                      <th className="px-5 py-2.5">Expired Date</th>
                      <th className="px-5 py-2.5">Status</th>
                      {isOwner && showCost && (
                        <th className="px-5 py-2.5 text-right">Nilai Modal Batch</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.batches.map((b, idx) => (
                      <tr key={b.id}>
                        <td className="px-5 py-3 font-mono text-xs text-slate-700">
                          {idx === 0 && (
                            <span className="mr-1.5 text-[10px] font-sans font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                              FEFO #1
                            </span>
                          )}
                          {b.batchCode}
                        </td>
                        <td className="px-5 py-3 font-semibold text-slate-900">
                          {b.qtyLabel}
                        </td>
                        <td className="px-5 py-3 text-slate-700">
                          {b.expiredDate ? formatDateIndo(b.expiredDate) : "-"}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                              b.expiryLevel === "CRITICAL" ||
                              b.expiryLevel === "EXPIRED"
                                ? "bg-rose-100 text-rose-800"
                                : b.expiryLevel === "WARNING"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {b.status === "PROMO"
                              ? "OBRAL"
                              : b.daysLeft !== null
                                ? `${b.daysLeft} hari`
                                : "Aman"}
                          </span>
                        </td>
                        {isOwner && showCost && (
                          <td className="px-5 py-3 text-right font-semibold text-amber-800 tabular-nums">
                            {b.batchValue !== undefined
                              ? formatRupiah(b.batchValue)
                              : "-"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Cetak Stiker Barcode */}
      {printTarget && (
        <BarcodeLabelModal
          target={printTarget}
          onClose={() => setPrintTarget(null)}
        />
      )}
    </div>
  );
}
