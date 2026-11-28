"use client";

import { useState } from "react";
import {
  Warehouse,
  PackagePlus,
  CalendarClock,
  Scale,
  ClipboardCheck,
  History,
} from "lucide-react";
import { useI18n } from "@/i18n/LanguageProvider";
import { RestockTab } from "./RestockTab";
import { ExpiredTab } from "./ExpiredTab";
import { SusutRepackTab } from "./SusutRepackTab";
import { OpnameTab } from "./OpnameTab";
import { KartuStokTab } from "./KartuStokTab";

type GudangTabKey = "restock" | "expired" | "susut" | "opname" | "kartu";

const TABS: Array<{
  key: GudangTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "restock", label: "Barang Masuk (Restok)", icon: PackagePlus },
  { key: "expired", label: "Pantauan Expired (FEFO)", icon: CalendarClock },
  { key: "susut", label: "Susut & Repack", icon: Scale },
  { key: "opname", label: "Stok Opname Parsial", icon: ClipboardCheck },
  { key: "kartu", label: "Kartu Stok", icon: History },
];

export function GudangClient() {
  const { t, locale } = useI18n();
  const isEn = locale === "en";
  const [activeTab, setActiveTab] = useState<GudangTabKey>("restock");
  const [refreshKey, setRefreshKey] = useState(0);

  const handleMutated = () => setRefreshKey((k) => k + 1);

  const tabLabels: Record<GudangTabKey, string> = {
    restock: isEn ? "Restock & Cost Alerts" : "Barang Masuk (Restok)",
    expired: isEn ? "FEFO Expiry Watchlist" : "Pantauan Expired (FEFO)",
    susut: isEn ? "Shrinkage & Repack" : "Susut & Repack",
    opname: isEn ? "Cycle Count (Opname)" : "Stok Opname Parsial",
    kartu: isEn ? "Stock Ledger" : "Kartu Stok",
  };

  return (
    <div className="space-y-6">
      {/* Header & Navigasi Tab */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Warehouse className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {t.pages.warehouseTitle}
            </h1>
            <p className="text-sm text-slate-500">
              {t.pages.warehouseSub}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {TABS.map((tb) => {
            const Icon = tb.icon;
            const active = activeTab === tb.key;
            return (
              <button
                key={tb.key}
                type="button"
                onClick={() => setActiveTab(tb.key)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${
                  active
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tabLabels[tb.key]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Konten Tab Aktif */}
      {activeTab === "restock" && <RestockTab onMutated={handleMutated} />}
      {activeTab === "expired" && <ExpiredTab onMutated={handleMutated} />}
      {activeTab === "susut" && <SusutRepackTab onMutated={handleMutated} />}
      {activeTab === "opname" && <OpnameTab onMutated={handleMutated} />}
      {activeTab === "kartu" && <KartuStokTab refreshKey={refreshKey} />}
    </div>
  );
}
