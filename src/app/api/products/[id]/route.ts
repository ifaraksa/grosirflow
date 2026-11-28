import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

const priceTierInputSchema = z.object({
  customerTier: z.enum(["ALL", "RETAIL", "WARUNG", "AGEN"]).default("ALL"),
  minQtyBase: z.number().int().positive(),
  unitPrice: z.number().int().positive(),
});

const productUnitUpdateSchema = z.object({
  id: z.number().int().positive().optional(),
  unitName: z.string().trim().min(1).max(40),
  conversionToBase: z.number().int().positive(),
  barcode: z.string().trim().max(64).optional().nullable(),
  sellPrice: z.number().int().min(0),
  isDefaultSell: z.boolean().default(false),
  isDefaultBuy: z.boolean().default(false),
  isRepackUnit: z.boolean().default(false),
  priceTiers: z.array(priceTierInputSchema).default([]),
});

const updateProductSchema = z.object({
  sku: z.string().trim().min(1).max(40),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  categoryId: z.number().int().positive().optional().nullable(),
  defaultSupplierId: z.number().int().positive().optional().nullable(),
  productType: z.enum(["PACKAGED", "WEIGHT"]),
  baseUnit: z.enum(["pcs", "gram", "ml"]),
  minStockBase: z.number().int().min(0),
  rackLocation: z.string().trim().max(60).optional().nullable(),
  trackExpiry: z.boolean(),
  isQuickItem: z.boolean(),
  units: z.array(productUnitUpdateSchema).min(1),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }

    await ensureSqliteWal();
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "ID produk tidak valid." }, { status: 400 });
    }

    const existing = await prisma.product.findUnique({
      where: { id: productId },
      include: { units: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data update tidak valid." },
        { status: 400 }
      );
    }
    const data = parsed.data;

    // Cek konflik SKU
    if (data.sku !== existing.sku) {
      const skuConflict = await prisma.product.findUnique({
        where: { sku: data.sku },
      });
      if (skuConflict) {
        return NextResponse.json(
          { error: `SKU "${data.sku}" sudah dipakai produk lain.` },
          { status: 409 }
        );
      }
    }

    // Cek konflik barcode
    const barcodes = data.units
      .map((u) => (u.barcode ? u.barcode.trim() : ""))
      .filter(Boolean);
    if (new Set(barcodes).size !== barcodes.length) {
      return NextResponse.json(
        { error: "Barcode antar satuan dalam satu produk tidak boleh sama." },
        { status: 400 }
      );
    }
    if (barcodes.length > 0) {
      const conflict = await prisma.productUnit.findFirst({
        where: {
          barcode: { in: barcodes },
          productId: { not: productId },
        },
        include: { product: { select: { name: true } } },
      });
      if (conflict) {
        return NextResponse.json(
          {
            error: `Barcode "${conflict.barcode}" sudah dipakai oleh ${conflict.product.name}.`,
          },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: productId },
        data: {
          sku: data.sku,
          name: data.name,
          description: data.description || null,
          categoryId: data.categoryId ?? null,
          defaultSupplierId: data.defaultSupplierId ?? null,
          productType: data.productType,
          baseUnit: data.productType === "WEIGHT" ? "gram" : data.baseUnit,
          minStockBase: data.minStockBase,
          rackLocation: data.rackLocation || null,
          trackExpiry: data.trackExpiry,
          isQuickItem: data.isQuickItem,
        },
      });

      const keptIds = new Set<number>();
      const priceChanges: Array<{ unit: string; oldPrice: number; newPrice: number }> = [];

      // Clear barcode sementara pada unit lama agar tidak tabrakan unik saat tukar barcode
      await tx.productUnit.updateMany({
        where: { productId },
        data: { barcode: null },
      });

      for (const u of data.units) {
        const cleanBarcode =
          u.barcode && u.barcode.trim() ? u.barcode.trim() : null;

        if (u.id) {
          const prev = existing.units.find((eu) => eu.id === u.id);
          if (prev && prev.sellPrice !== u.sellPrice) {
            priceChanges.push({
              unit: u.unitName,
              oldPrice: prev.sellPrice,
              newPrice: u.sellPrice,
            });
          }

          await tx.productUnit.update({
            where: { id: u.id },
            data: {
              unitName: u.unitName,
              conversionToBase: u.conversionToBase,
              barcode: cleanBarcode,
              sellPrice: u.sellPrice,
              isDefaultSell: u.isDefaultSell,
              isDefaultBuy: u.isDefaultBuy,
              isRepackUnit: u.isRepackUnit,
            },
          });

          await tx.priceTier.deleteMany({ where: { productUnitId: u.id } });
          if (u.priceTiers.length > 0) {
            await tx.priceTier.createMany({
              data: u.priceTiers.map((t) => ({
                productUnitId: u.id!,
                customerTier: t.customerTier,
                minQtyBase: t.minQtyBase,
                unitPrice: t.unitPrice,
              })),
            });
          }
          keptIds.add(u.id);
        } else {
          const createdUnit = await tx.productUnit.create({
            data: {
              productId,
              unitName: u.unitName,
              conversionToBase: u.conversionToBase,
              barcode: cleanBarcode,
              sellPrice: u.sellPrice,
              isDefaultSell: u.isDefaultSell,
              isDefaultBuy: u.isDefaultBuy,
              isRepackUnit: u.isRepackUnit,
              priceTiers: {
                create: u.priceTiers.map((t) => ({
                  customerTier: t.customerTier,
                  minQtyBase: t.minQtyBase,
                  unitPrice: t.unitPrice,
                })),
              },
            },
          });
          keptIds.add(createdUnit.id);
        }
      }

      // Hapus unit yang dibuang jika tidak sedang dipakai di riwayat transaksi
      for (const oldUnit of existing.units) {
        if (!keptIds.has(oldUnit.id)) {
          const [usedSale, usedPurchase] = await Promise.all([
            tx.saleItem.count({ where: { productUnitId: oldUnit.id } }),
            tx.purchaseItem.count({ where: { productUnitId: oldUnit.id } }),
          ]);
          if (usedSale === 0 && usedPurchase === 0) {
            await tx.productUnit.delete({ where: { id: oldUnit.id } });
          }
        }
      }

      if (priceChanges.length > 0) {
        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: "PRICE_CHANGE",
            entityType: "PRODUCT",
            entityId: productId,
            detailsJson: JSON.stringify({
              productName: data.name,
              changes: priceChanges,
            }),
          },
        });
      }

      return tx.product.findUnique({
        where: { id: productId },
        include: { units: { include: { priceTiers: true } } },
      });
    });

    return NextResponse.json({ product: updated });
  } catch (error) {
    console.error("Error PUT /api/products/[id]:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui produk." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }

    await ensureSqliteWal();
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "ID produk tidak valid." }, { status: 400 });
    }

    const product = await prisma.product.update({
      where: { id: productId },
      data: { isActive: false },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "DEACTIVATE_PRODUCT",
        entityType: "PRODUCT",
        entityId: productId,
        detailsJson: JSON.stringify({ sku: product.sku, name: product.name }),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error DELETE /api/products/[id]:", error);
    return NextResponse.json(
      { error: "Gagal menonaktifkan produk." },
      { status: 500 }
    );
  }
}
