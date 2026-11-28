"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Users,
  HandCoins,
  Truck,
  MessageCircle,
  Plus,
  Edit3,
  CheckCircle2,
  Loader2,
  X,
  QrCode,
  Wallet,
  AlertTriangle,
} from "lucide-react";
import { formatDateIndo, formatRupiah, todayIsoDate } from "@/core/format";
import { useI18n } from "@/i18n/LanguageProvider";
import { QrisSoundboxModal } from "@/components/shared/QrisSoundboxModal";

interface BonRow {
  id: number;
  invoiceNo: string;
  createdAt: string;
  totalAmount: number;
  paidAmount: number;
  remainingDebt: number;
  dueDate: string | null;
  status: string;
  customer: {
    id: number;
    name: string;
    phone: string | null;
    tier: string;
  } | null;
  payments: Array<{
    id: number;
    amount: number;
    method: string;
    paidAt: string;
    notes: string | null;
  }>;
}

interface CustomerRow {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  tier: "RETAIL" | "WARUNG" | "AGEN";
  creditLimit: number;
  activeDebt: number;
  availableCredit: number;
  unpaidCount: number;
  notes: string | null;
}

interface SupplierRow {
  id: number;
  name: string;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  defaultTempoDays: number;
}

interface SupplierDebtRow {
  id: number;
  invoiceNumber: string;
  purchaseDate: string;
  dueDate: string | null;
  totalAmount: number;
  paidAmount: number;
  remainingPayable: number;
  paymentStatus: string;
  supplier: { name: string; phone: string | null } | null;
}

interface RestockGroup {
  supplierId: number | null;
  supplierName: string;
  whatsapp: string | null;
  waMessage: string;
  waUrl: string | null;
  items: Array<{
    productId: number;
    name: string;
    stockLabel: string;
    minLabel: string;
    suggestedOrderLabel: string;
  }>;
}

