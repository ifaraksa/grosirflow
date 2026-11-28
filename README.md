# GrosirFlow — Wholesale & Retail Grocery Operations OS

> **English** | **[🇮🇩 Baca dalam Bahasa Indonesia](./README.id.md)**
>
> A local-first, bilingual (`EN | ID`) wholesale & retail grocery ERP/POS platform engineered to solve real operational bottlenecks in high-SKU grocery stores: multi-unit/multi-barcode inventory, bulk weighed goods (`gram` fixed-point math), FEFO expiry batch tracking, offline EMVCo Dynamic QRIS + Voice Soundbox, blind cash-drawer shift reconciliation, and strict Owner/Staff RBAC.

---

## Why This Project Exists (Real-World Problem)

Standard retail POS apps break down in wholesale-retail grocery (*toko grosir sembako*) environments because:
1. **Multi-Unit & Multi-Barcode:** A single SKU is purchased by **Carton / 50kg Sack** and sold by **Carton, Strip, Piece, Repacked 5kg bag, or Bulk Weight (`kg` / exact Rupiah target)** — each with its own barcode and tiered pricing.
2. **Perishable Expiry (FEFO) Without Slowing Checkout:** Cashiers cannot pick batch codes during peak queues. Expiry is captured once on restock, while POS automatically deducts batches in **First-Expired, First-Out (FEFO)** order and restores exact batches on **Void**.
3. **Thin Margin Protection:** Volatile commodity costs (cooking oil, rice, sugar, flour) require instant **cost-spike margin alerts** during restock and **exact fixed-point COGS** (`cost_per_base_x1000` integer arithmetic) with zero floating-point drift.
4. **Revenue ≠ Cash-in-Hand:** Wholesale shops sell on credit (*bon/tempo*) and mixed payments (Cash + QRIS + partial credit). Financial reports must separate accrued revenue from actual cashflow and isolate cash-drawer balances from digital QRIS balances.
5. **Local-First & Zero Gateway MDR:** Running on local SQLite (WAL mode) keeps checkout operational during internet outages while generating **100% offline EMVCo Dynamic QRIS** (`010212` + Tag `54` + CRC-16) and receiving merchant notifications over local LAN.

---

## Key Features & Engineering Highlights

| Domain | Highlights |
| :--- | :--- |
| **Multi-Unit & Bulk Weighing** | Base-unit integer storage (`pcs`, `gram`, `ml`), multi-barcode per unit, tiered pricing (`Retail / Warung / Agen`), bulk POS input by **kg OR target Rupiah** (`Rp10,000 → 833 g`), and **1-click Sack Shrinkage** + **Repacking with offline Code-128B SVG sticker printing**. |
| **FEFO Expiry Ledger** | Automatic FEFO deduction across multiple batches, exact `SaleItemBatch` pivot for multi-batch COGS & precision **Void restoration**, red/amber expiry watchlist with quick actions (*Promo / Supplier Return / Physical Adjust / Dispose*). |
| **Offline Dynamic QRIS + Soundbox** | Pure TypeScript EMVCo TLV parser + `CRC-16/CCITT-FALSE` generator locks transaction amounts into merchant static QRIS completely offline. Includes bilingual **Web Speech Soundbox** + chime + authenticated local LAN webhook bridge (`/api/qris/bridge`). |
| **RBAC & Blind Cash Shifts** | `scrypt` PIN auth, strict server-side COGS/Profit stripping for `CASHIER` sessions, **Blind Cash Count** shift closing (hides expected cash until staff counts physical drawer), **Owner PIN Override** for voids/discounts/credit limits, and immutable `AuditLog`. |
| **Executive Analytics & Backup** | Real-time P&L (Gross & Net Profit), Cashflow vs Accrued Revenue, **Fast Moving vs Dead Stock** tied-up capital detector, WhatsApp low-stock supplier order builder, CSV Import/Export, and **live SQLite `VACUUM INTO` 1-click Backup & Restore**. |
| **Interactive Portfolio Demo UX** | Live **`ID | EN`** language switcher, **1-click Owner ↔ Cashier role switcher** in the top demo bar, pre-seeded 30-day realistic dataset, and **1-click Demo Data Reset** (`/api/demo/reset`). |

---

## Clean Feature-Based Architecture

