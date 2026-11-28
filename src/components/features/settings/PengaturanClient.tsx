"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Settings,
  Store,
  QrCode,
  Users,
  ShieldAlert,
  HardDriveDownload,
  Volume2,
  Copy,
  RefreshCw,
  CheckCircle2,
  Loader2,
  Download,
  RotateCcw,
  KeyRound,
  Plus,
  Wifi,
} from "lucide-react";
import { formatDateTimeIndo, formatRupiah } from "@/core/format";
import { speakSoundboxPayment } from "@/core/soundbox";
import { useI18n } from "@/i18n/LanguageProvider";

interface StoreSettingDto {
  id: number;
  storeName: string;
  storeAddress: string;
  storePhone: string;
  receiptFooter: string;
  qrisStaticPayload: string | null;
  qrisMode: "DYNAMIC_OFFLINE" | "STATIC";
  qrisAutoComplete: boolean;
  soundboxEnabled: boolean;
  bridgeSecretToken: string;
  expiryWarnDays: number;
  expiryCriticalDays: number;
  autoBackupDir: string | null;
}

interface UserRow {
  id: number;
  name: string;
  role: "OWNER" | "CASHIER";
  isActive: boolean;
  createdAt: string;
}

interface AuditLogRow {
  id: number;
  action: string;
  entityType: string;
  entityId: number | null;
  detailsJson: string | null;
  createdAt: string;
  user: { name: string; role: string };
  approver: { name: string } | null;
}

interface BackupFileRow {
  name: string;
  sizeBytes: number;
  createdAt: string;
}

interface QrisLogRow {
  id: number;
  sourceApp: string;
  rawText: string;
  parsedAmount: number;
  status: string;
  receivedAt: string;
}

