"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  ShieldCheck,
  UserCheck,
  RotateCcw,
  Loader2,
} from "lucide-react";
import { useI18n } from "@/i18n/LanguageProvider";
import { LanguageToggle } from "./LanguageToggle";

export function DemoBanner({
  currentRole,
}: {
  currentRole: "OWNER" | "CASHIER";
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [switching, setSwitching] = useState(false);
  const [resetting, setResetting] = useState(false);

  const isOwner = currentRole === "OWNER";

  const handleQuickSwitch = async (targetRole: "OWNER" | "CASHIER") => {
    setSwitching(true);
    try {
      const res = await fetch("/api/demo/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: targetRole }),
      });
      if (res.ok) {
        router.push("/");
        router.refresh();
      }
    } finally {
      setSwitching(false);
    }
  };

  const handleResetDemo = async () => {
    if (!window.confirm(t.demo.resetConfirm)) return;
    setResetting(true);
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      if (res.ok) {
        router.push("/");
        router.refresh();
        window.location.reload();
      }
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="bg-slate-900 text-white border-b border-slate-800 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px] tracking-wide shrink-0">
          <Sparkles className="w-3 h-3" />
          {t.demo.badge}
        </span>
        <span className="text-slate-300 hidden md:inline truncate">
          {t.demo.hint}
        </span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled={switching || resetting}
          onClick={() => void handleQuickSwitch(isOwner ? "CASHIER" : "OWNER")}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold transition disabled:opacity-50 ${
            isOwner
              ? "bg-sky-600 hover:bg-sky-500 text-white"
              : "bg-emerald-600 hover:bg-emerald-500 text-white"
          }`}
        >
          {switching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : isOwner ? (
            <UserCheck className="w-3.5 h-3.5" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5" />
          )}
          <span>
            {switching
              ? t.demo.switching
              : isOwner
                ? t.demo.switchCashier
                : t.demo.switchOwner}
          </span>
        </button>

        <button
          type="button"
          disabled={switching || resetting}
          onClick={() => void handleResetDemo()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold transition disabled:opacity-50"
        >
          {resetting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RotateCcw className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">
            {resetting ? t.demo.resetting : t.demo.resetDemo}
          </span>
        </button>

        <LanguageToggle compact />
      </div>
    </div>
  );
}
