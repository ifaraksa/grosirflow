"use client";

import { useState, useEffect, useCallback } from "react";
import {
  PackagePlus,
  ScanBarcode,
  AlertTriangle,
  Trash2,
  CheckCircle2,
  Loader2,
  TrendingUp,
  Info,
} from "lucide-react";
import { formatDateIndo, formatRupiah, todayIsoDate } from "@/core/format";

interface SupplierOption {
  id: number;
  name: string;
  defaultTempoDays: number;
}

interface ProductOption {
  id: number;
  sku: string;
  name: string;
  productType: string;
  baseUnit: string;
  trackExpiry: boolean;
  units: Array<{
    id: number;
    unitName: string;
    conversionToBase: number;
    barcode: string | null;
    sellPrice: number;
    isDefaultBuy: boolean;
    estimatedCost?: number;
  }>;
}

interface RestockLine {
  key: string;
  product: ProductOption;
  unitId: number;
  qtyUnit: number;
  unitCost: number;
  expiredDate: string;
  newSellPrice: string;
}

interface PurchaseHistoryItem {
  id: number;
  invoiceNumber: string;
  purchaseDate: string;
  dueDate: string | null;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: string;
  supplier: { name: string } | null;
  items: Array<{
    id: number;
    qtyUnitX1000: number;
    unitCost: number;
    expiredDate: string | null;
    product: { name: string };
    productUnit: { unitName: string };
  }>;
}

