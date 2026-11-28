import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma } from "@/core/db";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "grosirflow.db");
const BACKUP_DIR = path.join(DATA_DIR, "backups");

const restoreSchema = z.object({
  filename: z.string().regex(/^[a-zA-Z0-9._-]+\.db$/, "Nama file backup tidak valid"),
});

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }

    const body = await request.json();
    const parsed = restoreSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "File backup tidak valid." },
        { status: 400 }
      );
    }

    const sourcePath = path.join(BACKUP_DIR, parsed.data.filename);
    if (!fs.existsSync(sourcePath)) {
      return NextResponse.json(
        { error: "File backup tidak ditemukan." },
        { status: 404 }
      );
    }

    // Validasi header SQLite format 3
    const headerBuf = Buffer.alloc(16);
    const fd = fs.openSync(sourcePath, "r");
    fs.readSync(fd, headerBuf, 0, 16, 0);
    fs.closeSync(fd);
    if (!headerBuf.toString("ascii").startsWith("SQLite format 3")) {
      return NextResponse.json(
        { error: "File bukan database SQLite yang valid." },
        { status: 400 }
      );
    }

    // Buat cadangan darurat otomatis sebelum restore
    const safetyFile = `pre-restore-${Date.now()}.db`;
    const safetyPath = path.join(BACKUP_DIR, safetyFile);
    const sqlSafe = safetyPath.replace(/\\/g, "/").replace(/'/g, "''");
    await prisma.$executeRawUnsafe(`VACUUM INTO '${sqlSafe}';`);

    // Putuskan koneksi Prisma, hapus file WAL/SHM lama, lalu salin file restore
    await prisma.$disconnect();
    for (const suffix of ["-wal", "-shm"]) {
      const p = `${DB_PATH}${suffix}`;
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // Abaikan jika terkunci sementara
        }
      }
    }
    fs.copyFileSync(sourcePath, DB_PATH);
    await prisma.$connect();
    await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");

    return NextResponse.json({
      ok: true,
      restoredFrom: parsed.data.filename,
      safetyBackup: safetyFile,
    });
  } catch (error) {
    console.error("Error POST /api/backup/restore:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memulihkan database.",
      },
      { status: 500 }
    );
  }
}
