import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const paySupplierSchema = z.object({
  amount: z.number().int().positive("Nominal bayar harus > Rp0"),
  method: z.enum(["CASH", "TRANSFER", "QRIS"]).default("TRANSFER"),
  notes: z.string().trim().max(200).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { id } = await context.params;
    const purchaseId = Number(id);
    if (!Number.isInteger(purchaseId) || purchaseId <= 0) {
      return NextResponse.json({ error: "ID faktur tidak valid." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = paySupplierSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data bayar tidak valid." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findUnique({
        where: { id: purchaseId },
      });
      if (!purchase) throw new Error("Faktur pembelian tidak ditemukan.");

      const remaining = Math.max(0, purchase.totalAmount - purchase.paidAmount);
      if (remaining <= 0) throw new Error("Faktur ini sudah lunas.");

      const applied = Math.min(remaining, parsed.data.amount);
      const nextPaid = purchase.paidAmount + applied;
      const nextStatus =
        nextPaid >= purchase.totalAmount ? "PAID" : "PARTIAL";

      const payment = await tx.purchasePayment.create({
        data: {
          purchaseId,
          amount: applied,
          method: parsed.data.method,
          notes:
            parsed.data.notes ||
            (nextStatus === "PAID"
              ? "Pelunasan hutang supplier"
              : "Cicilan hutang supplier"),
          userId: user.id,
        },
      });

      const updated = await tx.purchase.update({
        where: { id: purchaseId },
        data: {
          paidAmount: nextPaid,
          paymentStatus: nextStatus,
        },
      });

      return { purchase: updated, payment };
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Error POST /api/purchases/[id]/pay:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal mencatat pembayaran supplier.",
      },
      { status: 500 }
    );
  }
}
