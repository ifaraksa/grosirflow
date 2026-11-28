import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const openShiftSchema = z.object({
  openingCash: z.number().int().min(0, "Modal awal laci tidak boleh negatif"),
  notes: z.string().trim().max(200).optional(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();
    const isOwner = user.role === "OWNER";

    const [openShift, recentShifts] = await Promise.all([
      prisma.cashShift.findFirst({
        where: { status: "OPEN" },
        include: {
          user: { select: { id: true, name: true, role: true } },
          _count: { select: { sales: true } },
        },
        orderBy: { openedAt: "desc" },
      }),
      prisma.cashShift.findMany({
        take: 20,
        orderBy: { openedAt: "desc" },
        include: {
          user: { select: { id: true, name: true, role: true } },
          _count: { select: { sales: true } },
        },
      }),
    ]);

    // Hitung ringkasan live untuk shift terbuka (hanya ditampilkan ke OWNER agar Blind Close pegawai tetap terjaga!)
    let liveOwnerSummary = null;
    if (openShift && isOwner) {
      const [payments, expenses, creditSales] = await Promise.all([
        prisma.salePayment.findMany({
          where: { shiftId: openShift.id, sale: { status: { not: "VOID" } } },
        }),
        prisma.expense.findMany({
          where: { shiftId: openShift.id, paymentMethod: "CASH" },
        }),
        prisma.sale.findMany({
          where: { shiftId: openShift.id, status: { not: "VOID" } },
          select: { remainingDebt: true, totalAmount: true },
        }),
      ]);

      const cashIn = payments
        .filter((p) => p.method === "CASH")
        .reduce((s, p) => s + p.amount, 0);
      const qrisIn = payments
        .filter((p) => p.method === "QRIS" || p.method === "TRANSFER")
        .reduce((s, p) => s + p.amount, 0);
      const cashOut = expenses.reduce((s, e) => s + e.amount, 0);
      const newCredit = creditSales.reduce((s, sl) => s + sl.remainingDebt, 0);
      const totalOmzet = creditSales.reduce((s, sl) => s + sl.totalAmount, 0);

      liveOwnerSummary = {
        cashIn,
        qrisIn,
        cashOut,
        newCredit,
        totalOmzet,
        expectedCashNow: openShift.openingCash + cashIn - cashOut,
      };
    }

    // Untuk Pegawai, sembunyikan expectedCash & cashDiff di riwayat agar fokus hitung jujur
    const sanitizedHistory = recentShifts.map((sh) => ({
      id: sh.id,
      user: sh.user,
      openedAt: sh.openedAt,
      closedAt: sh.closedAt,
      openingCash: sh.openingCash,
      actualCash: sh.actualCash,
      status: sh.status,
      notes: sh.notes,
      salesCount: sh._count.sales,
      ...(isOwner
        ? {
            expectedCash: sh.expectedCash,
            cashDiff: sh.cashDiff,
            totalQris: sh.totalQris,
            totalCredit: sh.totalCredit,
          }
        : {}),
    }));

    return NextResponse.json({
      isOwner,
      openShift,
      liveOwnerSummary,
      shifts: sanitizedHistory,
    });
  } catch (error) {
    console.error("Error GET /api/shifts:", error);
    return NextResponse.json(
      { error: "Gagal memuat data shift kasir." },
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
    const parsed = openShiftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data buka shift tidak valid." },
        { status: 400 }
      );
    }

    const existingOpen = await prisma.cashShift.findFirst({
      where: { status: "OPEN" },
      include: { user: { select: { name: true } } },
    });
    if (existingOpen) {
      return NextResponse.json(
        {
          error: `Masih ada shift aktif yang dibuka oleh ${existingOpen.user.name}. Tutup shift tersebut terlebih dahulu.`,
        },
        { status: 409 }
      );
    }

    const shift = await prisma.cashShift.create({
      data: {
        userId: user.id,
        openingCash: parsed.data.openingCash,
        status: "OPEN",
        notes: parsed.data.notes || null,
      },
      include: { user: { select: { id: true, name: true, role: true } } },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "SHIFT_OPEN",
        entityType: "CASH_SHIFT",
        entityId: shift.id,
        detailsJson: JSON.stringify({ openingCash: shift.openingCash }),
      },
    });

    return NextResponse.json({ shift }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/shifts:", error);
    return NextResponse.json(
      { error: "Gagal membuka shift kasir." },
      { status: 500 }
    );
  }
}
