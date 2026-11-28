import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { classifyExpiryStatus, calculateBatchCogs } from "@/core/fefo";
import { formatStockBreakdown } from "@/core/pricing";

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

    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });
    const warnDays = setting?.expiryWarnDays ?? 60;
    const criticalDays = setting?.expiryCriticalDays ?? 30;

    if (!q) {
      // Kembalikan contoh barcode cepat agar mudah dicoba / navigasi
      const quickProducts = await prisma.product.findMany({
        where: { isActive: true },
        take: 8,
        orderBy: { sku: "asc" },
        include: {
          units: { orderBy: { conversionToBase: "asc" } },
        },
      });
      return NextResponse.json({
        found: false,
        quickSamples: quickProducts.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          productType: p.productType,
          units: p.units.map((u) => ({
            id: u.id,
            unitName: u.unitName,
            barcode: u.barcode,
            sellPrice: u.sellPrice,
          })),
        })),
      });
    }

    const productInclude = {
      category: true,
      defaultSupplier: true,
      units: {
        orderBy: { conversionToBase: "asc" as const },
        include: {
          priceTiers: { orderBy: { minQtyBase: "asc" as const } },
        },
      },
      batches: {
        where: {
          remainingQtyBase: { gt: 0 },
          status: { in: ["ACTIVE", "PROMO"] },
        },
        orderBy: [{ expiredDate: "asc" as const }, { receivedAt: "asc" as const }],
      },
    };

    // 1. Prioritas tertinggi: exact match barcode pada ProductUnit
    let matchedUnitId: number | null = null;
    let matchedProduct = null;

    const unitHit = await prisma.productUnit.findUnique({
      where: { barcode: q },
      include: {
        product: {
          include: productInclude,
        },
      },
    });

    if (unitHit && unitHit.product.isActive) {
      matchedUnitId = unitHit.id;
      matchedProduct = unitHit.product;
    }

    // 2. Jika bukan barcode, cek SKU exact
    if (!matchedProduct) {
      const skuHit = await prisma.product.findFirst({
        where: {
          isActive: true,
          sku: { equals: q },
        },
        include: productInclude,
      });
      if (skuHit) matchedProduct = skuHit;
    }

    // 3. Jika belum ketemu, cari berdasarkan nama / SKU parsial
    if (!matchedProduct) {
      const matches = await prisma.product.findMany({
        where: {
          isActive: true,
          OR: [
            { name: { contains: q } },
            { sku: { contains: q } },
            { description: { contains: q } },
            {
              units: {
                some: {
                  barcode: { contains: q },
                },
              },
            },
          ],
        },
        take: 15,
        orderBy: { name: "asc" },
        include: productInclude,
      });

      if (matches.length === 1) {
        matchedProduct = matches[0];
      } else if (matches.length > 1) {
        return NextResponse.json({
          found: false,
          multiple: true,
          suggestions: matches.map((p) => {
            const totalBase = p.batches.reduce(
              (sum, b) => sum + b.remainingQtyBase,
              0
            );
            const defaultUnit =
              p.units.find((u) => u.isDefaultSell) ?? p.units[0];
            return {
              id: p.id,
              sku: p.sku,
              name: p.name,
              rackLocation: p.rackLocation ?? p.category?.rackLocation ?? null,
              productType: p.productType,
              defaultUnitName: defaultUnit?.unitName ?? p.baseUnit,
              defaultPrice: defaultUnit?.sellPrice ?? 0,
              defaultBarcode: defaultUnit?.barcode ?? null,
              stockLabel: formatStockBreakdown(totalBase, p.baseUnit, p.units),
            };
          }),
        });
      }
    }

    if (!matchedProduct) {
      return NextResponse.json({
        found: false,
        notFoundQuery: q,
      });
    }

    const totalBase = matchedProduct.batches.reduce(
      (sum, b) => sum + b.remainingQtyBase,
      0
    );

    const matchedUnit =
      matchedProduct.units.find((u) => u.id === matchedUnitId) ??
      matchedProduct.units.find((u) => u.isDefaultSell) ??
      matchedProduct.units[0] ??
      null;

    // Hitung estimasi modal rata-rata tertimbang (KHUSUS OWNER)
    let weightedCostPerBaseX1000: number | null = null;
    if (isOwner && totalBase > 0) {
      const totalValue = matchedProduct.batches.reduce(
        (sum, b) =>
          sum + calculateBatchCogs(b.remainingQtyBase, b.costPerBaseX1000),
        0
      );
      weightedCostPerBaseX1000 = Math.round((totalValue * 1000) / totalBase);
    }

    const batchesDto = matchedProduct.batches.map((b) => {
      const exp = classifyExpiryStatus(b.expiredDate, warnDays, criticalDays);
      return {
        id: b.id,
        batchCode: b.batchCode,
        remainingQtyBase: b.remainingQtyBase,
        qtyLabel: formatStockBreakdown(
          b.remainingQtyBase,
          matchedProduct.baseUnit,
          matchedProduct.units
        ),
        expiredDate: b.expiredDate,
        expiryLevel: exp.level,
        daysLeft: exp.daysLeft,
        status: b.status,
        receivedAt: b.receivedAt,
        // Ketat: field modal hanya ada untuk OWNER
        ...(isOwner
          ? {
              costPerBaseX1000: b.costPerBaseX1000,
              batchValue: calculateBatchCogs(
                b.remainingQtyBase,
                b.costPerBaseX1000
              ),
            }
          : {}),
      };
    });

    return NextResponse.json({
      found: true,
      isOwner,
      matchedByBarcode: matchedUnitId !== null,
      matchedUnit: matchedUnit
        ? {
            id: matchedUnit.id,
            unitName: matchedUnit.unitName,
            conversionToBase: matchedUnit.conversionToBase,
            barcode: matchedUnit.barcode,
            sellPrice: matchedUnit.sellPrice,
            ...(isOwner && weightedCostPerBaseX1000 !== null
              ? {
                  estimatedCost: Math.round(
                    (weightedCostPerBaseX1000 * matchedUnit.conversionToBase) /
                      1000
                  ),
                }
              : {}),
          }
        : null,
      product: {
        id: matchedProduct.id,
        sku: matchedProduct.sku,
        name: matchedProduct.name,
        description: matchedProduct.description,
        categoryName: matchedProduct.category?.name ?? "Tanpa Kategori",
        supplierName: isOwner
          ? matchedProduct.defaultSupplier?.name ?? "Belum diatur"
          : undefined,
        productType: matchedProduct.productType,
        baseUnit: matchedProduct.baseUnit,
        rackLocation:
          matchedProduct.rackLocation ??
          matchedProduct.category?.rackLocation ??
          "-",
        trackExpiry: matchedProduct.trackExpiry,
        isQuickItem: matchedProduct.isQuickItem,
        minStockBase: matchedProduct.minStockBase,
        minStockLabel: formatStockBreakdown(
          matchedProduct.minStockBase,
          matchedProduct.baseUnit,
          matchedProduct.units
        ),
      },
      stock: {
        totalBase,
        stockLabel: formatStockBreakdown(
          totalBase,
          matchedProduct.baseUnit,
          matchedProduct.units
        ),
        isLowStock: totalBase <= matchedProduct.minStockBase,
        nearestExpiry:
          batchesDto.find((b) => b.expiredDate !== null) ?? null,
      },
      units: matchedProduct.units.map((u) => ({
        id: u.id,
        unitName: u.unitName,
        conversionToBase: u.conversionToBase,
        barcode: u.barcode,
        sellPrice: u.sellPrice,
        isDefaultSell: u.isDefaultSell,
        isDefaultBuy: u.isDefaultBuy,
        isRepackUnit: u.isRepackUnit,
        ...(isOwner && weightedCostPerBaseX1000 !== null
          ? {
              estimatedCost: Math.round(
                (weightedCostPerBaseX1000 * u.conversionToBase) / 1000
              ),
            }
          : {}),
        priceTiers: u.priceTiers.map((t) => ({
          id: t.id,
          customerTier: t.customerTier,
          minQtyBase: t.minQtyBase,
          minQtyUnitLabel:
            matchedProduct.baseUnit === "gram"
              ? `${Number((t.minQtyBase / 1000).toFixed(2))} kg`
              : `${Math.round(t.minQtyBase / u.conversionToBase)} ${u.unitName}`,
          unitPrice: t.unitPrice,
        })),
      })),
      batches: batchesDto,
    });
  } catch (error) {
    console.error("Error GET /api/products/lookup:", error);
    return NextResponse.json(
      { error: "Gagal mencari data barang." },
      { status: 500 }
    );
  }
}
