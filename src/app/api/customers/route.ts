import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const createCustomerSchema = z.object({
  name: z.string().trim().min(2, "Nama pelanggan minimal 2 karakter").max(100),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  tier: z.enum(["RETAIL", "WARUNG", "AGEN"]).default("RETAIL"),
  creditLimit: z.number().int().min(0).default(0),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();

    const customers = await prisma.customer.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: {
        sales: {
          where: {
            remainingDebt: { gt: 0 },
            status: { in: ["PARTIAL", "UNPAID"] },
          },
          select: {
            id: true,
            remainingDebt: true,
            dueDate: true,
          },
          orderBy: { dueDate: "asc" },
        },
      },
    });

    const mapped = customers.map((c) => {
      const activeDebt = c.sales.reduce((sum, s) => sum + s.remainingDebt, 0);
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        address: c.address,
        tier: c.tier,
        creditLimit: c.creditLimit,
        notes: c.notes,
        activeDebt,
        availableCredit: Math.max(0, c.creditLimit - activeDebt),
        unpaidCount: c.sales.length,
        nearestDueDate: c.sales.find((s) => s.dueDate)?.dueDate ?? null,
      };
    });

    return NextResponse.json({ customers: mapped });
  } catch (error) {
    console.error("Error GET /api/customers:", error);
    return NextResponse.json(
      { error: "Gagal memuat data pelanggan." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();
    const isOwner = user.role === "OWNER";

    const body = await request.json();
    const parsed = createCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data pelanggan tidak valid." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    // Pegawai tidak boleh menetapkan plafon bon sendiri atau level grosir khusus
    const customer = await prisma.customer.create({
      data: {
        name: d.name,
        phone: d.phone || null,
        address: d.address || null,
        tier: isOwner ? d.tier : "RETAIL",
        creditLimit: isOwner ? d.creditLimit : 0,
        notes: d.notes || null,
      },
    });

    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/customers:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pelanggan." },
      { status: 500 }
    );
  }
}
