import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import {
  computeCrc16Ccitt,
  extractQrisMerchantName,
  generateDynamicQrisPayload,
  generateQrisDataUrl,
} from "@/core/qris";

const generateSchema = z.object({
  amount: z.number().int().positive("Nominal QRIS harus > Rp0"),
});

function buildDemoStaticQris(storeName: string): string {
  const cleanName = storeName
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .slice(0, 25) || "TOKO SEMBAKO";
  const nameTag = `59${String(cleanName.length).padStart(2, "0")}${cleanName}`;
  const body = `00020101021126570011ID.CO.GOPAY011893600914000000000002090000000000303UMI5204541153033605802ID${nameTag}6009INDONESIA6304`;
  return body + computeCrc16Ccitt(body);
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Nominal tidak valid." },
        { status: 400 }
      );
    }

    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });
    const rawStatic = setting?.qrisStaticPayload?.trim() ?? "";
    const isDemo = rawStatic.length < 20;
    const baseStatic = isDemo
      ? buildDemoStaticQris(setting?.storeName ?? "TOKO SEMBAKO")
      : rawStatic;

    const mode = setting?.qrisMode === "STATIC" ? "STATIC" : "DYNAMIC_OFFLINE";
    const finalPayload =
      mode === "DYNAMIC_OFFLINE"
        ? generateDynamicQrisPayload(baseStatic, parsed.data.amount)
        : baseStatic;

    const dataUrl = await generateQrisDataUrl(finalPayload);
    const merchantName =
      extractQrisMerchantName(finalPayload) ??
      setting?.storeName ??
      "Toko Sembako";

    // Ambil ID log terakhir saat modal dibuka agar hanya mendeteksi notifikasi baru
    const latestLog = await prisma.qrisInboxLog.findFirst({
      orderBy: { id: "desc" },
      select: { id: true },
    });

    return NextResponse.json({
      ok: true,
      mode,
      isDemo,
      amount: parsed.data.amount,
      merchantName,
      payload: finalPayload,
      dataUrl,
      soundboxEnabled: setting?.soundboxEnabled ?? true,
      qrisAutoComplete: setting?.qrisAutoComplete ?? false,
      sinceInboxId: latestLog?.id ?? 0,
    });
  } catch (error) {
    console.error("Error POST /api/qris/generate:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat QRIS Dinamis.",
      },
      { status: 500 }
    );
  }
}
