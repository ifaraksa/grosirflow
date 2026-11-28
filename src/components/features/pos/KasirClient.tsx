"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  ShoppingCart,
  ScanBarcode,
  Scale,
  Plus,
  Minus,
  Trash2,
  Wallet,
  QrCode,
  HandCoins,
  Volume2,
  VolumeX,
  History,
  Printer,
  Ban,
  Play,
  Loader2,
  X,
  Sparkles,
  User,
  AlertTriangle,
} from "lucide-react";
import { formatDateIndo, formatDateTimeIndo, formatRupiah, todayIsoDate } from "@/core/format";
import {
  calculateGramsFromRupiah,
  calculateLineSubtotal,
  calculateRupiahFromGrams,
  resolveUnitPrice,
} from "@/core/pricing";
import { speakSoundboxPayment } from "@/core/soundbox";
import { useI18n } from "@/i18n/LanguageProvider";
import type { CustomerTier } from "@/core/constants";
import { OwnerPinModal } from "@/components/shared/OwnerPinModal";
import { ReceiptPrintModal, type ReceiptData } from "@/components/shared/ReceiptPrintModal";
import { QrisSoundboxModal } from "@/components/shared/QrisSoundboxModal";

interface PosUnit {
  id: number;
  unitName: string;
  conversionToBase: number;
  barcode: string | null;
  sellPrice: number;
  isDefaultSell: boolean;
  priceTiers: Array<{
    customerTier: string;
    minQtyBase: number;
    unitPrice: number;
  }>;
}

interface PosProduct {
  id: number;
  sku: string;
  name: string;
  productType: "PACKAGED" | "WEIGHT";
  baseUnit: string;
  isQuickItem: boolean;
  totalBase: number;
  stockLabel: string;
  units: PosUnit[];
}

interface PosCustomer {
  id: number;
  name: string;
  phone: string | null;
  tier: CustomerTier;
  creditLimit: number;
  activeDebt: number;
  availableCredit: number;
}

interface CartLine {
  key: string;
  product: PosProduct;
  unitId: number;
  qtyUnit: number; // bisa desimal utk Kg (misal 1.5)
}

interface SaleHistoryRow {
  id: number;
  invoiceNo: string;
  createdAt: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingDebt: number;
  dueDate: string | null;
  status: string;
  voidReason: string | null;
  customer: { name: string } | null;
  user: { name: string };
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
}

