import { NextResponse } from "next/server";
import { getCurrentUser } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { formatStockBreakdown } from "@/core/pricing";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "OWNER") {
      return NextResponse.json({ error: "Khusus Owner." }, { status: 403 });
    }
    await ensureSqliteWal();

    const [setting, products] = await Promise.all([
      prisma.storeSetting.findUnique({ where: { id: 1 } }),
      prisma.product.findMany({
        where: { isActive: true },
        include: {
          defaultSupplier: true,
          units: { orderBy: { conversionToBase: "desc" } },
          batches: {
            where: {
              remainingQtyBase: { gt: 0 },
              status: { in: ["ACTIVE", "PROMO"] },
            },
          },
        },
      }),
    ]);

    const grouped = new Map<
      string,
      {
        supplierId: number | null;
        supplierName: string;
        whatsapp: string | null;
        items: Array<{
          productId: number;
          name: string;
          stockLabel: string;
          minLabel: string;
          suggestedOrderLabel: string;
        }>;
      }
    >();

    for (const p of products) {
      const totalBase = p.batches.reduce((s, b) => s + b.remainingQtyBase, 0);
      if (totalBase > p.minStockBase) continue;

      const key = p.defaultSupplier ? String(p.defaultSupplier.id) : "NONE";
      if (!grouped.has(key)) {
        grouped.set(key, {
          supplierId: p.defaultSupplier?.id ?? null,
          supplierName: p.defaultSupplier?.name ?? "Belum Ada Supplier Utama",
          whatsapp: p.defaultSupplier?.whatsapp ?? p.defaultSupplier?.phone ?? null,
          items: [],
        });
      }

      const buyUnit =
        p.units.find((u) => u.isDefaultBuy) ?? p.units[0];
      const deficitBase = Math.max(p.minStockBase * 2 - totalBase, buyUnit?.conversionToBase ?? 1);
      const suggestedCount = Math.max(
        1,
        Math.ceil(deficitBase / Math.max(1, buyUnit?.conversionToBase ?? 1))
      );

      grouped.get(key)!.items.push({
        productId: p.id,
        name: p.name,
        stockLabel: formatStockBreakdown(totalBase, p.baseUnit, p.units),
        minLabel: formatStockBreakdown(p.minStockBase, p.baseUnit, p.units),
        suggestedOrderLabel: `${suggestedCount} ${buyUnit?.unitName ?? p.baseUnit}`,
      });
    }

    const storeName = setting?.storeName ?? "Toko Sembako";
    const groups = Array.from(grouped.values()).map((g) => {
      const lines = g.items.map(
        (it, idx) => `${idx + 1}. ${it.name} — ${it.suggestedOrderLabel}`
      );
      const waMessage = `Halo ${g.supplierName}, saya dari *${storeName}* mau pesan stok:\n${lines.join(
        "\n"
      )}\n\nMohon info ketersediaan & total harganya ya. Terima kasih!`;

      const cleanWa = g.whatsapp
        ? g.whatsapp.replace(/[^0-9]/g, "").replace(/^0/, "62")
        : null;

      return {
        ...g,
        waMessage,
        waUrl: cleanWa
          ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(waMessage)}`
          : null,
      };
    });

    return NextResponse.json({ groups });
  } catch (error) {
    console.error("Error GET /api/suppliers/restock-list:", error);
    return NextResponse.json(
      { error: "Gagal menyusun daftar belanja stok menipis." },
      { status: 500 }
    );
  }
}
