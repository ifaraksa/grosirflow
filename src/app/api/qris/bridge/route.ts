import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { parseMerchantNotificationAmount } from "@/core/qris";

const bridgePayloadSchema = z.object({
  rawText: z.string().trim().min(1, "Teks notifikasi kosong").max(500),
  sourceApp: z.string().trim().max(80).default("GoPay Merchant"),
  token: z.string().optional(),
});

/**
 * Endpoint penerima sinyal lokal dari HP Android (MacroDroid / Tasker) di Wi-Fi rumah,
 * atau simulasi tes langsung dari akun Owner di laptop.
 */
export async function POST(request: Request) {
  try {
    await ensureSqliteWal();
    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });
    if (!setting) {
      return NextResponse.json(
        { error: "Pengaturan toko belum diinisialisasi." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const parsed = bridgePayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Payload tidak valid." },
        { status: 400 }
      );
    }

    const headerToken = request.headers.get("x-bridge-token") ?? "";
    const bodyToken = parsed.data.token ?? "";
    const tokenValid =
      Boolean(setting.bridgeSecretToken) &&
      (headerToken === setting.bridgeSecretToken ||
        bodyToken === setting.bridgeSecretToken);

    if (!tokenValid) {
      // Izinkan juga jika dipanggil langsung dari sesi login OWNER (untuk tombol Simulasi / Tes Soundbox)
      const sessionUser = await getCurrentUser();
      if (!sessionUser || sessionUser.role !== "OWNER") {
        return NextResponse.json(
          { error: "Token jembatan QRIS tidak valid." },
          { status: 401 }
        );
      }
    }

    const parsedAmount = parseMerchantNotificationAmount(parsed.data.rawText);
    if (!parsedAmount) {
      return NextResponse.json(
        {
          ok: false,
          ignored: true,
          message: "Tidak ditemukan nominal Rupiah pada teks notifikasi.",
        },
        { status: 200 }
      );
    }

    const inboxLog = await prisma.qrisInboxLog.create({
      data: {
        sourceApp: parsed.data.sourceApp,
        rawText: parsed.data.rawText,
        parsedAmount,
        status: "UNMATCHED",
      },
    });

    return NextResponse.json(
      {
        ok: true,
        inboxLog,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error POST /api/qris/bridge:", error);
    return NextResponse.json(
      { error: "Gagal memproses notifikasi QRIS." },
      { status: 500 }
    );
  }
}
