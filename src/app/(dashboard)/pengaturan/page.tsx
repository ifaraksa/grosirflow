import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { PengaturanClient } from "@/components/features/settings/PengaturanClient";

export const dynamic = "force-dynamic";

export default async function PengaturanPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "OWNER") redirect("/");
  return <PengaturanClient />;
}
