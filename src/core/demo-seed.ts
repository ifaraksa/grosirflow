import type { PrismaClient } from "@prisma/client";
import { hashPin, generateBridgeToken } from "./crypto";
import { todayIsoDate } from "./format";

function daysAgoDate(daysAgo: number, hour = 10, minute = 15): Date {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d;
}

/**
 * Mengisi ulang database SQLite dengan dataset showcase portofolio 30 hari yang realistis:
 * - 2 akun (Owner & Cashier)
 * - 10 produk sembako (multi-satuan, timbangan gram, expired kritis/waspada, stok tipis, & 2 dead stock)
 * - 18 transaksi penjualan tersebar 21 hari terakhir (Tunai, QRIS, Campuran, & Bon jatuh tempo)
 * - 3 shift tertutup (termasuk 1 contoh selisih laci) + 1 shift aktif siap transaksi
 * - 5 pengeluaran operasional, 2 faktur pembelian supplier, 3 log QRIS, & 4 audit log
 */
export async function resetAndSeedPortfolioDemo(
  prisma: PrismaClient
): Promise<{ salesCount: number; productsCount: number }> {
  await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
  await prisma.$queryRawUnsafe("PRAGMA foreign_keys = OFF;");

  // Bersihkan seluruh tabel secara aman dalam urutan relasi
  await prisma.auditLog.deleteMany();
  await prisma.returnItem.deleteMany();
  await prisma.return.deleteMany();
  await prisma.salePayment.deleteMany();
  await prisma.qrisInboxLog.deleteMany();
  await prisma.saleItemBatch.deleteMany();
  await prisma.saleItem.deleteMany();
  await prisma.sale.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.cashShift.deleteMany();
  await prisma.stockOpnameItem.deleteMany();
  await prisma.stockOpname.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.stockBatch.deleteMany();
  await prisma.purchasePayment.deleteMany();
  await prisma.purchaseItem.deleteMany();
  await prisma.purchase.deleteMany();
  await prisma.priceTier.deleteMany();
  await prisma.productUnit.deleteMany();
  await prisma.product.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();
  await prisma.storeSetting.deleteMany();

  await prisma.$queryRawUnsafe("PRAGMA foreign_keys = ON;");

  // 1. Pengaturan Toko Demo
  await prisma.storeSetting.create({
    data: {
      id: 1,
      storeName: "GrosirFlow Mart (Demo)",
      storeAddress: "Jl. Raya Niaga No. 88, Bandung",
      storePhone: "0812-3456-7890",
      receiptFooter:
        "Terima kasih telah berbelanja! / Thank you for shopping at GrosirFlow Mart!",
      qrisMode: "DYNAMIC_OFFLINE",
      qrisAutoComplete: false,
      soundboxEnabled: true,
      bridgeSecretToken: generateBridgeToken(),
      expiryWarnDays: 60,
      expiryCriticalDays: 30,
    },
  });

  // 2. Akun Owner & Pegawai Kasir
  const owner = await prisma.user.create({
    data: {
      name: "Alex Pratama (Owner)",
      role: "OWNER",
      pinHash: hashPin("123456"),
      isActive: true,
    },
  });
  const cashier = await prisma.user.create({
    data: {
      name: "Rina Sari (Cashier)",
      role: "CASHIER",
      pinHash: hashPin("111111"),
      isActive: true,
    },
  });

  // 3. Kategori & Rak
  const catMie = await prisma.category.create({
    data: { name: "Mie Instan / Instant Noodles", rackLocation: "Rak A1" },
  });
  const catBeras = await prisma.category.create({
    data: { name: "Beras & Biji / Rice & Grains", rackLocation: "Gudang Bawah" },
  });
  const catTepung = await prisma.category.create({
    data: { name: "Tepung & Gula / Flour & Sugar", rackLocation: "Rak B1" },
  });
  const catMinyak = await prisma.category.create({
    data: { name: "Minyak & Susu / Oil & Dairy", rackLocation: "Rak A2" },
  });
  const catMinuman = await prisma.category.create({
    data: { name: "Kopi & Teh / Coffee & Tea", rackLocation: "Rak C1" },
  });
  const catBumbu = await prisma.category.create({
    data: { name: "Bumbu & RT / Condiments & Home", rackLocation: "Rak D1" },
  });

  // 4. Supplier
  const supIndofood = await prisma.supplier.create({
    data: {
      name: "PT Nusantara Pangan Distribusi",
      phone: "0812-1111-2222",
      whatsapp: "6281211112222",
      address: "Kawasan Pergudangan Timur",
      defaultTempoDays: 14,
    },
  });
  const supBeras = await prisma.supplier.create({
    data: {
      name: "CV Sumber Makmur Beras",
      phone: "0813-2222-3333",
      whatsapp: "6281322223333",
      address: "Pasar Induk Caringin",
      defaultTempoDays: 7,
    },
  });
  const supMinyak = await prisma.supplier.create({
    data: {
      name: "Agen Sembako Jaya Sentosa",
      phone: "0815-3333-4444",
      whatsapp: "6281533334444",
      address: "Komplek Niaga Barat",
      defaultTempoDays: 14,
    },
  });

  // 5. Pelanggan Langganan (Warung & Agen)
  const custBuSiti = await prisma.customer.create({
    data: {
      name: "Warung Bu Siti",
      phone: "0856-7777-8888",
      address: "Jl. Melati RT 03",
      tier: "WARUNG",
      creditLimit: 2500000,
    },
  });
  const custPakBudi = await prisma.customer.create({
    data: {
      name: "Warung Pak Budi",
      phone: "0857-9999-0000",
      address: "Gang Mawar No. 8",
      tier: "WARUNG",
      creditLimit: 1500000,
    },
  });
  const custAgen = await prisma.customer.create({
    data: {
      name: "Agen Sembako Maju Jaya",
      phone: "0811-4444-5555",
      address: "Jl. Pasar Baru No. 12",
      tier: "AGEN",
      creditLimit: 6000000,
    },
  });

  // 6. Produk (10 produk realistis: kemasan, timbangan, repack, expired kritis/waspada, stok tipis, & 2 dead stock!)
  const indomie = await prisma.product.create({
    data: {
      sku: "BRG-0001",
      name: "Indomie Goreng Original 85g",
      description: "Mie instan goreng rasa original 85g (1 Dus = 40 Pcs). Fast-moving staple.",
      categoryId: catMie.id,
      defaultSupplierId: supIndofood.id,
      productType: "PACKAGED",
      baseUnit: "pcs",
      minStockBase: 80,
      rackLocation: "Rak A1",
      trackExpiry: true,
    },
  });
  const indomiePcs = await prisma.productUnit.create({
    data: {
      productId: indomie.id,
      unitName: "Pcs",
      conversionToBase: 1,
      barcode: "8998866200578",
      sellPrice: 3200,
      isDefaultSell: true,
    },
  });
  const indomieDus = await prisma.productUnit.create({
    data: {
      productId: indomie.id,
      unitName: "Dus (40 Pcs)",
      conversionToBase: 40,
      barcode: "8998866200579",
      sellPrice: 115000,
      isDefaultBuy: true,
    },
  });
  await prisma.priceTier.createMany({
    data: [
      { productUnitId: indomiePcs.id, customerTier: "ALL", minQtyBase: 5, unitPrice: 3000 },
      { productUnitId: indomiePcs.id, customerTier: "WARUNG", minQtyBase: 10, unitPrice: 2900 },
      { productUnitId: indomieDus.id, customerTier: "AGEN", minQtyBase: 200, unitPrice: 112000 },
    ],
  });
  const indomieB1 = await prisma.stockBatch.create({
    data: {
      productId: indomie.id,
      batchCode: "B-IND-001",
      initialQtyBase: 80,
      remainingQtyBase: 55,
      costPerBaseX1000: 2700000,
      expiredDate: todayIsoDate(14), // Kritis
      status: "ACTIVE",
    },
  });
  const indomieB2 = await prisma.stockBatch.create({
    data: {
      productId: indomie.id,
      batchCode: "B-IND-002",
      initialQtyBase: 160,
      remainingQtyBase: 160,
      costPerBaseX1000: 2750000,
      expiredDate: todayIsoDate(175),
      status: "ACTIVE",
    },
  });

  const beras = await prisma.product.create({
    data: {
      sku: "BRG-0002",
      name: "Beras Ramos Pulen Super",
      description: "Beras putih pulen super (timbangan curah, kemasan repack 5kg, atau karung 50kg).",
      categoryId: catBeras.id,
      defaultSupplierId: supBeras.id,
      productType: "WEIGHT",
      baseUnit: "gram",
      minStockBase: 50000,
      rackLocation: "Gudang Bawah",
      trackExpiry: false,
      isQuickItem: true,
    },
  });
  const berasKg = await prisma.productUnit.create({
    data: {
      productId: beras.id,
      unitName: "Kg",
      conversionToBase: 1000,
      barcode: "2000000000011",
      sellPrice: 15000,
      isDefaultSell: true,
    },
  });
  const beras5kg = await prisma.productUnit.create({
    data: {
      productId: beras.id,
      unitName: "Bungkus 5kg",
      conversionToBase: 5000,
      barcode: "2000000000015",
      sellPrice: 72000,
      isRepackUnit: true,
    },
  });
  const berasKarung = await prisma.productUnit.create({
    data: {
      productId: beras.id,
      unitName: "Karung 50kg",
      conversionToBase: 50000,
      barcode: "2000000000050",
      sellPrice: 695000,
      isDefaultBuy: true,
    },
  });
  await prisma.priceTier.create({
    data: { productUnitId: berasKg.id, customerTier: "ALL", minQtyBase: 5000, unitPrice: 14500 },
  });
  const berasB1 = await prisma.stockBatch.create({
    data: {
      productId: beras.id,
      batchCode: "B-BRS-001",
      initialQtyBase: 200000,
      remainingQtyBase: 138500, // 2 Karung + 38,5 kg
      costPerBaseX1000: 13600, // Rp13,6/gram exact
      expiredDate: null,
      status: "ACTIVE",
    },
  });

  const terigu = await prisma.product.create({
    data: {
      sku: "BRG-0003",
      name: "Tepung Terigu Segitiga Biru Curah",
      description: "Tepung terigu serbaguna curah & sak 25kg. Mendukung jual per kg maupun nominal rupiah.",
      categoryId: catTepung.id,
      defaultSupplierId: supMinyak.id,
      productType: "WEIGHT",
      baseUnit: "gram",
      minStockBase: 25000,
      rackLocation: "Rak B1",
      trackExpiry: true,
      isQuickItem: true,
    },
  });
  const teriguKg = await prisma.productUnit.create({
    data: {
      productId: terigu.id,
      unitName: "Kg",
      conversionToBase: 1000,
      barcode: "2000000000021",
      sellPrice: 12000,
      isDefaultSell: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: terigu.id,
      unitName: "Sak 25kg",
      conversionToBase: 25000,
      barcode: "2000000000025",
      sellPrice: 275000,
      isDefaultBuy: true,
    },
  });
  await prisma.priceTier.create({
    data: { productUnitId: teriguKg.id, customerTier: "ALL", minQtyBase: 5000, unitPrice: 11500 },
  });
  const teriguB1 = await prisma.stockBatch.create({
    data: {
      productId: terigu.id,
      batchCode: "B-TRG-001",
      initialQtyBase: 50000,
      remainingQtyBase: 36500,
      costPerBaseX1000: 10400,
      expiredDate: todayIsoDate(38), // Waspada
      status: "ACTIVE",
    },
  });

  const minyak = await prisma.product.create({
    data: {
      sku: "BRG-0004",
      name: "Minyak Goreng Minyakita 1L Pouch",
      description: "Minyak goreng kemasan pouch 1L (1 Dus = 12 pouch).",
      categoryId: catMinyak.id,
      defaultSupplierId: supMinyak.id,
      productType: "PACKAGED",
      baseUnit: "pcs",
      minStockBase: 24,
      rackLocation: "Rak A2",
      trackExpiry: true,
    },
  });
  const minyakPcs = await prisma.productUnit.create({
    data: {
      productId: minyak.id,
      unitName: "Pcs",
      conversionToBase: 1,
      barcode: "8991234560011",
      sellPrice: 17500,
      isDefaultSell: true,
    },
  });
  const minyakDus = await prisma.productUnit.create({
    data: {
      productId: minyak.id,
      unitName: "Dus (12 Pcs)",
      conversionToBase: 12,
      barcode: "8991234560012",
      sellPrice: 202000,
      isDefaultBuy: true,
    },
  });
  const minyakB1 = await prisma.stockBatch.create({
    data: {
      productId: minyak.id,
      batchCode: "B-MYK-001",
      initialQtyBase: 12,
      remainingQtyBase: 7,
      costPerBaseX1000: 15800000,
      expiredDate: todayIsoDate(9), // Sangat Kritis!
      status: "ACTIVE",
    },
  });
  const minyakB2 = await prisma.stockBatch.create({
    data: {
      productId: minyak.id,
      batchCode: "B-MYK-002",
      initialQtyBase: 12,
      remainingQtyBase: 10,
      costPerBaseX1000: 16000000,
      expiredDate: todayIsoDate(200),
      status: "ACTIVE",
    },
  });

  const gula = await prisma.product.create({
    data: {
      sku: "BRG-0005",
      name: "Gula Pasir Putih Curah Premium",
      description: "Gula pasir kristal putih curah (timbang eceran & sak 50kg).",
      categoryId: catTepung.id,
      defaultSupplierId: supMinyak.id,
      productType: "WEIGHT",
      baseUnit: "gram",
      minStockBase: 25000,
      rackLocation: "Rak B1",
      trackExpiry: false,
      isQuickItem: true,
    },
  });
  const gulaKg = await prisma.productUnit.create({
    data: {
      productId: gula.id,
      unitName: "Kg",
      conversionToBase: 1000,
      barcode: "2000000000031",
      sellPrice: 17500,
      isDefaultSell: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: gula.id,
      unitName: "Sak 50kg",
      conversionToBase: 50000,
      barcode: "2000000000035",
      sellPrice: 840000,
      isDefaultBuy: true,
    },
  });
  const gulaB1 = await prisma.stockBatch.create({
    data: {
      productId: gula.id,
      batchCode: "B-GLA-001",
      initialQtyBase: 75000,
      remainingQtyBase: 58000,
      costPerBaseX1000: 16200,
      status: "ACTIVE",
    },
  });

  const kopi = await prisma.product.create({
    data: {
      sku: "BRG-0006",
      name: "Kopi Kapal Api Special Mix",
      description: "Kopi bubuk plus gula sachet 24g (1 Renteng = 10 sachet, 1 Dus = 12 renteng).",
      categoryId: catMinuman.id,
      defaultSupplierId: supIndofood.id,
      productType: "PACKAGED",
      baseUnit: "pcs",
      minStockBase: 100,
      rackLocation: "Rak C1",
      trackExpiry: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: kopi.id,
      unitName: "Sachet",
      conversionToBase: 1,
      barcode: "8991002101111",
      sellPrice: 2000,
    },
  });
  const kopiRenteng = await prisma.productUnit.create({
    data: {
      productId: kopi.id,
      unitName: "Renteng (10 Sachet)",
      conversionToBase: 10,
      barcode: "8991002101112",
      sellPrice: 16500,
      isDefaultSell: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: kopi.id,
      unitName: "Dus (12 Renteng)",
      conversionToBase: 120,
      barcode: "8991002101113",
      sellPrice: 190000,
      isDefaultBuy: true,
    },
  });
  const kopiB1 = await prisma.stockBatch.create({
    data: {
      productId: kopi.id,
      batchCode: "B-KPI-001",
      initialQtyBase: 240,
      remainingQtyBase: 190,
      costPerBaseX1000: 1480000,
      expiredDate: todayIsoDate(150),
      status: "ACTIVE",
    },
  });

  const sabun = await prisma.product.create({
    data: {
      sku: "BRG-0007",
      name: "Sunlight Jeruk Nipis 650ml",
      description: "Sabun cuci piring cair refill 650ml (1 Dus = 12 pcs). Stok menipis.",
      categoryId: catBumbu.id,
      defaultSupplierId: supIndofood.id,
      productType: "PACKAGED",
      baseUnit: "pcs",
      minStockBase: 12,
      rackLocation: "Rak D1",
      trackExpiry: false,
    },
  });
  const sabunPcs = await prisma.productUnit.create({
    data: {
      productId: sabun.id,
      unitName: "Pcs",
      conversionToBase: 1,
      barcode: "8999999500123",
      sellPrice: 14500,
      isDefaultSell: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: sabun.id,
      unitName: "Dus (12 Pcs)",
      conversionToBase: 12,
      barcode: "8999999500124",
      sellPrice: 162000,
      isDefaultBuy: true,
    },
  });
  const sabunB1 = await prisma.stockBatch.create({
    data: {
      productId: sabun.id,
      batchCode: "B-SBN-001",
      initialQtyBase: 12,
      remainingQtyBase: 5, // Low stock!
      costPerBaseX1000: 12500000,
      status: "ACTIVE",
    },
  });

  const susu = await prisma.product.create({
    data: {
      sku: "BRG-0008",
      name: "Frisian Flag Kental Manis Pouch 545g",
      description: "Susu kental manis pouch 545g (1 Dus = 24 pouch). Batch kritis 22 hari.",
      categoryId: catMinyak.id,
      defaultSupplierId: supMinyak.id,
      productType: "PACKAGED",
      baseUnit: "pcs",
      minStockBase: 12,
      rackLocation: "Rak A2",
      trackExpiry: true,
    },
  });
  const susuPcs = await prisma.productUnit.create({
    data: {
      productId: susu.id,
      unitName: "Pcs",
      conversionToBase: 1,
      barcode: "8992753101100",
      sellPrice: 16500,
      isDefaultSell: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: susu.id,
      unitName: "Dus (24 Pcs)",
      conversionToBase: 24,
      barcode: "8992753101101",
      sellPrice: 372000,
      isDefaultBuy: true,
    },
  });
  await prisma.stockBatch.create({
    data: {
      productId: susu.id,
      batchCode: "B-SSU-001",
      initialQtyBase: 24,
      remainingQtyBase: 16,
      costPerBaseX1000: 14500000,
      expiredDate: todayIsoDate(22), // Kritis
      status: "ACTIVE",
    },
  });

  // 2 Produk Dead Stock (0 penjualan 30 hari agar analisis Dead Stock tampil menarik!)
  const kecap = await prisma.product.create({
    data: {
      sku: "BRG-0009",
      name: "Kecap Manis Bango Refill 520ml",
      description: "Kecap manis kedelai hitam kemasan pouch 520ml (contoh produk slow/dead stock).",
      categoryId: catBumbu.id,
      defaultSupplierId: supIndofood.id,
      productType: "PACKAGED",
      baseUnit: "pcs",
      minStockBase: 6,
      rackLocation: "Rak D1",
      trackExpiry: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: kecap.id,
      unitName: "Pcs",
      conversionToBase: 1,
      barcode: "8999999001122",
      sellPrice: 24500,
      isDefaultSell: true,
      isDefaultBuy: true,
    },
  });
  await prisma.stockBatch.create({
    data: {
      productId: kecap.id,
      batchCode: "B-KCP-001",
      initialQtyBase: 24,
      remainingQtyBase: 24,
      costPerBaseX1000: 21000000,
      expiredDate: todayIsoDate(140),
      status: "ACTIVE",
    },
  });

  const teh = await prisma.product.create({
    data: {
      sku: "BRG-0010",
      name: "Teh Celup Sariwangi Asli Isi 25",
      description: "Teh celup kotak isi 25 kantong (contoh produk dead stock untuk analisis).",
      categoryId: catMinuman.id,
      defaultSupplierId: supIndofood.id,
      productType: "PACKAGED",
      baseUnit: "pcs",
      minStockBase: 10,
      rackLocation: "Rak C1",
      trackExpiry: true,
    },
  });
  await prisma.productUnit.create({
    data: {
      productId: teh.id,
      unitName: "Kotak",
      conversionToBase: 1,
      barcode: "8999999005544",
      sellPrice: 8500,
      isDefaultSell: true,
      isDefaultBuy: true,
    },
  });
  await prisma.stockBatch.create({
    data: {
      productId: teh.id,
      batchCode: "B-TEH-001",
      initialQtyBase: 30,
      remainingQtyBase: 30,
      costPerBaseX1000: 7000000,
      expiredDate: todayIsoDate(190),
      status: "ACTIVE",
    },
  });

  // Kartu stok awal ringkas
  await prisma.stockMovement.createMany({
    data: [
      {
        productId: indomie.id,
        batchId: indomieB1.id,
        movementType: "INITIAL",
        qtyChangeBase: 80,
        balanceAfterBase: 80,
        referenceType: "SEED",
        notes: "Stok awal batch lama (Exp dekat)",
        userId: owner.id,
        createdAt: daysAgoDate(22, 8, 0),
      },
      {
        productId: indomie.id,
        batchId: indomieB2.id,
        movementType: "PURCHASE",
        qtyChangeBase: 160,
        balanceAfterBase: 240,
        referenceType: "SEED",
        notes: "Restok 4 Dus Indomie",
        userId: owner.id,
        createdAt: daysAgoDate(12, 9, 30),
      },
      {
        productId: beras.id,
        batchId: berasB1.id,
        movementType: "INITIAL",
        qtyChangeBase: 200000,
        balanceAfterBase: 200000,
        referenceType: "SEED",
        notes: "Stok awal 4 Karung Beras 50kg",
        userId: owner.id,
        createdAt: daysAgoDate(22, 8, 10),
      },
      {
        productId: terigu.id,
        batchId: teriguB1.id,
        movementType: "INITIAL",
        qtyChangeBase: 50000,
        balanceAfterBase: 50000,
        referenceType: "SEED",
        notes: "Stok awal 2 Sak Terigu 25kg",
        userId: owner.id,
        createdAt: daysAgoDate(20, 8, 15),
      },
      {
        productId: minyak.id,
        batchId: minyakB1.id,
        movementType: "INITIAL",
        qtyChangeBase: 12,
        balanceAfterBase: 12,
        referenceType: "SEED",
        notes: "Stok awal Minyakita batch lama",
        userId: owner.id,
        createdAt: daysAgoDate(18, 8, 20),
      },
      {
        productId: minyak.id,
        batchId: minyakB2.id,
        movementType: "PURCHASE",
        qtyChangeBase: 12,
        balanceAfterBase: 24,
        referenceType: "SEED",
        notes: "Restok Minyakita batch baru",
        userId: owner.id,
        createdAt: daysAgoDate(10, 10, 0),
      },
      {
        productId: gula.id,
        batchId: gulaB1.id,
        movementType: "INITIAL",
        qtyChangeBase: 75000,
        balanceAfterBase: 75000,
        referenceType: "SEED",
        notes: "Stok awal Gula curah",
        userId: owner.id,
        createdAt: daysAgoDate(18, 8, 30),
      },
      {
        productId: kopi.id,
        batchId: kopiB1.id,
        movementType: "INITIAL",
        qtyChangeBase: 240,
        balanceAfterBase: 240,
        referenceType: "SEED",
        notes: "Stok awal 2 Dus Kopi",
        userId: owner.id,
        createdAt: daysAgoDate(15, 8, 45),
      },
      {
        productId: sabun.id,
        batchId: sabunB1.id,
        movementType: "INITIAL",
        qtyChangeBase: 12,
        balanceAfterBase: 12,
        referenceType: "SEED",
        notes: "Stok awal Sunlight",
        userId: owner.id,
        createdAt: daysAgoDate(15, 8, 50),
      },
    ],
  });

  // 7. Shift Kasir Historis (3 Tutup termasuk 1 contoh selisih -Rp5.000, + 1 Shift Aktif Hari Ini!)
  const shiftOld1 = await prisma.cashShift.create({
    data: {
      userId: cashier.id,
      openedAt: daysAgoDate(3, 7, 30),
      closedAt: daysAgoDate(3, 20, 0),
      openingCash: 300000,
      expectedCash: 1245000,
      actualCash: 1245000,
      cashDiff: 0,
      totalQris: 465000,
      totalCredit: 0,
      status: "CLOSED",
      notes: "Shift ramai sore hari, laci pas",
    },
  });
  const shiftOld2 = await prisma.cashShift.create({
    data: {
      userId: cashier.id,
      openedAt: daysAgoDate(2, 7, 30),
      closedAt: daysAgoDate(2, 20, 15),
      openingCash: 300000,
      expectedCash: 1410000,
      actualCash: 1405000,
      cashDiff: -5000,
      totalQris: 620000,
      totalCredit: 375000,
      status: "CLOSED",
      notes: "Selisih kurang Rp5.000 (kemungkinan salah kembalian)",
    },
  });
  await prisma.cashShift.create({
    data: {
      userId: owner.id,
      openedAt: daysAgoDate(1, 7, 45),
      closedAt: daysAgoDate(1, 19, 30),
      openingCash: 300000,
      expectedCash: 1680000,
      actualCash: 1680000,
      cashDiff: 0,
      totalQris: 790000,
      totalCredit: 220000,
      status: "CLOSED",
      notes: "Tutup toko pas",
    },
  });
  const activeShift = await prisma.cashShift.create({
    data: {
      userId: cashier.id,
      openedAt: daysAgoDate(0, 7, 30),
      openingCash: 300000,
      status: "OPEN",
      notes: "Shift pagi hari ini (aktif untuk demo kasir)",
    },
  });

  // 8. 18 Transaksi Penjualan Realistis (Tersebar 14 hari terakhir termasuk hari ini!)
  const demoSalesSpec: Array<{
    daysAgo: number;
    hour: number;
    customerId: number | null;
    shiftId: number | null;
    method: "CASH" | "QRIS" | "BON_PARTIAL" | "BON_OVERDUE";
    items: Array<{
      productId: number;
      unitId: number;
      unitName: string;
      qtyUnit: number;
      conv: number;
      price: number;
      costPerBaseX1000: number;
    }>;
  }> = [
    {
      daysAgo: 13, hour: 9, customerId: custAgen.id, shiftId: null, method: "CASH",
      items: [
        { productId: indomie.id, unitId: indomieDus.id, unitName: "Dus (40 Pcs)", qtyUnit: 6, conv: 40, price: 112000, costPerBaseX1000: 2700000 },
        { productId: beras.id, unitId: berasKarung.id, unitName: "Karung 50kg", qtyUnit: 1, conv: 50000, price: 695000, costPerBaseX1000: 13600 },
      ],
    },
    {
      daysAgo: 11, hour: 11, customerId: null, shiftId: null, method: "QRIS",
      items: [
        { productId: beras.id, unitId: beras5kg.id, unitName: "Bungkus 5kg", qtyUnit: 2, conv: 5000, price: 72000, costPerBaseX1000: 13600 },
        { productId: minyak.id, unitId: minyakPcs.id, unitName: "Pcs", qtyUnit: 3, conv: 1, price: 17500, costPerBaseX1000: 15800000 },
      ],
    },
    {
      daysAgo: 10, hour: 14, customerId: custPakBudi.id, shiftId: null, method: "BON_OVERDUE",
      items: [
        { productId: minyak.id, unitId: minyakDus.id, unitName: "Dus (12 Pcs)", qtyUnit: 2, conv: 12, price: 202000, costPerBaseX1000: 15800000 },
        { productId: kopi.id, unitId: kopiRenteng.id, unitName: "Renteng (10 Sachet)", qtyUnit: 5, conv: 10, price: 16500, costPerBaseX1000: 1480000 },
      ],
    },
    {
      daysAgo: 9, hour: 10, customerId: null, shiftId: null, method: "CASH",
      items: [
        { productId: terigu.id, unitId: teriguKg.id, unitName: "Kg", qtyUnit: 3.5, conv: 1000, price: 12000, costPerBaseX1000: 10400 },
        { productId: gula.id, unitId: gulaKg.id, unitName: "Kg", qtyUnit: 4, conv: 1000, price: 17500, costPerBaseX1000: 16200 },
        { productId: susu.id, unitId: susuPcs.id, unitName: "Pcs", qtyUnit: 4, conv: 1, price: 16500, costPerBaseX1000: 14500000 },
      ],
    },
    {
      daysAgo: 7, hour: 15, customerId: custBuSiti.id, shiftId: null, method: "QRIS",
      items: [
        { productId: indomie.id, unitId: indomieDus.id, unitName: "Dus (40 Pcs)", qtyUnit: 3, conv: 40, price: 115000, costPerBaseX1000: 2700000 },
        { productId: kopi.id, unitId: kopiRenteng.id, unitName: "Renteng (10 Sachet)", qtyUnit: 6, conv: 10, price: 16500, costPerBaseX1000: 1480000 },
      ],
    },
    {
      daysAgo: 6, hour: 9, customerId: custAgen.id, shiftId: null, method: "CASH",
      items: [
        { productId: beras.id, unitId: berasKarung.id, unitName: "Karung 50kg", qtyUnit: 2, conv: 50000, price: 695000, costPerBaseX1000: 13600 },
      ],
    },
    {
      daysAgo: 5, hour: 13, customerId: null, shiftId: null, method: "QRIS",
      items: [
        { productId: beras.id, unitId: berasKg.id, unitName: "Kg", qtyUnit: 5, conv: 1000, price: 14500, costPerBaseX1000: 13600 },
        { productId: sabun.id, unitId: sabunPcs.id, unitName: "Pcs", qtyUnit: 3, conv: 1, price: 14500, costPerBaseX1000: 12500000 },
        { productId: indomie.id, unitId: indomiePcs.id, unitName: "Pcs", qtyUnit: 10, conv: 1, price: 3000, costPerBaseX1000: 2700000 },
      ],
    },
    {
      daysAgo: 4, hour: 16, customerId: custPakBudi.id, shiftId: null, method: "CASH",
      items: [
        { productId: gula.id, unitId: gulaKg.id, unitName: "Kg", qtyUnit: 10, conv: 1000, price: 17500, costPerBaseX1000: 16200 },
        { productId: terigu.id, unitId: teriguKg.id, unitName: "Kg", qtyUnit: 8, conv: 1000, price: 11500, costPerBaseX1000: 10400 },
      ],
    },
    {
      daysAgo: 3, hour: 10, customerId: null, shiftId: shiftOld1.id, method: "CASH",
      items: [
        { productId: indomie.id, unitId: indomieDus.id, unitName: "Dus (40 Pcs)", qtyUnit: 2, conv: 40, price: 115000, costPerBaseX1000: 2700000 },
        { productId: beras.id, unitId: beras5kg.id, unitName: "Bungkus 5kg", qtyUnit: 3, conv: 5000, price: 72000, costPerBaseX1000: 13600 },
      ],
    },
    {
      daysAgo: 3, hour: 14, customerId: null, shiftId: shiftOld1.id, method: "QRIS",
      items: [
        { productId: minyak.id, unitId: minyakDus.id, unitName: "Dus (12 Pcs)", qtyUnit: 1, conv: 12, price: 202000, costPerBaseX1000: 15800000 },
        { productId: susu.id, unitId: susuPcs.id, unitName: "Pcs", qtyUnit: 6, conv: 1, price: 16500, costPerBaseX1000: 14500000 },
      ],
    },
    {
      daysAgo: 2, hour: 11, customerId: custBuSiti.id, shiftId: shiftOld2.id, method: "BON_PARTIAL",
      items: [
        { productId: indomie.id, unitId: indomieDus.id, unitName: "Dus (40 Pcs)", qtyUnit: 5, conv: 40, price: 115000, costPerBaseX1000: 2700000 },
      ],
    },
    {
      daysAgo: 2, hour: 16, customerId: null, shiftId: shiftOld2.id, method: "QRIS",
      items: [
        { productId: beras.id, unitId: berasKg.id, unitName: "Kg", qtyUnit: 8, conv: 1000, price: 14500, costPerBaseX1000: 13600 },
        { productId: gula.id, unitId: gulaKg.id, unitName: "Kg", qtyUnit: 5, conv: 1000, price: 17500, costPerBaseX1000: 16200 },
      ],
    },
    {
      daysAgo: 1, hour: 9, customerId: custAgen.id, shiftId: null, method: "CASH",
      items: [
        { productId: beras.id, unitId: berasKarung.id, unitName: "Karung 50kg", qtyUnit: 1, conv: 50000, price: 695000, costPerBaseX1000: 13600 },
        { productId: minyak.id, unitId: minyakDus.id, unitName: "Dus (12 Pcs)", qtyUnit: 2, conv: 12, price: 202000, costPerBaseX1000: 16000000 },
      ],
    },
    {
      daysAgo: 1, hour: 15, customerId: null, shiftId: null, method: "QRIS",
      items: [
        { productId: kopi.id, unitId: kopiRenteng.id, unitName: "Renteng (10 Sachet)", qtyUnit: 8, conv: 10, price: 16500, costPerBaseX1000: 1480000 },
        { productId: terigu.id, unitId: teriguKg.id, unitName: "Kg", qtyUnit: 2.5, conv: 1000, price: 12000, costPerBaseX1000: 10400 },
      ],
    },
    // Transaksi HARI INI (masuk shift aktif!)
    {
      daysAgo: 0, hour: 8, customerId: null, shiftId: activeShift.id, method: "CASH",
      items: [
        { productId: beras.id, unitId: beras5kg.id, unitName: "Bungkus 5kg", qtyUnit: 2, conv: 5000, price: 72000, costPerBaseX1000: 13600 },
        { productId: minyak.id, unitId: minyakPcs.id, unitName: "Pcs", qtyUnit: 2, conv: 1, price: 17500, costPerBaseX1000: 15800000 },
        { productId: terigu.id, unitId: teriguKg.id, unitName: "Kg", qtyUnit: 1.5, conv: 1000, price: 12000, costPerBaseX1000: 10400 },
      ],
    },
    {
      daysAgo: 0, hour: 9, customerId: custBuSiti.id, shiftId: activeShift.id, method: "QRIS",
      items: [
        { productId: indomie.id, unitId: indomieDus.id, unitName: "Dus (40 Pcs)", qtyUnit: 2, conv: 40, price: 115000, costPerBaseX1000: 2700000 },
        { productId: gula.id, unitId: gulaKg.id, unitName: "Kg", qtyUnit: 3, conv: 1000, price: 17500, costPerBaseX1000: 16200 },
        { productId: sabun.id, unitId: sabunPcs.id, unitName: "Pcs", qtyUnit: 2, conv: 1, price: 14500, costPerBaseX1000: 12500000 },
      ],
    },
    {
      daysAgo: 0, hour: 10, customerId: null, shiftId: activeShift.id, method: "QRIS",
      items: [
        { productId: indomie.id, unitId: indomieDus.id, unitName: "Dus (40 Pcs)", qtyUnit: 1, conv: 40, price: 115000, costPerBaseX1000: 2700000 },
        { productId: minyak.id, unitId: minyakPcs.id, unitName: "Pcs", qtyUnit: 2, conv: 1, price: 17500, costPerBaseX1000: 15800000 },
        { productId: terigu.id, unitId: teriguKg.id, unitName: "Kg", qtyUnit: 1.5, conv: 1000, price: 12000, costPerBaseX1000: 10400 },
      ],
    },
    {
      daysAgo: 0, hour: 11, customerId: null, shiftId: activeShift.id, method: "CASH",
      items: [
        { productId: kopi.id, unitId: kopiRenteng.id, unitName: "Renteng (10 Sachet)", qtyUnit: 4, conv: 10, price: 16500, costPerBaseX1000: 1480000 },
        { productId: susu.id, unitId: susuPcs.id, unitName: "Pcs", qtyUnit: 3, conv: 1, price: 16500, costPerBaseX1000: 14500000 },
      ],
    },
  ];

  let saleIdx = 1;
  for (const spec of demoSalesSpec) {
    const createdAt = daysAgoDate(spec.daysAgo, spec.hour, (saleIdx * 7) % 55);
    const invDate = todayIsoDate(-spec.daysAgo).replace(/-/g, "");
    const invoiceNo = `INV-${invDate}-${String(saleIdx).padStart(4, "0")}`;

    let subtotal = 0;
    let totalCogs = 0;
    const itemsCreate = spec.items.map((it) => {
      const qtyUnitX1000 = Math.round(it.qtyUnit * 1000);
      const qtyBase = Math.round(it.qtyUnit * it.conv);
      const lineSub = Math.round((qtyUnitX1000 * it.price) / 1000);
      const cogs = Math.round((qtyBase * it.costPerBaseX1000) / 1000);
      subtotal += lineSub;
      totalCogs += cogs;
      return {
        productId: it.productId,
        productUnitId: it.unitId,
        unitNameSnapshot: it.unitName,
        qtyUnitX1000,
        qtyBase,
        unitPrice: it.price,
        subtotal: lineSub,
        cogsTotal: cogs,
      };
    });

    const isBonPartial = spec.method === "BON_PARTIAL";
    const isBonOverdue = spec.method === "BON_OVERDUE";
    const paidAmount = isBonPartial
      ? 200000
      : isBonOverdue
        ? 150000
        : subtotal;
    const remainingDebt = Math.max(0, subtotal - paidAmount);
    const status = remainingDebt === 0 ? "PAID" : "PARTIAL";
    const dueDate = isBonPartial
      ? todayIsoDate(4)
      : isBonOverdue
        ? todayIsoDate(-2) // Sengaja telat 2 hari agar badge TELAT BAYAR tampil!
        : null;

    const payMethod = spec.method === "QRIS" ? "QRIS" : "CASH";

    const sale = await prisma.sale.create({
      data: {
        invoiceNo,
        shiftId: spec.shiftId,
        customerId: spec.customerId,
        userId: saleIdx % 3 === 0 ? owner.id : cashier.id,
        subtotal,
        discountAmount: 0,
        totalAmount: subtotal,
        paidAmount,
        remainingDebt,
        totalCogs,
        dueDate,
        status,
        createdAt,
        items: { create: itemsCreate },
        payments: {
          create: {
            shiftId: spec.shiftId,
            amount: paidAmount,
            method: payMethod,
            cashReceived: payMethod === "CASH" ? paidAmount : null,
            cashChange: payMethod === "CASH" ? 0 : null,
            paidAt: createdAt,
            userId: saleIdx % 3 === 0 ? owner.id : cashier.id,
            notes: remainingDebt > 0 ? "DP Bon Demo" : "Lunas",
          },
        },
      },
    });

    // Catat contoh log QRIS masuk untuk transaksi QRIS hari ini
    if (spec.daysAgo === 0 && spec.method === "QRIS") {
      await prisma.qrisInboxLog.create({
        data: {
          sourceApp: "GoPay Merchant",
          rawText: `Pembayaran QRIS diterima sebesar Rp${subtotal.toLocaleString("id-ID")}`,
          parsedAmount: subtotal,
          matchedSaleId: sale.id,
          status: "MATCHED",
          receivedAt: createdAt,
        },
      });
    }

    saleIdx++;
  }

  // 9. Faktur Pembelian & Hutang Supplier
  await prisma.purchase.create({
    data: {
      invoiceNumber: "PO-DEMO-0001",
      supplierId: supMinyak.id,
      purchaseDate: todayIsoDate(-10),
      dueDate: todayIsoDate(4),
      totalAmount: 2450000,
      paidAmount: 1000000,
      paymentStatus: "PARTIAL",
      notes: "Faktur tempo kulakan minyak & terigu",
      userId: owner.id,
      payments: {
        create: {
          amount: 1000000,
          method: "TRANSFER",
          paidAt: daysAgoDate(10, 11, 0),
          notes: "DP Transfer",
          userId: owner.id,
        },
      },
    },
  });
  await prisma.purchase.create({
    data: {
      invoiceNumber: "PO-DEMO-0002",
      supplierId: supIndofood.id,
      purchaseDate: todayIsoDate(-5),
      totalAmount: 1760000,
      paidAmount: 1760000,
      paymentStatus: "PAID",
      notes: "Restok 16 Dus Indomie & Kopi",
      userId: owner.id,
      payments: {
        create: {
          amount: 1760000,
          method: "TRANSFER",
          paidAt: daysAgoDate(5, 10, 30),
          notes: "Lunas Transfer",
          userId: owner.id,
        },
      },
    },
  });

  // 10. Pengeluaran Operasional (agar Laba Bersih vs Laba Kotor terlihat jelas!)
  await prisma.expense.createMany({
    data: [
      {
        category: "Plastik & Kemasan",
        description: "Beli plastik kresek & kantong timbang 1kg/5kg",
        amount: 65000,
        paymentMethod: "CASH",
        shiftId: activeShift.id,
        expenseDate: todayIsoDate(),
        userId: cashier.id,
      },
      {
        category: "Listrik & Wi-Fi",
        description: "Token listrik toko & langganan Wi-Fi bulanan",
        amount: 285000,
        paymentMethod: "TRANSFER",
        expenseDate: todayIsoDate(-4),
        userId: owner.id,
      },
      {
        category: "Ongkir / Bensin",
        description: "Bensin antar pesanan warung langganan",
        amount: 45000,
        paymentMethod: "CASH",
        expenseDate: todayIsoDate(-3),
        userId: owner.id,
      },
      {
        category: "Susut & Expired",
        description: "Susut timbangan akhir karung beras & terigu",
        amount: 18500,
        paymentMethod: "CASH",
        expenseDate: todayIsoDate(-2),
        userId: owner.id,
      },
    ],
  });

  // 11. Audit Log Contoh (memperlihatkan kontrol keamanan nyata!)
  await prisma.auditLog.createMany({
    data: [
      {
        userId: cashier.id,
        approvedBy: owner.id,
        action: "OVERRIDE_CREDIT",
        entityType: "SALE",
        detailsJson: JSON.stringify({
          customerName: "Warung Bu Siti",
          reason: "Pelanggan langganan disetujui PIN Owner",
        }),
        createdAt: daysAgoDate(2, 11, 5),
      },
      {
        userId: owner.id,
        action: "PRICE_CHANGE",
        entityType: "PRODUCT_UNIT",
        detailsJson: JSON.stringify({
          productName: "Minyak Goreng Minyakita 1L",
          oldSellPrice: 17000,
          newSellPrice: 17500,
          reason: "Penyesuaian kenaikan modal kulakan",
        }),
        createdAt: daysAgoDate(5, 10, 40),
      },
      {
        userId: cashier.id,
        action: "SHIFT_CLOSE",
        entityType: "CASH_SHIFT",
        entityId: shiftOld2.id,
        detailsJson: JSON.stringify({
          expectedCash: 1410000,
          actualCash: 1405000,
          cashDiff: -5000,
        }),
        createdAt: daysAgoDate(2, 20, 15),
      },
    ],
  });

  return { salesCount: demoSalesSpec.length, productsCount: 10 };
}
