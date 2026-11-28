import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const purchases = await prisma.purchase.findMany({
      where: { paymentStatus: { in: ["PARTIAL", "UNPAID"] } },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      include: {
        supplier: true,
        payments: {
          orderBy: { paidAt: "asc" },
          include: { user: { select: { name: true } } },
        },
      },
    });

    const mapped = purchases.map((p) => ({
      ...p,
      remainingPayable: Math.max(0, p.totalAmount - p.paidAmount),
    }));

    return NextResponse.json({ debts: mapped });
  } catch (error) {
    console.error("Error GET /api/purchases/debts:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar hutang supplier." },
      { status: 500 }
    );
  }
}
