import os from "node:os";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { generateBridgeToken } from "@/core/crypto";
import { extractQrisMerchantName, verifyQrisCrc } from "@/core/qris";

const updateSettingsSchema = z.object({
  storeName: z.string().trim().min(2).max(100).optional(),
  storeAddress: z.string().trim().max(200).optional(),
  storePhone: z.string().trim().max(40).optional(),
  receiptFooter: z.string().trim().max(300).optional(),
  qrisStaticPayload: z.string().trim().max(600).optional().nullable(),
  qrisMode: z.enum(["DYNAMIC_OFFLINE", "STATIC"]).optional(),
  qrisAutoComplete: z.boolean().optional(),
  soundboxEnabled: z.boolean().optional(),
  expiryWarnDays: z.number().int().min(7).max(365).optional(),
  expiryCriticalDays: z.number().int().min(1).max(180).optional(),
  autoBackupDir: z.string().trim().max(300).optional().nullable(),
  regenerateBridgeToken: z.boolean().optional(),
});

function getLocalLanIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === "IPv4" && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });
    const qrisMerchantName = setting?.qrisStaticPayload
      ? extractQrisMerchantName(setting.qrisStaticPayload)
      : null;

    return NextResponse.json({
      setting,
      qrisMerchantName,
      lanIps: getLocalLanIps(),
    });
  } catch (error) {
    console.error("Error GET /api/settings:", error);
    return NextResponse.json(
      { error: "Gagal memuat pengaturan." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Pengaturan tidak valid." },
        { status: 400 }
      );
    }

    const d = parsed.data;

    // Validasi checksum EMVCo jika pengguna memasukkan kode QRIS Statis
    if (d.qrisStaticPayload && d.qrisStaticPayload.length > 0) {
      if (!verifyQrisCrc(d.qrisStaticPayload)) {
        return NextResponse.json(
          {
            error:
              "Kode teks QRIS tidak valid (checksum CRC-16 gagal). Pastikan seluruh teks QRIS disalin utuh tanpa terpotong.",
          },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.storeSetting.update({
      where: { id: 1 },
      data: {
        ...(d.storeName !== undefined ? { storeName: d.storeName } : {}),
        ...(d.storeAddress !== undefined ? { storeAddress: d.storeAddress } : {}),
        ...(d.storePhone !== undefined ? { storePhone: d.storePhone } : {}),
        ...(d.receiptFooter !== undefined ? { receiptFooter: d.receiptFooter } : {}),
        ...(d.qrisStaticPayload !== undefined
          ? { qrisStaticPayload: d.qrisStaticPayload || null }
          : {}),
        ...(d.qrisMode !== undefined ? { qrisMode: d.qrisMode } : {}),
        ...(d.qrisAutoComplete !== undefined
          ? { qrisAutoComplete: d.qrisAutoComplete }
          : {}),
        ...(d.soundboxEnabled !== undefined
          ? { soundboxEnabled: d.soundboxEnabled }
          : {}),
        ...(d.expiryWarnDays !== undefined
          ? { expiryWarnDays: d.expiryWarnDays }
          : {}),
        ...(d.expiryCriticalDays !== undefined
          ? { expiryCriticalDays: d.expiryCriticalDays }
          : {}),
        ...(d.autoBackupDir !== undefined
          ? { autoBackupDir: d.autoBackupDir || null }
          : {}),
        ...(d.regenerateBridgeToken
          ? { bridgeSecretToken: generateBridgeToken() }
          : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "UPDATE_SETTINGS",
        entityType: "STORE_SETTING",
        entityId: 1,
        detailsJson: JSON.stringify({
          fields: Object.keys(d),
        }),
      },
    });

    return NextResponse.json({
      ok: true,
      setting: updated,
      qrisMerchantName: updated.qrisStaticPayload
        ? extractQrisMerchantName(updated.qrisStaticPayload)
        : null,
    });
  } catch (error) {
    console.error("Error PUT /api/settings:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan." },
      { status: 500 }
    );
  }
}
