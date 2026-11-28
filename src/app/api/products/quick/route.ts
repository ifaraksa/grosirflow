import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const quickAddSchema = z.object({
  barcode: z.string().trim().min(1, "Barcode wajib diisi").max(64),
  name: z.string().trim().min(2, "Nama barang minimal 2 karakter").max(120),
  sellPrice: z.number().int().positive("Harga jual harus > Rp0"),
  unitName: z.string().trim().min(1).max(30).default("Pcs"),
  initialQty: z.number().int().min(1).default(10),
  unitCost: z.number().int().min(0).default(0),
  productType: z.enum(["PACKAGED", "WEIGHT"]).default("PACKAGED"),
});

/**
 * Fitur "Scan-Lalu-Tambah Cepat" (5 detik) di layar Kasir
 * untuk mengatasi "tembok awal" input ribuan barang toko sembako.
 */
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = quickAddSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const dup = await prisma.productUnit.findUnique({
      where: { barcode: data.barcode },
    });
    if (dup) {
      return NextResponse.json(
        { error: "Barcode ini sudah terdaftar di sistem." },
        { status: 409 }
      );
    }

    const count = await prisma.product.count();
    let seq = count + 1;
    let sku = `BRG-${String(seq).padStart(4, "0")}`;
    while (await prisma.product.findUnique({ where: { sku } })) {
      seq++;
      sku = `BRG-${String(seq).padStart(4, "0")}`;
    }

    const conv = data.productType === "WEIGHT" ? 1000 : 1;
    const initBase = data.initialQty * conv;
    const costPerBaseX1000 = Math.round((data.unitCost * 1000) / conv);

    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sku,
          name: data.name,
          productType: data.productType,
          baseUnit: data.productType === "WEIGHT" ? "gram" : "pcs",
          minStockBase: 5 * conv,
          trackExpiry: false,
          isQuickItem: data.productType === "WEIGHT",
          units: {
            create: {
              unitName: data.productType === "WEIGHT" ? "Kg" : data.unitName,
              conversionToBase: conv,
              barcode: data.barcode,
              sellPrice: data.sellPrice,
              isDefaultSell: true,
              isDefaultBuy: true,
            },
          },
        },
        include: { units: { include: { priceTiers: true } } },
      });

      const batch = await tx.stockBatch.create({
        data: {
          productId: product.id,
          batchCode: `B-QCK-${sku}`,
          initialQtyBase: initBase,
          remainingQtyBase: initBase,
          costPerBaseX1000,
          status: "ACTIVE",
          notes: "Tambah cepat dari kasir",
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          batchId: batch.id,
          movementType: "INITIAL",
          qtyChangeBase: initBase,
          balanceAfterBase: initBase,
          referenceType: "QUICK_ADD",
          referenceId: product.id,
          notes: `Tambah cepat dari kasir (${data.barcode})`,
          userId: user.id,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "QUICK_ADD_PRODUCT",
          entityType: "PRODUCT",
          entityId: product.id,
          detailsJson: JSON.stringify({
            sku,
            name: data.name,
            barcode: data.barcode,
            sellPrice: data.sellPrice,
            initialQty: data.initialQty,
          }),
        },
      });

      return product;
    });

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/products/quick:", error);
    return NextResponse.json(
      { error: "Gagal menambah produk cepat." },
      { status: 500 }
    );
  }
}
