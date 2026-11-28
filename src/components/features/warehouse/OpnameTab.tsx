"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  ClipboardCheck,
  ScanBarcode,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { formatDateTimeIndo } from "@/core/format";

interface CategoryOption {
  id: number;
  name: string;
  rackLocation: string | null;
}

interface OpnameProductRow {
  id: number;
  sku: string;
  name: string;
  categoryName: string;
  rackLocation: string;
  productType: "PACKAGED" | "WEIGHT";
  baseUnit: string;
  systemQtyBase: number;
  units: Array<{
    id: number;
    unitName: string;
    conversionToBase: number;
    barcode: string | null;
  }>;
}

interface OpnameHistoryRecord {
  id: number;
  opnameCode: string;
  createdAt: string;
  notes: string | null;
  category: { name: string } | null;
  user: { name: string };
  items: Array<{
    id: number;
    diffQtyBase: number;
    product: { name: string; baseUnit: string };
  }>;
}

export function OpnameTab({ onMutated }: { onMutated: () => void }) {
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [selectedCat, setSelectedCat] = useState("ALL");
  const [products, setProducts] = useState<OpnameProductRow[]>([]);
  const [history, setHistory] = useState<OpnameHistoryRecord[]>([]);
  const [physicalMap, setPhysicalMap] = useState<Record<number, string>>({});
  const [scanCode, setScanCode] = useState("");
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const loadOpname = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, opRes] = await Promise.all([
        fetch("/api/categories"),
        fetch(`/api/inventory/opname?categoryId=${selectedCat}`),
      ]);
      const [catData, opData] = await Promise.all([catRes.json(), opRes.json()]);
      setCategories(catData.categories ?? []);
      const prodList: OpnameProductRow[] = opData.products ?? [];
      setProducts(prodList);
      setHistory(opData.history ?? []);

      // Default nilai fisik = nilai sistem (dalam kg utk timbangan, atau pcs utk kemasan)
      const nextMap: Record<number, string> = {};
      for (const p of prodList) {
        nextMap[p.id] =
          p.baseUnit === "gram"
            ? String(Number((p.systemQtyBase / 1000).toFixed(2)))
            : String(p.systemQtyBase);
      }
      setPhysicalMap(nextMap);
    } finally {
      setLoading(false);
    }
  }, [selectedCat]);

  useEffect(() => {
    void loadOpname();
  }, [loadOpname]);

  const handleScanJump = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanCode.trim();
    if (!q) return;
    const hit = products.find(
      (p) =>
        p.sku.toLowerCase() === q.toLowerCase() ||
        p.units.some((u) => u.barcode === q)
    );
    if (hit) {
      setHighlightedId(hit.id);
      setScanCode("");
      const input = inputRefs.current[hit.id];
      input?.focus();
      input?.select();
    } else {
      alert(`Kode "${q}" tidak ada di rak/kategori yang sedang dipilih.`);
    }
  };

  const handleSubmitOpname = async () => {
    const itemsPayload = products.map((p) => {
      const rawNum = Number(physicalMap[p.id] ?? 0);
      const physicalQtyBase =
        p.baseUnit === "gram"
          ? Math.max(0, Math.round(rawNum * 1000))
          : Math.max(0, Math.round(rawNum));
      return {
        productId: p.id,
        physicalQtyBase,
      };
    });

    const diffCount = itemsPayload.filter((it) => {
      const p = products.find((x) => x.id === it.productId);
      return p && p.systemQtyBase !== it.physicalQtyBase;
    }).length;

    if (
      !window.confirm(
        `Simpan hasil Stok Opname untuk ${itemsPayload.length} produk (${diffCount} produk mengalami penyesuaian stok)?`
      )
    ) {
      return;
    }

    setSaving(true);
    setToast(null);
    try {
      const res = await fetch("/api/inventory/opname", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: selectedCat === "ALL" ? null : Number(selectedCat),
          notes: notes.trim() || null,
          items: itemsPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal menyimpan stok opname.");
        return;
      }
      setToast(
        `Stok Opname ${data.record.opnameCode} selesai! ${data.adjustedCount} barang disesuaikan otomatis ke Kartu Stok.`
      );
      setNotes("");
      await loadOpname();
      onMutated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-emerald-600" />
              Stok Opname Parsial (Per Kategori / Rak)
            </h2>
            <p className="text-xs text-slate-500">
              Cukup cek 1 rak per hari (15 menit) agar stok selalu akurat tanpa perlu tutup toko!
            </p>
          </div>

          <select
            value={selectedCat}
            onChange={(e) => setSelectedCat(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
          >
            <option value="ALL">Semua Kategori / Rak</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.rackLocation ? `(${c.rackLocation})` : ""}
              </option>
            ))}
          </select>
        </div>

        {/* Scanner Jump Bar */}
        <form onSubmit={handleScanJump} className="flex gap-2">
          <div className="relative flex-1">
            <ScanBarcode className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={scanCode}
              onChange={(e) => setScanCode(e.target.value)}
              placeholder="Scan barcode barang di rak untuk langsung loncat ke baris hitungnya..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-emerald-400 text-sm focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            Cari Baris
          </button>
        </form>

        {loading ? (
          <div className="p-8 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" /> Memuat daftar rak...
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Produk & Rak</th>
                  <th className="px-4 py-2.5 text-right">Stok Sistem</th>
                  <th className="px-4 py-2.5 text-right">Hasil Hitung Fisik</th>
                  <th className="px-4 py-2.5 text-right">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => {
                  const isWeight = p.baseUnit === "gram";
                  const sysDisplay = isWeight
                    ? Number((p.systemQtyBase / 1000).toFixed(2))
                    : p.systemQtyBase;
                  const physDisplay = Number(physicalMap[p.id] ?? sysDisplay);
                  const physBase = isWeight
                    ? Math.round(physDisplay * 1000)
                    : Math.round(physDisplay);
                  const diffBase = physBase - p.systemQtyBase;
                  const diffDisplay = isWeight
                    ? `${Number((diffBase / 1000).toFixed(2))} kg`
                    : `${diffBase} ${p.baseUnit}`;

                  return (
                    <tr
                      key={p.id}
                      className={
                        highlightedId === p.id
                          ? "bg-emerald-50"
                          : diffBase !== 0
                            ? "bg-amber-50/40"
                            : ""
                      }
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {p.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {p.sku} • {p.rackLocation}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {sysDisplay} {isWeight ? "kg" : p.baseUnit}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            ref={(el) => {
                              inputRefs.current[p.id] = el;
                            }}
                            type="number"
                            min={0}
                            step={isWeight ? "0.1" : "1"}
                            value={physicalMap[p.id] ?? ""}
                            onChange={(e) =>
                              setPhysicalMap((prev) => ({
                                ...prev,
                                [p.id]: e.target.value,
                              }))
                            }
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-right font-bold text-slate-900 bg-white"
                          />
                          <span className="text-xs text-slate-500 w-7 text-left">
                            {isWeight ? "kg" : p.baseUnit}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        {diffBase === 0 ? (
                          <span className="text-emerald-600 text-xs">Pas ✓</span>
                        ) : (
                          <span
                            className={
                              diffBase > 0 ? "text-indigo-700" : "text-rose-700"
                            }
                          >
                            {diffBase > 0 ? `+${diffDisplay}` : diffDisplay}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan opname (misal: cek rutin rak mie pagi hari)..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
          <button
            type="button"
            disabled={saving || products.length === 0}
            onClick={() => void handleSubmitOpname()}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Simpan & Sesuaikan Stok
          </button>
        </div>
      </div>

      {/* Riwayat Opname */}
      {history.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
            Riwayat Stok Opname Terakhir
          </div>
          <div className="divide-y divide-slate-100">
            {history.map((h) => {
              const adjusted = h.items.filter((i) => i.diffQtyBase !== 0);
              return (
                <div
                  key={h.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900">
                      {h.opnameCode}
                    </span>
                    <span className="ml-2 text-slate-500">
                      {formatDateTimeIndo(h.createdAt)} • Oleh {h.user.name}
                    </span>
                    <div className="text-slate-600 mt-0.5">
                      Kategori: <strong>{h.category?.name ?? "Semua"}</strong> •{" "}
                      {h.items.length} barang dicek, {adjusted.length} disesuaikan
                      {h.notes ? ` • "${h.notes}"` : ""}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
