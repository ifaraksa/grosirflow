"use client";

import { useState, useEffect, useCallback } from "react";
import { History, Loader2 } from "lucide-react";
import { formatDateTimeIndo, formatWeight } from "@/core/format";

interface MovementRow {
  id: number;
  movementType: string;
  qtyChangeBase: number;
  balanceAfterBase: number;
  notes: string | null;
  createdAt: string;
  product: {
    id: number;
    sku: string;
    name: string;
    baseUnit: string;
  };
  batch: { batchCode: string } | null;
  user: { name: string };
}

interface ProductSimple {
  id: number;
  name: string;
  sku: string;
}

const MOVEMENT_LABELS: Record<string, { label: string; color: string }> = {
  INITIAL: { label: "Stok Awal", color: "bg-slate-100 text-slate-700" },
  PURCHASE: { label: "Barang Masuk", color: "bg-emerald-100 text-emerald-800" },
  SALE: { label: "Penjualan", color: "bg-sky-100 text-sky-800" },
  VOID_SALE: { label: "Batal Nota", color: "bg-purple-100 text-purple-800" },
  SHRINKAGE: { label: "Susut / Rusak", color: "bg-amber-100 text-amber-800" },
  EXPIRED_DISPOSE: { label: "Buang Expired", color: "bg-rose-100 text-rose-800" },
  RETURN_SUPPLIER: { label: "Retur Sales", color: "bg-orange-100 text-orange-800" },
  OPNAME_ADJUST: { label: "Stok Opname", color: "bg-indigo-100 text-indigo-800" },
  REPACK: { label: "Repack Kemas", color: "bg-teal-100 text-teal-800" },
};

export function KartuStokTab({ refreshKey }: { refreshKey: number }) {
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [products, setProducts] = useState<ProductSimple[]>([]);
  const [productId, setProductId] = useState("ALL");
  const [movementType, setMovementType] = useState("ALL");
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, pRes] = await Promise.all([
        fetch(
          `/api/inventory/movements?productId=${productId}&movementType=${movementType}`
        ),
        fetch("/api/products"),
      ]);
      const [mData, pData] = await Promise.all([mRes.json(), pRes.json()]);
      setMovements(mData.movements ?? []);
      setProducts(pData.products ?? []);
    } finally {
      setLoading(false);
    }
  }, [productId, movementType]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshKey]);

  const formatQty = (qty: number, baseUnit: string) => {
    if (baseUnit === "gram") {
      const sign = qty > 0 ? "+" : qty < 0 ? "-" : "";
      return `${sign}${formatWeight(Math.abs(qty))}`;
    }
    return `${qty > 0 ? "+" : ""}${qty} ${baseUnit}`;
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-emerald-600" />
          <div>
            <h2 className="font-bold text-slate-900 text-sm">
              Kartu Stok Permanen (Stock Ledger)
            </h2>
            <p className="text-xs text-slate-500">
              Setiap stok masuk, keluar, susut, opname, dan retur tercatat lengkap.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          >
            <option value="ALL">Semua Produk</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={movementType}
            onChange={(e) => setMovementType(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          >
            <option value="ALL">Semua Jenis Mutasi</option>
            {Object.entries(MOVEMENT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-8 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Memuat kartu stok...
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Waktu</th>
                <th className="px-4 py-2.5">Produk & Batch</th>
                <th className="px-4 py-2.5">Jenis</th>
                <th className="px-4 py-2.5 text-right">Mutasi</th>
                <th className="px-4 py-2.5 text-right">Saldo Akhir</th>
                <th className="px-4 py-2.5">Catatan & Pelaku</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.map((m) => {
                const badge = MOVEMENT_LABELS[m.movementType] ?? {
                  label: m.movementType,
                  color: "bg-slate-100 text-slate-700",
                };
                return (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTimeIndo(m.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 text-xs">
                        {m.product.name}
                      </div>
                      {m.batch && (
                        <div className="font-mono text-[11px] text-slate-400">
                          {m.batch.batchCode}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${badge.color}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap text-xs ${
                        m.qtyChangeBase > 0
                          ? "text-emerald-700"
                          : m.qtyChangeBase < 0
                            ? "text-rose-700"
                            : "text-slate-500"
                      }`}
                    >
                      {formatQty(m.qtyChangeBase, m.product.baseUnit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap">
                      {m.product.baseUnit === "gram"
                        ? formatWeight(m.balanceAfterBase)
                        : `${m.balanceAfterBase} ${m.product.baseUnit}`}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{m.notes || "-"}</div>
                      <div className="text-[11px] text-slate-400">
                        Oleh: {m.user.name}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
