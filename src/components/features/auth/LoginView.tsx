"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Store,
  ShieldCheck,
  UserCheck,
  Delete,
  Lock,
  Loader2,
  AlertCircle,
  Zap,
} from "lucide-react";
import { useI18n } from "@/i18n/LanguageProvider";
import { LanguageToggle } from "@/components/layout/LanguageToggle";

interface LoginUserOption {
  id: number;
  name: string;
  role: "OWNER" | "CASHIER";
}

export function LoginView() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const [storeName, setStoreName] = useState("GrosirFlow Mart");
  const [storeAddress, setStoreAddress] = useState("");
  const [users, setUsers] = useState<LoginUserOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [pin, setPin] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/users")
      .then((res) => res.json())
      .then((data) => {
        if (data.storeName) setStoreName(data.storeName);
        if (data.storeAddress) setStoreAddress(data.storeAddress);
        if (Array.isArray(data.users) && data.users.length > 0) {
          setUsers(data.users);
          setSelectedUserId(data.users[0].id);
        }
      })
      .catch(() => {
        setError(
          locale === "en"
            ? "Cannot connect to local SQLite database."
            : "Gagal terhubung ke database lokal."
        );
      })
      .finally(() => setLoadingUsers(false));
  }, [locale]);

  const handleQuickDemo = async (role: "OWNER" | "CASHIER") => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        setError("Quick demo login failed.");
        return;
      }
      router.replace("/");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = useCallback(
    async (pinValue: string) => {
      if (!selectedUserId || pinValue.length < 4 || submitting) return;
      setSubmitting(true);
      setError(null);

      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: selectedUserId, pin: pinValue }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Invalid PIN.");
          setPin("");
          return;
        }
        router.replace("/");
        router.refresh();
      } catch {
        setError("Connection error.");
      } finally {
        setSubmitting(false);
      }
    },
    [selectedUserId, submitting, router]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      setError(null);
      setPin((prev) => {
        if (prev.length >= 6) return prev;
        const next = prev + digit;
        if (next.length === 6) void handleSubmit(next);
        return next;
      });
    },
    [handleSubmit]
  );

  const backspace = useCallback(() => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (loadingUsers || submitting) return;
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        backspace();
      } else if (e.key === "Enter" && pin.length >= 4) {
        e.preventDefault();
        void handleSubmit(pin);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loadingUsers, submitting, appendDigit, backspace, handleSubmit, pin]);

  const selectedUser = users.find((u) => u.id === selectedUserId);

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200/20">
        {/* Left Panel */}
        <div className="bg-slate-50 p-6 sm:p-8 flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-200">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 bg-emerald-600 text-white px-3 py-1.5 rounded-xl shadow-xs">
                <Store className="w-4 h-4" />
                <span className="font-semibold text-xs tracking-wide">
                  {t.login.badge}
                </span>
              </div>
              <LanguageToggle />
            </div>

            <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {storeName}
            </h1>
            {storeAddress && (
              <p className="mt-1 text-sm text-slate-500">{storeAddress}</p>
            )}

            {/* 1-Click Instant Portfolio Reviewer Login */}
            <div className="mt-5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-emerald-600" />
                {t.login.quickTitle}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleQuickDemo("OWNER")}
                  className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {t.login.quickOwner}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleQuickDemo("CASHIER")}
                  className="py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs"
                >
                  <UserCheck className="w-4 h-4" />
                  {t.login.quickCashier}
                </button>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                {t.login.step1}
              </p>

              {loadingUsers ? (
                <div className="flex items-center gap-2 text-slate-500 py-4">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {users.map((user) => {
                    const active = user.id === selectedUserId;
                    const isOwner = user.role === "OWNER";
                    return (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => {
                          setSelectedUserId(user.id);
                          setPin("");
                          setError(null);
                        }}
                        className={`w-full text-left p-3.5 rounded-2xl border-2 transition-all flex items-center gap-3.5 ${
                          active
                            ? "border-emerald-600 bg-emerald-50/70 shadow-xs"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white ${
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
                          <div className="font-semibold text-sm text-slate-900 truncate">
                            {user.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {isOwner ? t.login.ownerDesc : t.login.cashierDesc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-slate-200 text-xs text-slate-500">
            {t.login.defaultPins}
          </div>
        </div>

        {/* Right Panel: PIN Keypad */}
        <div className="p-6 sm:p-8 flex flex-col justify-center bg-white">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              {t.login.step2}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {selectedUser
                ? `${t.login.enteringAs} ${selectedUser.name}`
                : t.login.selectFirst}
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 mb-5">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full transition-all ${
                  idx < pin.length ? "bg-emerald-600 scale-110" : "bg-slate-200"
                }`}
              />
            ))}
          </div>

          {error && (
            <div className="mb-4 flex items-center gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto w-full">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
              <button
                key={num}
                type="button"
                disabled={submitting || !selectedUserId}
                onClick={() => appendDigit(num)}
                className="h-14 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-xl font-bold text-slate-900 transition disabled:opacity-50"
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={() => {
                setPin("");
                setError(null);
              }}
              className="h-14 rounded-2xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-600 transition disabled:opacity-40"
            >
              {t.login.clear}
            </button>

            <button
              type="button"
              disabled={submitting || !selectedUserId}
              onClick={() => appendDigit("0")}
              className="h-14 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-xl font-bold text-slate-900 transition disabled:opacity-50"
            >
              0
            </button>

            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={backspace}
              className="h-14 rounded-2xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 transition disabled:opacity-40"
              aria-label="Backspace"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            disabled={submitting || !selectedUserId || pin.length < 4}
            onClick={() => void handleSubmit(pin)}
            className="mt-5 max-w-xs mx-auto w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition flex items-center justify-center gap-2 disabled:opacity-50 shadow-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.login.checking}
              </>
            ) : (
              t.login.submit
            )}
          </button>

          <p className="text-center text-xs text-slate-400 mt-3">
            {t.login.keyboardHint}
          </p>
        </div>
      </div>
    </div>
  );
}
