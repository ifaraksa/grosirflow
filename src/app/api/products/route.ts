import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { calculateBatchCogs, classifyExpiryStatus } from "@/core/fefo";
import { formatStockBreakdown } from "@/core/pricing";

const priceTierInputSchema = z.object({
  customerTier: z.enum(["ALL", "RETAIL", "WARUNG", "AGEN"]).default("ALL"),
  minQtyBase: z.number().int().positive(),
  unitPrice: z.number().int().positive(),
});

const productUnitInputSchema = z.object({
  id: z.number().int().positive().optional(),
  unitName: z.string().trim().min(1, "Nama satuan wajib diisi").max(40),
  conversionToBase: z.number().int().positive(),
  barcode: z.string().trim().max(64).optional().nullable(),
  sellPrice: z.number().int().min(0),
  isDefaultSell: z.boolean().default(false),
  isDefaultBuy: z.boolean().default(false),
  isRepackUnit: z.boolean().default(false),
  priceTiers: z.array(priceTierInputSchema).default([]),
});

const createProductSchema = z.object({
  sku: z.string().trim().max(40).optional(),
  name: z.string().trim().min(2, "Nama produk minimal 2 karakter").max(120),
  description: z.string().trim().max(500).optional().nullable(),
  categoryId: z.number().int().positive().optional().nullable(),
  defaultSupplierId: z.number().int().positive().optional().nullable(),
  productType: z.enum(["PACKAGED", "WEIGHT"]).default("PACKAGED"),
  baseUnit: z.enum(["pcs", "gram", "ml"]).default("pcs"),
  minStockBase: z.number().int().min(0).default(0),
  rackLocation: z.string().trim().max(60).optional().nullable(),
  trackExpiry: z.boolean().default(true),
  isQuickItem: z.boolean().default(false),
  units: z.array(productUnitInputSchema).min(1, "Minimal 1 satuan wajib diisi"),
  initialStock: z
    .object({
      qtyBase: z.number().int().min(0),
      unitCostPerConversion: z.number().int().min(0),
      conversionForCost: z.number().int().positive().default(1),
      expiredDate: z.string().trim().optional().nullable(),
    })
    .optional(),
});

