import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, verifyOwnerOverridePin } from "@/core/auth";

const verifySchema = z.object({
  pin: z.string().min(4).max(8),
});

export async function POST(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }

    const body = await request.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Format PIN tidak valid." }, { status: 400 });
    }

    const owner = await verifyOwnerOverridePin(parsed.data.pin);
    if (!owner) {
      return NextResponse.json(
        { error: "PIN Owner tidak cocok." },
        { status: 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      approvedBy: { id: owner.id, name: owner.name },
    });
  } catch (error) {
    console.error("Error POST /api/auth/verify-owner:", error);
    return NextResponse.json(
      { error: "Gagal memverifikasi PIN Owner." },
      { status: 500 }
    );
  }
}
