import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { GudangClient } from "@/components/features/warehouse/GudangClient";

export const dynamic = "force-dynamic";

export default async function GudangPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "OWNER") redirect("/");
  return <GudangClient />;
}
