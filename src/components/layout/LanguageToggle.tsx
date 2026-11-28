"use client";

import { Globe } from "lucide-react";
import { useI18n } from "@/i18n/LanguageProvider";

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale } = useI18n();

  return (
    <div
      className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-0.5 border border-slate-200"
      role="group"
      aria-label="Language switcher"
    >
      {!compact && (
        <Globe className="w-3.5 h-3.5 text-slate-500 ml-1.5 mr-0.5 hidden sm:inline" />
      )}
      <button
        type="button"
        onClick={() => setLocale("id")}
        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${
          locale === "id"
            ? "bg-emerald-600 text-white shadow-xs"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => setLocale("en")}
        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${
          locale === "en"
            ? "bg-emerald-600 text-white shadow-xs"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        EN
      </button>
    </div>
  );
}
