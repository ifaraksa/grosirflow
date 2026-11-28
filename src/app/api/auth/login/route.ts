import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifyUserLogin,
} from "@/core/auth";
import { prisma } from "@/core/db";

const loginSchema = z.object({
  userId: z.number().int().positive(),
  pin: z.string().min(4, "PIN minimal 4 digit").max(8, "PIN maksimal 8 digit"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data login tidak valid." },
        { status: 400 }
      );
    }

    const { userId, pin } = parsed.data;
    const sessionUser = await verifyUserLogin(userId, pin);

    if (!sessionUser) {
      // Catat kegagalan login di AuditLog jika user valid
      const targetUser = await prisma.user.findUnique({ where: { id: userId } });
      if (targetUser) {
        await prisma.auditLog.create({
          data: {
            userId: targetUser.id,
            action: "LOGIN_FAIL",
            entityType: "USER",
            entityId: targetUser.id,
            detailsJson: JSON.stringify({ reason: "PIN salah" }),
          },
        });
      }
      return NextResponse.json(
        { error: "PIN salah. Silakan coba lagi." },
        { status: 401 }
      );
    }

    const token = createSessionToken(sessionUser);
    const response = NextResponse.json({
      ok: true,
      user: sessionUser,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: false, // Aman untuk jaringan LAN lokal (HTTP di Wi-Fi rumah)
      path: "/",
      maxAge: 12 * 60 * 60, // 12 jam
    });

    return response;
  } catch (error) {
    console.error("Error POST /api/auth/login:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat proses login." },
      { status: 500 }
    );
  }
}