export function KasirClient({
  isOwner,
  storeInfo,
}: {
  isOwner: boolean;
  storeInfo: {
    storeName: string;
    storeAddress: string;
    storePhone: string;
    receiptFooter: string;
  };
}) {
  const { locale } = useI18n();
  const isEn = locale === "en";
  const [tab, setTab] = useState<"pos" | "history">("pos");
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [openShift, setOpenShift] = useState<{
    id: number;
    openingCash: number;
    user: { name: string };
  } | null>(null);
  const [history, setHistory] = useState<SaleHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Shift opener inline
  const [openingCashInput, setOpeningCashInput] = useState<number>(300000);
  const [openingShiftBusy, setOpeningShiftBusy] = useState(false);

  // POS Cart & Controls
  const [scanInput, setScanInput] = useState("");
  const [searchResults, setSearchResults] = useState<PosProduct[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [notaDiscount, setNotaDiscount] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Payment Controls
  const [payMode, setPayMode] = useState<"CASH" | "QRIS" | "BON" | "MIX">("CASH");
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [mixCash, setMixCash] = useState<number>(0);
  const [mixQris, setMixQris] = useState<number>(0);
  const [dueDate, setDueDate] = useState(todayIsoDate(7));
  const [saleNotes, setSaleNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [posError, setPosError] = useState<string | null>(null);

  // Modals
  const [weightModalProd, setWeightModalProd] = useState<PosProduct | null>(null);
  const [weightTab, setWeightTab] = useState<"kg" | "rupiah">("kg");
  const [weightKgInput, setWeightKgInput] = useState<string>("1");
  const [weightRpInput, setWeightRpInput] = useState<string>("10000");

  const [quickAddBarcode, setQuickAddBarcode] = useState<string | null>(null);
  const [quickName, setQuickName] = useState("");
  const [quickPrice, setQuickPrice] = useState<number>(0);
  const [quickInitQty, setQuickInitQty] = useState<number>(10);
  const [quickSaving, setQuickSaving] = useState(false);

  const [qrisModalAmount, setQrisModalAmount] = useState<number | null>(null);
  const [ownerPinPrompt, setOwnerPinPrompt] = useState<{
    title: string;
    description: string;
    onApprove: (pin: string) => Promise<void>;
  } | null>(null);
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);

  // Void modal
  const [voidTarget, setVoidTarget] = useState<SaleHistoryRow | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const scanRef = useRef<HTMLInputElement>(null);

  const loadPosData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes, sRes, hRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/customers"),
        fetch("/api/shifts"),
        fetch("/api/sales?limit=30"),
      ]);
      const [pData, cData, sData, hData] = await Promise.all([
        pRes.json(),
        cRes.json(),
        sRes.json(),
        hRes.json(),
      ]);
      setProducts(pData.products ?? []);
      setCustomers(cData.customers ?? []);
      setOpenShift(sData.openShift ?? null);
      setHistory(hData.sales ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  const selectedCustomer = customers.find(
    (c) => String(c.id) === selectedCustomerId
  );
  const activeTier: CustomerTier = selectedCustomer?.tier ?? "RETAIL";

  // Hitung rincian keranjang dengan harga bertingkat otomatis
  const computedCart = cart.map((line) => {
    const unit =
      line.product.units.find((u) => u.id === line.unitId) ??
      line.product.units[0];
    const qtyUnitX1000 = Math.round(line.qtyUnit * 1000);
    const qtyBase = Math.round(line.qtyUnit * unit.conversionToBase);
    const priceInfo = resolveUnitPrice(unit, qtyBase, activeTier, unit.priceTiers);
    const subtotal = calculateLineSubtotal(qtyUnitX1000, priceInfo.appliedPrice);
    return {
      ...line,
      unit,
      qtyBase,
      appliedPrice: priceInfo.appliedPrice,
      isTiered: priceInfo.isTiered,
      subtotal,
    };
  });

  const subtotalAmount = computedCart.reduce((s, i) => s + i.subtotal, 0);
  const grandTotal = Math.max(0, subtotalAmount - notaDiscount);

  const addToCart = (prod: PosProduct, unitId?: number, qty = 1) => {
    const targetUnit =
      prod.units.find((u) => u.id === unitId) ??
      prod.units.find((u) => u.isDefaultSell) ??
      prod.units[0];
    if (!targetUnit) return;

    setPosError(null);
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.product.id === prod.id && l.unitId === targetUnit.id
      );
      if (existingIdx !== -1) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          qtyUnit: Number((next[existingIdx].qtyUnit + qty).toFixed(3)),
        };
        return next;
      }
      return [
        ...prev,
        {
          key: `${prod.id}-${targetUnit.id}-${Date.now()}`,
          product: prod,
          unitId: targetUnit.id,
          qtyUnit: qty,
        },
      ];
    });
  };

  const handleScanOrSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanInput.trim();
    if (!q) return;
    setPosError(null);

    // 1. Cek exact barcode di seluruh satuan (Pcs / Renteng / Dus / Repack!)
    for (const p of products) {
      const unitHit = p.units.find((u) => u.barcode === q);
      if (unitHit) {
        addToCart(p, unitHit.id, 1);
        setScanInput("");
        setSearchResults([]);
        return;
      }
    }

    // 2. Cek SKU atau nama
    const matches = products.filter(
      (p) =>
        p.sku.toLowerCase() === q.toLowerCase() ||
        p.name.toLowerCase().includes(q.toLowerCase())
    );
    if (matches.length === 1) {
      const p = matches[0];
      if (p.productType === "WEIGHT") {
        setWeightModalProd(p);
      } else {
        addToCart(p);
      }
      setScanInput("");
      setSearchResults([]);
      return;
    }
    if (matches.length > 1) {
      setSearchResults(matches.slice(0, 8));
      return;
    }

    // 3. Jika terlihat seperti barcode angka yang belum terdaftar -> buka Scan-Lalu-Tambah Cepat!
    if (/^[0-9A-Za-z-]{6,}$/.test(q)) {
      setQuickAddBarcode(q);
      setQuickName("");
      setQuickPrice(0);
      setQuickInitQty(10);
      setScanInput("");
    } else {
      setPosError(`Barang "${q}" tidak ditemukan.`);
    }
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAddBarcode) return;
    setQuickSaving(true);
    try {
      const res = await fetch("/api/products/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barcode: quickAddBarcode,
          name: quickName,
          sellPrice: quickPrice,
          initialQty: quickInitQty,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal menambah barang cepat.");
        return;
      }
      setQuickAddBarcode(null);
      await loadPosData();
      // Langsung masukkan ke keranjang
      const added: PosProduct = {
        id: data.product.id,
        sku: data.product.sku,
        name: data.product.name,
        productType: data.product.productType,
        baseUnit: data.product.baseUnit,
        isQuickItem: data.product.isQuickItem,
        totalBase: quickInitQty,
        stockLabel: `${quickInitQty} Pcs`,
        units: data.product.units,
      };
      addToCart(added, added.units[0]?.id, 1);
      scanRef.current?.focus();
    } finally {
      setQuickSaving(false);
    }
  };

  const handleOpenShiftNow = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpeningShiftBusy(true);
    try {
      const res = await fetch("/api/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openingCash: openingCashInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Gagal membuka shift.");
        return;
      }
      setOpenShift(data.shift);
    } finally {
      setOpeningShiftBusy(false);
    }
  };

  const submitSaleTransaction = async (
    payments: Array<{
      method: "CASH" | "QRIS" | "TRANSFER";
      amount: number;
      cashReceived?: number;
      qrisInboxId?: number | null;
    }>,
    ownerPin?: string
  ) => {
    setSubmitting(true);
    setPosError(null);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
          items: computedCart.map((l) => ({
            productId: l.product.id,
            productUnitId: l.unitId,
            qtyUnit: l.qtyUnit,
          })),
          discountAmount: notaDiscount,
          payments,
          dueDate:
            payments.reduce((s, p) => s + p.amount, 0) < grandTotal
              ? dueDate
              : null,
          ownerPin,
          notes: saleNotes.trim() || null,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (
          data.code === "CREDIT_LIMIT_EXCEEDED" ||
          data.code === "OWNER_PIN_REQUIRED"
        ) {
          setOwnerPinPrompt({
            title:
              data.code === "CREDIT_LIMIT_EXCEEDED"
                ? "Plafon Bon Terlewati"
                : "Persetujuan Diskon Khusus",
            description: data.error,
            onApprove: async (pin) => {
              setOwnerPinPrompt(null);
              await submitSaleTransaction(payments, pin);
            },
          });
          return;
        }
        setPosError(data.error || "Transaksi gagal.");
        return;
      }

      // Sukses!
      setQrisModalAmount(null);
      setReceiptData({ store: data.store, sale: data.sale });

      if (soundEnabled && payments.some((p) => p.method === "CASH")) {
        speakSoundboxPayment(grandTotal, isEn ? "Cash" : "Tunai", locale);
      }

      // Reset keranjang
      setCart([]);
      setNotaDiscount(0);
      setCashReceived(0);
      setMixCash(0);
      setMixQris(0);
      setSaleNotes("");
      setPayMode("CASH");
      await loadPosData();
      scanRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckoutClick = () => {
    if (computedCart.length === 0) return;
    setPosError(null);

    if (payMode === "CASH") {
      const rec = cashReceived > 0 ? cashReceived : grandTotal;
      if (rec < grandTotal) {
        setPosError("Uang tunai diterima kurang dari total belanja.");
        return;
      }
      void submitSaleTransaction([
        { method: "CASH", amount: grandTotal, cashReceived: rec },
      ]);
      return;
    }

    if (payMode === "QRIS") {
      setQrisModalAmount(grandTotal);
      return;
    }

    if (payMode === "BON") {
      if (!selectedCustomerId) {
        setPosError("Pilih nama pelanggan terlebih dahulu untuk transaksi Ngutang/Bon!");
        return;
      }
      void submitSaleTransaction([]);
      return;
    }

    // Mode Campuran (MIX: Tunai + QRIS + Sisa Bon)
    const totalNow = mixCash + mixQris;
    if (totalNow > grandTotal) {
      setPosError("Total Tunai + QRIS melebihi total belanja.");
      return;
    }
    if (totalNow < grandTotal && !selectedCustomerId) {
      setPosError(
        "Ada sisa belum dibayar (Bon) — pilih nama pelanggan terlebih dahulu!"
      );
      return;
    }
    if (mixQris > 0) {
      setQrisModalAmount(mixQris);
    } else {
      const pays =
        mixCash > 0
          ? [{ method: "CASH" as const, amount: mixCash, cashReceived: mixCash }]
          : [];
      void submitSaleTransaction(pays);
    }
  };

  const handleVoidSale = async (sale: SaleHistoryRow, pin?: string) => {
    if (!voidReason.trim()) {
      alert("Isi alasan pembatalan nota.");
      return;
    }
    const res = await fetch(`/api/sales/${sale.id}/void`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: voidReason.trim(), ownerPin: pin }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (data.code === "OWNER_PIN_REQUIRED") {
        setOwnerPinPrompt({
          title: "Batal / Void Nota",
          description: `Batal nota ${sale.invoiceNo} (${formatRupiah(sale.totalAmount)}) dan kembalikan stok ke batch expired asal?`,
          onApprove: async (approvedPin) => {
            setOwnerPinPrompt(null);
            await handleVoidSale(sale, approvedPin);
          },
        });
        return;
      }
      alert(data.error || "Gagal membatalkan nota.");
      return;
    }
    setVoidTarget(null);
    setVoidReason("");
    await loadPosData();
  };

  const quickWeightProducts = products.filter(
    (p) => p.productType === "WEIGHT" || p.isQuickItem
  );

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" /> Menyiapkan layar kasir...
      </div>
    );
  }

  // Jika belum ada Shift Terbuka -> Tampilkan kartu Buka Shift cepat!
  if (!openShift) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
          <Play className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Buka Shift Kasir Dulu
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Masukkan jumlah uang receh / modal kembalian awal di laci kasir sebelum mulai bertransaksi hari ini agar hitung laci saat tutup toko selalu pas.
          </p>
        </div>

        <form onSubmit={handleOpenShiftNow} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Modal Uang Kembalian Awal di Laci (Rp)
            </label>
            <input
              type="number"
              min={0}
              value={openingCashInput}
              onChange={(e) => setOpeningCashInput(Number(e.target.value) || 0)}
              className="w-full px-4 py-3 rounded-xl border-2 border-emerald-500 text-xl font-bold text-slate-900 tabular-nums"
            />
          </div>
          <button
            type="submit"
            disabled={openingShiftBusy}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            {openingShiftBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Buka Shift & Masuk Layar Kasir
          </button>
        </form>
      </div>
    );
  }

  const mixRemainingBon = Math.max(0, grandTotal - mixCash - mixQris);

  return (
    <div className="space-y-4">
      {/* Top Bar Kasir */}
      <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("pos")}
            className={`px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-2 transition ${
              tab === "pos"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            <ShoppingCart className="w-4 h-4" />{" "}
            {isEn ? "POS Checkout" : "Layar Kasir"}
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-2 transition ${
              tab === "history"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            <History className="w-4 h-4" />{" "}
            {isEn ? "Receipts & Void" : "Riwayat Nota & Void"} ({history.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
            Shift Aktif: {openShift.user.name}
          </span>
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 ${
              soundEnabled
                ? "bg-indigo-50 border-indigo-200 text-indigo-800"
                : "bg-slate-100 border-slate-200 text-slate-500"
            }`}
          >
            {soundEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5" /> Soundbox ON
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" /> Soundbox OFF
              </>
            )}
          </button>
        </div>
      </div>

      {tab === "pos" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* KOLOM KIRI: SCANNER & TOMBOL CEPAT TIMBANGAN */}
          <div className="lg:col-span-7 space-y-4">
            {/* Input Scan Barcode */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
              <form onSubmit={handleScanOrSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <ScanBarcode className="w-5 h-5 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={scanRef}
                    autoFocus
                    type="text"
                    value={scanInput}
                    onChange={(e) => {
                      setScanInput(e.target.value);
                      if (e.target.value.trim().length >= 2) {
                        const q = e.target.value.trim().toLowerCase();
                        setSearchResults(
                          products
                            .filter(
                              (p) =>
                                p.name.toLowerCase().includes(q) ||
                                p.sku.toLowerCase().includes(q)
                            )
                            .slice(0, 6)
                        );
                      } else {
                        setSearchResults([]);
                      }
                    }}
                    placeholder="Scan barcode dus/pcs atau ketik nama barang..."
                    className="w-full pl-11 pr-3 h-12 rounded-xl border-2 border-emerald-500 focus:outline-none text-sm font-medium bg-emerald-50/15"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
                >
                  Tambah
                </button>
              </form>

              {/* Dropdown hasil ketik nama */}
              {searchResults.length > 0 && (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                  {searchResults.map((p) => {
                    const defUnit =
                      p.units.find((u) => u.isDefaultSell) ?? p.units[0];
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (p.productType === "WEIGHT") {
                            setWeightModalProd(p);
                          } else {
                            addToCart(p);
                          }
                          setScanInput("");
                          setSearchResults([]);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-emerald-50 flex items-center justify-between text-sm"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">
                            {p.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            Stok: {p.stockLabel}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-emerald-700 tabular-nums">
                            {formatRupiah(defUnit?.sellPrice ?? 0)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            /{defUnit?.unitName}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tombol Cepat Barang Curah / Timbangan (Beras, Terigu, Gula) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Scale className="w-4 h-4 text-amber-600" />
                  Tombol Cepat Barang Curah & Timbangan
                </h2>
                <span className="text-[11px] text-slate-500">
                  Klik untuk input Kg atau input Rupiah
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {quickWeightProducts.map((p) => {
                  const kgUnit =
                    p.units.find((u) => u.conversionToBase === 1000) ??
                    p.units[0];
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (p.productType === "WEIGHT") {
                          setWeightModalProd(p);
                          setWeightTab("kg");
                          setWeightKgInput("1");
                          setWeightRpInput("10000");
                        } else {
                          addToCart(p);
                        }
                      }}
                      className="text-left p-3 rounded-xl border border-amber-200 bg-amber-50/50 hover:bg-amber-100/70 transition space-y-1"
                    >
                      <div className="font-bold text-slate-900 text-xs line-clamp-2">
                        {p.name}
                      </div>
                      <div className="text-sm font-extrabold text-emerald-700 tabular-nums">
                        {formatRupiah(kgUnit?.sellPrice ?? 0)}
                        <span className="text-[11px] font-normal text-slate-500">
                          /{kgUnit?.unitName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Sisa: {p.stockLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Katalog Cepat Barang Kemasan */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
              <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Katalog Cepat Barang Kemasan (Klik untuk Tambah)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {products
                  .filter((p) => p.productType === "PACKAGED")
                  .slice(0, 8)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-xs text-slate-900">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Stok: {p.stockLabel}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {p.units.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => addToCart(p, u.id, 1)}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-600 hover:text-white border border-slate-200 text-xs font-semibold text-slate-800 transition"
                          >
                            + {u.unitName} ({formatRupiah(u.sellPrice)})
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {/* KOLOM KANAN: PELANGGAN, KERANJANG & PEMBAYARAN */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
            {/* Pilih Pelanggan */}
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-2">
              <label className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> Pelanggan (Pilih Warung/Agen untuk Harga Grosir & Bon)
              </label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
              >
                <option value="">Pembeli Umum (Harga Eceran / Semi-Grosir)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} [{c.tier}] — Sisa Plafon Bon:{" "}
                    {formatRupiah(c.availableCredit)}
                  </option>
                ))}
              </select>
              {selectedCustomer && (
                <div className="text-[11px] text-slate-600 flex justify-between px-1">
                  <span>
                    Bon Aktif: <strong className="text-amber-700">{formatRupiah(selectedCustomer.activeDebt)}</strong>
                  </span>
                  <span>
                    Plafon: <strong>{formatRupiah(selectedCustomer.creditLimit)}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* Daftar Keranjang */}
            <div className="p-4 divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
              {computedCart.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Keranjang masih kosong. Scan barcode atau klik tombol cepat di sebelah kiri.
                </div>
              ) : (
                computedCart.map((line, idx) => (
                  <div key={line.key} className="py-3 first:pt-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">
                          {line.product.name}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <span>{formatRupiah(line.appliedPrice)}/{line.unit.unitName}</span>
                          {line.isTiered && (
                            <span className="text-[10px] font-bold bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                              Harga Grosir!
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-extrabold text-sm text-slate-900 tabular-nums">
                          {formatRupiah(line.subtotal)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={line.unitId}
                        onChange={(e) => {
                          const next = [...cart];
                          next[idx] = {
                            ...cart[idx],
                            unitId: Number(e.target.value),
                          };
                          setCart(next);
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold"
                      >
                        {line.product.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.unitName}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const step =
                              line.product.productType === "WEIGHT" ? 0.5 : 1;
                            const nextVal = Number(
                              (line.qtyUnit - step).toFixed(3)
                            );
                            if (nextVal <= 0) {
                              setCart(cart.filter((c) => c.key !== line.key));
                            } else {
                              const next = [...cart];
                              next[idx] = { ...cart[idx], qtyUnit: nextVal };
                              setCart(next);
                            }
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={line.qtyUnit}
                          onChange={(e) => {
                            const val = Math.max(0.01, Number(e.target.value) || 0.01);
                            const next = [...cart];
                            next[idx] = { ...cart[idx], qtyUnit: val };
                            setCart(next);
                          }}
                          className="w-16 text-center py-1 rounded-lg border border-slate-200 text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const step =
                              line.product.productType === "WEIGHT" ? 0.5 : 1;
                            const next = [...cart];
                            next[idx] = {
                              ...cart[idx],
                              qtyUnit: Number((line.qtyUnit + step).toFixed(3)),
                            };
                            setCart(next);
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCart(cart.filter((c) => c.key !== line.key))
                          }
                          className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg ml-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Total & Panel Pembayaran */}
            <div className="p-4 border-t border-slate-200 bg-slate-50/60 space-y-4">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-semibold tabular-nums">
                    {formatRupiah(subtotalAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span className="text-xs">
                    Diskon Nota (Rp){!isOwner ? " 🔒" : ""}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={subtotalAmount}
                    value={notaDiscount}
                    onChange={(e) =>
                      setNotaDiscount(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-28 px-2 py-1 rounded-lg border border-slate-300 bg-white text-right text-xs font-bold"
                  />
                </div>
                <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
                  <span className="font-bold text-slate-900">TOTAL BAYAR</span>
                  <span className="text-2xl font-extrabold text-emerald-700 tabular-nums">
                    {formatRupiah(grandTotal)}
                  </span>
                </div>
              </div>

              {/* Pilihan Metode Bayar */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { key: "CASH", label: "Tunai", icon: Wallet },
                  { key: "QRIS", label: "QRIS", icon: QrCode },
                  { key: "BON", label: "Ngutang", icon: HandCoins },
                  { key: "MIX", label: "Campur", icon: Plus },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        setPayMode(m.key as "CASH" | "QRIS" | "BON" | "MIX");
                        setPosError(null);
                      }}
                      className={`py-2 px-2 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                        payMode === m.key
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {/* Input Dinamis sesuai Metode Bayar */}
              {payMode === "CASH" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Uang Diterima (Rp)</span>
                    <button
                      type="button"
                      onClick={() => setCashReceived(grandTotal)}
                      className="text-emerald-700 hover:underline"
                    >
                      Uang Pas
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={cashReceived || ""}
                    placeholder={String(grandTotal)}
                    onChange={(e) =>
                      setCashReceived(Number(e.target.value) || 0)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-base font-bold tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[20000, 50000, 100000, 200000].map((nom) => (
                      <button
                        key={nom}
                        type="button"
                        onClick={() => setCashReceived(nom)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold hover:bg-slate-100"
                      >
                        {formatRupiah(nom)}
                      </button>
                    ))}
                  </div>
                  {cashReceived > grandTotal && (
                    <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-900 flex justify-between text-sm font-bold">
                      <span>Kembalian:</span>
                      <span className="tabular-nums">
                        {formatRupiah(cashReceived - grandTotal)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {payMode === "QRIS" && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                  Klik tombol di bawah untuk memunculkan <strong>QRIS Dinamis ({formatRupiah(grandTotal)})</strong> di layar + mengaktifkan <strong>Soundbox Laptop</strong>.
                </div>
              )}

              {payMode === "BON" && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                  <div className="font-bold text-amber-900">
                    Ngutang Penuh: {formatRupiah(grandTotal)}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-amber-800">Jatuh Tempo:</span>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-semibold"
                    />
                  </div>
                </div>
              )}

              {payMode === "MIX" && (
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        Bayar Tunai (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mixCash}
                        onChange={(e) => setMixCash(Number(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        Bayar QRIS (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mixQris}
                        onChange={(e) => setMixQris(Number(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between font-bold text-amber-800 pt-1">
                    <span>Sisa jadi Bon / Tempo:</span>
                    <span className="tabular-nums">
                      {formatRupiah(mixRemainingBon)}
                    </span>
                  </div>
                  {mixRemainingBon > 0 && (
                    <div className="flex items-center justify-between">
                      <span>Jatuh Tempo Bon:</span>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-semibold"
                      />
                    </div>
                  )}
                </div>
              )}

              {posError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{posError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={submitting || computedCart.length === 0}
                onClick={handleCheckoutClick}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-base shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 transition"
              >
                {submitting && <Loader2 className="w-5 h-5 animate-spin" />}
                {payMode === "QRIS" || (payMode === "MIX" && mixQris > 0)
                  ? `Tampilkan QRIS ${formatRupiah(
                      payMode === "QRIS" ? grandTotal : mixQris
                    )}`
                  : payMode === "BON"
                    ? `Catat Bon ${formatRupiah(grandTotal)}`
                    : `Proses Bayar ${formatRupiah(grandTotal)}`}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* TAB RIWAYAT NOTA & VOID */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nota & Waktu</th>
                  <th className="px-4 py-3">Pelanggan & Kasir</th>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3 text-right">Total & Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((s) => (
                  <tr
                    key={s.id}
                    className={s.status === "VOID" ? "bg-rose-50/40 opacity-75" : ""}
                  >
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <div className="font-mono font-bold text-xs text-slate-900">
                        {s.invoiceNo}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTimeIndo(s.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-xs">
                      <div className="font-semibold text-slate-800">
                        {s.customer?.name ?? "Pembeli Umum"}
                      </div>
                      <div className="text-slate-400">Kasir: {s.user.name}</div>
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-slate-600">
                      {s.items.map((it) => (
                        <div key={it.id}>
                          • {it.product.name} ({it.qtyUnitX1000 / 1000}{" "}
                          {it.unitNameSnapshot})
                        </div>
                      ))}
                      {s.voidReason && (
                        <div className="text-rose-700 font-semibold mt-1">
                          Dibatalkan: {s.voidReason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      <div className="font-bold text-slate-900 tabular-nums">
                        {formatRupiah(s.totalAmount)}
                      </div>
                      <span
                        className={`inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          s.status === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : s.status === "VOID"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {s.status === "PAID"
                          ? "LUNAS"
                          : s.status === "VOID"
                            ? "VOID / BATAL"
                            : `BON ${formatRupiah(s.remainingDebt)}`}
                      </span>
                      {s.dueDate && s.remainingDebt > 0 && (
                        <div className="text-[10px] text-amber-700">
                          Tempo: {formatDateIndo(s.dueDate)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptData({ store: storeInfo, sale: s })
                          }
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                          title="Cetak Ulang Struk"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {s.status !== "VOID" && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTarget(s);
                              setVoidReason("");
                            }}
                            className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600"
                            title="Batal / Void Nota (Kembalikan Stok FEFO)"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL BARANG TIMBANGAN (INPUT KG ATAU INPUT RUPIAH) */}
      {weightModalProd && (() => {
        const kgUnit =
          weightModalProd.units.find((u) => u.conversionToBase === 1000) ??
          weightModalProd.units[0];
        const pricePerKg = kgUnit?.sellPrice ?? 0;
        const gramsFromRp = calculateGramsFromRupiah(
          Number(weightRpInput) || 0,
          pricePerKg
        );
        const rpFromKg = calculateRupiahFromGrams(
          Math.round((Number(weightKgInput) || 0) * 1000),
          pricePerKg
        );

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">
                    {weightModalProd.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Harga: <strong>{formatRupiah(pricePerKg)} / Kg</strong> • Stok:{" "}
                    {weightModalProd.stockLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWeightModalProd(null)}
                  className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setWeightTab("kg")}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    weightTab === "kg"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500"
                  }`}
                >
                  Input Berat (Kg)
                </button>
                <button
                  type="button"
                  onClick={() => setWeightTab("rupiah")}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    weightTab === "rupiah"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500"
                  }`}
                >
                  Beli Nominal Rupiah
                </button>
              </div>

              {weightTab === "kg" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {["0.25", "0.5", "1", "2", "5"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setWeightKgInput(k)}
                        className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-bold text-amber-900"
                      >
                        {k.replace(".", ",")} kg
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={0.05}
                    step="any"
                    value={weightKgInput}
                    onChange={(e) => setWeightKgInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-emerald-500 text-xl font-extrabold text-center"
                  />
                  <div className="p-3 rounded-xl bg-emerald-50 text-center">
                    <div className="text-xs text-emerald-700">Total Harga</div>
                    <div className="text-2xl font-extrabold text-emerald-800 tabular-nums">
                      {formatRupiah(rpFromKg)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const kg = Number(weightKgInput) || 0;
                      if (kg > 0) addToCart(weightModalProd, kgUnit.id, kg);
                      setWeightModalProd(null);
                    }}
                    className="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm"
                  >
                    Masukkan ke Keranjang
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {["5000", "10000", "15000", "20000", "50000"].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setWeightRpInput(r)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-900"
                      >
                        {formatRupiah(Number(r))}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={weightRpInput}
                    onChange={(e) => setWeightRpInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-emerald-500 text-xl font-extrabold text-center"
                  />
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-center">
                    <div className="text-xs font-semibold text-amber-800">
                      Berat yang Harus Ditimbang di Timbangan:
                    </div>
                    <div className="text-3xl font-extrabold text-amber-900 tabular-nums mt-0.5">
                      {gramsFromRp} gram
                    </div>
                    <div className="text-xs text-amber-700">
                      ({(gramsFromRp / 1000).toFixed(3).replace(".", ",")} kg)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (gramsFromRp > 0) {
                        addToCart(
                          weightModalProd,
                          kgUnit.id,
                          Number((gramsFromRp / 1000).toFixed(3))
                        );
                      }
                      setWeightModalProd(null);
                    }}
                    className="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm"
                  >
                    Masukkan {gramsFromRp} gram ke Keranjang
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* MODAL SCAN-LALU-TAMBAH CEPAT (5 DETIK) */}
      {quickAddBarcode && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-slate-900">
                  Barcode Baru! Tambah Cepat 5 Detik
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  Barcode: {quickAddBarcode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickAddBarcode(null)}
                className="p-1 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleQuickAddSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nama Barang *
                </label>
                <input
                  required
                  autoFocus
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Contoh: Kecap Manis ABC 135ml"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Harga Jual Pcs (Rp) *
                  </label>
                  <input
                    required
                    type="number"
                    min={100}
                    value={quickPrice || ""}
                    onChange={(e) => setQuickPrice(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Perkiraan Stok (Pcs)
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={quickInitQty}
                    onChange={(e) =>
                      setQuickInitQty(Number(e.target.value) || 1)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={quickSaving}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
              >
                {quickSaving
                  ? "Menyimpan..."
                  : "Simpan & Langsung Masuk Keranjang"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL QRIS DINAMIS + SOUNDBOX */}
      {qrisModalAmount !== null && (
        <QrisSoundboxModal
          amount={qrisModalAmount}
          isOwner={isOwner}
          onClose={() => setQrisModalAmount(null)}
          onConfirmed={async (qrisInboxId) => {
            const pays: Array<{
              method: "CASH" | "QRIS" | "TRANSFER";
              amount: number;
              cashReceived?: number;
              qrisInboxId?: number | null;
            }> = [];
            if (payMode === "MIX" && mixCash > 0) {
              pays.push({
                method: "CASH",
                amount: mixCash,
                cashReceived: mixCash,
              });
            }
            pays.push({
              method: "QRIS",
              amount: qrisModalAmount,
              qrisInboxId,
            });
            await submitSaleTransaction(pays);
          }}
        />
      )}

      {/* MODAL VOID NOTA */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-rose-800 text-base">
              Batal / Void Nota {voidTarget.invoiceNo}
            </h3>
            <p className="text-xs text-slate-600">
              Stok barang dari nota ini ({formatRupiah(voidTarget.totalAmount)}) akan dikembalikan persis ke batch expired asalnya.
            </p>
            <input
              autoFocus
              type="text"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Alasan pembatalan (misal: pembeli batal / salah scan)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={!voidReason.trim()}
                onClick={() => void handleVoidSale(voidTarget)}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-50"
              >
                Batalkan Nota
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PIN OWNER */}
      {ownerPinPrompt && (
        <OwnerPinModal
          title={ownerPinPrompt.title}
          description={ownerPinPrompt.description}
          onConfirm={ownerPinPrompt.onApprove}
          onClose={() => setOwnerPinPrompt(null)}
        />
      )}

      {/* MODAL STRUK THERMAL */}
      {receiptData && (
        <ReceiptPrintModal
          receipt={receiptData}
          onClose={() => setReceiptData(null)}
        />
      )}
    </div>
  );
}
