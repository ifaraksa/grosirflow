"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Scale,
  Scissors,
  Printer,
  CheckCircle2,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { formatRupiah } from "@/core/format";
import {
  BarcodeLabelModal,
  type BarcodeLabelTarget,
} from "@/components/shared/BarcodeLabelModal";

interface ProductForTools {
  id: number;
  sku: string;
  name: string;
  productType: "PACKAGED" | "WEIGHT";
  baseUnit: string;
  totalBase: number;
  stockLabel: string;
  units: Array<{
    id: number;
    unitName: string;
    conversionToBase: number;
    barcode: string | null;
    sellPrice: number;
    isRepackUnit: boolean;
  }>;
}

export function SusutRepackTab({ onMutated }: { onMutated: () => void }) {
  const [products, setProducts] = useState<ProductForTools[]>([]);
  const [loading, setLoading] = useState(true);

  // State Panel Susut
  const [shrinkProdId, setShrinkProdId] = useState("");
  const [shrinkQty, setShrinkQty] = useState<number>(500);
  const [shrinkNotes, setShrinkNotes] = useState("");
  const [shrinkExpense, setShrinkExpense] = useState(true);
  const [shrinkBusy, setShrinkBusy] = useState(false);
  const [shrinkResult, setShrinkResult] = useState<string | null>(null);

  // State Panel Repack
  const [repackProdId, setRepackProdId] = useState("");
  const [repackUnitId, setRepackUnitId] = useState("");
  const [createNewUnit, setCreateNewUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState("Bungkus 1kg");
  const [newUnitGrams, setNewUnitGrams] = useState<number>(1000);
  const [newUnitPrice, setNewUnitPrice] = useState<number>(15500);
  const [packCount, setPackCount] = useState<number>(10);
  const [spillageGrams, setSpillageGrams] = useState<number>(0);
  const [repackBusy, setRepackBusy] = useState(false);
  const [repackResult, setRepackResult] = useState<{
    message: string;
    labelTarget: BarcodeLabelTarget;
  } | null>(null);
  const [printTarget, setPrintTarget] = useState<BarcodeLabelTarget | null>(
    null
  );

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/products");
      const data = await res.json();
      const list: ProductForTools[] = data.products ?? [];
      setProducts(list);
      const firstWeight = list.find((p) => p.productType === "WEIGHT");
      if (firstWeight && !shrinkProdId) setShrinkProdId(String(firstWeight.id));
      if (firstWeight && !repackProdId) {
        setRepackProdId(String(firstWeight.id));
        const repUnit = firstWeight.units.find((u) => u.isRepackUnit);
        if (repUnit) setRepackUnitId(String(repUnit.id));
      }
    } finally {
      setLoading(false);
    }
  }, [shrinkProdId, repackProdId]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const selectedShrinkProd = products.find(
    (p) => String(p.id) === shrinkProdId
  );
  const weightProducts = products.filter((p) => p.productType === "WEIGHT");
  const selectedRepackProd = weightProducts.find(
    (p) => String(p.id) === repackProdId
  );

  const handleShrinkage = async (mode: "CUSTOM" | "EMPTY_REMAINDER") => {
    if (!selectedShrinkProd) return;
    setShrinkBusy(true);
    setShrinkResult(null);
    try {
      const res = await fetch("/api/inventory/shrinkage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedShrinkProd.id,
          mode,
          qtyBase: mode === "CUSTOM" ? shrinkQty : undefined,
          recordAsExpense: shrinkExpense,
          notes: shrinkNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal mencatat susut.");
        return;
      }
      setShrinkResult(
        `Berhasil! Susut ${data.productName} sebanyak ${data.deductedBase} ${selectedShrinkProd.baseUnit} (nilai modal ${formatRupiah(data.lossCogs)}) telah dicatat.`
      );
      setShrinkNotes("");
      await loadProducts();
      onMutated();
    } finally {
      setShrinkBusy(false);
    }
  };

  const handleRepack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepackProd) return;
    setRepackBusy(true);
    setRepackResult(null);
    try {
      const res = await fetch("/api/inventory/repack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedRepackProd.id,
          repackUnitId:
            !createNewUnit && repackUnitId ? Number(repackUnitId) : undefined,
          newUnitName: createNewUnit ? newUnitName : undefined,
          newUnitGrams: createNewUnit ? newUnitGrams : undefined,
          newUnitSellPrice: createNewUnit ? newUnitPrice : undefined,
          packCount,
          spillageGrams,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal memproses repack.");
        return;
      }
      const labelTarget: BarcodeLabelTarget = {
        productName: data.productName,
        unitName: data.unit.unitName,
        barcode: data.unit.barcode,
        sellPrice: data.unit.sellPrice,
        sku: data.sku,
        defaultCopies: data.packCount,
      };
      setRepackResult({
        message: `Repack ${data.packCount} x ${data.unit.unitName} berhasil dicatat! Barcode siap cetak: ${data.unit.barcode}${
          data.spillageGrams > 0
            ? ` (susut tumpah ${data.spillageGrams}g tercatat)`
            : ""
        }.`,
        labelTarget,
      });
      setSpillageGrams(0);
      setCreateNewUnit(false);
      await loadProducts();
      onMutated();
    } finally {
      setRepackBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" /> Memuat alat gudang...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* PANEL 1: SUSUT TIMBANGAN / HABISKAN SISA KARUNG */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900">
              Susut Timbangan & Barang Rusak
            </h2>
            <p className="text-xs text-slate-500">
              Untuk beras/terigu yang susut di akhir karung atau barang pecah/sobek.
            </p>
          </div>
        </div>

        {shrinkResult && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{shrinkResult}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Pilih Produk
          </label>
          <select
            value={shrinkProdId}
            onChange={(e) => setShrinkProdId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — Sisa: {p.stockLabel}
              </option>
            ))}
          </select>
        </div>

        {selectedShrinkProd && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div>
              Stok saat ini di sistem:{" "}
              <strong className="text-slate-900 text-sm">
                {selectedShrinkProd.stockLabel}
              </strong>{" "}
              ({selectedShrinkProd.totalBase.toLocaleString("id-ID")}{" "}
              {selectedShrinkProd.baseUnit})
            </div>
            <p className="text-slate-500">
              Jika fisik karung sudah kosong tapi sistem masih menyisakan ratusan gram, cukup klik tombol kuning di bawah.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Jumlah Susut Manual ({selectedShrinkProd?.baseUnit ?? "gram"})
            </label>
            <input
              type="number"
              min={1}
              value={shrinkQty}
              onChange={(e) => setShrinkQty(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Alasan / Catatan
            </label>
            <input
              type="text"
              value={shrinkNotes}
              onChange={(e) => setShrinkNotes(e.target.value)}
              placeholder="Misal: susut karung habis / plastik bocor"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={shrinkExpense}
            onChange={(e) => setShrinkExpense(e.target.checked)}
            className="rounded text-emerald-600"
          />
          <span>Otomatis catat nilai modalnya sebagai Biaya Susut di Laporan Keuangan</span>
        </label>

        <div className="flex flex-wrap gap-2.5 pt-2">
          <button
            type="button"
            disabled={shrinkBusy || !selectedShrinkProd}
            onClick={() => void handleShrinkage("CUSTOM")}
            className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
          >
            Catat Susut ({shrinkQty} {selectedShrinkProd?.baseUnit ?? ""})
          </button>
          <button
            type="button"
            disabled={shrinkBusy || !selectedShrinkProd}
            onClick={() => {
              if (
                window.confirm(
                  `Habiskan/nolkan sisa pecahan karung untuk ${selectedShrinkProd?.name}?`
                )
              ) {
                void handleShrinkage("EMPTY_REMAINDER");
              }
            }}
            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <AlertTriangle className="w-4 h-4" />
            Habiskan Sisa Karung
          </button>
        </div>
      </section>

      {/* PANEL 2: PECAH KARUNG / KEMAS SENDIRI (REPACK + CETAK BARCODE) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <Scissors className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900">
              Pecah Karung / Repack & Cetak Stiker
            </h2>
            <p className="text-xs text-slate-500">
              Kemas sendiri beras/terigu/gula (misal 1kg / 5kg) lalu langsung cetak label barcode-nya!
            </p>
          </div>
        </div>

        {repackResult && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
            <div className="text-xs font-semibold text-emerald-900">
              {repackResult.message}
            </div>
            <button
              type="button"
              onClick={() => setPrintTarget(repackResult.labelTarget)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Printer className="w-4 h-4" />
              Cetak {repackResult.labelTarget.defaultCopies} Stiker Barcode Sekarang
            </button>
          </div>
        )}

        <form onSubmit={handleRepack} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Pilih Produk Timbangan / Curah
            </label>
            <select
              value={repackProdId}
              onChange={(e) => {
                setRepackProdId(e.target.value);
                const p = weightProducts.find(
                  (w) => String(w.id) === e.target.value
                );
                const rep = p?.units.find((u) => u.isRepackUnit);
                setRepackUnitId(rep ? String(rep.id) : "");
              }}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
            >
              {weightProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — Stok: {p.stockLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600">
                Satuan Kemasan Hasil Repack
              </label>
              <button
                type="button"
                onClick={() => setCreateNewUnit((prev) => !prev)}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                {createNewUnit
                  ? "Pilih kemasan yang sudah ada"
                  : "+ Buat ukuran kemasan repack baru"}
              </button>
            </div>

            {!createNewUnit ? (
              <select
                value={repackUnitId}
                onChange={(e) => setRepackUnitId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
              >
                <option value="">-- Pilih Kemasan Repack --</option>
                {selectedRepackProd?.units
                  .filter((u) => u.conversionToBase <= 10000)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.unitName} ({u.conversionToBase} g) —{" "}
                      {formatRupiah(u.sellPrice)}
                    </option>
                  ))}
              </select>
            ) : (
              <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Nama Kemasan
                  </label>
                  <input
                    required
                    type="text"
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Berat (gram)
                  </label>
                  <input
                    required
                    type="number"
                    min={100}
                    value={newUnitGrams}
                    onChange={(e) =>
                      setNewUnitGrams(Number(e.target.value) || 1000)
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    required
                    type="number"
                    min={500}
                    value={newUnitPrice}
                    onChange={(e) =>
                      setNewUnitPrice(Number(e.target.value) || 0)
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Jumlah Bungkus Dikemas
              </label>
              <input
                required
                type="number"
                min={1}
                value={packCount}
                onChange={(e) => setPackCount(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Susut Tumpah saat Kemas (gram)
              </label>
              <input
                type="number"
                min={0}
                value={spillageGrams}
                onChange={(e) => setSpillageGrams(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={repackBusy || !selectedRepackProd}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {repackBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Catat Repack & Siapkan Stiker Barcode
          </button>
        </form>
      </section>

      {printTarget && (
        <BarcodeLabelModal
          target={printTarget}
          onClose={() => setPrintTarget(null)}
        />
      )}
    </div>
  );
}
