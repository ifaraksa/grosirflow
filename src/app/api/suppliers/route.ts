import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const createSupplierSchema = z.object({
  name: z.string().trim().min(2, "Nama supplier minimal 2 karakter").max(100),
  phone: z.string().trim().max(30).optional().nullable(),
  whatsapp: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  defaultTempoDays: z.number().int().min(0).max(180).default(14),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();
    const suppliers = await prisma.supplier.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ suppliers });
  } catch (error) {
    console.error("Error GET /api/suppliers:", error);
    return NextResponse.json(
      { error: "Gagal memuat supplier." },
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
    const parsed = createSupplierSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Input tidak valid." },
        { status: 400 }
      );
    }

    const supplier = await prisma.supplier.create({
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone || null,
        whatsapp: parsed.data.whatsapp || null,
        address: parsed.data.address || null,
        defaultTempoDays: parsed.data.defaultTempoDays,
        notes: parsed.data.notes || null,
      },
    });
    return NextResponse.json({ supplier }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/suppliers:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan supplier." },
      { status: 500 }
    );
  }
}
