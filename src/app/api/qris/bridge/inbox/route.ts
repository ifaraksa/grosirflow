import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();

    const { searchParams } = new URL(request.url);
    const sinceId = Number(searchParams.get("sinceId") ?? 0);
    const expectedAmount = Number(searchParams.get("expectedAmount") ?? 0);

    // Jendela deteksi 5 menit terakhir untuk mencegah tabrakan notifikasi lama
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    let matchedLog = null;
    if (expectedAmount > 0) {
      matchedLog = await prisma.qrisInboxLog.findFirst({
        where: {
          id: { gt: sinceId },
          status: "UNMATCHED",
          parsedAmount: expectedAmount,
          receivedAt: { gte: fiveMinutesAgo },
        },
        orderBy: { id: "desc" },
      });
    }

    const recentLogs = await prisma.qrisInboxLog.findMany({
      take: 20,
      orderBy: { receivedAt: "desc" },
    });

    return NextResponse.json({
      matchedLog,
      recentLogs,
      lastBridgePing: recentLogs[0]?.receivedAt ?? null,
    });
  } catch (error) {
    console.error("Error GET /api/qris/bridge/inbox:", error);
    return NextResponse.json(
      { error: "Gagal mengecek inbox QRIS." },
      { status: 500 }
    );
  }
}
