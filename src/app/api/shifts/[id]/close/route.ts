import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const closeShiftSchema = z.object({
  actualCash: z.number().int().min(0, "Uang fisik laci tidak boleh negatif"),
  notes: z.string().trim().max(300).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();
    const isOwner = user.role === "OWNER";

    const { id } = await context.params;
    const shiftId = Number(id);
    if (!Number.isInteger(shiftId) || shiftId <= 0) {
      return NextResponse.json({ error: "ID shift tidak valid." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = closeShiftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data tutup shift tidak valid." },
        { status: 400 }
      );
    }

    const closed = await prisma.$transaction(async (tx) => {
      const shift = await tx.cashShift.findUnique({ where: { id: shiftId } });
      if (!shift) throw new Error("Shift tidak ditemukan.");
      if (shift.status !== "OPEN") throw new Error("Shift ini sudah ditutup.");

      const [payments, cashExpenses, salesInShift] = await Promise.all([
        tx.salePayment.findMany({
          where: { shiftId, sale: { status: { not: "VOID" } } },
        }),
        tx.expense.findMany({
          where: { shiftId, paymentMethod: "CASH" },
        }),
        tx.sale.findMany({
          where: { shiftId, status: { not: "VOID" } },
          select: { remainingDebt: true },
        }),
      ]);

      const totalCashIn = payments
        .filter((p) => p.method === "CASH")
        .reduce((s, p) => s + p.amount, 0);
      const totalQris = payments
        .filter((p) => p.method === "QRIS" || p.method === "TRANSFER")
        .reduce((s, p) => s + p.amount, 0);
      const totalCashExpense = cashExpenses.reduce((s, e) => s + e.amount, 0);
      const totalCredit = salesInShift.reduce((s, sl) => s + sl.remainingDebt, 0);

      const expectedCash = shift.openingCash + totalCashIn - totalCashExpense;
      const cashDiff = parsed.data.actualCash - expectedCash;

      const updated = await tx.cashShift.update({
        where: { id: shiftId },
        data: {
          closedAt: new Date(),
          expectedCash,
          actualCash: parsed.data.actualCash,
          cashDiff,
          totalQris,
          totalCredit,
          status: "CLOSED",
          notes: parsed.data.notes || shift.notes,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "SHIFT_CLOSE",
          entityType: "CASH_SHIFT",
          entityId: shiftId,
          detailsJson: JSON.stringify({
            openingCash: shift.openingCash,
            totalCashIn,
            totalCashExpense,
            expectedCash,
            actualCash: parsed.data.actualCash,
            cashDiff,
            totalQris,
            totalCredit,
          }),
        },
      });

      return updated;
    });

    return NextResponse.json({
      ok: true,
      shift: isOwner
        ? closed
        : {
            id: closed.id,
            status: closed.status,
            closedAt: closed.closedAt,
            actualCash: closed.actualCash,
            message:
              "Shift berhasil ditutup dan laporan setoran laci sudah tercatat untuk Owner.",
          },
    });
  } catch (error) {
    console.error("Error POST /api/shifts/[id]/close:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Gagal menutup shift kasir.",
      },
      { status: 500 }
    );
  }
}