```text
D:\Project\GrosirPortofolio\
├── docs/
│   ├── ARCHITECTURE.md            # Mermaid ERD, data invariants, FEFO & QRIS flows
│   └── API_REFERENCE.md           # Full REST API & RBAC contract matrix
├── prisma/
│   ├── schema.prisma              # 25 normalized relational models (SQLite WAL)
│   └── seed.ts                    # Invokes 30-day portfolio demo seeder
├── scripts/
│   ├── verify-engines.ts          # Unit tests for all 7 core domain engines
│   └── verify-http.ts             # 9-group live HTTP, bilingual SSR, FEFO, QRIS, Backup & RBAC suite
├── src/
│   ├── core/                      # Pure domain engines (zero UI coupling)
│   │   ├── auth.ts                # HMAC session cookies & Owner PIN override
│   │   ├── barcode.ts             # Zero-dependency Code-128B SVG & EAN-13 generator
│   │   ├── constants.ts           # Domain enums & typed constants
│   │   ├── crypto.ts              # scrypt PIN hashing & timingSafeEqual
│   │   ├── db.ts                  # Prisma singleton + automatic SQLite WAL setup
│   │   ├── demo-seed.ts           # Deterministic 30-day showcase dataset builder
│   │   ├── fefo.ts                # FEFO batch allocation & exact Void restoration
│   │   ├── format.ts              # Locale-aware currency, weight & date formatting
│   │   ├── pricing.ts             # Tiered wholesale pricing & weight<->Rupiah math
│   │   ├── qris.ts                # EMVCo TLV Dynamic QRIS + CRC-16 + notif parser
│   │   └── soundbox.ts            # Bilingual ID/EN TTS Soundbox + Web Audio chime
│   ├── i18n/                      # Cookie-backed bilingual ID/EN dictionary & provider
│   ├── components/
│   │   ├── layout/                # AppShell, DemoBanner (role switch + reset), LanguageToggle
│   │   ├── shared/                # BarcodeSvg, BarcodeLabelModal, OwnerPinModal, QrisSoundboxModal, ReceiptPrintModal
│   │   └── features/              # Feature-scoped modules: auth, dashboard, lookup, pos, products, warehouse, partners, finance, settings
│   └── app/                       # Thin Next.js App Router pages & REST API handlers
├── start-demo.bat                 # 1-click Windows local demo launcher
└── package.json
```

---

## Tech Stack

- **Framework:** Next.js 15 (App Router) + React 19 + TypeScript (Strict Mode)
- **Styling:** Tailwind CSS v4 + Lucide Icons
- **Database & ORM:** SQLite (WAL Mode) + Prisma ORM 6 *(zero external DB server needed; portable to PostgreSQL)*
- **Validation & Security:** Zod, Node `crypto.scryptSync`, `crypto.timingSafeEqual`, HMAC-SHA256 HTTP-only cookies
- **Offline Utilities:** Pure TypeScript EMVCo QRIS CRC-16, Pure SVG Code-128B, Web Speech API + Web Audio API

---

## Quick Start (Local Demo)

```bash
# 1. Install dependencies
npm install

# 2. Prepare environment file
cp .env.example .env

# 3. Initialize SQLite database & seed 30-day realistic demo data
npm run db:generate
npm run db:push
npm run db:seed

# 4. Run development server (or build & start)
npm run dev
```

Open **`http://localhost:3000`** (or double-click `start-demo.bat` on Windows).

### Demo Credentials
- **Owner (Full Access):** PIN `123456` — or click **1-Click Owner Login**
- **Cashier (RBAC / COGS Hidden):** PIN `111111` — or click **1-Click Cashier Login**

### Automated Verification Suite

```bash
npm run test:engines   # Verifies PIN crypto, FEFO/COGS, tiered pricing, EMVCo QRIS, notif parser, Code-128B, Terbilang
npm run build          # TypeScript typecheck + production Next.js build
npm run test:http      # Spins up production server & runs 9-group end-to-end HTTP, bilingual SSR, RBAC, FEFO Void, Backup & Demo Reset checks
```

---

## Documentation
- **[Architecture & ERD (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)**
- **[REST API Reference (`docs/API_REFERENCE.md`)](./docs/API_REFERENCE.md)**
- **[Versi Bahasa Indonesia (`README.id.md`)](./README.id.md)**
