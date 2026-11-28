"use client";

import { Printer, X, CheckCircle2 } from "lucide-react";
import { formatDateIndo, formatDateTimeIndo, formatRupiah } from "@/core/format";

export interface ReceiptData {
  store: {
    storeName: string;
    storeAddress: string;
    storePhone: string;
    receiptFooter: string;
  };
  sale: {
    invoiceNo: string;
    createdAt: string;
    subtotal: number;
    discountAmount: number;
    totalAmount: number;
    paidAmount: number;
    remainingDebt: number;
    dueDate: string | null;
    status: string;
    customer?: { name: string } | null;
    user?: { name: string } | null;
    items: Array<{
      id: number;
      unitNameSnapshot: string;
      qtyUnitX1000: number;
      unitPrice: number;
      subtotal: number;
      product: { name: string };
    }>;
    payments: Array<{
      id: number;
      method: string;
      amount: number;
      cashReceived: number | null;
      cashChange: number | null;
    }>;
  };
}

export function ReceiptPrintModal({
  receipt,
  onClose,
}: {
  receipt: ReceiptData;
  onClose: () => void;
}) {
  const { store, sale } = receipt;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden">
        <div className="no-print px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/60">
          <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            Transaksi Berhasil! Struk Siap Cetak
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 bg-slate-100/70 flex justify-center">
          {/* Kertas Struk Thermal 58mm/80mm */}
          <div className="print-area bg-white w-full max-w-[300px] p-4 rounded-xl shadow-xs border border-slate-200 font-mono text-[12px] text-slate-900 leading-snug">
            <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
              <div className="font-bold text-sm uppercase">{store.storeName}</div>
              {store.storeAddress && (
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {store.storeAddress}
                </div>
              )}
              {store.storePhone && (
                <div className="text-[11px] text-slate-600">
                  Telp/WA: {store.storePhone}
                </div>
              )}
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 text-[11px] space-y-0.5">
              <div className="flex justify-between">
                <span>No: {sale.invoiceNo}</span>
              </div>
              <div className="flex justify-between">
                <span>Tgl: {formatDateTimeIndo(sale.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kasir: {sale.user?.name ?? "-"}</span>
              </div>
              {sale.customer && (
                <div className="flex justify-between font-bold">
                  <span>Plg: {sale.customer.name}</span>
                </div>
              )}
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-1.5">
              {sale.items.map((it) => {
                const qtyStr = Number((it.qtyUnitX1000 / 1000).toFixed(3))
                  .toString()
                  .replace(".", ",");
                return (
                  <div key={it.id}>
                    <div className="font-bold">{it.product.name}</div>
                    <div className="flex justify-between text-[11px]">
                      <span>
                        {qtyStr} {it.unitNameSnapshot} x{" "}
                        {formatRupiah(it.unitPrice)}
                      </span>
                      <span className="font-bold">{formatRupiah(it.subtotal)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRupiah(sale.subtotal)}</span>
              </div>
              {sale.discountAmount > 0 && (
                <div className="flex justify-between">
                  <span>Diskon</span>
                  <span>-{formatRupiah(sale.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1">
                <span>TOTAL</span>
                <span>{formatRupiah(sale.totalAmount)}</span>
              </div>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-1 text-[11px]">
              {sale.payments.map((p) => (
                <div key={p.id}>
                  <div className="flex justify-between">
                    <span>Bayar ({p.method})</span>
                    <span>
                      {formatRupiah(
                        p.method === "CASH" && p.cashReceived
                          ? p.cashReceived
                          : p.amount
                      )}
                    </span>
                  </div>
                  {p.method === "CASH" && (p.cashChange ?? 0) > 0 && (
                    <div className="flex justify-between font-bold">
                      <span>Kembalian</span>
                      <span>{formatRupiah(p.cashChange ?? 0)}</span>
                    </div>
                  )}
                </div>
              ))}

              {sale.remainingDebt > 0 && (
                <div className="pt-1 border-t border-dotted border-slate-300 font-bold text-rose-700">
                  <div className="flex justify-between">
                    <span>SISA BON / TEMPO</span>
                    <span>{formatRupiah(sale.remainingDebt)}</span>
                  </div>
                  {sale.dueDate && (
                    <div className="text-[10px]">
                      Jatuh tempo: {formatDateIndo(sale.dueDate)}
                    </div>
                  )}
                </div>
              )}
            </div>

            {store.receiptFooter && (
              <div className="pt-2.5 text-center text-[10px] text-slate-600">
                {store.receiptFooter}
              </div>
            )}
          </div>
        </div>

        <div className="no-print px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
          >
            Tutup (Transaksi Baru)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2"
          >
            <Printer className="w-4 h-4" />
            Cetak Struk
          </button>
        </div>
      </div>
    </div>
  );
}