async function generateNextSku(): Promise<string> {
  const count = await prisma.product.count();
  let seq = count + 1;
  while (true) {
    const candidate = `BRG-${String(seq).padStart(4, "0")}`;
    const exists = await prisma.product.findUnique({ where: { sku: candidate } });
    if (!exists) return candidate;
    seq += 1;
  }
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();
    const isOwner = user.role === "OWNER";

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim();
    const categoryIdParam = searchParams.get("categoryId");
    const productType = searchParams.get("productType");
    const lowStockOnly = searchParams.get("lowStockOnly") === "1";

    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });
    const warnDays = setting?.expiryWarnDays ?? 60;
    const criticalDays = setting?.expiryCriticalDays ?? 30;

    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        ...(categoryIdParam ? { categoryId: Number(categoryIdParam) } : {}),
        ...(productType === "PACKAGED" || productType === "WEIGHT"
          ? { productType }
          : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q } },
                { sku: { contains: q } },
                { description: { contains: q } },
                { units: { some: { barcode: { contains: q } } } },
              ],
            }
          : {}),
      },
      include: {
        category: true,
        defaultSupplier: true,
        units: {
          orderBy: { conversionToBase: "asc" },
          include: { priceTiers: { orderBy: { minQtyBase: "asc" } } },
        },
        batches: {
          where: {
            remainingQtyBase: { gt: 0 },
            status: { in: ["ACTIVE", "PROMO"] },
          },
          orderBy: [{ expiredDate: "asc" }, { receivedAt: "asc" }],
        },
      },
      orderBy: { sku: "asc" },
    });

    const mapped = products
      .map((p) => {
        const totalBase = p.batches.reduce(
          (sum, b) => sum + b.remainingQtyBase,
          0
        );
        const stockValue = isOwner
          ? p.batches.reduce(
              (sum, b) =>
                sum + calculateBatchCogs(b.remainingQtyBase, b.costPerBaseX1000),
              0
            )
          : undefined;
        const latestCostPerBaseX1000 =
          isOwner && p.batches.length > 0
            ? p.batches[p.batches.length - 1].costPerBaseX1000
            : undefined;
        const nearestDatedBatch = p.batches.find((b) => b.expiredDate);
        const expiryInfo = nearestDatedBatch
          ? classifyExpiryStatus(
              nearestDatedBatch.expiredDate,
              warnDays,
              criticalDays
            )
          : { level: "NONE" as const, daysLeft: null };

        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          description: p.description,
          categoryId: p.categoryId,
          categoryName: p.category?.name ?? "Tanpa Kategori",
          defaultSupplierId: p.defaultSupplierId,
          supplierName: isOwner ? p.defaultSupplier?.name ?? null : undefined,
          productType: p.productType,
          baseUnit: p.baseUnit,
          minStockBase: p.minStockBase,
          minStockLabel: formatStockBreakdown(
            p.minStockBase,
            p.baseUnit,
            p.units
          ),
          rackLocation: p.rackLocation ?? p.category?.rackLocation ?? "",
          trackExpiry: p.trackExpiry,
          isQuickItem: p.isQuickItem,
          totalBase,
          stockLabel: formatStockBreakdown(totalBase, p.baseUnit, p.units),
          isLowStock: totalBase <= p.minStockBase,
          batchCount: p.batches.length,
          nearestExpiredDate: nearestDatedBatch?.expiredDate ?? null,
          expiryLevel: expiryInfo.level,
          daysLeft: expiryInfo.daysLeft,
          stockValue,
          latestCostPerBaseX1000,
          units: p.units.map((u) => ({
            id: u.id,
            unitName: u.unitName,
            conversionToBase: u.conversionToBase,
            barcode: u.barcode,
            sellPrice: u.sellPrice,
            isDefaultSell: u.isDefaultSell,
            isDefaultBuy: u.isDefaultBuy,
            isRepackUnit: u.isRepackUnit,
            estimatedCost:
              isOwner && latestCostPerBaseX1000 !== undefined
                ? Math.round(
                    (latestCostPerBaseX1000 * u.conversionToBase) / 1000
                  )
                : undefined,
            priceTiers: u.priceTiers,
          })),
        };
      })
      .filter((item) => (!lowStockOnly ? true : item.isLowStock));

    return NextResponse.json({ products: mapped });
  } catch (error) {
    console.error("Error GET /api/products:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar produk." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json(
        { error: "Hanya Owner yang dapat menambah master produk." },
        { status: 403 }
      );
    }

    await ensureSqliteWal();
    const body = await request.json();
    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data produk tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const sku = data.sku && data.sku.length > 0 ? data.sku : await generateNextSku();

    // Cek duplikasi SKU & barcode sebelum simpan
    const existingSku = await prisma.product.findUnique({ where: { sku } });
    if (existingSku) {
      return NextResponse.json(
        { error: `SKU "${sku}" sudah digunakan produk lain.` },
        { status: 409 }
      );
    }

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
        where: { barcode: { in: barcodes } },
        include: { product: { select: { name: true } } },
      });
      if (conflict) {
        return NextResponse.json(
          {
            error: `Barcode "${conflict.barcode}" sudah dipakai oleh ${conflict.product.name} (${conflict.unitName}).`,
          },
          { status: 409 }
        );
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sku,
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
          units: {
            create: data.units.map((u, idx) => ({
              unitName: u.unitName,
              conversionToBase: u.conversionToBase,
              barcode: u.barcode && u.barcode.trim() ? u.barcode.trim() : null,
              sellPrice: u.sellPrice,
              isDefaultSell: u.isDefaultSell || idx === 0,
              isDefaultBuy: u.isDefaultBuy,
              isRepackUnit: u.isRepackUnit,
              priceTiers: {
                create: u.priceTiers.map((t) => ({
                  customerTier: t.customerTier,
                  minQtyBase: t.minQtyBase,
                  unitPrice: t.unitPrice,
                })),
              },
            })),
          },
        },
        include: { units: { include: { priceTiers: true } } },
      });

      // Jika ada stok awal, buat batch + kartu stok permanen
      if (data.initialStock && data.initialStock.qtyBase > 0) {
        const costPerBaseX1000 = Math.round(
          (data.initialStock.unitCostPerConversion * 1000) /
            Math.max(1, data.initialStock.conversionForCost)
        );
        const batch = await tx.stockBatch.create({
          data: {
            productId: product.id,
            batchCode: `B-INIT-${sku}-${Date.now().toString().slice(-4)}`,
            initialQtyBase: data.initialStock.qtyBase,
            remainingQtyBase: data.initialStock.qtyBase,
            costPerBaseX1000,
            expiredDate:
              data.trackExpiry && data.initialStock.expiredDate
                ? data.initialStock.expiredDate
                : null,
            status: "ACTIVE",
            notes: "Stok awal saat input master produk",
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            batchId: batch.id,
            movementType: "INITIAL",
            qtyChangeBase: data.initialStock.qtyBase,
            balanceAfterBase: data.initialStock.qtyBase,
            referenceType: "MANUAL",
            referenceId: product.id,
            notes: "Stok awal produk baru",
            userId: user.id,
          },
        });
      }

      return product;
    });

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/products:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan produk baru." },
      { status: 500 }
    );
  }
}
