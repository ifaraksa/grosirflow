import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";

const BACKUP_DIR = path.join(process.cwd(), "data", "backups");

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const file = searchParams.get("file") ?? "";

    // Validasi nama file ketat (anti path traversal)
    if (!/^[a-zA-Z0-9._-]+\.db$/.test(file)) {
      return NextResponse.json(
        { error: "Nama file backup tidak valid." },
        { status: 400 }
      );
    }

    const fullPath = path.join(BACKUP_DIR, file);
    if (!fs.existsSync(fullPath)) {
      return NextResponse.json(
        { error: "File backup tidak ditemukan." },
        { status: 404 }
      );
    }

    const bytes = fs.readFileSync(fullPath);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/x-sqlite3",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Content-Length": String(bytes.length),
      },
    });
  } catch (error) {
    console.error("Error GET /api/backup/download:", error);
    return NextResponse.json(
      { error: "Gagal mengunduh file backup." },
      { status: 500 }
    );
  }
}