export function RestockTab({ onMutated }: { onMutated: () => void }) {
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [history, setHistory] = useState<PurchaseHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [scanInput, setScanInput] = useState("");
  const [selectedProdId, setSelectedProdId] = useState("");
  const [lines, setLines] = useState<RestockLine[]>([]);

  const [supplierId, setSupplierId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayIsoDate());
  const [paymentStatus, setPaymentStatus] = useState<
    "PAID" | "PARTIAL" | "UNPAID"
  >("PAID");
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<
    "CASH" | "TRANSFER" | "QRIS"
  >("CASH");
  const [dueDate, setDueDate] = useState(todayIsoDate(14));
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    invoice: string;
    fefoReminders: Array<{
      productName: string;
      oldRemainingBase: number;
      oldExpiredDate: string;
    }>;
    priceUpdates: Array<{
      productName: string;
      unitName: string;
      oldSellPrice: number;
      newSellPrice: number;
    }>;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, sRes, hRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/suppliers"),
        fetch("/api/inventory/restock"),
      ]);
      const [pData, sData, hData] = await Promise.all([
        pRes.json(),
        sRes.json(),
        hRes.json(),
      ]);
      setProducts(pData.products ?? []);
      setSuppliers(sData.suppliers ?? []);
      setHistory(hData.purchases ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const addProductLine = (prod: ProductOption, matchedUnitId?: number) => {
    const unit =
      prod.units.find((u) => u.id === matchedUnitId) ??
      prod.units.find((u) => u.isDefaultBuy) ??
      prod.units[0];
    if (!unit) return;

    setLines((prev) => [
      ...prev,
      {
        key: `${prod.id}-${Date.now()}-${Math.random()}`,
        product: prod,
        unitId: unit.id,
        qtyUnit: 1,
        unitCost: unit.estimatedCost ?? Math.round(unit.sellPrice * 0.9),
        expiredDate: prod.trackExpiry ? todayIsoDate(180) : "",
        newSellPrice: "",
      },
    ]);
  };

  const handleScanAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanInput.trim();
    if (!q) return;
    setError(null);

    // Cari exact barcode pada semua unit
    for (const p of products) {
      const unitHit = p.units.find((u) => u.barcode === q);
      if (unitHit) {
        addProductLine(p, unitHit.id);
        setScanInput("");
        return;
      }
    }

    // Cari nama/SKU
    const nameHit = products.find(
      (p) =>
        p.sku.toLowerCase() === q.toLowerCase() ||
        p.name.toLowerCase().includes(q.toLowerCase())
    );
    if (nameHit) {
      addProductLine(nameHit);
      setScanInput("");
      return;
    }

    setError(`Barcode atau nama "${q}" tidak ditemukan di Master Produk.`);
  };

  const totalInvoice = lines.reduce(
    (sum, l) => sum + Math.round(l.qtyUnit * l.unitCost),
    0
  );

  const handleSupplierChange = (val: string) => {
    setSupplierId(val);
    const sup = suppliers.find((s) => String(s.id) === val);
    if (sup && sup.defaultTempoDays > 0) {
      setDueDate(todayIsoDate(sup.defaultTempoDays));
    }
  };

  const handleSubmitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      setError("Tambahkan minimal 1 barang yang masuk.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessInfo(null);

    try {
      const res = await fetch("/api/inventory/restock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNumber: invoiceNumber.trim() || undefined,
          supplierId: supplierId ? Number(supplierId) : null,
          purchaseDate,
          paymentStatus,
          paidAmount: paymentStatus === "PARTIAL" ? paidAmount : undefined,
          paymentMethod,
          dueDate: paymentStatus === "PAID" ? null : dueDate,
          notes: notes.trim() || null,
          items: lines.map((l) => ({
            productId: l.product.id,
            productUnitId: l.unitId,
            qtyUnit: l.qtyUnit,
            unitCost: l.unitCost,
            expiredDate:
              l.product.trackExpiry && l.expiredDate ? l.expiredDate : null,
            newSellPrice: l.newSellPrice ? Number(l.newSellPrice) : null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan barang masuk.");
        return;
      }

      setSuccessInfo({
        invoice: data.purchase.invoiceNumber,
        fefoReminders: data.fefoReminders ?? [],
        priceUpdates: data.priceUpdates ?? [],
      });
      setLines([]);
      setInvoiceNumber("");
      setNotes("");
      setPaidAmount(0);
      await loadAll();
      onMutated();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" /> Memuat form barang masuk...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Notifikasi Sukses + Pengingat FEFO Rak Lama */}
      {successInfo && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-emerald-900 text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            Barang masuk ({successInfo.invoice}) berhasil disimpan & stok bertambah!
          </div>
          {successInfo.priceUpdates.length > 0 && (
            <div className="text-xs text-emerald-800 bg-white/70 rounded-xl p-2.5 border border-emerald-200">
              <strong>Harga jual diperbarui otomatis:</strong>{" "}
              {successInfo.priceUpdates
                .map(
                  (u) =>
                    `${u.productName} (${u.unitName}: ${formatRupiah(u.oldSellPrice)} → ${formatRupiah(u.newSellPrice)})`
                )
                .join(", ")}
            </div>
          )}
          {successInfo.fefoReminders.length > 0 && (
            <div className="text-xs text-amber-900 bg-amber-50 rounded-xl p-3 border border-amber-200 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Pengingat Penataan Rak FEFO:</strong> Taruh stok baru ini di{" "}
                <strong>bagian belakang rak</strong> karena masih ada stok lama:
                <ul className="list-disc pl-4 mt-1">
                  {successInfo.fefoReminders.map((r, i) => (
                    <li key={i}>
                      <strong>{r.productName}</strong> — stok lama masih ada (Exp:{" "}
                      {formatDateIndo(r.oldExpiredDate)})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Form Input Barang Masuk */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <PackagePlus className="w-5 h-5 text-emerald-600" />
              Input Barang Masuk (Restok Supplier)
            </h2>
            <p className="text-xs text-slate-500">
              Scan barcode dus/karung atau pilih barang. Sistem otomatis mendeteksi jika harga kulakan naik!
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Bar Scan / Tambah Barang */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <form onSubmit={handleScanAdd} className="flex gap-2">
            <div className="relative flex-1">
              <ScanBarcode className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan barcode dus/pcs lalu Enter..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-emerald-400 bg-white text-sm focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              Tambah
            </button>
          </form>

          <div className="flex gap-2">
            <select
              value={selectedProdId}
              onChange={(e) => setSelectedProdId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            >
              <option value="">-- Atau pilih produk manual --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedProdId}
              onClick={() => {
                const prod = products.find(
                  (p) => String(p.id) === selectedProdId
                );
                if (prod) addProductLine(prod);
                setSelectedProdId("");
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-40"
            >
              + Tambah
            </button>
          </div>
        </div>

        {/* Daftar Baris Barang Masuk */}
        {lines.length > 0 && (
          <div className="space-y-3">
            {lines.map((line, idx) => {
              const unit =
                line.product.units.find((u) => u.id === line.unitId) ??
                line.product.units[0];
              const prevCost = unit?.estimatedCost;
              const costIncreased =
                prevCost !== undefined &&
                prevCost > 0 &&
                line.unitCost > prevCost;
              const costExceedsOrNearSell =
                unit && line.unitCost >= unit.sellPrice * 0.98;

              return (
                <div
                  key={line.key}
                  className={`p-4 rounded-xl border space-y-3 ${
                    costExceedsOrNearSell
                      ? "border-rose-300 bg-rose-50/40"
                      : costIncreased
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">
                        {line.product.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        Harga jual saat ini ({unit?.unitName}):{" "}
                        <strong className="text-emerald-700">
                          {formatRupiah(unit?.sellPrice ?? 0)}
                        </strong>
                        {prevCost !== undefined && (
                          <span className="ml-2">
                            • Modal sebelumnya: ~{formatRupiah(prevCost)}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setLines(lines.filter((l) => l.key !== line.key))
                      }
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Satuan Masuk
                      </label>
                      <select
                        value={line.unitId}
                        onChange={(e) => {
                          const nextUid = Number(e.target.value);
                          const nextU = line.product.units.find(
                            (u) => u.id === nextUid
                          );
                          const next = [...lines];
                          next[idx] = {
                            ...line,
                            unitId: nextUid,
                            unitCost:
                              nextU?.estimatedCost ??
                              Math.round((nextU?.sellPrice ?? 0) * 0.9),
                          };
                          setLines(next);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        {line.product.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.unitName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Jumlah
                      </label>
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        value={line.qtyUnit}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = {
                            ...line,
                            qtyUnit: Math.max(0, Number(e.target.value) || 0),
                          };
                          setLines(next);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Harga Beli / {unit?.unitName} (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={line.unitCost}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = {
                            ...line,
                            unitCost: Math.max(0, Number(e.target.value) || 0),
                          };
                          setLines(next);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Expired Date {line.product.trackExpiry ? "*" : "(Opsional)"}
                      </label>
                      <input
                        type="date"
                        disabled={!line.product.trackExpiry}
                        value={line.expiredDate}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, expiredDate: e.target.value };
                          setLines(next);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm disabled:bg-slate-100"
                      />
                    </div>

                    <div className="flex flex-col justify-end text-right">
                      <span className="text-[11px] text-slate-500">Subtotal</span>
                      <span className="text-base font-extrabold text-slate-900 tabular-nums">
                        {formatRupiah(Math.round(line.qtyUnit * line.unitCost))}
                      </span>
                    </div>
                  </div>

                  {/* ALERT KENAIKAN HARGA MODAL & UPDATE HARGA JUAL LANGSUNG */}
                  {(costExceedsOrNearSell || costIncreased) && (
                    <div
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        costExceedsOrNearSell
                          ? "bg-rose-100/80 border-rose-300 text-rose-900"
                          : "bg-amber-100/80 border-amber-300 text-amber-900"
                      }`}
                    >
                      <div className="flex items-start gap-2 text-xs">
                        {costExceedsOrNearSell ? (
                          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                        ) : (
                          <TrendingUp className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        )}
                        <div>
                          {costExceedsOrNearSell ? (
                            <strong>
                              PERINGATAN MARGIN! Modal baru (
                              {formatRupiah(line.unitCost)}) sudah mendekati / melewati
                              harga jual ({formatRupiah(unit?.sellPrice ?? 0)})!
                            </strong>
                          ) : (
                            <strong>
                              Harga modal naik dari ~{formatRupiah(prevCost ?? 0)} →{" "}
                              {formatRupiah(line.unitCost)} (+
                              {formatRupiah(line.unitCost - (prevCost ?? 0))})
                            </strong>
                          )}
                          <div className="mt-0.5">
                            Kamu bisa langsung memperbarui harga jual {unit?.unitName}{" "}
                            di kolom sebelah kanan.
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-semibold">Harga Jual Baru:</span>
                        <input
                          type="number"
                          min={0}
                          placeholder={String(unit?.sellPrice ?? "")}
                          value={line.newSellPrice}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...line, newSellPrice: e.target.value };
                            setLines(next);
                          }}
                          className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-400 bg-white text-sm font-bold text-slate-900"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Info Faktur & Pembayaran ke Supplier */}
        <form
          onSubmit={handleSubmitRestock}
          className="border-t border-slate-200 pt-4 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Supplier
              </label>
              <select
                value={supplierId}
                onChange={(e) => handleSupplierChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
              >
                <option value="">-- Beli Umum / Pasar --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (Tempo {s.defaultTempoDays} hr)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                No. Faktur (Opsional)
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Otomatis jika kosong"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Tanggal Masuk
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Status Bayar ke Supplier
              </label>
              <select
                value={paymentStatus}
                onChange={(e) =>
                  setPaymentStatus(
                    e.target.value as "PAID" | "PARTIAL" | "UNPAID"
                  )
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
              >
                <option value="PAID">Lunas Sekarang</option>
                <option value="PARTIAL">Bayar DP Sebagian (Sisa Hutang)</option>
                <option value="UNPAID">Tempo Penuh (Ngutang Supplier)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {paymentStatus !== "UNPAID" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Metode Bayar
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as "CASH" | "TRANSFER" | "QRIS"
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="CASH">Tunai</option>
                  <option value="TRANSFER">Transfer Bank</option>
                  <option value="QRIS">QRIS</option>
                </select>
              </div>
            )}

            {paymentStatus === "PARTIAL" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nominal DP Dibayar (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  max={totalInvoice}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
            )}

            {paymentStatus !== "PAID" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tanggal Jatuh Tempo
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-amber-400 bg-amber-50/40 text-sm font-semibold"
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Catatan Faktur
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: diantar sales Pak Hendra"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="text-sm">
              Total Faktur Masuk:{" "}
              <span className="text-xl font-extrabold text-slate-900 tabular-nums ml-1">
                {formatRupiah(totalInvoice)}
              </span>
            </div>

            <button
              type="submit"
              disabled={saving || lines.length === 0}
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 shadow-xs transition"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Barang Masuk & Tambah Stok
            </button>
          </div>
        </form>
      </div>

      {/* Riwayat Faktur Masuk Terbaru */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
          Riwayat Barang Masuk Terbaru
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">No. Faktur & Tgl</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">Rincian Barang</th>
                <th className="px-4 py-2.5 text-right">Total & Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6 text-center text-slate-500">
                    Belum ada riwayat faktur masuk.
                  </td>
                </tr>
              ) : (
                history.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <div className="font-mono font-bold text-xs text-slate-900">
                        {p.invoiceNumber}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatDateIndo(p.purchaseDate)}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-slate-700">
                      {p.supplier?.name ?? "Umum / Pasar"}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-slate-600">
                      {p.items.length === 0 ? (
                        <span className="italic text-slate-400">
                          Faktur demo awal
                        </span>
                      ) : (
                        p.items.map((it) => (
                          <div key={it.id}>
                            • {it.product.name} ({it.qtyUnitX1000 / 1000}{" "}
                            {it.productUnit.unitName} @{" "}
                            {formatRupiah(it.unitCost)})
                            {it.expiredDate && (
                              <span className="text-amber-700 ml-1">
                                [Exp: {formatDateIndo(it.expiredDate)}]
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      <div className="font-bold text-slate-900 tabular-nums">
                        {formatRupiah(p.totalAmount)}
                      </div>
                      <span
                        className={`inline-block mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          p.paymentStatus === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {p.paymentStatus === "PAID"
                          ? "Lunas"
                          : `Hutang ${formatRupiah(p.totalAmount - p.paidAmount)}`}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
