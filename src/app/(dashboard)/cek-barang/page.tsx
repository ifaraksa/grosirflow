import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { CekBarangClient } from "@/components/features/lookup/CekBarangClient";

export const dynamic = "force-dynamic";

export default async function CekBarangPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <CekBarangClient isOwner={user.role === "OWNER"} />;
}
