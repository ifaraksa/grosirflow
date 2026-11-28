# Architecture & Engineering Design — GrosirFlow

## 1. High-Level Layered Architecture

GrosirFlow follows a strict **Feature-Based Clean Architecture** separating pure business rules (`src/core/`) from Next.js routing (`src/app/`) and modular feature UIs (`src/components/features/`):

```mermaid
flowchart TB
    UI["Presentation Layer<br/>src/components/{layout,shared,features/*} + src/i18n"]
    API["Transport & RBAC Layer<br/>src/app/api/** (Zod validation + Session/PIN checks)"]
    CORE["Pure Domain Engines<br/>src/core/{fefo,pricing,qris,barcode,auth,soundbox}"]
    DB["Persistence Layer<br/>Prisma ORM + SQLite (WAL Mode, ACID Transactions)"]

    UI --> API
    API --> CORE
    CORE --> DB
    API --> DB
```

---

## 2. Four Core Data Integrity Invariants

1. **Integer Currency (Zero Floating-Point Drift):** All monetary values are stored as exact integer Rupiah (`Int`).
2. **Base-Unit Integer Inventory:** Packaged items are stored in `pcs`/`ml`; weighed goods (rice, flour, sugar) are stored in **`gram`** (`1.5 kg = 1500`).
3. **Fixed-Point Unit Cost (`cost_per_base_x1000`):** Solves fractional gram costs cleanly. Example: a 50 kg sack (`50,000 g`) bought at `Rp680,000` has exact cost `Rp13.6/g`, stored as `13600`. Selling `1,500 g` yields `Math.round(1500 * 13600 / 1000) = Rp20,400` exact COGS.
4. **Append-Only Stock Ledger + Exact Batch Pivot (`SaleItemBatch`):** Stock is never mutated via direct overwrites. Every deduction runs atomically via FEFO and logs exact batch allocations in `sale_item_batches`, enabling exact multi-batch COGS and **lossless Void restoration back to original expiry batches**.

---

## 3. Entity Relationship Diagram (Core Domain)

```mermaid
erDiagram
    CATEGORIES ||--o{ PRODUCTS : "groups"
    SUPPLIERS ||--o{ PRODUCTS : "primary supplier"
    PRODUCTS ||--o{ PRODUCT_UNITS : "multi-unit and multi-barcode"
    PRODUCT_UNITS ||--o{ PRICE_TIERS : "tiered pricing"
    PRODUCTS ||--o{ STOCK_BATCHES : "FEFO batches"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "immutable ledger"
    CASH_SHIFTS ||--o{ SALES : "recorded in shift"
    CUSTOMERS ||--o{ SALES : "credit and tiers"
    SALES ||--o{ SALE_ITEMS : "line items"
    SALE_ITEMS ||--o{ SALE_ITEM_BATCHES : "exact FEFO slice"
    STOCK_BATCHES ||--o{ SALE_ITEM_BATCHES : "deducted from"
    SALES ||--o{ SALE_PAYMENTS : "split and installments"
    CASH_SHIFTS ||--o{ SALE_PAYMENTS : "cash received in shift"
    QRIS_INBOX_LOGS ||--o| SALE_PAYMENTS : "matched notification"
    USERS ||--o{ AUDIT_LOGS : "security trail"
```

---

## 4. Offline EMVCo Dynamic QRIS & Local Soundbox Flow

```mermaid
sequenceDiagram
    participant POS as Laptop POS (Offline-capable)
    participant Buyer as Customer Mobile Banking
    participant Bank as Bank / GoPay Server
    participant Phone as Store Merchant Phone (Wi-Fi LAN)

    POS->>POS: Parse static QRIS TLV, set 01=12, inject Tag 54 (amount), recompute CRC-16
    POS-->>Buyer: Display Dynamic QRIS (locked exact amount)
    Buyer->>Bank: Scan QR & pay via customer cellular data
    Bank-->>Phone: Push official merchant payment notification
    Phone->>POS: POST /api/qris/bridge (x-bridge-token + rawText over local LAN)
    POS->>POS: Parse Rupiah amount, match active checkout window
    POS-->>POS: Play Web Audio chime + Bilingual Speech Soundbox + Green Verified badge
```

---

## 5. Security & Role-Based Access Control (RBAC)

- **PIN Storage:** Salted `crypto.scryptSync` (32-byte key) compared with `crypto.timingSafeEqual`.
- **Session Management:** Signed HMAC-SHA256 HTTP-only `SameSite=Lax` cookies.
- **Data Isolation:** API endpoints strictly omit `costPerBaseX1000`, `estimatedCost`, `totalCogs`, and supplier debts whenever `user.role !== "OWNER"`.
- **Privilege Escalation Guard:** Sensitive cashier actions (Void Sale, Manual Discount, Credit Limit Override) require real-time Owner PIN verification (`/api/auth/verify-owner`) and record both `userId` and `approvedBy` in `audit_logs`.
- **Live WAL Backups:** Uses SQLite `VACUUM INTO` to generate a crash-safe, fully consistent standalone `.db` snapshot without stopping the server.
