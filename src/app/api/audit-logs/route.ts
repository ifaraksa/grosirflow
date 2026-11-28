import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action");
    const limit = Math.min(150, Math.max(10, Number(searchParams.get("limit") ?? 80)));

    const logs = await prisma.auditLog.findMany({
      where: action && action !== "ALL" ? { action } : {},
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { name: true, role: true } },
        approver: { select: { name: true } },
      },
    });

    return NextResponse.json({ logs });
  } catch (error) {
    console.error("Error GET /api/audit-logs:", error);
    return NextResponse.json(
      { error: "Gagal memuat audit log." },
      { status: 500 }
    );
  }
}
