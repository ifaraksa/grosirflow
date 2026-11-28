import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { deductStockFefoTx } from "@/core/fefo";
import { todayIsoDate } from "@/core/format";

const opnameSubmitSchema = z.object({
  categoryId: z.number().int().positive().optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        physicalQtyBase: z.number().int().min(0),
        notes: z.string().trim().max(200).optional(),
      })
    )
    .min(1, "Minimal 1 produk harus dihitung."),
});

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { searchParams } = new URL(request.url);
    const categoryIdParam = searchParams.get("categoryId");

    const [history, products] = await Promise.all([
      prisma.stockOpname.findMany({
        take: 15,
        orderBy: { createdAt: "desc" },
        include: {
          category: { select: { name: true, rackLocation: true } },
          user: { select: { name: true } },
          items: {
            include: { product: { select: { name: true, baseUnit: true } } },
          },
        },
      }),
      prisma.product.findMany({
        where: {
          isActive: true,
          ...(categoryIdParam && categoryIdParam !== "ALL"
            ? { categoryId: Number(categoryIdParam) }
            : {}),
        },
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
        orderBy: [{ rackLocation: "asc" }, { name: "asc" }],
      }),
    ]);

    return NextResponse.json({
      history,
      products: products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        categoryName: p.category?.name ?? "Tanpa Kategori",
        rackLocation: p.rackLocation ?? p.category?.rackLocation ?? "-",
        productType: p.productType,
        baseUnit: p.baseUnit,
        systemQtyBase: p.batches.reduce((sum, b) => sum + b.remainingQtyBase, 0),
        units: p.units.map((u) => ({
          id: u.id,
          unitName: u.unitName,
          conversionToBase: u.conversionToBase,
          barcode: u.barcode,
        })),
      })),
    });
  } catch (error) {
    console.error("Error GET /api/inventory/opname:", error);
    return NextResponse.json(
      { error: "Gagal memuat data stok opname." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const body = await request.json();
    const parsed = opnameSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data opname tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const opnameCode = `OPN-${todayIsoDate().replace(/-/g, "")}-${Date.now()
      .toString()
      .slice(-4)}`;

    const opname = await prisma.$transaction(async (tx) => {
      const record = await tx.stockOpname.create({
        data: {
          opnameCode,
          categoryId: data.categoryId ?? null,
          status: "COMPLETED",
          notes: data.notes || null,
          userId: user.id,
          completedAt: new Date(),
        },
      });

      let adjustedCount = 0;

      for (const item of data.items) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          include: {
            batches: {
              where: {
                remainingQtyBase: { gt: 0 },
                status: { in: ["ACTIVE", "PROMO"] },
              },
              orderBy: { receivedAt: "desc" },
            },
          },
        });
        if (!product) continue;

        const systemQty = product.batches.reduce(
          (sum, b) => sum + b.remainingQtyBase,
          0
        );
        const diff = item.physicalQtyBase - systemQty;

        await tx.stockOpnameItem.create({
          data: {
            opnameId: record.id,
            productId: product.id,
            systemQtyBase: systemQty,
            physicalQtyBase: item.physicalQtyBase,
            diffQtyBase: diff,
            notes: item.notes || null,
          },
        });

        if (diff > 0) {
          // Fisik lebih banyak dari sistem -> tambahkan batch penyesuaian memakai modal terakhir
          const lastBatch = await tx.stockBatch.findFirst({
            where: { productId: product.id },
            orderBy: { receivedAt: "desc" },
          });
          const batch = await tx.stockBatch.create({
            data: {
              productId: product.id,
              batchCode: `B-OPN-${product.sku}-${Date.now().toString().slice(-4)}`,
              initialQtyBase: diff,
              remainingQtyBase: diff,
              costPerBaseX1000: lastBatch?.costPerBaseX1000 ?? 0,
              expiredDate: null,
              status: "ACTIVE",
              notes: `Selisih lebih ${opnameCode}`,
            },
          });
          await tx.stockMovement.create({
            data: {
              productId: product.id,
              batchId: batch.id,
              movementType: "OPNAME_ADJUST",
              qtyChangeBase: diff,
              balanceAfterBase: item.physicalQtyBase,
              referenceType: "OPNAME",
              referenceId: record.id,
              notes:
                item.notes ||
                `Stok opname ${opnameCode}: lebih +${diff} ${product.baseUnit}`,
              userId: user.id,
            },
          });
          adjustedCount++;
        } else if (diff < 0) {
          // Fisik lebih sedikit dari sistem -> potong FEFO
          await deductStockFefoTx(tx, {
            productId: product.id,
            qtyBase: Math.abs(diff),
            movementType: "OPNAME_ADJUST",
            referenceType: "OPNAME",
            referenceId: record.id,
            userId: user.id,
            notes:
              item.notes ||
              `Stok opname ${opnameCode}: kurang ${diff} ${product.baseUnit}`,
          });
          adjustedCount++;
        }
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "STOCK_ADJUST",
          entityType: "STOCK_OPNAME",
          entityId: record.id,
          detailsJson: JSON.stringify({
            opnameCode,
            totalItemsChecked: data.items.length,
            adjustedCount,
          }),
        },
      });

      return { record, adjustedCount };
    });

    return NextResponse.json({ ok: true, ...opname }, { status: 201 });
  } catch (error) {
    console.error("Error POST /api/inventory/opname:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Gagal menyimpan stok opname.",
      },
      { status: 500 }
    );
  }
}
