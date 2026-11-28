import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { KeuanganFullClient } from "@/components/features/finance/KeuanganFullClient";

export const dynamic = "force-dynamic";

export default async function KeuanganPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <KeuanganFullClient isOwner={user.role === "OWNER"} />;
}
