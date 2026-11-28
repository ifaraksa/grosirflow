import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { todayIsoDate } from "@/core/format";

const expenseSchema = z.object({
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().min(2, "Keterangan biaya wajib diisi").max(200),
  amount: z.number().int().positive("Nominal biaya harus > Rp0"),
  paymentMethod: z.enum(["CASH", "QRIS", "TRANSFER"]).default("CASH"),
  takeFromActiveShift: z.boolean().default(true),
  expenseDate: z.string().trim().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();
    const isOwner = user.role === "OWNER";

    const { searchParams } = new URL(request.url);
    const limit = Math.min(100, Number(searchParams.get("limit") ?? 40));

    // Jika Pegawai, hanya tampilkan pengeluaran shift aktif saat ini (bukan seluruh biaya gaji/listrik owner)
    let shiftFilter: number | undefined;
    if (!isOwner) {
      const openShift = await prisma.cashShift.findFirst({
        where: { status: "OPEN" },
        orderBy: { openedAt: "desc" },
      });
      if (!openShift) return NextResponse.json({ expenses: [] });
      shiftFilter = openShift.id;
    }

    const expenses = await prisma.expense.findMany({
      where: shiftFilter ? { shiftId: shiftFilter } : {},
      take: limit,
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      include: { user: { select: { name: true, role: true } } },
    });

    return NextResponse.json({ expenses });
  } catch (error) {
    console.error("Error GET /api/expenses:", error);
    return NextResponse.json(
      { error: "Gagal memuat biaya operasional." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = expenseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data pengeluaran tidak valid." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    let shiftId: number | null = null;
    if (d.paymentMethod === "CASH" && d.takeFromActiveShift) {
      const openShift = await prisma.cashShift.findFirst({
        where: { status: "OPEN" },
        orderBy: { openedAt: "desc" },
      });
      shiftId = openShift?.id ?? null;
    }

    const expense = await prisma.expense.create({
      data: {
        category: d.category,
        description: d.description,
        amount: d.amount,
        paymentMethod: d.paymentMethod,
        shiftId,
        expenseDate: d.expenseDate || todayIsoDate(),
        userId: user.id,
      },
      include: { user: { select: { name: true, role: true } } },
    });

    return NextResponse.json({ expense }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/expenses:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengeluaran." },
      { status: 500 }
    );
  }
}
