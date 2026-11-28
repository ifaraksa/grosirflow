# REST API Reference — GrosirFlow

All API endpoints validate input with **Zod** and enforce server-side session & RBAC checks.

## Authentication & Demo Controls

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Database status, SQLite WAL check & counts |
| `GET` | `/api/auth/users` | Public | Active user profiles for PIN login screen |
| `POST` | `/api/auth/login` | Public | Verify PIN & issue signed HTTP-only session cookie |
| `POST` | `/api/auth/logout` | Any Auth | Clear session cookie |
| `POST` | `/api/auth/verify-owner` | Any Auth | Verify Owner PIN for Cashier override actions |
| `POST` | `/api/demo/quick-login` | Demo | 1-click switch between `OWNER` & `CASHIER` |
| `POST` | `/api/demo/reset` | Demo | Reset & re-seed 30-day realistic demo dataset |

## Products, Barcode Lookup & CSV

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/products/lookup?q=` | Owner & Cashier | Exact barcode / SKU / name lookup (COGS stripped for Cashier) |
| `GET` | `/api/products` | Owner & Cashier | List active products with multi-units, barcodes & stock |
| `POST` | `/api/products` | **Owner Only** | Create product + multi-units + price tiers + initial batch |
| `PUT` | `/api/products/[id]` | **Owner Only** | Update product, sync units/tiers & log `PRICE_CHANGE` |
| `DELETE` | `/api/products/[id]` | **Owner Only** | Soft-deactivate product (preserves historical receipts) |
| `POST` | `/api/products/quick` | Owner & Cashier | 5-second on-the-fly barcode registration from POS |
| `GET` | `/api/products/export` | **Owner Only** | Export UTF-8 BOM CSV for Excel |
| `POST` | `/api/products/import` | **Owner Only** | Bulk CSV product importer |

## Warehouse, FEFO, Shrinkage, Repack & Cycle Counting

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET / POST` | `/api/inventory/restock` | **Owner Only** | Record purchase invoice, create FEFO batch, optional live sell-price update |
| `GET` | `/api/inventory/batches` | **Owner Only** | FEFO expiry watchlist (`EXPIRED`, `CRITICAL`, `WARNING`, `SAFE`) |
| `POST` | `/api/inventory/batches/[id]/action` | **Owner Only** | Batch actions: `PROMO`, `DISPOSE`, `RETURN_SUPPLIER`, `ADJUST_QTY` |
| `POST` | `/api/inventory/shrinkage` | **Owner Only** | Record bulk weighing shrinkage or 1-click empty sack remainder |
| `POST` | `/api/inventory/repack` | **Owner Only** | Log bulk repacking + spillage shrinkage & return printable barcode unit |
| `GET / POST` | `/api/inventory/opname` | **Owner Only** | Partial cycle counting by category/rack with atomic ledger adjustments |
| `GET` | `/api/inventory/movements` | **Owner Only** | Chronological Stock Ledger (`stock_movements`) |

## POS Checkout, QRIS Soundbox, Shifts & Credit (AR/AP)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET / POST` | `/api/shifts` | Owner & Cashier | Active shift status (Blind Count for Cashier) & Open Shift |
| `POST` | `/api/shifts/[id]/close` | Owner & Cashier | Close shift with physical cash count & compute variance |
| `POST` | `/api/qris/generate` | Owner & Cashier | Generate offline EMVCo Dynamic QRIS PNG + CRC-16 |
| `POST` | `/api/qris/bridge` | Bridge Token / Owner | Receive local LAN merchant notification & parse amount |
| `GET` | `/api/qris/bridge/inbox` | Owner & Cashier | Poll active payment match & view recent QRIS logs |
| `GET / POST` | `/api/sales` | Owner & Cashier | List receipts & process atomic FEFO checkout (Cash/QRIS/Credit/Split) |
| `POST` | `/api/sales/[id]/void` | Owner / Cashier+PIN | Void receipt & restore exact original FEFO stock batches |
| `POST` | `/api/sales/[id]/pay` | Owner & Cashier | Record credit installment into today's active cash shift |
| `GET / POST` | `/api/customers` | Owner & Cashier | Customer list with live active debt & available credit limit |
| `GET` | `/api/suppliers/restock-list` | **Owner Only** | Group low-stock SKUs by supplier with WhatsApp order message |
| `GET` | `/api/purchases/debts` | **Owner Only** | Unpaid/partial supplier invoices (AP) |
| `POST` | `/api/purchases/[id]/pay` | **Owner Only** | Record supplier debt installment |

## Reports, Settings, Audit Log & Live SQLite Backup

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/reports?days=` | **Owner Only** | P&L, Cashflow, Daily Trend, Fast Moving & Dead Stock analytics |
| `GET` | `/api/reports/export?days=` | **Owner Only** | Export sales & gross profit report as Excel CSV |
| `GET / PUT` | `/api/settings` | **Owner Only** | Store profile, QRIS CRC validation, LAN IP discovery, bridge token |
| `GET / POST / PUT` | `/api/users` & `/api/users/[id]` | **Owner Only** | Manage Owner/Staff accounts & reset PINs |
| `GET` | `/api/audit-logs` | **Owner Only** | Filterable security & approval audit log |
| `GET / POST` | `/api/backup` | **Owner Only** | Live WAL-safe SQLite backup (`VACUUM INTO`) & external folder mirror |
| `GET` | `/api/backup/download` | **Owner Only** | Download verified `.db` backup file |
| `POST` | `/api/backup/restore` | **Owner Only** | Restore `.db` backup with automatic pre-restore safety snapshot |
