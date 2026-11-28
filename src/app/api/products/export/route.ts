import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const products = await prisma.product.findMany({
      where: { isActive: true },
      include: {
        category: true,
        units: { orderBy: { conversionToBase: "asc" } },
        batches: {
          where: {
            remainingQtyBase: { gt: 0 },
            status: { in: ["ACTIVE", "PROMO"] },
          },
        },
      },
      orderBy: { sku: "asc" },
    });

    const header = [
      "sku",
      "nama_produk",
      "kategori",
      "jenis",
      "satuan_dasar",
      "lokasi_rak",
      "lacak_expired",
      "stok_min_dasar",
      "nama_satuan",
      "konversi_dasar",
      "barcode",
      "harga_jual",
      "stok_saat_ini_dasar",
      "deskripsi",
    ].join(",");

    const rows: string[] = [header];
    for (const p of products) {
      const totalBase = p.batches.reduce((sum, b) => sum + b.remainingQtyBase, 0);
      for (const u of p.units) {
        rows.push(
          [
            p.sku,
            p.name,
            p.category?.name ?? "",
            p.productType,
            p.baseUnit,
            p.rackLocation ?? "",
            p.trackExpiry ? "YA" : "TIDAK",
            p.minStockBase,
            u.unitName,
            u.conversionToBase,
            u.barcode ?? "",
            u.sellPrice,
            totalBase,
            p.description ?? "",
          ]
            .map(escapeCsvCell)
            .join(",")
        );
      }
    }

    // Tambahkan UTF-8 BOM agar Microsoft Excel Windows langsung membaca rapi
    const csv = "\uFEFF" + rows.join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="produk-toko-sembako.csv"',
      },
    });
  } catch (error) {
    console.error("Error GET /api/products/export:", error);
    return NextResponse.json(
      { error: "Gagal mengekspor CSV." },
      { status: 500 }
    );
  }
}
