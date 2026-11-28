import { NextResponse } from "next/server";
import {
  createSessionToken,
  getCurrentUser,
  SESSION_COOKIE_NAME,
} from "@/core/auth";
import { prisma } from "@/core/db";
import { resetAndSeedPortfolioDemo } from "@/core/demo-seed";

/**
 * Endpoint khusus Portfolio Demo: mengembalikan seluruh database lokal
 * ke kondisi dataset showcase 30 hari yang bersih & rapi dengan 1 klik.
 */
export async function POST() {
  try {
    const current = await getCurrentUser();
    const preferredRole = current?.role ?? "OWNER";

    const seeded = await resetAndSeedPortfolioDemo(prisma);

    // Perbarui session cookie agar pengguna tetap login dengan ID user baru hasil reset
    const freshUser = await prisma.user.findFirst({
      where: { role: preferredRole, isActive: true },
      orderBy: { id: "asc" },
    });

    const response = NextResponse.json({
      ok: true,
      ...seeded,
    });

    if (freshUser) {
      const token = createSessionToken({
        id: freshUser.id,
        name: freshUser.name,
        role: freshUser.role === "OWNER" ? "OWNER" : "CASHIER",
      });
      response.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
        maxAge: 12 * 60 * 60,
      });
    }

    return response;
  } catch (error) {
    console.error("Error POST /api/demo/reset:", error);
    return NextResponse.json(
      { error: "Failed to reset demo database." },
      { status: 500 }
    );
  }
}
