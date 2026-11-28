import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { MitraClient } from "@/components/features/partners/MitraClient";

export const dynamic = "force-dynamic";

export default async function MitraPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await ensureSqliteWal();
  const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });

  return (
    <MitraClient
      isOwner={user.role === "OWNER"}
      storeName={setting?.storeName ?? "GrosirFlow Mart"}
    />
  );
}
