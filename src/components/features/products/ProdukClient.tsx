"use client";

import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  Package,
  Plus,
  Search,
  Edit3,
  Trash2,
  Printer,
  Download,
  Upload,
  Wand2,
  X,
  Scale,
  Box,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  FolderPlus,
} from "lucide-react";
import { formatDateIndo, formatRupiah } from "@/core/format";
import { generateInternalEan13 } from "@/core/barcode";
import { useI18n } from "@/i18n/LanguageProvider";
import {
  BarcodeLabelModal,
  type BarcodeLabelTarget,
} from "@/components/shared/BarcodeLabelModal";

interface CategoryOption {
  id: number;
  name: string;
  rackLocation: string | null;
}

interface SupplierOption {
  id: number;
  name: string;
}

interface PriceTierDto {
  customerTier: "ALL" | "RETAIL" | "WARUNG" | "AGEN";
  minQtyBase: number;
  unitPrice: number;
}

interface ProductUnitDto {
  id?: number;
  unitName: string;
  conversionToBase: number;
  barcode: string | null;
  sellPrice: number;
  isDefaultSell: boolean;
  isDefaultBuy: boolean;
  isRepackUnit: boolean;
  estimatedCost?: number;
  priceTiers: PriceTierDto[];
}

interface ProductListItem {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  categoryId: number | null;
  categoryName: string;
  defaultSupplierId: number | null;
  supplierName?: string | null;
  productType: "PACKAGED" | "WEIGHT";
  baseUnit: "pcs" | "gram" | "ml";
  minStockBase: number;
  minStockLabel: string;
  rackLocation: string;
  trackExpiry: boolean;
  isQuickItem: boolean;
  totalBase: number;
  stockLabel: string;
  isLowStock: boolean;
  nearestExpiredDate: string | null;
  expiryLevel: string;
  stockValue?: number;
  units: ProductUnitDto[];
}

interface UnitFormRow {
  id?: number;
  unitName: string;
  conversionToBase: number;
  barcode: string;
  sellPrice: number;
  isDefaultSell: boolean;
  isDefaultBuy: boolean;
  isRepackUnit: boolean;
  priceTiers: Array<{
    customerTier: "ALL" | "RETAIL" | "WARUNG" | "AGEN";
    minQtyUnits: number; // disimpan ke minQtyBase = minQtyUnits * conversionToBase
    unitPrice: number;
  }>;
}

