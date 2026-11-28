import assert from "node:assert/strict";
import { hashPin, verifyPinHash } from "../src/core/crypto";
import { planFefoDeduction, classifyExpiryStatus } from "../src/core/fefo";
import {
  resolveUnitPrice,
  calculateGramsFromRupiah,
  calculateRupiahFromGrams,
  formatStockBreakdown,
} from "../src/core/pricing";
import {
  computeCrc16Ccitt,
  verifyQrisCrc,
  generateDynamicQrisPayload,
  extractQrisMerchantName,
  parseMerchantNotificationAmount,
} from "../src/core/qris";
import {
  encodeCode128B,
  buildCode128SvgRects,
  generateInternalEan13,
} from "../src/core/barcode";
import { terbilangRupiah } from "../src/core/soundbox";

console.log("=== GrosirFlow Core Domain Engine Tests ===");

// 1. PIN Crypto
const hashed = hashPin("123456");
assert.equal(verifyPinHash("123456", hashed), true);
assert.equal(verifyPinHash("654321", hashed), false);
console.log("✓ [1/7] scrypt PIN hashing & timingSafeEqual verification OK");

// 2. FEFO Multi-Batch & Fixed-Point Weighed COGS
const fefoPlan = planFefoDeduction(
  [
    {
      id: 2,
      batchCode: "B-NEW",
      remainingQtyBase: 100,
      costPerBaseX1000: 2750000,
      expiredDate: "2027-06-01",
      receivedAt: new Date("2026-11-20"),
      status: "ACTIVE",
    },
    {
      id: 1,
      batchCode: "B-OLD",
      remainingQtyBase: 10,
      costPerBaseX1000: 2700000,
      expiredDate: "2026-12-15",
      receivedAt: new Date("2026-11-01"),
      status: "ACTIVE",
    },
  ],
  40
);
assert.equal(fefoPlan.allocations[0].batchCode, "B-OLD");
assert.equal(fefoPlan.allocations[0].qtyBase, 10);
assert.equal(fefoPlan.totalCogs, 109500);

const ricePlan = planFefoDeduction(
  [
    {
      id: 10,
      batchCode: "B-RICE",
      remainingQtyBase: 50000,
      costPerBaseX1000: 13600,
      expiredDate: null,
      receivedAt: new Date("2026-11-01"),
      status: "ACTIVE",
    },
  ],
  1500
);
assert.equal(ricePlan.totalCogs, 20400);
assert.equal(classifyExpiryStatus("2026-12-10", 60, 30, "2026-11-27").level, "CRITICAL");
console.log("✓ [2/7] FEFO allocation, exact gram COGS & expiry classifier OK");

// 3. Tiered Pricing & Weight <-> Rupiah
assert.equal(
  resolveUnitPrice({ sellPrice: 3200 }, 12, "WARUNG", [
    { customerTier: "ALL", minQtyBase: 5, unitPrice: 3000 },
    { customerTier: "WARUNG", minQtyBase: 10, unitPrice: 2900 },
  ]).appliedPrice,
  2900
);
assert.equal(calculateGramsFromRupiah(10000, 12000), 833);
assert.equal(calculateRupiahFromGrams(1500, 12000), 18000);
assert.equal(
  formatStockBreakdown(142, "pcs", [
    { unitName: "Pcs", conversionToBase: 1 },
    { unitName: "Dus", conversionToBase: 40 },
  ]),
  "3 Dus + 22 Pcs"
);
console.log("✓ [3/7] Tiered wholesale pricing, weight<->Rupiah & breakdown OK");

// 4. Offline EMVCo Dynamic QRIS + CRC-16
const body =
  "00020101021126570011ID.CO.GOPAY011893600914000001234502091234567890303UMI5204541153033605802ID5915GROSIRFLOW MART6007BANDUNG6304";
const staticQris = body + computeCrc16Ccitt(body);
assert.equal(verifyQrisCrc(staticQris), true);
const dynQris = generateDynamicQrisPayload(staticQris, 169000);
assert.equal(verifyQrisCrc(dynQris), true);
assert.ok(dynQris.includes("010212") && dynQris.includes("5406169000"));
assert.equal(extractQrisMerchantName(dynQris), "GROSIRFLOW MART");
console.log("✓ [4/7] Offline EMVCo Dynamic QRIS TLV & CRC-16 OK");

// 5. Notification Parser
assert.equal(parseMerchantNotificationAmount("Pembayaran QRIS diterima sebesar Rp47.500"), 47500);
assert.equal(parseMerchantNotificationAmount("Dana masuk IDR 1,250,000.00"), 1250000);
console.log("✓ [5/7] Merchant notification amount parser OK");

// 6. Code-128B SVG & Internal EAN-13
const ean13 = generateInternalEan13(123456789);
assert.equal(ean13.length, 13);
const bars = encodeCode128B(ean13);
const svg = buildCode128SvgRects(ean13);
assert.equal(svg.viewBoxWidth, bars.totalModules + 20);
console.log("✓ [6/7] Offline Code-128B SVG & EAN-13 generator OK");

// 7. Terbilang Soundbox
assert.equal(terbilangRupiah(169000), "seratus enam puluh sembilan ribu rupiah");
console.log("✓ [7/7] Soundbox Indonesian Terbilang converter OK");

console.log("\n✅ ALL 7 CORE DOMAIN ENGINES PASSED 100%!");
