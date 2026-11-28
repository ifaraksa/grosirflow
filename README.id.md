# GrosirFlow — Sistem Operasional Toko Grosir & Retail Sembako

> **[🇺🇸 Read in English](./README.md)** | **🇮🇩 Bahasa Indonesia**
>
> Platform ERP & Kasir (POS) **lokal (*offline-first*)** dwibahasa (`ID | EN`) yang dirancang khusus untuk menyelesaikan tantangan nyata toko grosir & eceran sembako: multi-satuan & multi-barcode, barang timbangan curah (presisi integer `gram`), pelacakan expired **FEFO otomatis**, **QRIS Dinamis Offline + Soundbox Suara**, serah-terima shift kasir (*Blind Cash Count*), serta pemisahan hak akses ketat Owner vs Pegawai.

---

## Latar Belakang Masalah Nyata

Aplikasi kasir ritel biasa umumnya gagal dipakai di toko grosir sembako karena 5 hal fundamental:
1. **Multi-Satuan & Multi-Barcode:** Satu produk dibeli per **Dus / Karung 50kg**, tetapi dijual per **Dus, Renteng, Pcs, Kemasan Repack 5kg, hingga Timbangan Curah (Kg atau nominal Rupiah)** dengan barcode berbeda-beda.
2. **Expired Date (FEFO) Tanpa Bikin Antrean Macet:** Tanggal expired cukup diinput sekali saat barang masuk (restok); saat penjualan di kasir, sistem memotong otomatis dari batch yang paling dekat kedaluwarsa (**FEFO**), dan jika nota di-**Void**, stok kembali tepat ke batch expired aslinya.
3. **Margin Sembako yang Tipis & Fluktuatif:** Saat harga kulakan naik, sistem langsung memunculkan **peringatan kenaikan modal** agar harga jual bisa disesuaikan saat itu juga — didukung perhitungan HPP presisi integer (`cost_per_base_x1000`) tanpa error pembulatan koma pada barang curah.
4. **Omzet ≠ Uang Tunai di Laci:** Banyak transaksi grosir menggunakan tempo/bon dan bayar campuran (Tunai + QRIS + DP/Bon). Laporan keuangan memisahkan **Laci Tunai**, **Saldo QRIS**, dan **Piutang Bon**, serta menerapkan *Blind Cash Count* untuk mencegah kebocoran.
5. **100% Lokal & Bebas Biaya Gateway:** Berjalan di SQLite (mode WAL) sehingga tetap lancar meski internet mati, sekaligus menghasilkan **QRIS Dinamis Offline** standar EMVCo/BI (`010212` + Tag `54` + CRC-16) tanpa potongan biaya gateway.

---

## Fitur Utama

- **Dashboard Eksekutif & Privasi Pegawai (`/`):** Omzet hari ini, estimasi laba kotor, kas masuk nyata (Tunai vs QRIS), tren 7 hari, nilai aset gudang, alert expired FEFO merah/kuning, stok menipis, serta penyembunyian 100% data modal & laba dari sesi Pegawai.
- **Scan Cek Barang (`/cek-barang`):** Scan barcode pcs/dus/repack langsung memunculkan deskripsi lengkap, posisi rak, daftar harga bertingkat, stok multi-satuan, batch expired, dan **Mode Privasi Modal** (shortcut keyboard `M`).
- **Kasir POS Grosir & Retail (`/kasir`):** Barcode scanner multi-satuan, tombol cepat beras/terigu/gula (**input berat Kg atau input nominal Rupiah** misal `Rp10.000 → Timbang 833 gram`), *Scan-Lalu-Tambah Cepat* (5 detik), cetak struk thermal 58mm/80mm, Void nota (PIN Owner), serta **QRIS Dinamis Offline + Soundbox Laptop**.
- **Master Produk & Label Barcode (`/produk`):** Kelola produk kemasan & curah, multi-barcode, harga bertingkat (`Semua / Warung / Agen`), cetak stiker barcode **Code-128B SVG** offline, dan Export/Import Excel (CSV).
- **Pusat Kendali Gudang (`/gudang`):** Barang Masuk (+ alert kenaikan modal & pengingat rak FEFO), Pantauan Expired (*Obral / Retur Sales / Koreksi Fisik / Buang*), **Susut Timbangan (*Habiskan Sisa Karung*) & Pecah Karung (Repack)**, Stok Opname Parsial per rak, serta Kartu Stok permanen.
- **Supplier, Pelanggan & Buku Bon (`/mitra`):** Buku piutang/bon (cicilan Tunai/QRIS + pengingat WA), plafon kredit pelanggan (override pakai PIN Owner), **Daftar Belanja Stok Menipis via WhatsApp per Supplier**, dan buku hutang tempo supplier.
- **Keuangan, Shift & Analitik (`/keuangan`):** Buka-tutup shift (*Blind Cash Count*), catat ambil uang laci/biaya operasional, **Laporan Laba Rugi Bersih & Arus Kas** (+ Export CSV), serta analisis ***Fast Moving vs Dead Stock***.
- **Pengaturan & Backup 1-Klik (`/pengaturan`):** Profil toko & struk, konfigurasi QRIS Statis & panduan MacroDroid HP + Log QRIS Masuk, manajemen akun & ganti PIN, Audit Log keamanan, serta **Backup (`VACUUM INTO`) & Restore SQLite 1-Klik**.
- **Fitur Khusus Demo Portofolio:** Switcher bahasa live **`ID | EN`**, tombol **1-Klik Pindah Role (Owner ↔ Pegawai)**, dataset 30 hari yang hidup, serta tombol **Reset Data Demo**.

---

## Cara Menjalankan di Lokal

```bash
# 1. Install dependensi
npm install

# 2. Salin konfigurasi environment
cp .env.example .env

# 3. Buat database SQLite & isi data demo 30 hari
npm run db:generate
npm run db:push
npm run db:seed

# 4. Jalankan aplikasi lokal
npm run dev
```

Buka **`http://localhost:3000`** *(atau klik ganda `start-demo.bat` di Windows)*.

- **Akun Owner:** PIN `123456` *(atau klik tombol 1-Klik Masuk Owner)*
- **Akun Pegawai Kasir:** PIN `111111` *(atau klik tombol 1-Klik Masuk Pegawai)*

### Pengujian Otomatis

```bash
npm run test:engines   # Uji 7 mesin inti domain
npm run build          # Typecheck TypeScript + build produksi
npm run test:http      # Uji 9 kelompok skenario live HTTP, SSR bilingual, RBAC, POS FEFO Void, Backup & Reset Demo
```

---

## Dokumentasi Teknis
- **[Arsitektur & Diagram ERD (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)**
- **[Referensi REST API (`docs/API_REFERENCE.md`)](./docs/API_REFERENCE.md)**
- **[English README (`README.md`)](./README.md)**
