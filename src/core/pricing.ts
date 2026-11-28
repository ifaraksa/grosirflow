import { BASE_UNITS, CUSTOMER_TIERS, type CustomerTier } from "./constants";

export interface UnitLike {
  id: number;
  unitName: string;
  conversionToBase: number;
  sellPrice: number;
}

export interface PriceTierLike {
  customerTier: string;
  minQtyBase: number;
  unitPrice: number;
}

export function resolveUnitPrice(
  unit: Pick<UnitLike, "sellPrice">,
  qtyBase: number,
  customerTier: CustomerTier = CUSTOMER_TIERS.RETAIL,
  priceTiers: PriceTierLike[] = []
): { appliedPrice: number; isTiered: boolean; matchedMinQtyBase: number | null } {
  const applicable = priceTiers.filter(
    (t) =>
      qtyBase >= t.minQtyBase &&
      (t.customerTier === CUSTOMER_TIERS.ALL || t.customerTier === customerTier)
  );

  if (applicable.length === 0) {
    return { appliedPrice: unit.sellPrice, isTiered: false, matchedMinQtyBase: null };
  }

  applicable.sort((a, b) => a.unitPrice - b.unitPrice);
  const best = applicable[0];

  if (best.unitPrice < unit.sellPrice) {
    return {
      appliedPrice: best.unitPrice,
      isTiered: true,
      matchedMinQtyBase: best.minQtyBase,
    };
  }

  return { appliedPrice: unit.sellPrice, isTiered: false, matchedMinQtyBase: null };
}

export function calculateGramsFromRupiah(
  rupiahAmount: number,
  pricePerKg: number
): number {
  if (rupiahAmount <= 0 || pricePerKg <= 0) return 0;
  return Math.round((rupiahAmount / pricePerKg) * 1000);
}

export function calculateRupiahFromGrams(
  grams: number,
  pricePerKg: number
): number {
  if (grams <= 0 || pricePerKg <= 0) return 0;
  return Math.round((grams * pricePerKg) / 1000);
}

export function calculateLineSubtotal(
  qtyUnitX1000: number,
  unitPrice: number,
  discountAmount = 0
): number {
  const gross = Math.round((qtyUnitX1000 * unitPrice) / 1000);
  return Math.max(0, gross - discountAmount);
}

export function formatStockBreakdown(
  totalBase: number,
  baseUnit: string,
  units: Pick<UnitLike, "unitName" | "conversionToBase">[]
): string {
  if (totalBase <= 0) {
    return baseUnit === BASE_UNITS.GRAM ? "0 kg" : `0 ${baseUnit}`;
  }

  if (baseUnit === BASE_UNITS.GRAM) {
    const largestBulk = [...units]
      .filter((u) => u.conversionToBase > 1000)
      .sort((a, b) => b.conversionToBase - a.conversionToBase)[0];

    if (largestBulk && totalBase >= largestBulk.conversionToBase) {
      const bulkCount = Math.floor(totalBase / largestBulk.conversionToBase);
      const remGrams = totalBase % largestBulk.conversionToBase;
      if (remGrams === 0) return `${bulkCount} ${largestBulk.unitName}`;
      const remKg = Number((remGrams / 1000).toFixed(2))
        .toString()
        .replace(".", ",");
      return `${bulkCount} ${largestBulk.unitName} + ${remKg} kg`;
    }

    if (totalBase >= 1000) {
      const kg = Number((totalBase / 1000).toFixed(2))
        .toString()
        .replace(".", ",");
      return `${kg} kg`;
    }
    return `${totalBase} g`;
  }

  const sorted = [...units]
    .filter((u) => u.conversionToBase > 1)
    .sort((a, b) => b.conversionToBase - a.conversionToBase);

  const parts: string[] = [];
  let rem = totalBase;

  for (const u of sorted) {
    if (rem >= u.conversionToBase) {
      const count = Math.floor(rem / u.conversionToBase);
      rem = rem % u.conversionToBase;
      parts.push(`${count} ${u.unitName}`);
    }
  }

  if (rem > 0 || parts.length === 0) {
    const baseUnitObj = units.find((u) => u.conversionToBase === 1);
    parts.push(`${rem} ${baseUnitObj?.unitName ?? baseUnit}`);
  }

  return parts.join(" + ");
}
