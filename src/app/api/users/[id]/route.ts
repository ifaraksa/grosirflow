import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { hashPin } from "@/core/crypto";

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  isActive: z.boolean().optional(),
  newPin: z
    .string()
    .regex(/^[0-9]{4,6}$/, "PIN baru harus berupa 4 sampai 6 angka")
    .optional(),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { id } = await context.params;
    const targetId = Number(id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return NextResponse.json({ error: "ID akun tidak valid." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Input tidak valid." },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({ where: { id: targetId } });
    if (!target) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }

    // Cegah menonaktifkan satu-satunya Owner aktif
    if (parsed.data.isActive === false && target.role === "OWNER") {
      const activeOwners = await prisma.user.count({
        where: { role: "OWNER", isActive: true },
      });
      if (activeOwners <= 1) {
        return NextResponse.json(
          { error: "Tidak dapat menonaktifkan satu-satunya akun Owner yang aktif." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.user.update({
      where: { id: targetId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
        ...(parsed.data.newPin ? { pinHash: hashPin(parsed.data.newPin) } : {}),
      },
      select: { id: true, name: true, role: true, isActive: true, createdAt: true },
    });

    await prisma.auditLog.create({
      data: {
        userId: current.id,
        action: parsed.data.newPin ? "CHANGE_PIN" : "UPDATE_USER",
        entityType: "USER",
        entityId: targetId,
        detailsJson: JSON.stringify({
          targetName: updated.name,
          changedPin: Boolean(parsed.data.newPin),
          isActive: updated.isActive,
        }),
      },
    });

    return NextResponse.json({ ok: true, user: updated });
  } catch (error) {
    console.error("Error PUT /api/users/[id]:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui akun." },
      { status: 500 }
    );
  }
}
