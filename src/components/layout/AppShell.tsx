"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ScanBarcode,
  ShoppingCart,
  Package,
  Warehouse,
  Users,
  Wallet,
  Settings,
  LogOut,
  Menu,
  X,
  Store,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { SessionUser } from "@/core/auth";
import { useI18n } from "@/i18n/LanguageProvider";
import { DemoBanner } from "./DemoBanner";
import { LanguageToggle } from "./LanguageToggle";

interface NavItem {
  labelKey:
    | "dashboard"
    | "lookup"
    | "pos"
    | "products"
    | "warehouse"
    | "partners"
    | "finance"
    | "settings";
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { labelKey: "dashboard", href: "/", icon: LayoutDashboard },
  { labelKey: "lookup", href: "/cek-barang", icon: ScanBarcode },
  { labelKey: "pos", href: "/kasir", icon: ShoppingCart },
  { labelKey: "products", href: "/produk", icon: Package, ownerOnly: true },
  { labelKey: "warehouse", href: "/gudang", icon: Warehouse, ownerOnly: true },
  { labelKey: "partners", href: "/mitra", icon: Users },
  { labelKey: "finance", href: "/keuangan", icon: Wallet },
  { labelKey: "settings", href: "/pengaturan", icon: Settings, ownerOnly: true },
];

export function AppShell({
  user,
  storeName,
  children,
}: {
  user: SessionUser;
  storeName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isOwner = user.role === "OWNER";
  const visibleItems = NAV_ITEMS.filter((item) => !item.ownerOnly || isOwner);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const renderNav = (onClickItem?: () => void) => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/"
            ? pathname === "/"
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onClickItem}
            className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
              active
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <span className="flex items-center gap-3">
              <Icon className="w-5 h-5 shrink-0" />
              <span>{t.nav[item.labelKey]}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-r border-slate-200 fixed inset-y-0 left-0 z-20">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-sm truncate">
              {storeName}
            </div>
            <div className="text-[11px] text-emerald-600 font-medium truncate">
              {t.common.localBadge}
            </div>
          </div>
        </div>

        {renderNav()}

        {/* Account Profile & Switch User */}
        <div className="p-3 border-t border-slate-200 bg-slate-50/70 space-y-2.5">
          <div className="flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              ID / EN
            </span>
            <LanguageToggle compact />
          </div>

          <div className="flex items-center gap-3 px-2 py-1.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 ${
                isOwner ? "bg-emerald-600" : "bg-sky-600"
              }`}
            >
              {isOwner ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <UserCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 truncate">
                {user.name}
              </div>
              <div className="text-xs text-slate-500 truncate">
                {isOwner ? t.common.ownerMode : t.common.cashierMode}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-xs font-semibold text-slate-700 transition"
          >
            <LogOut className="w-4 h-4" />
            {loggingOut ? t.common.loggingOut : t.common.logout}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white flex flex-col h-full shadow-2xl z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </div>
                <span className="font-bold text-sm text-slate-900 truncate">
                  {storeName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNav(() => setMobileOpen(false))}
            <div className="p-3 border-t border-slate-200 space-y-2">
              <div className="flex justify-center">
                <LanguageToggle />
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-50 text-rose-700 text-sm font-semibold"
              >
                <LogOut className="w-4 h-4" />
                {t.common.logout}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <DemoBanner currentRole={user.role} />

        {/* Mobile Topbar */}
        <header className="lg:hidden h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between sticky top-0 z-10">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-sm text-slate-900 truncate">
            {storeName}
          </span>
          <span
            className={`text-[11px] font-semibold px-2 py-1 rounded-full ${
              isOwner
                ? "bg-emerald-100 text-emerald-800"
                : "bg-sky-100 text-sky-800"
            }`}
          >
            {isOwner ? "OWNER" : "CASHIER"}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
