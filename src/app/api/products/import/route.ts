import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const importSchema = z.object({
  csvText: z.string().min(5, "Isi CSV kosong."),
});

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "CSV tidak valid." },
        { status: 400 }
      );
    }

    const lines = parsed.data.csvText
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      return NextResponse.json(
        { error: "CSV harus berisi baris header dan minimal 1 baris data." },
        { status: 400 }
      );
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idxOf = (key: string) => headers.indexOf(key);

    const nameIdx = idxOf("nama_produk");
    const unitNameIdx = idxOf("nama_satuan");
    const priceIdx = idxOf("harga_jual");

    if (nameIdx === -1 || priceIdx === -1) {
      return NextResponse.json(
        {
          error:
            "Header CSV wajib memiliki kolom 'nama_produk' dan 'harga_jual'. Gunakan template Export CSV.",
        },
        { status: 400 }
      );
    }

    let createdCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    for (let rowNum = 1; rowNum < lines.length; rowNum++) {
      const cols = parseCsvLine(lines[rowNum]);
      const name = cols[nameIdx] ?? "";
      const sellPrice = Number.parseInt(cols[priceIdx] ?? "0", 10);

      if (!name || Number.isNaN(sellPrice)) {
        skippedCount++;
        errors.push(`Baris ${rowNum + 1}: nama produk atau harga tidak valid.`);
        continue;
      }

      const skuCol = idxOf("sku") >= 0 ? cols[idxOf("sku")] : "";
      const catName = idxOf("kategori") >= 0 ? cols[idxOf("kategori")] : "";
      const jenis =
        idxOf("jenis") >= 0 && cols[idxOf("jenis")]?.toUpperCase() === "WEIGHT"
          ? "WEIGHT"
          : "PACKAGED";
      const baseUnit =
        jenis === "WEIGHT"
          ? "gram"
          : idxOf("satuan_dasar") >= 0 && cols[idxOf("satuan_dasar")]
            ? cols[idxOf("satuan_dasar")]
            : "pcs";
      const rack = idxOf("lokasi_rak") >= 0 ? cols[idxOf("lokasi_rak")] : "";
      const trackExp =
        idxOf("lacak_expired") >= 0
          ? cols[idxOf("lacak_expired")]?.toUpperCase() !== "TIDAK"
          : true;
      const minStock =
        idxOf("stok_min_dasar") >= 0
          ? Number.parseInt(cols[idxOf("stok_min_dasar")] || "0", 10) || 0
          : 0;
      const unitName =
        unitNameIdx >= 0 && cols[unitNameIdx]
          ? cols[unitNameIdx]
          : jenis === "WEIGHT"
            ? "Kg"
            : "Pcs";
      const conv =
        idxOf("konversi_dasar") >= 0
          ? Number.parseInt(cols[idxOf("konversi_dasar")] || "1", 10) ||
            (jenis === "WEIGHT" ? 1000 : 1)
          : jenis === "WEIGHT"
            ? 1000
            : 1;
      const barcode =
        idxOf("barcode") >= 0 && cols[idxOf("barcode")]
          ? cols[idxOf("barcode")]
          : null;
      const desc = idxOf("deskripsi") >= 0 ? cols[idxOf("deskripsi")] : "";
      const initStock =
        idxOf("stok_awal_dasar") >= 0
          ? Number.parseInt(cols[idxOf("stok_awal_dasar")] || "0", 10) || 0
          : 0;
      const modalSatuan =
        idxOf("harga_modal") >= 0
          ? Number.parseInt(cols[idxOf("harga_modal")] || "0", 10) || 0
          : 0;

      try {
        // Pastikan kategori ada jika diisi
        let categoryId: number | null = null;
        if (catName) {
          const cat = await prisma.category.upsert({
            where: { name: catName },
            update: {},
            create: { name: catName, rackLocation: rack || null },
          });
          categoryId = cat.id;
        }

        // Jika barcode sudah ada, lewati agar aman
        if (barcode) {
          const dupBarcode = await prisma.productUnit.findUnique({
            where: { barcode },
          });
          if (dupBarcode) {
            skippedCount++;
            errors.push(`Baris ${rowNum + 1}: barcode ${barcode} sudah ada.`);
            continue;
          }
        }

        const totalExisting = await prisma.product.count();
        const sku =
          skuCol || `BRG-${String(totalExisting + rowNum + 100).padStart(4, "0")}`;

        const existingProduct = await prisma.product.findUnique({
          where: { sku },
        });

        if (existingProduct) {
          // Tambahkan sebagai satuan baru pada produk yang SKU-nya sama
          await prisma.productUnit.create({
            data: {
              productId: existingProduct.id,
              unitName,
              conversionToBase: conv,
              barcode,
              sellPrice,
            },
          });
          createdCount++;
          continue;
        }

        await prisma.$transaction(async (tx) => {
          const created = await tx.product.create({
            data: {
              sku,
              name,
              description: desc || null,
              categoryId,
              productType: jenis,
              baseUnit,
              minStockBase: minStock,
              rackLocation: rack || null,
              trackExpiry: trackExp,
              isQuickItem: jenis === "WEIGHT",
              units: {
                create: {
                  unitName,
                  conversionToBase: conv,
                  barcode,
                  sellPrice,
                  isDefaultSell: true,
                },
              },
            },
          });

          if (initStock > 0) {
            const costX1000 = Math.round((modalSatuan * 1000) / Math.max(1, conv));
            const batch = await tx.stockBatch.create({
              data: {
                productId: created.id,
                batchCode: `B-CSV-${sku}`,
                initialQtyBase: initStock,
                remainingQtyBase: initStock,
                costPerBaseX1000: costX1000,
                status: "ACTIVE",
              },
            });
            await tx.stockMovement.create({
              data: {
                productId: created.id,
                batchId: batch.id,
                movementType: "INITIAL",
                qtyChangeBase: initStock,
                balanceAfterBase: initStock,
                referenceType: "CSV_IMPORT",
                notes: "Import massal CSV",
                userId: user.id,
              },
            });
          }
        });
        createdCount++;
      } catch (rowErr) {
        skippedCount++;
        errors.push(
          `Baris ${rowNum + 1}: ${rowErr instanceof Error ? rowErr.message : "gagal simpan"}`
        );
      }
    }

    return NextResponse.json({
      ok: true,
      createdCount,
      skippedCount,
      errors: errors.slice(0, 15),
    });
  } catch (error) {
    console.error("Error POST /api/products/import:", error);
    return NextResponse.json(
      { error: "Gagal memproses import CSV." },
      { status: 500 }
    );
  }
}
