import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { KasirClient } from "@/components/features/pos/KasirClient";

export const dynamic = "force-dynamic";

export default async function KasirPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await ensureSqliteWal();
  const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });

  return (
    <KasirClient
      isOwner={user.role === "OWNER"}
      storeInfo={{
        storeName: setting?.storeName ?? "GrosirFlow Mart",
        storeAddress: setting?.storeAddress ?? "",
        storePhone: setting?.storePhone ?? "",
        receiptFooter: setting?.receiptFooter ?? "",
      }}
    />
  );
}