export function MitraClient({
  isOwner,
  storeName,
}: {
  isOwner: boolean;
  storeName: string;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"bon" | "customers" | "restock-wa" | "suppliers">("bon");
  const [bons, setBons] = useState<BonRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [supplierDebts, setSupplierDebts] = useState<SupplierDebtRow[]>([]);
  const [restockGroups, setRestockGroups] = useState<RestockGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Modal bayar cicilan Bon Pelanggan
  const [payBonTarget, setPayBonTarget] = useState<BonRow | null>(null);
  const [payBonAmount, setPayBonAmount] = useState<number>(0);
  const [payBonMethod, setPayBonMethod] = useState<"CASH" | "QRIS" | "TRANSFER">("CASH");
  const [payBonNotes, setPayBonNotes] = useState("");
  const [bonQrisOpen, setBonQrisOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Modal pelanggan baru/edit
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [editCustId, setEditCustId] = useState<number | null>(null);
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cAddress, setCAddress] = useState("");
  const [cTier, setCTier] = useState<"RETAIL" | "WARUNG" | "AGEN">("WARUNG");
  const [cLimit, setCLimit] = useState<number>(1000000);

  // Modal supplier baru & bayar hutang supplier
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [sName, setSName] = useState("");
  const [sPhone, setSPhone] = useState("");
  const [sWhatsapp, setSWhatsapp] = useState("");
  const [sTempo, setSTempo] = useState<number>(14);

  const [paySupTarget, setPaySupTarget] = useState<SupplierDebtRow | null>(null);
  const [paySupAmount, setPaySupAmount] = useState<number>(0);
  const [paySupMethod, setPaySupMethod] = useState<"CASH" | "TRANSFER" | "QRIS">("TRANSFER");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const reqs: Promise<Response>[] = [
        fetch("/api/sales?debtOnly=1&limit=100"),
        fetch("/api/customers"),
      ];
      if (isOwner) {
        reqs.push(
          fetch("/api/suppliers"),
          fetch("/api/purchases/debts"),
          fetch("/api/suppliers/restock-list")
        );
      }
      const resps = await Promise.all(reqs);
      const jsons = await Promise.all(resps.map((r) => r.json()));

      setBons(jsons[0].sales ?? []);
      setCustomers(jsons[1].customers ?? []);
      if (isOwner) {
        setSuppliers(jsons[2]?.suppliers ?? []);
        setSupplierDebts(jsons[3]?.debts ?? []);
        setRestockGroups(jsons[4]?.groups ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const submitPayBon = async (qrisInboxId: number | null = null) => {
    if (!payBonTarget || payBonAmount <= 0) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/sales/${payBonTarget.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: payBonAmount,
          method: payBonMethod,
          qrisInboxId,
          notes: payBonNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal mencatat pembayaran bon.");
        return;
      }
      setBonQrisOpen(false);
      setPayBonTarget(null);
      showToast(
        `Pembayaran bon ${formatRupiah(payBonAmount)} (${payBonMethod}) berhasil dicatat!`
      );
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const url = editCustId ? `/api/customers/${editCustId}` : "/api/customers";
      const method = editCustId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cName,
          phone: cPhone || null,
          address: cAddress || null,
          tier: cTier,
          creditLimit: cLimit,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal menyimpan pelanggan.");
        return;
      }
      setCustModalOpen(false);
      showToast("Data pelanggan berhasil disimpan!");
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: sName,
          phone: sPhone || null,
          whatsapp: sWhatsapp || sPhone || null,
          defaultTempoDays: sTempo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal menambah supplier.");
        return;
      }
      setSupModalOpen(false);
      setSName("");
      setSPhone("");
      setSWhatsapp("");
      showToast("Supplier baru ditambahkan!");
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handlePaySupplierDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupTarget || paySupAmount <= 0) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/purchases/${paySupTarget.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: paySupAmount,
          method: paySupMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal bayar hutang supplier.");
        return;
      }
      setPaySupTarget(null);
      showToast(`Pembayaran ke supplier ${formatRupiah(paySupAmount)} tercatat!`);
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const today = todayIsoDate();
  const totalBonActive = bons.reduce((s, b) => s + b.remainingDebt, 0);
  const totalSupplierDebt = supplierDebts.reduce(
    (s, d) => s + d.remainingPayable,
    0
  );

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-700 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* Header & Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <Users className="w-6 h-6 text-emerald-600" />
              {t.pages.partnersTitle}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {t.pages.partnersSub}
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500">Total Piutang Bon Aktif</div>
            <div className="text-xl font-extrabold text-amber-700 tabular-nums">
              {formatRupiah(totalBonActive)}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("bon")}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 ${
              tab === "bon"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <HandCoins className="w-4 h-4" /> Buku Bon Pelanggan ({bons.length})
          </button>

          <button
            type="button"
            onClick={() => setTab("customers")}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 ${
              tab === "customers"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Users className="w-4 h-4" /> Data Pelanggan ({customers.length})
          </button>

          {isOwner && (
            <>
              <button
                type="button"
                onClick={() => setTab("restock-wa")}
                className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 ${
                  tab === "restock-wa"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <MessageCircle className="w-4 h-4" /> Order WA Stok Menipis (
                {restockGroups.length})
              </button>

              <button
                type="button"
                onClick={() => setTab("suppliers")}
                className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 ${
                  tab === "suppliers"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Truck className="w-4 h-4" /> Supplier & Hutang Tempo (
                {supplierDebts.length})
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Memuat data mitra & bon...
        </div>
      ) : (
        <>
          {/* TAB 1: BUKU BON PELANGGAN */}
          {tab === "bon" && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {bons.length === 0 ? (
                <div className="p-10 text-center text-slate-500 text-sm">
                  Tidak ada bon pelanggan yang belum lunas. Semua bersih!
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {bons.map((b) => {
                    const isOverdue = Boolean(b.dueDate && b.dueDate < today);
                    const cleanPhone = b.customer?.phone
                      ? b.customer.phone.replace(/[^0-9]/g, "").replace(/^0/, "62")
                      : null;
                    const waReminder = `Halo ${b.customer?.name ?? "Kak"}, mengingatkan nota belanja *${b.invoiceNo}* di *${storeName}* masih memiliki sisa bon *${formatRupiah(b.remainingDebt)}*${
                      b.dueDate ? ` (jatuh tempo ${formatDateIndo(b.dueDate)})` : ""
                    }. Terima kasih ya!`;

                    return (
                      <div
                        key={b.id}
                        className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {b.customer?.name ?? "Pelanggan"}
                            </span>
                            <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">
                              {b.invoiceNo}
                            </span>
                            {isOverdue && (
                              <span className="text-[11px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" /> TELAT BAYAR
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 flex flex-wrap gap-x-3">
                            <span>Total Nota: {formatRupiah(b.totalAmount)}</span>
                            <span>Sudah Dibayar: {formatRupiah(b.paidAmount)}</span>
                            <span>
                              Jatuh Tempo:{" "}
                              <strong
                                className={
                                  isOverdue ? "text-rose-700" : "text-slate-700"
                                }
                              >
                                {formatDateIndo(b.dueDate)}
                              </strong>
                            </span>
                          </div>
                          {b.payments.length > 0 && (
                            <div className="text-[11px] text-slate-400">
                              Riwayat bayar:{" "}
                              {b.payments
                                .map(
                                  (p) =>
                                    `${formatDateIndo(p.paidAt)} ${formatRupiah(p.amount)} (${p.method})`
                                )
                                .join(" • ")}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">
                              Sisa Bon
                            </div>
                            <div className="text-lg font-extrabold text-amber-700 tabular-nums">
                              {formatRupiah(b.remainingDebt)}
                            </div>
                          </div>

                          {cleanPhone && (
                            <a
                              href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                                waReminder
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <MessageCircle className="w-4 h-4" /> Ingatkan WA
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setPayBonTarget(b);
                              setPayBonAmount(b.remainingDebt);
                              setPayBonMethod("CASH");
                              setPayBonNotes("");
                            }}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            Bayar Cicilan / Lunasi
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DATA PELANGGAN */}
          {tab === "customers" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditCustId(null);
                    setCName("");
                    setCPhone("");
                    setCAddress("");
                    setCTier("WARUNG");
                    setCLimit(1000000);
                    setCustModalOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" /> Tambah Pelanggan
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {customers.map((c) => (
                  <div
                    key={c.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800">
                          {c.tier}
                        </span>
                        <h3 className="font-bold text-slate-900 text-base mt-1">
                          {c.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {c.phone || "-"} {c.address ? `• ${c.address}` : ""}
                        </p>
                      </div>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditCustId(c.id);
                            setCName(c.name);
                            setCPhone(c.phone ?? "");
                            setCAddress(c.address ?? "");
                            setCTier(c.tier);
                            setCLimit(c.creditLimit);
                            setCustModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <div className="text-slate-500">Bon Aktif</div>
                        <div className="font-extrabold text-amber-700 tabular-nums">
                          {formatRupiah(c.activeDebt)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-slate-500">Plafon Kredit</div>
                        <div className="font-bold text-slate-900 tabular-nums">
                          {formatRupiah(c.creditLimit)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: ORDER WA STOK MENIPIS (OWNER ONLY) */}
          {tab === "restock-wa" && isOwner && (
            <div className="space-y-4">
              {restockGroups.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
                  Semua stok produk masih di atas batas minimum!
                </div>
              ) : (
                restockGroups.map((g, idx) => (
                  <div
                    key={idx}
                    className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-900 text-base">
                          {g.supplierName}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {g.items.length} barang stoknya sedang menipis
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(g.waMessage);
                            showToast("Teks daftar order disalin ke clipboard!");
                          }}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          Salin Pesan
                        </button>
                        {g.waUrl && (
                          <a
                            href={g.waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-4 h-4" />
                            Kirim Order via WhatsApp
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
                      {g.items.map((it) => (
                        <div
                          key={it.productId}
                          className="px-4 py-2.5 flex items-center justify-between bg-slate-50/50"
                        >
                          <div>
                            <span className="font-bold text-slate-900">
                              {it.name}
                            </span>
                            <span className="ml-2 text-rose-700">
                              (Sisa: {it.stockLabel} / Min: {it.minLabel})
                            </span>
                          </div>
                          <span className="font-bold text-emerald-700">
                            Saran Pesan: {it.suggestedOrderLabel}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: SUPPLIER & HUTANG TEMPO (OWNER ONLY) */}
          {tab === "suppliers" && isOwner && (
            <div className="space-y-6">
              {/* Buku Hutang Supplier */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Buku Hutang ke Supplier (Faktur Tempo)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Total hutang aktif:{" "}
                      <strong className="text-rose-700">
                        {formatRupiah(totalSupplierDebt)}
                      </strong>
                    </p>
                  </div>
                </div>

                {supplierDebts.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Tidak ada hutang tempo supplier yang belum lunas.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {supplierDebts.map((d) => (
                      <div
                        key={d.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {d.supplier?.name ?? "Supplier"}{" "}
                            <span className="font-mono text-xs font-normal text-slate-500 ml-1">
                              ({d.invoiceNumber})
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            Tgl Beli: {formatDateIndo(d.purchaseDate)} • Jatuh Tempo:{" "}
                            <strong className="text-rose-700">
                              {formatDateIndo(d.dueDate)}
                            </strong>{" "}
                            • Total: {formatRupiah(d.totalAmount)}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">
                              Sisa Hutang
                            </div>
                            <div className="text-base font-extrabold text-rose-700 tabular-nums">
                              {formatRupiah(d.remainingPayable)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPaySupTarget(d);
                              setPaySupAmount(d.remainingPayable);
                              setPaySupMethod("TRANSFER");
                            }}
                            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                          >
                            Bayar / Cicil
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Daftar Supplier */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900 text-sm">
                    Daftar Supplier ({suppliers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSupModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Tambah Supplier
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {suppliers.map((s) => (
                    <div
                      key={s.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 text-xs space-y-1"
                    >
                      <div className="font-bold text-slate-900 text-sm">
                        {s.name}
                      </div>
                      <div className="text-slate-600">
                        Telp/WA: {s.whatsapp || s.phone || "-"}
                      </div>
                      <div className="text-slate-500">
                        Tempo default: {s.defaultTempoDays} hari
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL BAYAR CICILAN BON PELANGGAN */}
      {payBonTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-slate-900">
                  Bayar Cicilan / Pelunasan Bon
                </h3>
                <p className="text-xs text-slate-500">
                  {payBonTarget.customer?.name} • {payBonTarget.invoiceNo} • Sisa:{" "}
                  <strong>{formatRupiah(payBonTarget.remainingDebt)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayBonTarget(null)}
                className="p-1 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nominal Bayar Sekarang (Rp)
              </label>
              <input
                type="number"
                min={1}
                max={payBonTarget.remainingDebt}
                value={payBonAmount}
                onChange={(e) => setPayBonAmount(Number(e.target.value) || 0)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-lg font-extrabold"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(["CASH", "QRIS", "TRANSFER"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayBonMethod(m)}
                  className={`py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                    payBonMethod === m
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-white text-slate-700 border-slate-200"
                  }`}
                >
                  {m === "QRIS" ? (
                    <QrCode className="w-3.5 h-3.5" />
                  ) : (
                    <Wallet className="w-3.5 h-3.5" />
                  )}
                  {m === "CASH" ? "Tunai" : m}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={payBonNotes}
              onChange={(e) => setPayBonNotes(e.target.value)}
              placeholder="Catatan (opsional)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayBonTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy || payBonAmount <= 0}
                onClick={() => {
                  if (payBonMethod === "QRIS") {
                    setBonQrisOpen(true);
                  } else {
                    void submitPayBon(null);
                  }
                }}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
              >
                {payBonMethod === "QRIS"
                  ? "Tampilkan QRIS Cicilan"
                  : "Simpan Pembayaran"}
              </button>
            </div>
          </div>
        </div>
      )}

      {bonQrisOpen && payBonTarget && (
        <QrisSoundboxModal
          amount={payBonAmount}
          isOwner={isOwner}
          title={`Bayar Bon ${payBonTarget.customer?.name ?? ""}`}
          onClose={() => setBonQrisOpen(false)}
          onConfirmed={(inboxId) => submitPayBon(inboxId)}
        />
      )}

      {/* MODAL PELANGGAN */}
      {custModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-slate-900">
              {editCustId ? "Edit Data Pelanggan" : "Tambah Pelanggan Baru"}
            </h3>
            <form onSubmit={handleSaveCustomer} className="space-y-3">
              <input
                required
                type="text"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Nama Pelanggan / Warung *"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="No. HP / WhatsApp"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={cAddress}
                onChange={(e) => setCAddress(e.target.value)}
                placeholder="Alamat / RT RW"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              {isOwner && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Level Harga
                    </label>
                    <select
                      value={cTier}
                      onChange={(e) =>
                        setCTier(
                          e.target.value as "RETAIL" | "WARUNG" | "AGEN"
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    >
                      <option value="RETAIL">Retail / Eceran</option>
                      <option value="WARUNG">Warung</option>
                      <option value="AGEN">Agen Grosir</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Plafon Maks Bon (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cLimit}
                      onChange={(e) => setCLimit(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                    />
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL SUPPLIER BARU */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-slate-900">Tambah Supplier Baru</h3>
            <form onSubmit={handleSaveSupplier} className="space-y-3">
              <input
                required
                type="text"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Nama Distributor / Agen *"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={sWhatsapp}
                onChange={(e) => setSWhatsapp(e.target.value)}
                placeholder="No. WhatsApp (misal 0812...)"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Default Tempo Bayar (Hari)
                </label>
                <input
                  type="number"
                  min={0}
                  value={sTempo}
                  onChange={(e) => setSTempo(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSupModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL BAYAR HUTANG SUPPLIER */}
      {paySupTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-slate-900">
              Bayar Hutang ke {paySupTarget.supplier?.name}
            </h3>
            <p className="text-xs text-slate-500">
              Faktur {paySupTarget.invoiceNumber} • Sisa Hutang:{" "}
              <strong>{formatRupiah(paySupTarget.remainingPayable)}</strong>
            </p>
            <form onSubmit={handlePaySupplierDebt} className="space-y-3">
              <input
                required
                type="number"
                min={1}
                max={paySupTarget.remainingPayable}
                value={paySupAmount}
                onChange={(e) => setPaySupAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-lg font-extrabold"
              />
              <select
                value={paySupMethod}
                onChange={(e) =>
                  setPaySupMethod(
                    e.target.value as "CASH" | "TRANSFER" | "QRIS"
                  )
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
              >
                <option value="TRANSFER">Transfer Bank</option>
                <option value="CASH">Tunai</option>
                <option value="QRIS">QRIS</option>
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaySupTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                >
                  Simpan Pembayaran
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
