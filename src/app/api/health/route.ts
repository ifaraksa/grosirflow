import { NextResponse } from "next/server";
import { prisma, ensureSqliteWal } from "@/core/db";

export async function GET() {
  try {
    await ensureSqliteWal();
    const [walMode, productCount, userCount] = await Promise.all([
      prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>(
        "PRAGMA journal_mode;"
      ),
      prisma.product.count(),
      prisma.user.count(),
    ]);

    return NextResponse.json({
      ok: true,
      database: "sqlite",
      journalMode: walMode[0]?.journal_mode ?? "unknown",
      counts: {
        users: userCount,
        products: productCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check error:", error);
    return NextResponse.json(
      { ok: false, error: "Database tidak dapat diakses." },
      { status: 500 }
    );
  }
}
