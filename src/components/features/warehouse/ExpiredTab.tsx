"use client";

import { useState, useEffect, useCallback } from "react";
import {
  CalendarClock,
  Tag,
  Trash2,
  RotateCcw,
  SlidersHorizontal,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { formatDateIndo, formatRupiah } from "@/core/format";

interface BatchItem {
  id: number;
  batchCode: string;
  productName: string;
  sku: string;
  baseUnit: string;
  rackLocation: string;
  supplierName: string;
  remainingQtyBase: number;
  qtyLabel: string;
  valueAtRisk: number;
  expiredDate: string | null;
  expiryLevel: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE" | "NONE";
  daysLeft: number | null;
  status: string;
}

interface BatchSummary {
  counts: {
    EXPIRED: number;
    CRITICAL: number;
    WARNING: number;
    SAFE: number;
    NONE: number;
  };
  expiredValue: number;
  criticalValue: number;
  warningValue: number;
  warnDays: number;
  criticalDays: number;
}

export function ExpiredTab({ onMutated }: { onMutated: () => void }) {
  const [filter, setFilter] = useState("RISK");
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [summary, setSummary] = useState<BatchSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Dialog aksi retur / koreksi
  const [activeDialog, setActiveDialog] = useState<{
    batch: BatchItem;
    mode: "RETURN_SUPPLIER" | "ADJUST_QTY";
  } | null>(null);
  const [dialogQty, setDialogQty] = useState<number>(0);
  const [dialogResolution, setDialogResolution] = useState<
    "EXCHANGE_GOODS" | "CUT_DEBT" | "REFUND_CASH"
  >("EXCHANGE_GOODS");
  const [dialogNotes, setDialogNotes] = useState("");

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/inventory/batches?level=${filter}`);
      const data = await res.json();
      setBatches(data.batches ?? []);
      setSummary(data.summary ?? null);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const runAction = async (
    batchId: number,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyId(batchId);
    setMsg(null);
    try {
      const res = await fetch(`/api/inventory/batches/${batchId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal memproses aksi batch.");
        return;
      }
      setMsg(successMsg);
      setActiveDialog(null);
      await loadBatches();
      onMutated();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}

      {/* Ringkasan Nilai Berisiko */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4">
            <div className="text-xs font-bold uppercase text-rose-800">
              Sudah Expired ({summary.counts.EXPIRED} Batch)
            </div>
            <div className="mt-1 text-xl font-extrabold text-rose-900 tabular-nums">
              {formatRupiah(summary.expiredValue)}
            </div>
            <div className="text-[11px] text-rose-700 mt-0.5">
              Segera tarik dari rak — retur ke sales atau buang
            </div>
          </div>

          <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4">
            <div className="text-xs font-bold uppercase text-orange-800">
              Kritis ≤ {summary.criticalDays} Hari ({summary.counts.CRITICAL} Batch)
            </div>
            <div className="mt-1 text-xl font-extrabold text-orange-900 tabular-nums">
              {formatRupiah(summary.criticalValue)}
            </div>
            <div className="text-[11px] text-orange-700 mt-0.5">
              Prioritas Obral / Bundling / Tukar Guling Sales
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
            <div className="text-xs font-bold uppercase text-amber-800">
              Waspada ≤ {summary.warnDays} Hari ({summary.counts.WARNING} Batch)
            </div>
            <div className="mt-1 text-xl font-extrabold text-amber-900 tabular-nums">
              {formatRupiah(summary.warningValue)}
            </div>
            <div className="text-[11px] text-amber-700 mt-0.5">
              Pastikan berada di rak paling depan (FEFO)
            </div>
          </div>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "RISK", label: "Perlu Perhatian (Merah & Kuning)" },
          { key: "EXPIRED", label: "Sudah Expired" },
          { key: "CRITICAL", label: "Kritis" },
          { key: "WARNING", label: "Waspada" },
          { key: "SAFE", label: "Aman" },
          { key: "ALL", label: "Semua Batch Aktif" },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              filter === f.key
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Tabel Batch */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" /> Memuat batch FEFO...
          </div>
        ) : batches.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            Tidak ada batch pada kategori filter ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {batches.map((b) => {
              const isDanger =
                b.expiryLevel === "EXPIRED" || b.expiryLevel === "CRITICAL";
              return (
                <div
                  key={b.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {b.productName}
                      </span>
                      {b.status === "PROMO" && (
                        <span className="text-[11px] font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full">
                          SEDANG OBRAL
                        </span>
                      )}
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          isDanger
                            ? "bg-rose-100 text-rose-800"
                            : b.expiryLevel === "WARNING"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        <CalendarClock className="w-3 h-3 inline mr-1" />
                        {b.expiredDate
                          ? b.daysLeft !== null && b.daysLeft < 0
                            ? `Expired ${Math.abs(b.daysLeft)} hr lalu (${formatDateIndo(b.expiredDate)})`
                            : `${b.daysLeft} hr lagi (${formatDateIndo(b.expiredDate)})`
                          : "Tanpa Expired"}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span className="font-mono">{b.batchCode}</span>
                      <span>Rak: {b.rackLocation}</span>
                      <span>Supplier: {b.supplierName}</span>
                      <span>
                        Sisa: <strong className="text-slate-800">{b.qtyLabel}</strong>
                      </span>
                      <span>
                        Nilai Modal:{" "}
                        <strong className="text-slate-800 tabular-nums">
                          {formatRupiah(b.valueAtRisk)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Aksi Cepat Batch */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() =>
                        void runAction(
                          b.id,
                          {
                            action:
                              b.status === "PROMO" ? "RESTORE_ACTIVE" : "PROMO",
                          },
                          b.status === "PROMO"
                            ? "Status obral dilepas."
                            : `Batch ${b.batchCode} ditandai OBRAL / Prioritas Jual!`
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      {b.status === "PROMO" ? "Batal Obral" : "Tandai Obral"}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => {
                        setActiveDialog({ batch: b, mode: "RETURN_SUPPLIER" });
                        setDialogQty(b.remainingQtyBase);
                        setDialogResolution("EXCHANGE_GOODS");
                        setDialogNotes("");
                      }}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retur Sales
                    </button>

                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => {
                        setActiveDialog({ batch: b, mode: "ADJUST_QTY" });
                        setDialogQty(b.remainingQtyBase);
                        setDialogNotes("");
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Koreksi Fisik
                    </button>

                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Buang seluruh sisa batch ${b.batchCode} (${b.qtyLabel}) dan catat nilai modal ${formatRupiah(b.valueAtRisk)} sebagai Biaya Susut/Expired?`
                          )
                        ) {
                          void runAction(
                            b.id,
                            {
                              action: "DISPOSE",
                              qtyBase: b.remainingQtyBase,
                              recordAsExpense: true,
                              notes: "Buang barang rusak/expired",
                            },
                            `Batch ${b.batchCode} berhasil dibuang & tercatat di Kartu Stok.`
                          );
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Buang
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dialog Retur Supplier / Koreksi Fisik Batch */}
      {activeDialog && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-base text-slate-900">
              {activeDialog.mode === "RETURN_SUPPLIER"
                ? "Retur Batch ke Sales / Supplier"
                : "Koreksi Jumlah Fisik Batch FEFO"}
            </h3>
            <p className="text-xs text-slate-500">
              <strong>{activeDialog.batch.productName}</strong> ({activeDialog.batch.batchCode}) — Sisa di sistem:{" "}
              <strong>{activeDialog.batch.remainingQtyBase} {activeDialog.batch.baseUnit}</strong>
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {activeDialog.mode === "RETURN_SUPPLIER"
                  ? `Jumlah diretur (${activeDialog.batch.baseUnit})`
                  : `Jumlah fisik sebenarnya di rak (${activeDialog.batch.baseUnit})`}
              </label>
              <input
                type="number"
                min={0}
                max={
                  activeDialog.mode === "RETURN_SUPPLIER"
                    ? activeDialog.batch.remainingQtyBase
                    : undefined
                }
                value={dialogQty}
                onChange={(e) => setDialogQty(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>

            {activeDialog.mode === "RETURN_SUPPLIER" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Penyelesaian dari Supplier
                </label>
                <select
                  value={dialogResolution}
                  onChange={(e) =>
                    setDialogResolution(
                      e.target.value as
                        | "EXCHANGE_GOODS"
                        | "CUT_DEBT"
                        | "REFUND_CASH"
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="EXCHANGE_GOODS">Tukar Guling Barang Baru</option>
                  <option value="CUT_DEBT">Potong Tagihan Hutang Supplier</option>
                  <option value="REFUND_CASH">Dikembalikan Uang Tunai</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Catatan
              </label>
              <input
                type="text"
                value={dialogNotes}
                onChange={(e) => setDialogNotes(e.target.value)}
                placeholder="Misal: diambil sales hari Kamis..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyId === activeDialog.batch.id}
                onClick={() =>
                  void runAction(
                    activeDialog.batch.id,
                    activeDialog.mode === "RETURN_SUPPLIER"
                      ? {
                          action: "RETURN_SUPPLIER",
                          qtyBase: dialogQty,
                          resolution: dialogResolution,
                          notes: dialogNotes,
                        }
                      : {
                          action: "ADJUST_QTY",
                          qtyBase: dialogQty,
                          notes: dialogNotes,
                        },
                    activeDialog.mode === "RETURN_SUPPLIER"
                      ? "Retur ke supplier berhasil dicatat!"
                      : "Stok fisik batch berhasil dikoreksi!"
                  )
                }
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
