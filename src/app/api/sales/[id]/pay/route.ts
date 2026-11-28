import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const payDebtSchema = z.object({
  amount: z.number().int().positive("Nominal bayar harus > Rp0"),
  method: z.enum(["CASH", "QRIS", "TRANSFER"]).default("CASH"),
  cashReceived: z.number().int().min(0).optional(),
  qrisInboxId: z.number().int().positive().optional().nullable(),
  notes: z.string().trim().max(200).optional(),
});

/**
 * Mencatat pembayaran cicilan atau pelunasan Bon/Piutang pelanggan.
 * Pembayaran otomatis masuk ke Shift Kasir yang aktif hari ini (bukan shift tanggal nota lama!).
 */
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

    const { id } = await context.params;
    const saleId = Number(id);
    if (!Number.isInteger(saleId) || saleId <= 0) {
      return NextResponse.json({ error: "ID nota tidak valid." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = payDebtSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Nominal bayar tidak valid." },
        { status: 400 }
      );
    }

    const openShift = await prisma.cashShift.findFirst({
      where: { status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });

    const data = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        include: { customer: true },
      });
      if (!sale) throw new Error("Nota bon tidak ditemukan.");
      if (sale.status === "VOID") throw new Error("Nota sudah dibatalkan.");
      if (sale.remainingDebt <= 0) throw new Error("Nota ini sudah lunas.");

      const appliedAmount = Math.min(sale.remainingDebt, data.amount);
      const nextPaid = sale.paidAmount + appliedAmount;
      const nextDebt = Math.max(0, sale.totalAmount - nextPaid);
      const nextStatus = nextDebt === 0 ? "PAID" : "PARTIAL";

      const cashRec =
        data.method === "CASH"
          ? Math.max(appliedAmount, data.cashReceived ?? appliedAmount)
          : null;
      const cashChg =
        data.method === "CASH" && cashRec !== null
          ? Math.max(0, cashRec - appliedAmount)
          : null;

      const payment = await tx.salePayment.create({
        data: {
          saleId: sale.id,
          shiftId: openShift?.id ?? null,
          amount: appliedAmount,
          method: data.method,
          cashReceived: cashRec,
          cashChange: cashChg,
          qrisInboxId: data.qrisInboxId ?? null,
          userId: user.id,
          notes:
            data.notes ||
            (nextDebt === 0 ? "Pelunasan bon" : "Cicilan pembayaran bon"),
        },
      });

      if (data.qrisInboxId) {
        await tx.qrisInboxLog.update({
          where: { id: data.qrisInboxId },
          data: { status: "MATCHED", matchedSaleId: sale.id },
        });
      }

      const updatedSale = await tx.sale.update({
        where: { id: sale.id },
        data: {
          paidAmount: nextPaid,
          remainingDebt: nextDebt,
          status: nextStatus,
        },
        include: { customer: { select: { name: true } } },
      });

      return { sale: updatedSale, payment };
    });

    return NextResponse.json({ ok: true, ...updated });
  } catch (error) {
    console.error("Error POST /api/sales/[id]/pay:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal mencatat pembayaran bon.",
      },
      { status: 500 }
    );
  }
}
