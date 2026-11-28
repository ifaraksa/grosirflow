import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { hashPin } from "@/core/crypto";

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80),
  role: z.enum(["OWNER", "CASHIER"]).default("CASHIER"),
  pin: z
    .string()
    .regex(/^[0-9]{4,6}$/, "PIN harus berupa 4 sampai 6 angka"),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const users = await prisma.user.findMany({
      orderBy: [{ role: "desc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error("Error GET /api/users:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar pengguna." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data akun tidak valid." },
        { status: 400 }
      );
    }

    const created = await prisma.user.create({
      data: {
        name: parsed.data.name,
        role: parsed.data.role,
        pinHash: hashPin(parsed.data.pin),
        isActive: true,
      },
      select: { id: true, name: true, role: true, isActive: true, createdAt: true },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "CREATE_USER",
        entityType: "USER",
        entityId: created.id,
        detailsJson: JSON.stringify({ name: created.name, role: created.role }),
      },
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/users:", error);
    return NextResponse.json(
      { error: "Gagal membuat akun pengguna." },
      { status: 500 }
    );
  }
}
