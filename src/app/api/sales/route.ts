import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, verifyOwnerOverridePin } from "@/core/auth";
import { prisma, ensureSqliteWal } from "@/core/db";
import { deductStockFefoTx } from "@/core/fefo";
import { calculateLineSubtotal, resolveUnitPrice } from "@/core/pricing";
import { todayIsoDate } from "@/core/format";
import type { CustomerTier } from "@/core/constants";

const saleItemInputSchema = z.object({
  productId: z.number().int().positive(),
  productUnitId: z.number().int().positive(),
  qtyUnit: z.number().positive("Jumlah item harus > 0"),
  discountAmount: z.number().int().min(0).default(0),
});

const salePaymentInputSchema = z.object({
  method: z.enum(["CASH", "QRIS", "TRANSFER"]),
  amount: z.number().int().positive(),
  cashReceived: z.number().int().min(0).optional(),
  qrisInboxId: z.number().int().positive().optional().nullable(),
  notes: z.string().trim().max(200).optional(),
});

const createSaleSchema = z.object({
  customerId: z.number().int().positive().optional().nullable(),
  items: z.array(saleItemInputSchema).min(1, "Keranjang belanja kosong."),
  discountAmount: z.number().int().min(0).default(0),
  payments: z.array(salePaymentInputSchema).default([]),
  dueDate: z.string().trim().optional().nullable(),
  ownerPin: z.string().optional(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();
    const isOwner = user.role === "OWNER";

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const customerId = searchParams.get("customerId");
    const debtOnly = searchParams.get("debtOnly") === "1";
    const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit") ?? 40)));

    const sales = await prisma.sale.findMany({
      where: {
        ...(debtOnly
          ? { remainingDebt: { gt: 0 }, status: { in: ["PARTIAL", "UNPAID"] } }
          : status && status !== "ALL"
            ? { status }
            : {}),
        ...(customerId ? { customerId: Number(customerId) } : {}),
      },
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { id: true, name: true, phone: true, tier: true, creditLimit: true } },
        user: { select: { id: true, name: true, role: true } },
        voider: { select: { id: true, name: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, baseUnit: true } },
          },
        },
        payments: {
          orderBy: { paidAt: "asc" },
          include: { user: { select: { name: true } } },
        },
      },
    });

    // Sembunyikan totalCogs & cogsTotal dari Pegawai!
    const sanitized = sales.map((s) => ({
      ...s,
      totalCogs: isOwner ? s.totalCogs : undefined,
      items: s.items.map((it) => ({
        ...it,
        cogsTotal: isOwner ? it.cogsTotal : undefined,
      })),
    }));

    return NextResponse.json({ sales: sanitized });
  } catch (error) {
    console.error("Error GET /api/sales:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar transaksi." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    await ensureSqliteWal();
    const isOwner = user.role === "OWNER";

    const body = await request.json();
    const parsed = createSaleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data transaksi tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // 1. Wajib ada shift terbuka agar laci uang selalu tercatat akurat
    const openShift = await prisma.cashShift.findFirst({
      where: { status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });
    if (!openShift) {
      return NextResponse.json(
        {
          error: "Belum ada Shift Kasir yang dibuka. Buka Shift terlebih dahulu.",
          code: "NO_OPEN_SHIFT",
        },
        { status: 400 }
      );
    }

    // 2. Cek diskon khusus oleh Pegawai -> butuh PIN Owner
    const hasManualDiscount =
      data.discountAmount > 0 || data.items.some((i) => i.discountAmount > 0);
    let approvedByOwnerId: number | null = null;

    if (!isOwner && hasManualDiscount) {
      if (!data.ownerPin) {
        return NextResponse.json(
          {
            error: "Pemberian diskon tambahan oleh Pegawai membutuhkan PIN Owner.",
            code: "OWNER_PIN_REQUIRED",
            reason: "DISCOUNT",
          },
          { status: 403 }
        );
      }
      const owner = await verifyOwnerOverridePin(data.ownerPin);
      if (!owner) {
        return NextResponse.json(
          { error: "PIN Owner tidak cocok.", code: "INVALID_OWNER_PIN" },
          { status: 403 }
        );
      }
      approvedByOwnerId = owner.id;
    }

    // 3. Cek pelanggan & tier
    let customer = null;
    if (data.customerId) {
      customer = await prisma.customer.findUnique({
        where: { id: data.customerId },
      });
      if (!customer || !customer.isActive) {
        return NextResponse.json(
          { error: "Pelanggan tidak ditemukan." },
          { status: 404 }
        );
      }
    }
    const customerTier: CustomerTier =
      (customer?.tier as CustomerTier | undefined) ?? "RETAIL";

    // 4. Jalankan seluruh validasi harga, plafon bon, FEFO, & penyimpanan dalam 1 transaksi atomik
    const result = await prisma.$transaction(async (tx) => {
      let subtotal = 0;

      const preparedItems: Array<{
        productId: number;
        productName: string;
        productUnitId: number;
        unitNameSnapshot: string;
        qtyUnitX1000: number;
        qtyBase: number;
        unitPrice: number;
        discountAmount: number;
        subtotal: number;
      }> = [];

      for (const item of data.items) {
        const unit = await tx.productUnit.findUnique({
          where: { id: item.productUnitId },
          include: {
            product: true,
            priceTiers: true,
          },
        });
        if (!unit || unit.productId !== item.productId || !unit.product.isActive) {
          throw new Error("Produk atau satuan tidak valid.");
        }

        const qtyUnitX1000 = Math.round(item.qtyUnit * 1000);
        const qtyBase = Math.round(item.qtyUnit * unit.conversionToBase);
        if (qtyBase <= 0) {
          throw new Error(`Jumlah ${unit.product.name} tidak valid.`);
        }

        const priceRes = resolveUnitPrice(
          unit,
          qtyBase,
          customerTier,
          unit.priceTiers
        );
        const lineSubtotal = calculateLineSubtotal(
          qtyUnitX1000,
          priceRes.appliedPrice,
          item.discountAmount
        );
        subtotal += lineSubtotal;

        preparedItems.push({
          productId: unit.productId,
          productName: unit.product.name,
          productUnitId: unit.id,
          unitNameSnapshot: unit.unitName,
          qtyUnitX1000,
          qtyBase,
          unitPrice: priceRes.appliedPrice,
          discountAmount: item.discountAmount,
          subtotal: lineSubtotal,
        });
      }

      const totalAmount = Math.max(0, subtotal - data.discountAmount);
      const paidAmount = Math.min(
        totalAmount,
        data.payments.reduce((sum, p) => sum + p.amount, 0)
      );
      const remainingDebt = Math.max(0, totalAmount - paidAmount);

      // Validasi Bon / Plafon Kredit
      let creditOverridden = false;
      if (remainingDebt > 0) {
        if (!customer) {
          throw Object.assign(
            new Error(
              "Transaksi ngutang/bon WAJIB memilih nama pelanggan yang terdaftar!"
            ),
            { httpStatus: 400, code: "CUSTOMER_REQUIRED_FOR_DEBT" }
          );
        }

        const debtAgg = await tx.sale.aggregate({
          where: {
            customerId: customer.id,
            status: { in: ["PARTIAL", "UNPAID"] },
          },
          _sum: { remainingDebt: true },
        });
        const currentDebt = debtAgg._sum.remainingDebt ?? 0;
        const attemptedTotalDebt = currentDebt + remainingDebt;

        if (attemptedTotalDebt > customer.creditLimit) {
          if (!isOwner && !approvedByOwnerId) {
            if (!data.ownerPin) {
              throw Object.assign(
                new Error(
                  `Total bon ${customer.name} (${attemptedTotalDebt}) melebihi plafon (${customer.creditLimit}). Butuh PIN Owner untuk mengizinkan.`
                ),
                {
                  httpStatus: 403,
                  code: "CREDIT_LIMIT_EXCEEDED",
                  meta: {
                    customerName: customer.name,
                    currentDebt,
                    creditLimit: customer.creditLimit,
                    attemptedTotalDebt,
                  },
                }
              );
            }
            const owner = await verifyOwnerOverridePin(data.ownerPin);
            if (!owner) {
              throw Object.assign(new Error("PIN Owner tidak cocok."), {
                httpStatus: 403,
                code: "INVALID_OWNER_PIN",
              });
            }
            approvedByOwnerId = owner.id;
          }
          creditOverridden = true;
        }
      }

      const saleStatus =
        remainingDebt === 0
          ? "PAID"
          : paidAmount > 0
            ? "PARTIAL"
            : "UNPAID";

      const datePart = todayIsoDate().replace(/-/g, "");
      const todayCount = await tx.sale.count({
        where: { invoiceNo: { startsWith: `INV-${datePart}-` } },
      });
      const invoiceNo = `INV-${datePart}-${String(todayCount + 1).padStart(
        4,
        "0"
      )}`;

      const sale = await tx.sale.create({
        data: {
          invoiceNo,
          shiftId: openShift.id,
          customerId: customer?.id ?? null,
          userId: user.id,
          subtotal,
          discountAmount: data.discountAmount,
          totalAmount,
          paidAmount,
          remainingDebt,
          totalCogs: 0,
          dueDate:
            remainingDebt > 0 ? data.dueDate || todayIsoDate(7) : null,
          status: saleStatus,
          notes: data.notes || null,
        },
      });

      // Potong stok FEFO per item + simpan SaleItem & SaleItemBatch
      let totalCogs = 0;
      for (const it of preparedItems) {
        const fefo = await deductStockFefoTx(tx, {
          productId: it.productId,
          qtyBase: it.qtyBase,
          movementType: "SALE",
          referenceType: "SALE",
          referenceId: sale.id,
          userId: user.id,
          notes: `Jual ${invoiceNo} (${it.unitNameSnapshot})`,
        });

        totalCogs += fefo.totalCogs;

        const saleItem = await tx.saleItem.create({
          data: {
            saleId: sale.id,
            productId: it.productId,
            productUnitId: it.productUnitId,
            unitNameSnapshot: it.unitNameSnapshot,
            qtyUnitX1000: it.qtyUnitX1000,
            qtyBase: it.qtyBase,
            unitPrice: it.unitPrice,
            discountAmount: it.discountAmount,
            subtotal: it.subtotal,
            cogsTotal: fefo.totalCogs,
          },
        });

        for (const alloc of fefo.allocations) {
          await tx.saleItemBatch.create({
            data: {
              saleItemId: saleItem.id,
              batchId: alloc.batchId,
              qtyBase: alloc.qtyBase,
              costPerBaseX1000: alloc.costPerBaseX1000,
            },
          });
        }
      }

      await tx.sale.update({
        where: { id: sale.id },
        data: { totalCogs },
      });

      // Catat seluruh metode pembayaran (bisa split Tunai + QRIS atau DP + Bon)
      for (const pay of data.payments) {
        const cashRec =
          pay.method === "CASH"
            ? Math.max(pay.amount, pay.cashReceived ?? pay.amount)
            : null;
        const cashChg =
          pay.method === "CASH" && cashRec !== null
            ? Math.max(0, cashRec - pay.amount)
            : null;

        await tx.salePayment.create({
          data: {
            saleId: sale.id,
            shiftId: openShift.id,
            amount: pay.amount,
            method: pay.method,
            cashReceived: cashRec,
            cashChange: cashChg,
            qrisInboxId: pay.qrisInboxId ?? null,
            userId: user.id,
            notes: pay.notes || null,
          },
        });

        if (pay.qrisInboxId) {
          await tx.qrisInboxLog.update({
            where: { id: pay.qrisInboxId },
            data: { status: "MATCHED", matchedSaleId: sale.id },
          });
        }
      }

      if (creditOverridden) {
        await tx.auditLog.create({
          data: {
            userId: user.id,
            approvedBy: approvedByOwnerId ?? (isOwner ? user.id : null),
            action: "OVERRIDE_CREDIT",
            entityType: "SALE",
            entityId: sale.id,
            detailsJson: JSON.stringify({
              invoiceNo,
              customerName: customer?.name,
              remainingDebt,
              creditLimit: customer?.creditLimit,
            }),
          },
        });
      }

      if (hasManualDiscount && approvedByOwnerId) {
        await tx.auditLog.create({
          data: {
            userId: user.id,
            approvedBy: approvedByOwnerId,
            action: "APPROVED_DISCOUNT",
            entityType: "SALE",
            entityId: sale.id,
            detailsJson: JSON.stringify({
              invoiceNo,
              discountAmount: data.discountAmount,
            }),
          },
        });
      }

      return tx.sale.findUnique({
        where: { id: sale.id },
        include: {
          customer: { select: { id: true, name: true, phone: true, tier: true } },
          user: { select: { name: true } },
          items: {
            include: { product: { select: { name: true, sku: true } } },
          },
          payments: true,
        },
      });
    });

    const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } });

    return NextResponse.json(
      {
        ok: true,
        sale: {
          ...result,
          totalCogs: isOwner ? result?.totalCogs : undefined,
        },
        store: {
          storeName: setting?.storeName ?? "Toko Sembako Berkah",
          storeAddress: setting?.storeAddress ?? "",
          storePhone: setting?.storePhone ?? "",
          receiptFooter: setting?.receiptFooter ?? "",
        },
      },
      { status: 201 }
    );
  } catch (error) {
    const customErr = error as Error & {
      httpStatus?: number;
      code?: string;
      meta?: unknown;
    };
    if (customErr.httpStatus) {
      return NextResponse.json(
        {
          error: customErr.message,
          code: customErr.code,
          meta: customErr.meta,
        },
        { status: customErr.httpStatus }
      );
    }
    console.error("Error POST /api/sales:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan transaksi kasir.",
      },
      { status: 500 }
    );
  }
}
