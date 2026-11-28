import type { Metadata } from "next";
import { getServerLocale } from "@/i18n/server";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "GrosirFlow — Wholesale & Retail Grocery OS (Bilingual Demo)",
  description:
    "Local-first wholesale & retail grocery operations OS: multi-unit/multi-barcode, weighed goods, FEFO expiry ledger, offline EMVCo Dynamic QRIS + Soundbox, blind cash shifts, and RBAC.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialLocale = await getServerLocale();

  return (
    <html lang={initialLocale}>
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <LanguageProvider initialLocale={initialLocale}>
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
