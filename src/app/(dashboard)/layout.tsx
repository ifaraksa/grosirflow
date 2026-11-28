import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await ensureSqliteWal();
  const setting = await prisma.storeSetting.findUnique({
    where: { id: 1 },
    select: { storeName: true },
  });

  return (
    <AppShell
      user={user}
      storeName={setting?.storeName ?? "GrosirFlow Mart"}
    >
      {children}
    </AppShell>
  );
}
