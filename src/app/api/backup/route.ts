import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "grosirflow.db");
const BACKUP_DIR = path.join(DATA_DIR, "backups");

function formatStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const mo = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const h = String(now.getHours()).padStart(2, "0");
  const mi = String(now.getMinutes()).padStart(2, "0");
  const s = String(now.getSeconds()).padStart(2, "0");
  return `${y}${mo}${d}-${h}${mi}${s}`;
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith(".db"))
      .map((name) => {
        const stat = fs.statSync(path.join(BACKUP_DIR, name));
        return {
          name,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const dbSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
    const setting = await prisma.storeSetting.findUnique({
      where: { id: 1 },
      select: { autoBackupDir: true },
    });

    return NextResponse.json({
      dbPath: DB_PATH,
      dbSizeBytes,
      backupDir: BACKUP_DIR,
      autoBackupDir: setting?.autoBackupDir ?? null,
      backups: files,
    });
  } catch (error) {
    console.error("Error GET /api/backup:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar backup." },
      { status: 500 }
    );
  }
}

/**
 * Backup database SQLite secara aman (100% konsisten di WAL mode) menggunakan VACUUM INTO.
 * Sekaligus menyalin cadangan tambahan ke folder autoBackupDir (misal Google Drive/OneDrive) jika diatur.
 */
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const filename = `grosirflow-backup-${formatStamp()}.db`;
    const targetPath = path.join(BACKUP_DIR, filename);

    // SQLite VACUUM INTO membutuhkan path dengan forward slash / single-quote escaped
    const sqlSafePath = targetPath.replace(/\\/g, "/").replace(/'/g, "''");
    await prisma.$executeRawUnsafe(`VACUUM INTO '${sqlSafePath}';`);

    let externalCopiedPath: string | null = null;
    let externalWarning: string | null = null;

    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });
    if (setting?.autoBackupDir && setting.autoBackupDir.trim().length > 0) {
      try {
        const extDir = setting.autoBackupDir.trim();
        fs.mkdirSync(extDir, { recursive: true });
        const extTarget = path.join(extDir, filename);
        fs.copyFileSync(targetPath, extTarget);
        externalCopiedPath = extTarget;
      } catch (copyErr) {
        externalWarning = `Backup lokal sukses, tetapi gagal menyalin ke folder tambahan (${setting.autoBackupDir}): ${
          copyErr instanceof Error ? copyErr.message : "akses ditolak"
        }`;
      }
    }

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "BACKUP_DB",
        entityType: "DATABASE",
        detailsJson: JSON.stringify({
          filename,
          externalCopiedPath,
        }),
      },
    });

    const stat = fs.statSync(targetPath);

    return NextResponse.json(
      {
        ok: true,
        backup: {
          name: filename,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        },
        externalCopiedPath,
        externalWarning,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error POST /api/backup:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat backup database.",
      },
      { status: 500 }
    );
  }
}