export function ProdukClient() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState("");
  const [filterType, setFilterType] = useState("");
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [printTarget, setPrintTarget] = useState<BarcodeLabelTarget | null>(
    null
  );
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importResult, setImportResult] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Kategori cepat
  const [newCatName, setNewCatName] = useState("");
  const [newCatRack, setNewCatRack] = useState("");
  const [addingCat, setAddingCat] = useState(false);

  // Form produk state
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [defaultSupplierId, setDefaultSupplierId] = useState<string>("");
  const [productType, setProductType] = useState<"PACKAGED" | "WEIGHT">(
    "PACKAGED"
  );
  const [baseUnit, setBaseUnit] = useState<"pcs" | "gram" | "ml">("pcs");
  const [minStockDisplay, setMinStockDisplay] = useState<number>(10); // pcs atau kg
  const [rackLocation, setRackLocation] = useState("");
  const [trackExpiry, setTrackExpiry] = useState(true);
  const [isQuickItem, setIsQuickItem] = useState(false);
  const [units, setUnits] = useState<UnitFormRow[]>([
    {
      unitName: "Pcs",
      conversionToBase: 1,
      barcode: "",
      sellPrice: 0,
      isDefaultSell: true,
      isDefaultBuy: false,
      isRepackUnit: false,
      priceTiers: [],
    },
  ]);

  // Stok awal saat tambah produk baru
  const [initQty, setInitQty] = useState<number>(0);
  const [initUnitIdx, setInitUnitIdx] = useState<number>(0);
  const [initUnitCost, setInitUnitCost] = useState<number>(0);
  const [initExpiredDate, setInitExpiredDate] = useState<string>("");

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("q", search.trim());
      if (filterCat) qs.set("categoryId", filterCat);
      if (filterType) qs.set("productType", filterType);
      if (onlyLowStock) qs.set("lowStockOnly", "1");

      const [prodRes, catRes, supRes] = await Promise.all([
        fetch(`/api/products?${qs.toString()}`),
        fetch("/api/categories"),
        fetch("/api/suppliers"),
      ]);
      const [prodData, catData, supData] = await Promise.all([
        prodRes.json(),
        catRes.json(),
        supRes.json(),
      ]);
      setProducts(prodData.products ?? []);
      setCategories(catData.categories ?? []);
      setSuppliers(supData.suppliers ?? []);
    } finally {
      setLoading(false);
    }
  }, [search, filterCat, filterType, onlyLowStock]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const openCreateModal = useCallback((prefillBarcode?: string) => {
    setEditingId(null);
    setSku("");
    setName("");
    setDescription("");
    setCategoryId("");
    setDefaultSupplierId("");
    setProductType("PACKAGED");
    setBaseUnit("pcs");
    setMinStockDisplay(12);
    setRackLocation("");
    setTrackExpiry(true);
    setIsQuickItem(false);
    setUnits([
      {
        unitName: "Pcs",
        conversionToBase: 1,
        barcode: prefillBarcode ?? "",
        sellPrice: 0,
        isDefaultSell: true,
        isDefaultBuy: false,
        isRepackUnit: false,
        priceTiers: [],
      },
    ]);
    setInitQty(0);
    setInitUnitIdx(0);
    setInitUnitCost(0);
    setInitExpiredDate("");
    setFormError(null);
    setFormOpen(true);
  }, []);

  // Buka otomatis jika datang dari tombol "Daftarkan Barcode Ini" di Scan Cek Barang
  useEffect(() => {
    const nb = searchParams.get("newBarcode");
    if (nb) {
      openCreateModal(nb);
    }
  }, [searchParams, openCreateModal]);

  const openEditModal = (p: ProductListItem) => {
    setEditingId(p.id);
    setSku(p.sku);
    setName(p.name);
    setDescription(p.description ?? "");
    setCategoryId(p.categoryId ? String(p.categoryId) : "");
    setDefaultSupplierId(p.defaultSupplierId ? String(p.defaultSupplierId) : "");
    setProductType(p.productType);
    setBaseUnit(p.baseUnit);
    setMinStockDisplay(
      p.baseUnit === "gram"
        ? Number((p.minStockBase / 1000).toFixed(2))
        : p.minStockBase
    );
    setRackLocation(p.rackLocation);
    setTrackExpiry(p.trackExpiry);
    setIsQuickItem(p.isQuickItem);
    setUnits(
      p.units.map((u) => ({
        id: u.id,
        unitName: u.unitName,
        conversionToBase: u.conversionToBase,
        barcode: u.barcode ?? "",
        sellPrice: u.sellPrice,
        isDefaultSell: u.isDefaultSell,
        isDefaultBuy: u.isDefaultBuy,
        isRepackUnit: u.isRepackUnit,
        priceTiers: u.priceTiers.map((t) => ({
          customerTier: t.customerTier,
          minQtyUnits: Math.max(
            1,
            Math.round(t.minQtyBase / Math.max(1, u.conversionToBase))
          ),
          unitPrice: t.unitPrice,
        })),
      }))
    );
    setFormError(null);
    setFormOpen(true);
  };

  const handleProductTypeChange = (nextType: "PACKAGED" | "WEIGHT") => {
    setProductType(nextType);
    if (nextType === "WEIGHT") {
      setBaseUnit("gram");
      setIsQuickItem(true);
      if (!editingId) {
        setMinStockDisplay(25); // 25 kg
        setUnits([
          {
            unitName: "Kg",
            conversionToBase: 1000,
            barcode: generateInternalEan13(),
            sellPrice: 0,
            isDefaultSell: true,
            isDefaultBuy: false,
            isRepackUnit: false,
            priceTiers: [],
          },
          {
            unitName: "Karung 50kg",
            conversionToBase: 50000,
            barcode: "",
            sellPrice: 0,
            isDefaultSell: false,
            isDefaultBuy: true,
            isRepackUnit: false,
            priceTiers: [],
          },
        ]);
      }
    } else {
      setBaseUnit("pcs");
      if (!editingId) {
        setMinStockDisplay(12);
        setUnits([
          {
            unitName: "Pcs",
            conversionToBase: 1,
            barcode: "",
            sellPrice: 0,
            isDefaultSell: true,
            isDefaultBuy: false,
            isRepackUnit: false,
            priceTiers: [],
          },
        ]);
      }
    }
  };

  const handleAddQuickCategory = async () => {
    if (!newCatName.trim()) return;
    setAddingCat(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCatName.trim(),
          rackLocation: newCatRack.trim() || null,
        }),
      });
      const data = await res.json();
      if (res.ok && data.category) {
        setCategories((prev) => [...prev, data.category]);
        setCategoryId(String(data.category.id));
        setNewCatName("");
        setNewCatRack("");
      } else {
        setFormError(data.error || "Gagal menambah kategori.");
      }
    } finally {
      setAddingCat(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);

    const minStockBase =
      productType === "WEIGHT"
        ? Math.round(minStockDisplay * 1000)
        : Math.round(minStockDisplay);

    const payload: Record<string, unknown> = {
      sku: sku.trim() || undefined,
      name: name.trim(),
      description: description.trim() || null,
      categoryId: categoryId ? Number(categoryId) : null,
      defaultSupplierId: defaultSupplierId ? Number(defaultSupplierId) : null,
      productType,
      baseUnit: productType === "WEIGHT" ? "gram" : baseUnit,
      minStockBase,
      rackLocation: rackLocation.trim() || null,
      trackExpiry,
      isQuickItem,
      units: units.map((u) => ({
        id: u.id,
        unitName: u.unitName.trim(),
        conversionToBase: Math.max(1, Number(u.conversionToBase) || 1),
        barcode: u.barcode.trim() || null,
        sellPrice: Math.max(0, Math.round(Number(u.sellPrice) || 0)),
        isDefaultSell: u.isDefaultSell,
        isDefaultBuy: u.isDefaultBuy,
        isRepackUnit: u.isRepackUnit,
        priceTiers: u.priceTiers
          .filter((t) => t.minQtyUnits > 0 && t.unitPrice > 0)
          .map((t) => ({
            customerTier: t.customerTier,
            minQtyBase: Math.round(
              t.minQtyUnits * Math.max(1, Number(u.conversionToBase) || 1)
            ),
            unitPrice: Math.round(t.unitPrice),
          })),
      })),
    };

    if (!editingId && initQty > 0) {
      const chosenUnit = units[initUnitIdx] ?? units[0];
      const conv = Math.max(1, Number(chosenUnit.conversionToBase) || 1);
      payload.initialStock = {
        qtyBase: Math.round(initQty * conv),
        unitCostPerConversion: Math.max(0, Math.round(initUnitCost)),
        conversionForCost: conv,
        expiredDate: trackExpiry && initExpiredDate ? initExpiredDate : null,
      };
    }

    try {
      const url = editingId ? `/api/products/${editingId}` : "/api/products";
      const method = editingId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Gagal menyimpan produk.");
        return;
      }
      setFormOpen(false);
      showToast(
        editingId
          ? "Perubahan produk & harga berhasil disimpan!"
          : "Produk baru berhasil ditambahkan!"
      );
      await loadData();
    } catch {
      setFormError("Terjadi gangguan koneksi lokal.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (p: ProductListItem) => {
    if (
      !window.confirm(
        `Nonaktifkan produk "${p.name}"? Riwayat transaksi lama tetap aman.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/products/${p.id}`, { method: "DELETE" });
    if (res.ok) {
      showToast(`Produk "${p.name}" dinonaktifkan.`);
      await loadData();
    }
  };

  const handleImportCsv = async () => {
    if (!csvText.trim()) return;
    setImporting(true);
    setImportResult(null);
    try {
      const res = await fetch("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportResult(`Gagal: ${data.error}`);
        return;
      }
      setImportResult(
        `Selesai! ${data.createdCount} baris berhasil diimport, ${data.skippedCount} dilewati.${
          data.errors?.length ? ` Catatan: ${data.errors.join(" | ")}` : ""
        }`
      );
      await loadData();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-700 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Package className="w-6 h-6 text-emerald-600" />
            {t.pages.productsTitle}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t.pages.productsSub}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href="/api/products/export"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
          >
            <Download className="w-4 h-4" />
            Export Excel (CSV)
          </a>
          <button
            type="button"
            onClick={() => {
              setImportResult(null);
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
          >
            <Upload className="w-4 h-4" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            Tambah Produk Baru
          </button>
        </div>
      </div>

      {/* Filter & Pencarian */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama produk, SKU, atau scan barcode..."
            className="w-full pl-10 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">Semua Jenis</option>
          <option value="PACKAGED">Kemasan (Pcs/Dus)</option>
          <option value="WEIGHT">Timbangan (Curah/Kg)</option>
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 px-3 py-2 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            checked={onlyLowStock}
            onChange={(e) => setOnlyLowStock(e.target.checked)}
            className="rounded text-rose-600"
          />
          <span>Hanya Stok Menipis</span>
        </label>
      </div>

      {/* Tabel Produk */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            Memuat katalog produk...
          </div>
        ) : products.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            Tidak ada produk yang cocok dengan filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Produk & Rak</th>
                  <th className="px-4 py-3 font-semibold">Satuan, Barcode & Harga</th>
                  <th className="px-4 py-3 font-semibold text-right">Stok & Nilai Modal</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 align-top max-w-xs">
                      <div className="font-bold text-slate-900">{p.name}</div>
                      {p.description && (
                        <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                          {p.description}
                        </div>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                          {p.sku}
                        </span>
                        <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                          {p.categoryName}
                        </span>
                        {p.rackLocation && (
                          <span className="text-slate-500">{p.rackLocation}</span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 font-semibold px-1.5 py-0.5 rounded ${
                            p.productType === "WEIGHT"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {p.productType === "WEIGHT" ? (
                            <>
                              <Scale className="w-3 h-3" /> Timbangan
                            </>
                          ) : (
                            <>
                              <Box className="w-3 h-3" /> Kemasan
                            </>
                          )}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="space-y-2">
                        {p.units.map((u) => (
                          <div
                            key={u.id ?? u.unitName}
                            className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 px-2.5 py-1.5 rounded-lg border border-slate-100 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-slate-800">
                                {u.unitName}
                              </span>
                              <span className="ml-1.5 font-bold text-emerald-700 tabular-nums">
                                {formatRupiah(u.sellPrice)}
                              </span>
                              {u.estimatedCost !== undefined && (
                                <span className="ml-1.5 text-slate-400 tabular-nums">
                                  (Modal ~{formatRupiah(u.estimatedCost)})
                                </span>
                              )}
                              {u.priceTiers.length > 0 && (
                                <span className="ml-1.5 text-[10px] font-semibold bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                                  +{u.priceTiers.length} Harga Grosir
                                </span>
                              )}
                            </div>

                            {u.barcode && (
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[11px] text-slate-500">
                                  {u.barcode}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPrintTarget({
                                      productName: p.name,
                                      unitName: u.unitName,
                                      barcode: u.barcode!,
                                      sellPrice: u.sellPrice,
                                      sku: p.sku,
                                    })
                                  }
                                  className="p-1 rounded bg-white hover:bg-emerald-50 border border-slate-200 text-slate-600 hover:text-emerald-700"
                                  title="Cetak Stiker Barcode"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                      <div
                        className={`font-bold tabular-nums ${
                          p.isLowStock ? "text-rose-700" : "text-slate-900"
                        }`}
                      >
                        {p.stockLabel}
                      </div>
                      {p.isLowStock && (
                        <div className="text-[11px] font-semibold text-rose-600 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Min: {p.minStockLabel}
                        </div>
                      )}
                      {p.stockValue !== undefined && (
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          Aset: {formatRupiah(p.stockValue)}
                        </div>
                      )}
                      {p.nearestExpiredDate && (
                        <div className="text-[11px] text-amber-700 mt-0.5">
                          Exp terdekat: {formatDateIndo(p.nearestExpiredDate)}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="p-2 rounded-lg border border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 transition"
                          title="Edit Produk"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProduct(p)}
                          className="p-2 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-500 transition"
                          title="Nonaktifkan Produk"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL TAMBAH / EDIT PRODUK */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? "Edit Master Produk & Harga" : "Tambah Produk Sembako Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveProduct}
              className="p-6 overflow-y-auto flex-1 space-y-6"
            >
              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 font-medium">
                  {formError}
                </div>
              )}

              {/* Bagian 1: Informasi Dasar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nama Produk *
                  </label>
                  <input
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Beras Pandan Wangi / Indomie Soto Mie"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Jenis Barang *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleProductTypeChange("PACKAGED")}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                        productType === "PACKAGED"
                          ? "bg-emerald-50 border-emerald-600 text-emerald-800"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      <Box className="w-4 h-4" /> Kemasan (Pcs/Dus)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProductTypeChange("WEIGHT")}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                        productType === "WEIGHT"
                          ? "bg-amber-50 border-amber-500 text-amber-900"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      <Scale className="w-4 h-4" /> Timbangan (Curah/Kg)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    SKU / Kode Barang (Kosongkan untuk otomatis)
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="BRG-0008"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Deskripsi Lengkap (Muncul saat barang di-scan di Cek Barang)
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Contoh: Isi 40 bungkus per dus, rasa ayam bawang, taruh di rak depan..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kategori
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">-- Pilih Kategori --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.rackLocation ? `(${c.rackLocation})` : ""}
                      </option>
                    ))}
                  </select>
                  {/* Tambah kategori cepat */}
                  <div className="mt-2 flex gap-1.5">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Kategori baru..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      value={newCatRack}
                      onChange={(e) => setNewCatRack(e.target.value)}
                      placeholder="Rak..."
                      className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <button
                      type="button"
                      disabled={addingCat || !newCatName.trim()}
                      onClick={() => void handleAddQuickCategory()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Supplier Utama (untuk daftar kulakan otomatis)
                  </label>
                  <select
                    value={defaultSupplierId}
                    onChange={(e) => setDefaultSupplierId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">-- Belum Diatur --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Lokasi Rak / Gudang
                  </label>
                  <input
                    type="text"
                    value={rackLocation}
                    onChange={(e) => setRackLocation(e.target.value)}
                    placeholder="Contoh: Rak A1 / Gudang Bawah"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Batas Stok Minimum ({productType === "WEIGHT" ? "Kg" : baseUnit})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={productType === "WEIGHT" ? "0.5" : "1"}
                    value={minStockDisplay}
                    onChange={(e) => setMinStockDisplay(Number(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trackExpiry}
                      onChange={(e) => setTrackExpiry(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span>Lacak Tanggal Expired (FEFO)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isQuickItem}
                      onChange={(e) => setIsQuickItem(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span>Tampilkan di Tombol Cepat Kasir (cocok untuk beras/terigu/gula)</span>
                  </label>
                </div>
              </div>

              {/* Bagian 2: Multi-Satuan, Multi-Barcode & Harga Bertingkat */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Daftar Satuan, Barcode & Harga Jual
                    </h3>
                    <p className="text-xs text-slate-500">
                      {productType === "WEIGHT"
                        ? "Konversi dalam gram (contoh: Kg = 1000, Bungkus 5kg = 5000, Karung 50kg = 50000)."
                        : "Konversi dalam satuan terkecil (contoh: Pcs = 1, Renteng = 10, Dus = 40)."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setUnits((prev) => [
                        ...prev,
                        {
                          unitName:
                            productType === "WEIGHT" ? "Bungkus 5kg" : "Dus",
                          conversionToBase:
                            productType === "WEIGHT" ? 5000 : 40,
                          barcode: "",
                          sellPrice: 0,
                          isDefaultSell: false,
                          isDefaultBuy: false,
                          isRepackUnit: productType === "WEIGHT",
                          priceTiers: [],
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Satuan
                  </button>
                </div>

                {units.map((u, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Nama Satuan *
                        </label>
                        <input
                          required
                          type="text"
                          value={u.unitName}
                          onChange={(e) => {
                            const next = [...units];
                            next[idx] = { ...u, unitName: e.target.value };
                            setUnits(next);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Isi ({productType === "WEIGHT" ? "gram" : baseUnit}) *
                        </label>
                        <input
                          required
                          type="number"
                          min={1}
                          value={u.conversionToBase}
                          onChange={(e) => {
                            const next = [...units];
                            next[idx] = {
                              ...u,
                              conversionToBase: Number(e.target.value) || 1,
                            };
                            setUnits(next);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Barcode (Scan / Buat Otomatis)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={u.barcode}
                            onChange={(e) => {
                              const next = [...units];
                              next[idx] = { ...u, barcode: e.target.value };
                              setUnits(next);
                            }}
                            placeholder="Scan barcode satuan ini..."
                            className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...units];
                              next[idx] = {
                                ...u,
                                barcode: generateInternalEan13(),
                              };
                              setUnits(next);
                            }}
                            className="px-2.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-emerald-50 text-slate-700"
                            title="Generate Barcode Internal EAN-13"
                          >
                            <Wand2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Harga Jual (Rp) *
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            required
                            type="number"
                            min={0}
                            value={u.sellPrice}
                            onChange={(e) => {
                              const next = [...units];
                              next[idx] = {
                                ...u,
                                sellPrice: Number(e.target.value) || 0,
                              };
                              setUnits(next);
                            }}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-bold text-emerald-700"
                          />
                          {units.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setUnits(units.filter((_, i) => i !== idx))
                              }
                              className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                              title="Hapus satuan"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap gap-4">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={u.isDefaultSell}
                            onChange={(e) => {
                              const next = units.map((item, i) => ({
                                ...item,
                                isDefaultSell:
                                  i === idx ? e.target.checked : false,
                              }));
                              setUnits(next);
                            }}
                          />
                          <span>Default Jual</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={u.isDefaultBuy}
                            onChange={(e) => {
                              const next = units.map((item, i) => ({
                                ...item,
                                isDefaultBuy:
                                  i === idx ? e.target.checked : false,
                              }));
                              setUnits(next);
                            }}
                          />
                          <span>Default Kulakan</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={u.isRepackUnit}
                            onChange={(e) => {
                              const next = [...units];
                              next[idx] = {
                                ...u,
                                isRepackUnit: e.target.checked,
                              };
                              setUnits(next);
                            }}
                          />
                          <span>Kemasan Repack</span>
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const next = [...units];
                          next[idx] = {
                            ...u,
                            priceTiers: [
                              ...u.priceTiers,
                              {
                                customerTier: "ALL",
                                minQtyUnits: 5,
                                unitPrice: Math.max(0, u.sellPrice - 200),
                              },
                            ],
                          };
                          setUnits(next);
                        }}
                        className="text-indigo-700 hover:underline font-semibold"
                      >
                        + Tambah Harga Grosir/Bertingkat
                      </button>
                    </div>

                    {/* Daftar Harga Bertingkat */}
                    {u.priceTiers.length > 0 && (
                      <div className="pl-3 border-l-2 border-indigo-200 space-y-2 pt-1">
                        {u.priceTiers.map((tier, tIdx) => (
                          <div
                            key={tIdx}
                            className="flex flex-wrap items-center gap-2 text-xs"
                          >
                            <select
                              value={tier.customerTier}
                              onChange={(e) => {
                                const next = [...units];
                                const nextTiers = [...u.priceTiers];
                                nextTiers[tIdx] = {
                                  ...tier,
                                  customerTier: e.target.value as
                                    | "ALL"
                                    | "RETAIL"
                                    | "WARUNG"
                                    | "AGEN",
                                };
                                next[idx] = { ...u, priceTiers: nextTiers };
                                setUnits(next);
                              }}
                              className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                            >
                              <option value="ALL">Semua Pembeli</option>
                              <option value="WARUNG">Khusus Warung</option>
                              <option value="AGEN">Khusus Agen</option>
                            </select>
                            <span>Beli ≥</span>
                            <input
                              type="number"
                              min={1}
                              value={tier.minQtyUnits}
                              onChange={(e) => {
                                const next = [...units];
                                const nextTiers = [...u.priceTiers];
                                nextTiers[tIdx] = {
                                  ...tier,
                                  minQtyUnits: Number(e.target.value) || 1,
                                };
                                next[idx] = { ...u, priceTiers: nextTiers };
                                setUnits(next);
                              }}
                              className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                            <span>{u.unitName} → Harga Rp</span>
                            <input
                              type="number"
                              min={0}
                              value={tier.unitPrice}
                              onChange={(e) => {
                                const next = [...units];
                                const nextTiers = [...u.priceTiers];
                                nextTiers[tIdx] = {
                                  ...tier,
                                  unitPrice: Number(e.target.value) || 0,
                                };
                                next[idx] = { ...u, priceTiers: nextTiers };
                                setUnits(next);
                              }}
                              className="w-28 px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...units];
                                next[idx] = {
                                  ...u,
                                  priceTiers: u.priceTiers.filter(
                                    (_, i) => i !== tIdx
                                  ),
                                };
                                setUnits(next);
                              }}
                              className="text-rose-600 p-1"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Bagian 3: Stok Awal (Opsional saat Tambah Produk Baru) */}
              {!editingId && (
                <div className="border-t border-slate-200 pt-5">
                  <h3 className="font-bold text-slate-900 text-sm mb-2">
                    Stok Awal di Toko (Opsional — bisa diisi nanti lewat Barang Masuk)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-emerald-50/50 p-4 rounded-xl border border-emerald-200/70">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Satuan Stok Awal
                      </label>
                      <select
                        value={initUnitIdx}
                        onChange={(e) => setInitUnitIdx(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        {units.map((u, idx) => (
                          <option key={idx} value={idx}>
                            {u.unitName || `Satuan #${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Jumlah Awal
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={initQty}
                        onChange={(e) => setInitQty(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Harga Modal / Satuan (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={initUnitCost}
                        onChange={(e) =>
                          setInitUnitCost(Number(e.target.value) || 0)
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    {trackExpiry && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Expired Date
                        </label>
                        <input
                          type="date"
                          value={initExpiredDate}
                          onChange={(e) => setInitExpiredDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingId ? "Simpan Perubahan" : "Simpan Produk"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL IMPORT CSV */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                Import Produk Massal dari Excel (CSV)
              </h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Format kolom wajib: <code>nama_produk,harga_jual</code>. Opsional:{" "}
              <code>
                sku,kategori,jenis,satuan_dasar,lokasi_rak,lacak_expired,stok_min_dasar,nama_satuan,konversi_dasar,barcode,stok_awal_dasar,harga_modal,deskripsi
              </code>
            </p>
            <div className="flex items-center gap-3">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then((txt) => setCsvText(txt));
                }}
                className="text-xs text-slate-600"
              />
              <button
                type="button"
                onClick={() =>
                  setCsvText(
                    "nama_produk,kategori,jenis,nama_satuan,konversi_dasar,barcode,harga_jual,stok_awal_dasar,harga_modal,lokasi_rak\nKecap Bango 520ml,Bumbu,PACKAGED,Pcs,1,8999999001122,24000,12,20500,Rak B2"
                  )
                }
                className="text-xs text-emerald-700 font-semibold hover:underline"
              >
                Isi Contoh Template
              </button>
            </div>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Tempel isi CSV di sini atau unggah file .csv..."
              className="w-full p-3 rounded-xl border border-slate-300 font-mono text-xs"
            />
            {importResult && (
              <div className="p-3 rounded-xl bg-slate-100 text-xs font-medium text-slate-800">
                {importResult}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={importing || !csvText.trim()}
                onClick={() => void handleImportCsv()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {importing ? "Memproses..." : "Mulai Import"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CETAK STIKER BARCODE */}
      {printTarget && (
        <BarcodeLabelModal
          target={printTarget}
          onClose={() => setPrintTarget(null)}
        />
      )}
    </div>
  );
}