export function PengaturanClient() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<"profil" | "qris" | "users" | "audit" | "backup">("profil");
  const [setting, setSetting] = useState<StoreSettingDto | null>(null);
  const [qrisMerchantName, setQrisMerchantName] = useState<string | null>(null);
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [qrisLogs, setQrisLogs] = useState<QrisLogRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditFilter, setAuditFilter] = useState("ALL");
  const [backups, setBackups] = useState<BackupFileRow[]>([]);
  const [dbSizeBytes, setDbSizeBytes] = useState(0);
  const [dbPath, setDbPath] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Form Profil & QRIS
  const [storeName, setStoreName] = useState("");
  const [storeAddress, setStoreAddress] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [receiptFooter, setReceiptFooter] = useState("");
  const [expiryWarnDays, setExpiryWarnDays] = useState(60);
  const [expiryCriticalDays, setExpiryCriticalDays] = useState(30);
  const [qrisStaticPayload, setQrisStaticPayload] = useState("");
  const [qrisMode, setQrisMode] = useState<"DYNAMIC_OFFLINE" | "STATIC">("DYNAMIC_OFFLINE");
  const [qrisAutoComplete, setQrisAutoComplete] = useState(false);
  const [soundboxEnabled, setSoundboxEnabled] = useState(true);
  const [autoBackupDir, setAutoBackupDir] = useState("");

  // Form User baru & Ganti PIN
  const [newUserName, setNewUserName] = useState("");
  const [newUserRole, setNewUserRole] = useState<"CASHIER" | "OWNER">("CASHIER");
  const [newUserPin, setNewUserPin] = useState("");
  const [pinTargetUser, setPinTargetUser] = useState<UserRow | null>(null);
  const [updatedPin, setUpdatedPin] = useState("");

  const showToast = (m: string) => {
    setToast(m);
    setErrMsg(null);
    setTimeout(() => setToast(null), 4500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, uRes, bRes, qRes] = await Promise.all([
        fetch("/api/settings"),
        fetch("/api/users"),
        fetch("/api/backup"),
        fetch("/api/qris/bridge/inbox"),
      ]);
      const [sData, uData, bData, qData] = await Promise.all([
        sRes.json(),
        uRes.json(),
        bRes.json(),
        qRes.json(),
      ]);
      if (sData.setting) {
        const st: StoreSettingDto = sData.setting;
        setSetting(st);
        setStoreName(st.storeName);
        setStoreAddress(st.storeAddress);
        setStorePhone(st.storePhone);
        setReceiptFooter(st.receiptFooter);
        setExpiryWarnDays(st.expiryWarnDays);
        setExpiryCriticalDays(st.expiryCriticalDays);
        setQrisStaticPayload(st.qrisStaticPayload ?? "");
        setQrisMode(st.qrisMode);
        setQrisAutoComplete(st.qrisAutoComplete);
        setSoundboxEnabled(st.soundboxEnabled);
        setAutoBackupDir(st.autoBackupDir ?? "");
      }
      setQrisMerchantName(sData.qrisMerchantName ?? null);
      setLanIps(sData.lanIps ?? []);
      setUsers(uData.users ?? []);
      setBackups(bData.backups ?? []);
      setDbSizeBytes(bData.dbSizeBytes ?? 0);
      setDbPath(bData.dbPath ?? "");
      setQrisLogs(qData.recentLogs ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAudit = useCallback(async () => {
    const res = await fetch(`/api/audit-logs?action=${auditFilter}`);
    const data = await res.json();
    setAuditLogs(data.logs ?? []);
  }, [auditFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === "audit") {
      void loadAudit();
    }
  }, [tab, loadAudit]);

  const saveSettingsPatch = async (
    patch: Record<string, unknown>,
    successMessage: string
  ) => {
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || "Gagal menyimpan pengaturan.");
        return;
      }
      setSetting(data.setting);
      setQrisMerchantName(data.qrisMerchantName ?? null);
      showToast(successMessage);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserName,
          role: newUserRole,
          pin: newUserPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || "Gagal menambah akun.");
        return;
      }
      setNewUserName("");
      setNewUserPin("");
      showToast(`Akun "${data.user.name}" berhasil dibuat!`);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTargetUser) return;
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await fetch(`/api/users/${pinTargetUser.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPin: updatedPin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || "Gagal mengganti PIN.");
        return;
      }
      setPinTargetUser(null);
      setUpdatedPin("");
      showToast(`PIN untuk ${pinTargetUser.name} berhasil diganti!`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserActive = async (u: UserRow) => {
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrMsg(data.error || "Gagal mengubah status akun.");
      return;
    }
    showToast(
      `Akun ${u.name} ${!u.isActive ? "diaktifkan" : "dinonaktifkan"}.`
    );
    await loadAll();
  };

  const handleBackupNow = async () => {
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await fetch("/api/backup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || "Gagal membuat backup.");
        return;
      }
      showToast(
        `Backup "${data.backup.name}" berhasil dibuat!${
          data.externalCopiedPath
            ? ` (Ikut tersalin ke ${data.externalCopiedPath})`
            : ""
        }`
      );
      if (data.externalWarning) setErrMsg(data.externalWarning);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (filename: string) => {
    if (
      !window.confirm(
        `PULIHKAN database dari "${filename}"?\n\nData saat ini akan dicadangkan otomatis dulu (pre-restore) lalu diganti dengan isi backup ini. Lanjutkan?`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || "Gagal memulihkan backup.");
        return;
      }
      showToast(
        `Database berhasil dipulihkan dari ${filename}! (Cadangan darurat: ${data.safetyBackup})`
      );
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const primaryIp = lanIps[0] ?? "192.168.1.10";
  const bridgeUrl = `http://${primaryIp}:3000/api/qris/bridge`;
  const formatKb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

  if (loading || !setting) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" /> Memuat pengaturan toko...
      </div>
    );
  }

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
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
          <Settings className="w-6 h-6 text-emerald-600" />
          {t.pages.settingsTitle}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {t.pages.settingsSub}
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            { key: "profil", label: "Profil Toko & Wi-Fi", icon: Store },
            { key: "qris", label: "QRIS & Soundbox HP", icon: QrCode },
            { key: "users", label: "Akun & Ganti PIN", icon: Users },
            { key: "audit", label: "Audit Log Keamanan", icon: ShieldAlert },
            { key: "backup", label: "Backup & Restore DB", icon: HardDriveDownload },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setErrMsg(null);
                  setTab(t.key as typeof tab);
                }}
                className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition ${
                  tab === t.key
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {errMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium">
          {errMsg}
        </div>
      )}

      {/* TAB 1: PROFIL TOKO & AKSES HP WI-FI RUMAH */}
      {tab === "profil" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveSettingsPatch(
                {
                  storeName,
                  storeAddress,
                  storePhone,
                  receiptFooter,
                  expiryWarnDays,
                  expiryCriticalDays,
                },
                "Profil toko & pengaturan alert expired berhasil disimpan!"
              );
            }}
            className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4"
          >
            <h2 className="font-bold text-slate-900">Identitas Toko & Struk</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nama Toko (Tampil di Header & Struk Thermal)
                </label>
                <input
                  required
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Alamat Toko
                </label>
                <input
                  type="text"
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  No. Telepon / WhatsApp Toko
                </label>
                <input
                  type="text"
                  value={storePhone}
                  onChange={(e) => setStorePhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Catatan Kaki Struk
                </label>
                <textarea
                  rows={2}
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Batas Alert Expired Merah / Kritis (Hari)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={expiryCriticalDays}
                  onChange={(e) =>
                    setExpiryCriticalDays(Number(e.target.value) || 30)
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Batas Alert Expired Kuning / Waspada (Hari)
                </label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={expiryWarnDays}
                  onChange={(e) =>
                    setExpiryWarnDays(Number(e.target.value) || 60)
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
              >
                {saving ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
            </div>
          </form>

          {/* Info Akses dari HP via Wi-Fi Rumah */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
              <Wifi className="w-5 h-5" />
              Akses dari HP di Wi-Fi Rumah
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Selama laptop ini menyala dan HP-mu tersambung ke <strong>Wi-Fi rumah yang sama</strong>, kamu bisa buka Dashboard Owner, cek stok, atau stok opname di gudang langsung dari browser HP lewat alamat di bawah:
            </p>
            <div className="space-y-2">
              {lanIps.length === 0 ? (
                <div className="text-xs text-slate-500 font-mono bg-slate-100 p-3 rounded-xl">
                  http://localhost:3000
                </div>
              ) : (
                lanIps.map((ip) => (
                  <div
                    key={ip}
                    className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5"
                  >
                    <code className="text-xs font-mono font-bold text-emerald-900">
                      http://{ip}:3000
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(`http://${ip}:3000`);
                        showToast(`Disalin: http://${ip}:3000`);
                      }}
                      className="p-1.5 rounded-lg bg-white text-emerald-700 border border-emerald-200"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Tips: Atur <strong>Static IP</strong> untuk laptop ini di router Wi-Fi rumah agar alamat di atas tidak berubah setelah mati lampu.
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: QRIS DINAMIS, SOUNDBOX & MACRODROID HP */}
      {tab === "qris" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Pengaturan QRIS Statis -> Dinamis */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveSettingsPatch(
                  {
                    qrisStaticPayload: qrisStaticPayload.trim() || null,
                    qrisMode,
                    qrisAutoComplete,
                    soundboxEnabled,
                  },
                  "Konfigurasi QRIS & Soundbox berhasil disimpan!"
                );
              }}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900">
                  Kode QRIS Merchant & Soundbox Laptop
                </h2>
                <button
                  type="button"
                  onClick={() => speakSoundboxPayment(169000, "QRIS", locale)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-4 h-4" />{" "}
                  {locale === "en" ? "Test Voice" : "Tes Suara"}
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kode Teks QRIS Statis GoPay / Bank Milikmu
                </label>
                <textarea
                  rows={3}
                  value={qrisStaticPayload}
                  onChange={(e) => setQrisStaticPayload(e.target.value)}
                  placeholder="Scan papan QRIS statismu pakai scanner 2D / aplikasi QR reader teks (diawali 000201010211...), lalu tempel di sini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs"
                />
                {qrisMerchantName ? (
                  <div className="mt-1.5 text-xs font-bold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" />
                    QRIS Valid! Nama Merchant Terdeteksi: {qrisMerchantName}
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-amber-700">
                    Belum diisi — kasir sementara memakai Mode QRIS Demo.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Mode Tampilan QRIS di Kasir
                </label>
                <select
                  value={qrisMode}
                  onChange={(e) =>
                    setQrisMode(e.target.value as "DYNAMIC_OFFLINE" | "STATIC")
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
                >
                  <option value="DYNAMIC_OFFLINE">
                    QRIS Dinamis Offline (Nominal Terkunci Otomatis — Rekomendasi)
                  </option>
                  <option value="STATIC">
                    QRIS Statis Asli (Pembeli Ketik Nominal Sendiri)
                  </option>
                </select>
              </div>

              <div className="space-y-2.5 text-sm">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={soundboxEnabled}
                    onChange={(e) => setSoundboxEnabled(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span>Aktifkan Suara Soundbox Bahasa Indonesia dari speaker laptop</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qrisAutoComplete}
                    onChange={(e) => setQrisAutoComplete(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span>
                    Otomatis selesaikan transaksi saat notif HP cocok *(kalau dimatikan, bunyi dulu lalu 1 klik selesai — lebih aman)*
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
              >
                {saving ? "Menyimpan..." : "Simpan Pengaturan QRIS"}
              </button>
            </form>

            {/* Panduan Setup MacroDroid HP GoPay Merchant */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
              <h2 className="font-bold text-slate-900">
                Panduan Jembatan Soundbox HP (MacroDroid)
              </h2>
              <p className="text-xs text-slate-600">
                Pasang aplikasi <strong>MacroDroid</strong> di HP Android yang login <strong>GoPay Merchant</strong> (sambung Wi-Fi rumah & matikan penghemat baterai), lalu buat 1 Macro:
              </p>

              <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-4">
                <li>
                  <strong>Trigger:</strong> <em>Notification Received</em> → pilih khusus aplikasi <strong>GoPay Merchant</strong> saja (jangan WA/SMS!).
                </li>
                <li>
                  <strong>Action:</strong> <em>HTTP Request</em> → Method <strong>POST</strong> ke URL lokal laptop:
                  <div className="mt-1 flex items-center gap-1.5 bg-slate-100 p-2 rounded-lg font-mono text-[11px]">
                    <span className="truncate flex-1">{bridgeUrl}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(bridgeUrl);
                        showToast("URL Bridge disalin!");
                      }}
                      className="text-emerald-700 font-bold"
                    >
                      Salin
                    </button>
                  </div>
                </li>
                <li>
                  <strong>Header:</strong> tambahkan{" "}
                  <code>x-bridge-token</code> dengan nilai token rahasia ini:
                  <div className="mt-1 flex items-center gap-1.5 bg-amber-50 border border-amber-200 p-2 rounded-lg font-mono text-[11px]">
                    <span className="truncate flex-1">
                      {setting.bridgeSecretToken}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          setting.bridgeSecretToken
                        );
                        showToast("Token rahasia disalin!");
                      }}
                      className="text-amber-900 font-bold"
                    >
                      Salin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            "Buat token baru? Token lama di HP harus diperbarui."
                          )
                        ) {
                          void saveSettingsPatch(
                            { regenerateBridgeToken: true },
                            "Token jembatan QRIS diperbarui!"
                          );
                        }
                      }}
                      className="text-slate-500 hover:text-slate-900"
                      title="Regenerate Token"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
                <li>
                  <strong>Content-Type:</strong> <code>application/json</code> dengan isi Body:
                  <pre className="mt-1 bg-slate-900 text-emerald-300 p-2.5 rounded-lg font-mono text-[11px] overflow-x-auto">
{`{"sourceApp":"GoPay Merchant","rawText":"{not_text}"}`}
                  </pre>
                </li>
                <li>
                  Simpan Macro! Setiap ada uang masuk GoPay, laptop otomatis bunyi Soundbox dalam 1–2 detik.
                </li>
              </ol>
            </div>
          </div>

          {/* Log Notifikasi QRIS Masuk */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
              Log Notifikasi QRIS Masuk Terbaru (Untuk Rekonsiliasi Sore Hari)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Waktu</th>
                    <th className="px-4 py-2.5">Sumber</th>
                    <th className="px-4 py-2.5">Teks Notifikasi Asli</th>
                    <th className="px-4 py-2.5 text-right">Nominal Terbaca</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {qrisLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        Belum ada notifikasi QRIS masuk.
                      </td>
                    </tr>
                  ) : (
                    qrisLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                          {formatDateTimeIndo(l.receivedAt)}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                          {l.sourceApp}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {l.rawText}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                          {formatRupiah(l.parsedAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              l.status === "MATCHED"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {l.status}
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
      )}

      {/* TAB 3: MANAJEMEN AKUN & GANTI PIN */}
      {tab === "users" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
              Daftar Akun Owner & Pegawai Kasir
            </div>
            <div className="divide-y divide-slate-100">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{u.name}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          u.role === "OWNER"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {u.role}
                      </span>
                      {!u.isActive && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          NONAKTIF
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Dibuat: {formatDateTimeIndo(u.createdAt)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPinTargetUser(u);
                        setUpdatedPin("");
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Ganti PIN
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleUserActive(u)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-600"
                    >
                      {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCreateUser}
            className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3 self-start"
          >
            <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-emerald-600" /> Tambah Akun Baru
            </h2>
            <input
              required
              type="text"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Nama (misal: Mbak Rina Kasir)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <select
              value={newUserRole}
              onChange={(e) =>
                setNewUserRole(e.target.value as "CASHIER" | "OWNER")
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            >
              <option value="CASHIER">Pegawai Kasir (Modal & Laba Tersembunyi)</option>
              <option value="OWNER">Owner (Akses Penuh)</option>
            </select>
            <input
              required
              type="password"
              inputMode="numeric"
              minLength={4}
              maxLength={6}
              value={newUserPin}
              onChange={(e) =>
                setNewUserPin(e.target.value.replace(/[^0-9]/g, ""))
              }
              placeholder="PIN 4-6 angka"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tracking-widest"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
            >
              Buat Akun
            </button>
          </form>

          {/* Modal Ganti PIN */}
          {pinTargetUser && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
              <form
                onSubmit={handleChangePin}
                className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4"
              >
                <h3 className="font-bold text-slate-900">
                  Ganti PIN: {pinTargetUser.name}
                </h3>
                <input
                  required
                  autoFocus
                  type="password"
                  inputMode="numeric"
                  minLength={4}
                  maxLength={6}
                  value={updatedPin}
                  onChange={(e) =>
                    setUpdatedPin(e.target.value.replace(/[^0-9]/g, ""))
                  }
                  placeholder="Masukkan PIN baru (4-6 angka)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-lg font-mono tracking-widest"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPinTargetUser(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving || updatedPin.length < 4}
                    className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                  >
                    Simpan PIN Baru
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AUDIT LOG KEAMANAN */}
      {tab === "audit" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900 text-sm">
                Audit Log Keamanan & Aksi Sensitif
              </h2>
              <p className="text-xs text-slate-500">
                Mencatat setiap batal nota, override plafon bon, perubahan harga, opname, dan tutup shift.
              </p>
            </div>
            <select
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-semibold"
            >
              <option value="ALL">Semua Aktivitas</option>
              <option value="VOID_SALE">Batal Nota (VOID)</option>
              <option value="OVERRIDE_CREDIT">Override Plafon Bon</option>
              <option value="PRICE_CHANGE">Perubahan Harga</option>
              <option value="STOCK_ADJUST">Penyesuaian Stok / Opname</option>
              <option value="SHIFT_CLOSE">Tutup Shift Kasir</option>
              <option value="LOGIN_FAIL">Gagal Login PIN</option>
              <option value="BACKUP_DB">Backup Database</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Waktu</th>
                  <th className="px-4 py-2.5">Aksi</th>
                  <th className="px-4 py-2.5">Pelaku & Persetujuan</th>
                  <th className="px-4 py-2.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-slate-400">
                      Belum ada log pada filter ini.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                        {formatDateTimeIndo(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {log.user.name}
                        </div>
                        {log.approver && (
                          <div className="text-[11px] text-emerald-700">
                            Disetujui PIN: {log.approver.name}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600 max-w-md break-all">
                        {log.detailsJson || "-"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: BACKUP & RESTORE DATABASE 1-KLIK */}
      {tab === "backup" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
              <h2 className="font-bold text-slate-900">
                Backup Database SQLite 1-Klik (Aman WAL)
              </h2>
              <div className="text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1">
                <div>
                  File aktif: <code className="font-mono">{dbPath}</code>
                </div>
                <div>
                  Ukuran database saat ini: <strong>{formatKb(dbSizeBytes)}</strong>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleBackupNow()}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <HardDriveDownload className="w-5 h-5" />
                )}
                Buat Backup Database Sekarang
              </button>
            </div>

            {/* Folder Salinan Tambahan (Google Drive / OneDrive / Drive Lain) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveSettingsPatch(
                  { autoBackupDir: autoBackupDir.trim() || null },
                  "Folder salinan backup tambahan disimpan!"
                );
              }}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3"
            >
              <h2 className="font-bold text-slate-900">
                Folder Cadangan Tambahan (Google Drive / OneDrive)
              </h2>
              <p className="text-xs text-slate-500">
                Jika diisi (misal folder sinkronisasi Google Drive atau OneDrive di Windows-mu), setiap kamu klik Backup, file cadangan otomatis disalin ke folder tersebut agar aman meski laptop rusak!
              </p>
              <input
                type="text"
                value={autoBackupDir}
                onChange={(e) => setAutoBackupDir(e.target.value)}
                placeholder="Contoh: C:\Users\ifaraksa\OneDrive\BackupToko"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                Simpan Lokasi Folder
              </button>
            </form>
          </div>

          {/* Daftar File Backup */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
              Riwayat File Backup di <code>data/backups/</code> ({backups.length} File)
            </div>
            {backups.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                Belum ada file backup. Klik tombol hijau di atas untuk membuat backup pertamamu!
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {backups.map((b) => (
                  <div
                    key={b.name}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-slate-900">
                        {b.name}
                      </div>
                      <div className="text-slate-500">
                        {formatDateTimeIndo(b.createdAt)} • {formatKb(b.sizeBytes)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/backup/download?file=${encodeURIComponent(b.name)}`}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Unduh (Flashdisk)
                      </a>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRestore(b.name)}
                        className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Pulihkan
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
