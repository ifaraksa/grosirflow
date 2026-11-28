import { NextResponse } from "next/server";
import { prisma, ensureSqliteWal } from "@/core/db";

export async function GET() {
  try {
    await ensureSqliteWal();
    const [users, setting] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, name: true, role: true },
        orderBy: [{ role: "desc" }, { id: "asc" }],
      }),
      prisma.storeSetting.findUnique({
        where: { id: 1 },
        select: { storeName: true, storeAddress: true },
      }),
    ]);

    return NextResponse.json({
      storeName: setting?.storeName ?? "Toko Sembako Berkah",
      storeAddress: setting?.storeAddress ?? "",
      users,
    });
  } catch (error) {
    console.error("Error GET /api/auth/users:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar pengguna." },
      { status: 500 }
    );
  }
}
