import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, verifyOwnerOverridePin } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { restoreStockFromSaleVoidTx } from "@/core/fefo";

const voidSchema = z.object({
  reason: z.string().trim().min(3, "Alasan pembatalan minimal 3 karakter").max(200),
  ownerPin: z.string().optional(),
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
    const saleId = Number(id);
    if (!Number.isInteger(saleId) || saleId <= 0) {
      return NextResponse.json({ error: "ID transaksi tidak valid." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = voidSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Alasan pembatalan wajib diisi." },
        { status: 400 }
      );
    }

    let approvedById = user.id;
    if (!isOwner) {
      if (!parsed.data.ownerPin) {
        return NextResponse.json(
          {
            error: "Pembatalan (Void) nota oleh Pegawai wajib menggunakan PIN Owner.",
            code: "OWNER_PIN_REQUIRED",
          },
          { status: 403 }
        );
      }
      const owner = await verifyOwnerOverridePin(parsed.data.ownerPin);
      if (!owner) {
        return NextResponse.json(
          { error: "PIN Owner tidak cocok.", code: "INVALID_OWNER_PIN" },
          { status: 403 }
        );
      }
      approvedById = owner.id;
    }

    const voided = await prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({ where: { id: saleId } });
      if (!sale) throw new Error("Transaksi tidak ditemukan.");
      if (sale.status === "VOID") {
        throw new Error("Transaksi ini sudah pernah dibatalkan.");
      }

      // Kembalikan stok tepat ke batch tanggal expired aslinya!
      await restoreStockFromSaleVoidTx(tx, {
        saleId,
        userId: user.id,
        reason: parsed.data.reason,
      });

      const updated = await tx.sale.update({
        where: { id: saleId },
        data: {
          status: "VOID",
          remainingDebt: 0,
          voidReason: parsed.data.reason,
          voidedBy: approvedById,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          approvedBy: approvedById,
          action: "VOID_SALE",
          entityType: "SALE",
          entityId: saleId,
          detailsJson: JSON.stringify({
            invoiceNo: sale.invoiceNo,
            totalAmount: sale.totalAmount,
            reason: parsed.data.reason,
          }),
        },
      });

      return updated;
    });

    return NextResponse.json({ ok: true, sale: voided });
  } catch (error) {
    console.error("Error POST /api/sales/[id]/void:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Gagal membatalkan nota.",
      },
      { status: 500 }
    );
  }
}
