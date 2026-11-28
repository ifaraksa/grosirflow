import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { todayIsoDate } from "@/core/format";

function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "" : String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { searchParams } = new URL(request.url);
    const days = Math.min(365, Math.max(1, Number(searchParams.get("days") ?? 30)));
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - (days - 1));
    startDate.setHours(0, 0, 0, 0);

    const sales = await prisma.sale.findMany({
      where: { createdAt: { gte: startDate }, status: { not: "VOID" } },
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { name: true } },
        user: { select: { name: true } },
        payments: true,
      },
    });

    const header = [
      "tanggal",
      "no_nota",
      "pelanggan",
      "kasir",
      "status",
      "subtotal",
      "diskon",
      "total_omzet",
      "hpp_modal",
      "laba_kotor",
      "dibayar",
      "sisa_bon",
      "metode_bayar",
    ].join(",");

    const rows = [header];
    for (const s of sales) {
      const methods = Array.from(new Set(s.payments.map((p) => p.method))).join(
        " + "
      );
      rows.push(
        [
          s.createdAt.toISOString().slice(0, 10),
          s.invoiceNo,
          s.customer?.name ?? "Pembeli Umum",
          s.user.name,
          s.status,
          s.subtotal,
          s.discountAmount,
          s.totalAmount,
          s.totalCogs,
          s.totalAmount - s.totalCogs,
          s.paidAmount,
          s.remainingDebt,
          methods || "BON",
        ]
          .map(csvCell)
          .join(",")
      );
    }

    const csv = "\uFEFF" + rows.join("\r\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="laporan-penjualan-${todayIsoDate()}.csv"`,
      },
    });
  } catch (error) {
    console.error("Error GET /api/reports/export:", error);
    return NextResponse.json(
      { error: "Gagal mengekspor laporan CSV." },
      { status: 500 }
    );
  }
}
