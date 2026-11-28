"use client";

import { useState } from "react";
import { Printer, X, Tag } from "lucide-react";
import { BarcodeSvg } from "@/components/shared/BarcodeSvg";
import { formatRupiah } from "@/core/format";

export interface BarcodeLabelTarget {
  productName: string;
  unitName: string;
  barcode: string;
  sellPrice: number;
  sku?: string;
  defaultCopies?: number;
}

export function BarcodeLabelModal({
  target,
  onClose,
}: {
  target: BarcodeLabelTarget;
  onClose: () => void;
}) {
  const [copies, setCopies] = useState(target.defaultCopies ?? 8);
  const [showPrice, setShowPrice] = useState(true);

  const labelArray = Array.from({ length: Math.min(60, Math.max(1, copies)) });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header (no-print) */}
        <div className="no-print px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Cetak Stiker Label Barcode
              </h3>
              <p className="text-xs text-slate-500">
                Code-128 standar — bisa langsung di-scan pakai barcode scanner USB/Bluetooth
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Kontrol Jumlah Stiker */}
        <div className="no-print px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <span>Jumlah Label:</span>
              <input
                type="number"
                min={1}
                max={60}
                value={copies}
                onChange={(e) =>
                  setCopies(Math.min(60, Math.max(1, Number(e.target.value) || 1)))
                }
                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-bold text-center"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Tampilkan harga di stiker</span>
            </label>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-xs transition"
          >
            <Printer className="w-4 h-4" />
            Cetak Sekarang
          </button>
        </div>

        {/* Pratinjau & Area Cetak */}
        <div className="p-5 overflow-y-auto flex-1 bg-slate-100/70">
          <div className="print-area grid grid-cols-2 sm:grid-cols-3 gap-3">
            {labelArray.map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-dashed border-slate-300 rounded-lg p-3 flex flex-col items-center text-center break-inside-avoid"
              >
                <div className="text-xs font-bold text-slate-900 leading-tight line-clamp-2 min-h-[2rem]">
                  {target.productName}
                </div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                  {target.unitName}
                </div>
                <div className="w-full my-2 px-1">
                  <BarcodeSvg value={target.barcode} height={42} />
                </div>
                <div className="text-[11px] font-mono tracking-wider text-slate-700">
                  {target.barcode}
                </div>
                {showPrice && (
                  <div className="mt-1 text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatRupiah(target.sellPrice)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
