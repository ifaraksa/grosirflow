"use client";

import { useState, useEffect, useRef } from "react";
import {
  QrCode,
  Volume2,
  CheckCircle2,
  Loader2,
  X,
  AlertTriangle,
  Radio,
} from "lucide-react";
import { formatRupiah } from "@/core/format";
import { speakSoundboxPayment, terbilangRupiah } from "@/core/soundbox";
import { useI18n } from "@/i18n/LanguageProvider";

interface QrisGenerateResponse {
  mode: string;
  isDemo: boolean;
  amount: number;
  merchantName: string;
  dataUrl: string;
  soundboxEnabled: boolean;
  qrisAutoComplete: boolean;
  sinceInboxId: number;
}

export function QrisSoundboxModal({
  amount,
  isOwner,
  title,
  onConfirmed,
  onClose,
}: {
  amount: number;
  isOwner: boolean;
  title?: string;
  onConfirmed: (qrisInboxId: number | null) => Promise<void> | void;
  onClose: () => void;
}) {
  const { locale, bi } = useI18n();
  const [qris, setQris] = useState<QrisGenerateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detectedLog, setDetectedLog] = useState<{
    id: number;
    sourceApp: string;
    rawText: string;
    parsedAmount: number;
  } | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const spokeRef = useRef(false);
  const confirmingRef = useRef(false);

  const modalTitle =
    title ?? bi("Pembayaran QRIS Dinamis", "Dynamic QRIS Payment");

  // 1. Generate Offline EMVCo Dynamic QRIS from local server
  useEffect(() => {
    setLoading(true);
    fetch("/api/qris/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setError(data.error);
        } else {
          setQris(data);
        }
      })
      .catch(() =>
        setError(
          bi(
            "Gagal membuat QRIS lokal.",
            "Failed to generate local dynamic QRIS."
          )
        )
      )
      .finally(() => setLoading(false));
  }, [amount, bi]);

  // 2. Poll local LAN merchant notification bridge every 1.5 seconds
  useEffect(() => {
    if (!qris || detectedLog) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/qris/bridge/inbox?sinceId=${qris.sinceInboxId}&expectedAmount=${amount}`
        );
        const data = await res.json();
        if (data.matchedLog) {
          setDetectedLog(data.matchedLog);
          if (!spokeRef.current) {
            spokeRef.current = true;
            if (qris.soundboxEnabled) {
              speakSoundboxPayment(amount, "QRIS", locale);
            }
          }
          if (qris.qrisAutoComplete && !confirmingRef.current) {
            confirmingRef.current = true;
            setConfirming(true);
            try {
              await onConfirmed(data.matchedLog.id);
            } catch {
              confirmingRef.current = false;
              setConfirming(false);
            }
          }
        }
      } catch {
        // Ignore transient offline errors
      }
    }, 1500);

    return () => clearInterval(timer);
  }, [qris, amount, detectedLog, onConfirmed, locale]);

  // Simulate incoming merchant notification (Owner or portfolio demo test)
  const handleSimulateMerchantNotif = async () => {
    setSimulating(true);
    try {
      await fetch("/api/qris/bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceApp: bi(
            "GoPay Merchant (Simulasi)",
            "Merchant App (Simulation)"
          ),
          rawText: `Pembayaran QRIS diterima sebesar ${formatRupiah(amount)}`,
        }),
      });
    } finally {
      setSimulating(false);
    }
  };

  const handleConfirmClick = async (manual: boolean) => {
    if (confirmingRef.current || confirming) return;
    confirmingRef.current = true;
    setConfirming(true);
    try {
      if (manual && !spokeRef.current && qris?.soundboxEnabled) {
        spokeRef.current = true;
        speakSoundboxPayment(amount, "QRIS", locale);
      }
      await onConfirmed(detectedLog?.id ?? null);
    } finally {
      confirmingRef.current = false;
      setConfirming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-indigo-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                {modalTitle}
              </h3>
              <p className="text-xs text-indigo-700 font-medium">
                {qris?.mode === "STATIC"
                  ? bi("QRIS Statis Lokal", "Local Static QRIS")
                  : bi(
                      "QRIS Dinamis Offline • Nominal Terkunci",
                      "Offline EMVCo Dynamic QRIS • Amount Locked"
                    )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 text-center space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-2 text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <span className="text-sm">
                {bi("Menyiapkan QRIS Dinamis...", "Generating Dynamic QRIS...")}
              </span>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-rose-50 text-rose-700 text-sm">
              {error}
            </div>
          ) : qris ? (
            <>
              {qris.isDemo && (
                <div className="text-left text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>{bi("Mode QRIS Demo:", "Demo QRIS Mode:")}</strong>{" "}
                    {bi(
                      "Gunakan tombol simulasi di bawah untuk menguji deteksi Soundbox otomatis, atau masukkan QRIS merchant asli di menu Pengaturan.",
                      "Click the simulation button below to test instant Soundbox detection, or configure a real merchant QRIS string in Settings."
                    )}
                  </span>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  {qris.merchantName}
                </div>
                <div className="text-3xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatRupiah(amount)}
                </div>
                <div className="text-xs text-slate-500 capitalize mt-0.5">
                  ({terbilangRupiah(amount)})
                </div>
              </div>

              {/* Dynamic EMVCo QRIS Image */}
              <div className="inline-block p-3 bg-white rounded-2xl border-2 border-slate-200 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qris.dataUrl}
                  alt="Dynamic EMVCo QRIS"
                  className="w-56 h-56 mx-auto"
                />
              </div>

              {/* Soundbox / LAN Notification Bridge Status */}
              {detectedLog ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border-2 border-emerald-500 text-emerald-900 space-y-1 animate-pulse">
                  <div className="font-extrabold text-sm flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    {bi(
                      `Pembayaran ${formatRupiah(detectedLog.parsedAmount)} Terdeteksi!`,
                      `Payment of ${formatRupiah(detectedLog.parsedAmount)} Detected!`
                    )}
                  </div>
                  <div className="text-xs text-emerald-700">
                    {bi("Sumber:", "Source:")} {detectedLog.sourceApp} —{" "}
                    {bi("Soundbox aktif", "Soundbox active")}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-center gap-2">
                  <Radio className="w-4 h-4 text-amber-600 animate-pulse" />
                  {bi(
                    `Menunggu pembayaran QRIS ${formatRupiah(amount)}...`,
                    `Waiting for ${formatRupiah(amount)} QRIS payment...`
                  )}
                </div>
              )}

              {/* Confirm Actions */}
              <div className="space-y-2 pt-1">
                {detectedLog ? (
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => void handleConfirmClick(false)}
                    className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"
                  >
                    {confirming ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5" />
                    )}
                    {bi(
                      "Selesaikan Transaksi (Lunas QRIS)",
                      "Complete Transaction (QRIS Paid)"
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => void handleConfirmClick(true)}
                    className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"
                  >
                    {confirming ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                    {bi(
                      "Konfirmasi Lunas Manual & Bunyikan Soundbox",
                      "Confirm Manually & Play Soundbox"
                    )}
                  </button>
                )}

                {isOwner && !detectedLog && (
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={() => void handleSimulateMerchantNotif()}
                    className="w-full py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold transition"
                  >
                    {simulating
                      ? bi(
                          "Mengirim sinyal simulasi...",
                          "Sending simulated notification..."
                        )
                      : bi(
                          "Simulasi Notif GoPay Masuk (Tes Soundbox)",
                          "Simulate Incoming QRIS Payment (Test Soundbox)"
                        )}
                  </button>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
