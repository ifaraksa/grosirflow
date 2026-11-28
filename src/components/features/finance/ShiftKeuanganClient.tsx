"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Wallet,
  Play,
  Square,
  CheckCircle2,
  Loader2,
  Receipt,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { formatDateTimeIndo, formatRupiah } from "@/core/format";

interface ShiftRow {
  id: number;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedCash?: number | null;
  actualCash: number | null;
  cashDiff?: number | null;
  totalQris?: number;
  totalCredit?: number;
  status: "OPEN" | "CLOSED";
  notes: string | null;
  salesCount: number;
  user: { id: number; name: string; role: string };
}

interface LiveOwnerSummary {
  cashIn: number;
  qrisIn: number;
  cashOut: number;
  newCredit: number;
  totalOmzet: number;
  expectedCashNow: number;
}

interface ExpenseRow {
  id: number;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  expenseDate: string;
  user: { name: string };
}

export function ShiftKeuanganClient({ isOwner }: { isOwner: boolean }) {
  const [openShift, setOpenShift] = useState<ShiftRow | null>(null);
  const [liveSummary, setLiveSummary] = useState<LiveOwnerSummary | null>(null);
  const [shifts, setShifts] = useState<ShiftRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [openingCash, setOpeningCash] = useState<number>(300000);
  const [actualCash, setActualCash] = useState<number>(0);
  const [shiftNotes, setShiftNotes] = useState("");

  // Form pengeluaran kas / laci
  const [expCat, setExpCat] = useState("Plastik & Kemasan");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expMethod, setExpMethod] = useState<"CASH" | "QRIS" | "TRANSFER">("CASH");

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, eRes] = await Promise.all([
        fetch("/api/shifts"),
        fetch("/api/expenses?limit=25"),
      ]);
      const [sData, eData] = await Promise.all([sRes.json(), eRes.json()]);
      setOpenShift(sData.openShift ?? null);
      setLiveSummary(sData.liveOwnerSummary ?? null);
      setShifts(sData.shifts ?? []);
      setExpenses(eData.expenses ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openingCash, notes: shiftNotes || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal buka shift.");
        return;
      }
      setShiftNotes("");
      showToast("Shift kasir berhasil dibuka!");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift) return;
    if (
      !window.confirm(
        `Tutup shift dengan setoran uang kertas fisik laci sebesar ${formatRupiah(actualCash)}?`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/shifts/${openShift.id}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualCash,
          notes: shiftNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal menutup shift.");
        return;
      }
      setActualCash(0);
      setShiftNotes("");
      showToast(
        isOwner
          ? `Shift ditutup! Selisih laci: ${formatRupiah(data.shift.cashDiff ?? 0)}`
          : "Shift berhasil ditutup! Laporan setoran fisik sudah dikirim ke Owner."
      );
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (expAmount <= 0 || !expDesc.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: expCat,
          description: expDesc.trim(),
          amount: expAmount,
          paymentMethod: expMethod,
          takeFromActiveShift: expMethod === "CASH",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal mencatat pengeluaran.");
        return;
      }
      setExpDesc("");
      setExpAmount(0);
      showToast("Pengeluaran berhasil dicatat & otomatis disesuaikan ke laci!");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" /> Memuat data shift & kas...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
          <Wallet className="w-6 h-6 text-emerald-600" />
          Shift Kasir (Blind Cash Count) & Pengeluaran Harian
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {isOwner
            ? "Pantau uang laci tunai secara terpisah dari QRIS dan Bon, plus selisih serah-terima shift pegawai."
            : "Buka shift pagi hari, catat jika mengambil uang laci (misal beli plastik), dan hitung uang fisik saat tutup toko."}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* PANEL KIRI: BUKA / TUTUP SHIFT */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          {!openShift ? (
            <>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Play className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900">Buka Shift Baru</h2>
                  <p className="text-xs text-slate-500">
                    Catat modal receh/kembalian yang ditaruh di laci.
                  </p>
                </div>
              </div>

              <form onSubmit={handleOpenShift} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Modal Awal Laci (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={openingCash}
                    onChange={(e) =>
                      setOpeningCash(Number(e.target.value) || 0)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-lg font-extrabold"
                  />
                </div>
                <input
                  type="text"
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                  placeholder="Catatan buka shift (opsional)..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
                >
                  Buka Shift Sekarang
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                    <Square className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-bold text-slate-900">
                      Tutup Shift Aktif (#{openShift.id})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Dibuka oleh <strong>{openShift.user.name}</strong> •{" "}
                      {formatDateTimeIndo(openShift.openedAt)}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full">
                  AKTIF
                </span>
              </div>

              {/* Ringkasan Live KHUSUS OWNER (Tersembunyi dari Pegawai -> Blind Count!) */}
              {isOwner && liveSummary ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500">Modal Awal Laci</div>
                    <div className="font-bold text-slate-900">
                      {formatRupiah(openShift.openingCash)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Masuk Tunai (Jual + Bon)</div>
                    <div className="font-bold text-emerald-700">
                      +{formatRupiah(liveSummary.cashIn)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Keluar Kas Laci</div>
                    <div className="font-bold text-rose-700">
                      -{formatRupiah(liveSummary.cashOut)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Uang Laci Seharusnya</div>
                    <div className="font-extrabold text-slate-900 text-sm">
                      {formatRupiah(liveSummary.expectedCashNow)}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200">
                    <div className="text-slate-500">QRIS / Transfer (Terpisah)</div>
                    <div className="font-bold text-indigo-700">
                      {formatRupiah(liveSummary.qrisIn)}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200">
                    <div className="text-slate-500">Bon Baru di Shift Ini</div>
                    <div className="font-bold text-amber-700">
                      {formatRupiah(liveSummary.newCredit)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Mode Blind Cash Count:</strong> Hitung seluruh uang kertas & koin fisik di laci (termasuk modal awal {formatRupiah(openShift.openingCash)}), lalu masukkan totalnya di bawah. Uang QRIS tidak perlu dihitung di sini.
                  </span>
                </div>
              )}

              <form onSubmit={handleCloseShift} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Total Uang Fisik di Laci Hasil Hitunganmu (Rp) *
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={actualCash || ""}
                    onChange={(e) => setActualCash(Number(e.target.value) || 0)}
                    placeholder="Ketik total uang fisik di laci..."
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-amber-400 text-xl font-extrabold"
                  />
                </div>
                <input
                  type="text"
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                  placeholder="Catatan tutup shift (jika ada selisih/kejadian)..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm"
                >
                  Tutup Shift & Serahkan Laporan
                </button>
              </form>
            </>
          )}
        </section>

        {/* PANEL KANAN: CATAT PENGELUARAN / AMBIL UANG LACI */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">
                Catat Pengeluaran / Ambil Uang Laci
              </h2>
              <p className="text-xs text-slate-500">
                Misal beli plastik kresek, galon, ongkir, listrik — otomatis memotong hitungan uang laci!
              </p>
            </div>
          </div>

          <form onSubmit={handleAddExpense} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kategori
                </label>
                <select
                  value={expCat}
                  onChange={(e) => setExpCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="Plastik & Kemasan">Plastik & Kemasan</option>
                  <option value="Ongkir / Bensin">Ongkir / Bensin</option>
                  <option value="Listrik & Wi-Fi">Listrik & Wi-Fi</option>
                  <option value="Gaji Pegawai">Gaji Pegawai</option>
                  <option value="Keperluan Toko">Keperluan Toko</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Sumber Dana
                </label>
                <select
                  value={expMethod}
                  onChange={(e) =>
                    setExpMethod(
                      e.target.value as "CASH" | "QRIS" | "TRANSFER"
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="CASH">Tunai (Ambil dari Laci)</option>
                  <option value="TRANSFER">Transfer Bank</option>
                  <option value="QRIS">QRIS / Saldo Digital</option>
                </select>
              </div>
            </div>

            <input
              required
              type="text"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Keterangan (misal: beli 5 pak plastik kresek ukuran sedang)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />

            <div className="flex gap-2">
              <input
                required
                type="number"
                min={100}
                value={expAmount || ""}
                onChange={(e) => setExpAmount(Number(e.target.value) || 0)}
                placeholder="Nominal (Rp)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-base font-bold"
              />
              <button
                type="submit"
                disabled={busy || expAmount <= 0}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-50"
              >
                Catat Keluar
              </button>
            </div>
          </form>

          {expenses.length > 0 && (
            <div className="border-t border-slate-200 pt-3 space-y-2 max-h-48 overflow-y-auto">
              <div className="text-xs font-semibold text-slate-500">
                Pengeluaran Terbaru:
              </div>
              {expenses.slice(0, 6).map((ex) => (
                <div
                  key={ex.id}
                  className="flex justify-between text-xs py-1 border-b border-slate-100 last:border-0"
                >
                  <div>
                    <span className="font-semibold text-slate-800">
                      {ex.description}
                    </span>
                    <span className="ml-1.5 text-slate-400">
                      ({ex.category} • {ex.paymentMethod})
                    </span>
                  </div>
                  <span className="font-bold text-rose-700 tabular-nums">
                    -{formatRupiah(ex.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* RIWAYAT REKONSILIASI SHIFT (OWNER MELIHAT SELISIH LENGKAP) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
          Riwayat Shift Kasir {isOwner ? "& Rekonsiliasi Setoran Laci" : ""}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Kasir & Waktu</th>
                <th className="px-4 py-2.5 text-right">Modal Awal</th>
                <th className="px-4 py-2.5 text-right">Fisik Disetor</th>
                {isOwner && (
                  <>
                    <th className="px-4 py-2.5 text-right">Seharusnya</th>
                    <th className="px-4 py-2.5 text-right">Selisih Laci</th>
                    <th className="px-4 py-2.5 text-right">QRIS / Bon</th>
                  </>
                )}
                <th className="px-4 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shifts.length === 0 ? (
                <tr>
                  <td colSpan={isOwner ? 7 : 4} className="p-6 text-center text-slate-500">
                    Belum ada riwayat shift.
                  </td>
                </tr>
              ) : (
                shifts.map((sh) => {
                  const diff = sh.cashDiff ?? 0;
                  return (
                    <tr key={sh.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-xs">
                        <div className="font-bold text-slate-900">
                          {sh.user.name} ({sh.salesCount} nota)
                        </div>
                        <div className="text-slate-500">
                          {formatDateTimeIndo(sh.openedAt)}
                          {sh.closedAt ? ` → ${formatDateTimeIndo(sh.closedAt)}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs">
                        {formatRupiah(sh.openingCash)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-xs">
                        {sh.actualCash !== null
                          ? formatRupiah(sh.actualCash)
                          : "-"}
                      </td>
                      {isOwner && (
                        <>
                          <td className="px-4 py-3 text-right tabular-nums text-xs">
                            {sh.expectedCash !== null &&
                            sh.expectedCash !== undefined
                              ? formatRupiah(sh.expectedCash)
                              : "-"}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-xs">
                            {sh.status === "CLOSED" ? (
                              diff === 0 ? (
                                <span className="text-emerald-700">Pas ✓</span>
                              ) : (
                                <span className="text-rose-700 inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  {diff > 0 ? `+${formatRupiah(diff)}` : formatRupiah(diff)}
                                </span>
                              )
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="px-4 py-3 text-right text-xs tabular-nums">
                            <div className="text-indigo-700 font-semibold">
                              QRIS: {formatRupiah(sh.totalQris ?? 0)}
                            </div>
                            <div className="text-amber-700">
                              Bon: {formatRupiah(sh.totalCredit ?? 0)}
                            </div>
                          </td>
                        </>
                      )}
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            sh.status === "OPEN"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {sh.status === "OPEN" ? "AKTIF" : "TUTUP"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
