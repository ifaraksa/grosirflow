import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const { searchParams } = new URL(request.url);
    const productIdParam = searchParams.get("productId");
    const movementType = searchParams.get("movementType");
    const limit = Math.min(200, Math.max(10, Number(searchParams.get("limit") ?? 80)));

    const movements = await prisma.stockMovement.findMany({
      where: {
        ...(productIdParam && productIdParam !== "ALL"
          ? { productId: Number(productIdParam) }
          : {}),
        ...(movementType && movementType !== "ALL" ? { movementType } : {}),
      },
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        product: {
          select: { id: true, sku: true, name: true, baseUnit: true, productType: true },
        },
        batch: { select: { id: true, batchCode: true, expiredDate: true } },
        user: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json({ movements });
  } catch (error) {
    console.error("Error GET /api/inventory/movements:", error);
    return NextResponse.json(
      { error: "Gagal memuat kartu stok." },
      { status: 500 }
    );
  }
}
