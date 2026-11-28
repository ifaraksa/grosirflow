export const USER_ROLES = {
  OWNER: "OWNER",
  CASHIER: "CASHIER",
} as const;
export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

export const PRODUCT_TYPES = {
  PACKAGED: "PACKAGED",
  WEIGHT: "WEIGHT",
} as const;
export type ProductType = (typeof PRODUCT_TYPES)[keyof typeof PRODUCT_TYPES];

export const BASE_UNITS = {
  PCS: "pcs",
  GRAM: "gram",
  ML: "ml",
} as const;
export type BaseUnit = (typeof BASE_UNITS)[keyof typeof BASE_UNITS];

export const CUSTOMER_TIERS = {
  ALL: "ALL",
  RETAIL: "RETAIL",
  WARUNG: "WARUNG",
  AGEN: "AGEN",
} as const;
export type CustomerTier = (typeof CUSTOMER_TIERS)[keyof typeof CUSTOMER_TIERS];

export const BATCH_STATUS = {
  ACTIVE: "ACTIVE",
  PROMO: "PROMO",
  RETURNED: "RETURNED",
  DISPOSED: "DISPOSED",
  DEPLETED: "DEPLETED",
} as const;
export type BatchStatus = (typeof BATCH_STATUS)[keyof typeof BATCH_STATUS];

export const MOVEMENT_TYPES = {
  INITIAL: "INITIAL",
  PURCHASE: "PURCHASE",
  SALE: "SALE",
  VOID_SALE: "VOID_SALE",
  RETURN_IN: "RETURN_IN",
  RETURN_SUPPLIER: "RETURN_SUPPLIER",
  OPNAME_ADJUST: "OPNAME_ADJUST",
  SHRINKAGE: "SHRINKAGE",
  EXPIRED_DISPOSE: "EXPIRED_DISPOSE",
  REPACK: "REPACK",
} as const;
export type MovementType = (typeof MOVEMENT_TYPES)[keyof typeof MOVEMENT_TYPES];

export const PAYMENT_METHODS = {
  CASH: "CASH",
  QRIS: "QRIS",
  TRANSFER: "TRANSFER",
} as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS];

export const SALE_STATUS = {
  PAID: "PAID",
  PARTIAL: "PARTIAL",
  UNPAID: "UNPAID",
  PENDING_QRIS: "PENDING_QRIS",
  VOID: "VOID",
} as const;
export type SaleStatus = (typeof SALE_STATUS)[keyof typeof SALE_STATUS];
