import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { ProdukClient } from "@/components/features/products/ProdukClient";

export const dynamic = "force-dynamic";

export default async function ProdukPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "OWNER") redirect("/");

  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <ProdukClient />
    </Suspense>
  );
}
