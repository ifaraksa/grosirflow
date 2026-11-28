import { NextResponse } from "next/server";
import { z } from "zod";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const quickLoginSchema = z.object({
  role: z.enum(["OWNER", "CASHIER"]),
});

/**
 * Endpoint khusus Portfolio Demo: memungkinkan reviewer berpindah peran (Owner <-> Cashier)
 * dengan 1 klik untuk menguji RBAC & privasi HPP secara instan.
 */
export async function POST(request: Request) {
  try {
    await ensureSqliteWal();
    const body = await request.json();
    const parsed = quickLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid role." }, { status: 400 });
    }

    const target = await prisma.user.findFirst({
      where: { role: parsed.data.role, isActive: true },
      orderBy: { id: "asc" },
    });

    if (!target) {
      return NextResponse.json(
        { error: "Demo account not found." },
        { status: 404 }
      );
    }

    const sessionUser = {
      id: target.id,
      name: target.name,
      role: parsed.data.role,
    };
    const token = createSessionToken(sessionUser);

    const response = NextResponse.json({ ok: true, user: sessionUser });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return response;
  } catch (error) {
    console.error("Error POST /api/demo/quick-login:", error);
    return NextResponse.json(
      { error: "Failed to switch demo role." },
      { status: 500 }
    );
  }
}
