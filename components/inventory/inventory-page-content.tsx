"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CircleDot,
  Copy,
  Minus,
  Package,
  Pencil,
  Percent,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { DeliveryNoteImportModal } from "@/components/inventory/delivery-note-import-modal";
import {
  adjustInventoryStock,
  createInventoryItem,
  deleteInventoryItem,
  updateInventoryItem,
} from "@/app/actions/inventory";
import {
  PneuhotelPanel,
  type PneuhotelCustomerOption,
  type PneuhotelVehicleOption,
} from "@/components/inventory/pneuhotel-panel";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormModal } from "@/components/ui/form-modal";
import {
  calculateMargin,
  INVENTORY_CATEGORY_LABELS,
  INVENTORY_UNITS,
  type InventoryCategory,
  type InventoryItemRow,
  type TyreSetRow,
} from "@/lib/inventory-types";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

type ActiveTab = "stock" | "shopping" | "pneuhotel";

type InventoryPageContentProps = {
  initialItems: InventoryItemRow[];
  initialTyreSets: TyreSetRow[];
  customers: PneuhotelCustomerOption[];
  vehicles: PneuhotelVehicleOption[];
  initialTab?: string;
};

type ItemFormState = {
  sku: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  quantity: string;
  min_quantity: string;
  purchase_price: string;
  sale_price: string;
  supplier: string;
  location: string;
  notes: string;
};

const EMPTY_FORM: ItemFormState = {
  sku: "",
  name: "",
  category: "oil",
  unit: "ks",
  quantity: "1",
  min_quantity: "2",
  purchase_price: "",
  sale_price: "",
  supplier: "",
  location: "",
  notes: "",
};

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

function resolveTab(raw?: string): ActiveTab {
  if (raw === "shopping" || raw === "pneuhotel") return raw;
  return "stock";
}

export function InventoryPageContent({
  initialItems,
  initialTyreSets,
  customers,
  vehicles,
  initialTab,
}: InventoryPageContentProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => resolveTab(initialTab));
  const [items, setItems] = useState<InventoryItemRow[]>(initialItems);
  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | InventoryCategory>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [isDeliveryImportOpen, setDeliveryImportOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRow | null>(null);
  const [form, setForm] = useState<ItemFormState>(EMPTY_FORM);
  const [deletingItem, setDeletingItem] = useState<InventoryItemRow | null>(null);

  const [restockItem, setRestockItem] = useState<InventoryItemRow | null>(null);
  const [restockAmount, setRestockAmount] = useState("5");
  const [restockReason, setRestockReason] = useState("Naskladnění od dodavatele");

  const lowStockItems = useMemo(
    () => items.filter((item) => item.min_quantity > 0 && item.quantity <= item.min_quantity),
    [items]
  );

  const stats = useMemo(() => {
    const purchaseValue = items.reduce((sum, i) => sum + Math.max(0, i.quantity) * i.purchase_price, 0);
    const saleValue = items.reduce((sum, i) => sum + Math.max(0, i.quantity) * i.sale_price, 0);
    const marginItems = items.filter((i) => i.sale_price > 0 && i.purchase_price > 0);
    const weightedPurchase = marginItems.reduce((sum, i) => sum + Math.max(0, i.quantity) * i.purchase_price, 0);
    const weightedSale = marginItems.reduce((sum, i) => sum + Math.max(0, i.quantity) * i.sale_price, 0);
    const avgMarginPct =
      weightedSale > 0
        ? Math.round(((weightedSale - weightedPurchase) / weightedSale) * 100)
        : marginItems.length > 0
          ? Math.round(
              marginItems.reduce((sum, i) => sum + ((i.sale_price - i.purchase_price) / i.sale_price) * 100, 0) /
                marginItems.length
            )
          : 0;
    const storedTyreSets = initialTyreSets.filter((s) => s.status === "stored").length;
    return {
      totalCount: items.length,
      purchaseValue,
      saleValue,
      avgMarginPct,
      lowStockCount: lowStockItems.length,
      storedTyreSets,
    };
  }, [initialTyreSets, items, lowStockItems.length]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku ?? "").toLowerCase().includes(q) ||
        (item.supplier ?? "").toLowerCase().includes(q) ||
        (item.location ?? "").toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, items, search]);

  const shoppingGroups = useMemo(() => {
    const map = new Map<string, InventoryItemRow[]>();
    for (const item of lowStockItems) {
      const key = item.supplier?.trim() || "Bez uvedeného dodavatele";
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], "cs"));
  }, [lowStockItems]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item: InventoryItemRow) => {
    setEditingItem(item);
    setForm({
      sku: item.sku ?? "",
      name: item.name,
      category: item.category,
      unit: item.unit,
      quantity: String(item.quantity),
      min_quantity: String(item.min_quantity),
      purchase_price: String(item.purchase_price),
      sale_price: String(item.sale_price),
      supplier: item.supplier ?? "",
      location: item.location ?? "",
      notes: item.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleSaveItem = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const payload = {
        sku: form.sku,
        name: form.name,
        category: form.category,
        unit: form.unit,
        quantity: Number(form.quantity || 0),
        min_quantity: Number(form.min_quantity || 0),
        purchase_price: Number(form.purchase_price || 0),
        sale_price: Number(form.sale_price || 0),
        supplier: form.supplier,
        location: form.location,
        notes: form.notes,
      };

      if (editingItem) {
        const result = await updateInventoryItem(editingItem.id, payload);
        if (!result.success || !result.data) {
          toastError(result.error ?? "Položku se nepodařilo uložit.");
          return;
        }
        setItems((prev) => prev.map((it) => (it.id === editingItem.id ? result.data! : it)));
        toastSuccess("Skladová položka byla aktualizována.");
      } else {
        const result = await createInventoryItem(payload);
        if (!result.success || !result.data) {
          toastError(result.error ?? "Položku se nepodařilo přidat.");
          return;
        }
        setItems((prev) => [result.data!, ...prev]);
        toastSuccess("Položka byla přidána do skladu.");
      }
      setModalOpen(false);
      router.refresh();
    });
  };

  const handleQuickAdjust = (item: InventoryItemRow, delta: number, reason: string) => {
    startTransition(async () => {
      const result = await adjustInventoryStock(item.id, delta, reason);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Množství se nepodařilo upravit.");
        return;
      }
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, quantity: result.data!.quantity } : it))
      );
      toastSuccess(`Stav položky ${item.name} upraven na ${result.data.quantity} ${item.unit}.`);
      router.refresh();
    });
  };

  const handleRestockSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!restockItem) return;
    const amount = Number(restockAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toastError("Zadejte kladné množství k naskladnění.");
      return;
    }
    const target = restockItem;
    setRestockItem(null);
    handleQuickAdjust(target, amount, restockReason || "Naskladnění");
  };

  const handleDeleteItem = () => {
    if (!deletingItem) return;
    const target = deletingItem;
    setDeletingItem(null);
    startTransition(async () => {
      const result = await deleteInventoryItem(target.id);
      if (!result.success) {
        toastError(result.error ?? "Položku se nepodařilo smazat.");
        return;
      }
      setItems((prev) => prev.filter((it) => it.id !== target.id));
      toastSuccess("Položka byla odstraněna ze skladu.");
      router.refresh();
    });
  };

  const copyShoppingOrder = async (supplier: string, groupItems: InventoryItemRow[]) => {
    const lines = groupItems.map((item) => {
      const suggested = Math.max(1, Math.ceil(item.min_quantity * 2 - item.quantity));
      const skuPart = item.sku ? ` [${item.sku}]` : "";
      return `- ${item.name}${skuPart}: ${suggested} ${item.unit} (skladem ${item.quantity} ${item.unit})`;
    });
    const text = `Objednávka dílů (${supplier}):\n${lines.join("\n")}`;
    try {
      await navigator.clipboard.writeText(text);
      toastSuccess("Seznam k objednání byl zkopírován do schránky.");
    } catch {
      toastError("Nepodařilo se zkopírovat do schránky.");
    }
  };

  const previewMargin = calculateMargin(
    Number(form.purchase_price || 0),
    Number(form.sale_price || 0)
  );

  return (
    <section className="space-y-6">
      {/* KPI cards matching Dashboard visual style */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTab("stock")}
          className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-left shadow-sm transition hover:border-brand-300"
        >
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-brand-600" />
            <p className="text-xs text-ink-tertiary">Položek na skladě</p>
          </div>
          <p className="text-3xl font-bold text-gray-900">{stats.totalCount}</p>
          <p className="text-xs text-ink-tertiary">Pneuhotel: {stats.storedTyreSets} sad</p>
        </button>

        <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-emerald-500" />
            <p className="text-xs text-ink-tertiary">Hodnota skladu (nákup)</p>
          </div>
          <p className="text-3xl font-bold text-gray-900">{currencyFormatter.format(stats.purchaseValue)}</p>
          <p className="text-xs text-ink-tertiary">Prodejní: {currencyFormatter.format(stats.saleValue)}</p>
        </div>

        <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Percent className="h-4 w-4 text-blue-500" />
            <p className="text-xs text-ink-tertiary">Průměrná marže dílů</p>
          </div>
          <p className="text-3xl font-bold text-gray-900">{stats.avgMarginPct} %</p>
          <p className="text-xs text-ink-tertiary">Z položek s nákupní cenou</p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab("shopping")}
          className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-left shadow-sm transition hover:border-amber-300"
        >
          <div className="flex items-center gap-2">
            <ShoppingCart className={cn("h-4 w-4", stats.lowStockCount > 0 ? "text-amber-500" : "text-slate-400")} />
            <p className="text-xs text-ink-tertiary">Pod minimem (k objednání)</p>
          </div>
          <p className={cn("text-3xl font-bold", stats.lowStockCount > 0 ? "text-amber-600" : "text-gray-900")}>
            {stats.lowStockCount}
          </p>
          <p className="text-xs text-ink-tertiary">Automatický nákupní seznam</p>
        </button>
      </div>

      {/* Main module tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: "stock" as const, label: "Díly a kapaliny", count: items.length, icon: Package },
            { key: "shopping" as const, label: "Nákupní seznam", count: lowStockItems.length, icon: ShoppingCart },
            { key: "pneuhotel" as const, label: "Pneuhotel", count: stats.storedTyreSets, icon: CircleDot },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium transition",
                  active
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {activeTab === "stock" ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDeliveryImportOpen(true)}
              className="h-9 gap-1.5 border-brand-200 bg-brand-50 text-xs font-medium text-brand-700 hover:bg-brand-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Import dodacího listu (AI)
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openCreateModal}
              className="h-9 gap-1.5 bg-brand-600 text-xs text-white hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" />
              Přidat položku na sklad
            </Button>
          </div>
        ) : null}
      </div>

      {/* TAB 1: Stock Table */}
      {activeTab === "stock" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Hledat název, kód dílu, dodavatele, regál..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-600"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "all" | InventoryCategory)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-600"
            >
              <option value="all">Všechny kategorie</option>
              {Object.entries(INVENTORY_CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {filteredItems.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Package className="mx-auto h-9 w-9 text-ink-tertiary" />
                <p className="mt-2 text-sm font-semibold text-slate-900">
                  {items.length === 0 ? "Sklad je zatím prázdný" : "Žádná položka neodpovídá filtru"}
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Přidejte nejpoužívanější oleje, filtry, brzdy nebo žárovky. Při přidání na zakázku se automaticky odečtou.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-secondary">
                    <tr>
                      <th className="px-4 py-3">Položka / Kód</th>
                      <th className="px-4 py-3">Kategorie</th>
                      <th className="px-4 py-3">Skladem</th>
                      <th className="px-4 py-3 text-right">Nákup</th>
                      <th className="px-4 py-3 text-right">Prodej</th>
                      <th className="px-4 py-3 text-right">Marže</th>
                      <th className="px-4 py-3">Dodavatel / Regál</th>
                      <th className="px-4 py-3 text-right">Akce</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => {
                      const isOut = item.quantity <= 0;
                      const isLow = item.quantity <= item.min_quantity;
                      const { profit, marginPct } = calculateMargin(item.purchase_price, item.sale_price);
                      return (
                        <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{item.name}</p>
                            {item.sku ? (
                              <p className="font-mono text-xs text-ink-tertiary">{item.sku}</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {INVENTORY_CATEGORY_LABELS[item.category]}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isPending || item.quantity <= 0}
                                onClick={() => handleQuickAdjust(item, -1, "Rychlý výdej")}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                                aria-label="Odečíst 1"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span
                                className={cn(
                                  "inline-flex min-w-[68px] justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                                  isOut
                                    ? "bg-red-100 text-red-700"
                                    : isLow
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-emerald-50 text-emerald-700"
                                )}
                              >
                                {item.quantity} {item.unit}
                              </span>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleQuickAdjust(item, 1, "Rychlý příjem")}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                                aria-label="Přidat 1"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <p className="mt-0.5 text-[11px] text-ink-tertiary">
                              Min: {item.min_quantity} {item.unit}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">
                            {currencyFormatter.format(item.purchase_price)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900">
                            {currencyFormatter.format(item.sale_price)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span
                              className={cn(
                                "text-xs font-semibold",
                                profit > 0 ? "text-emerald-700" : profit < 0 ? "text-red-600" : "text-slate-500"
                              )}
                            >
                              {currencyFormatter.format(profit)}
                              {marginPct !== null ? ` (${marginPct} %)` : ""}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <p>{item.supplier || "-"}</p>
                            {item.location ? <p className="text-ink-tertiary">{item.location}</p> : null}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setRestockItem(item);
                                  setRestockAmount(String(Math.max(1, Math.ceil(item.min_quantity * 2 - item.quantity))));
                                  setRestockReason("Naskladnění od dodavatele");
                                }}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
                              >
                                Naskladnit
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label="Upravit položku"
                                className="rounded-lg p-1.5 text-ink-tertiary hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingItem(item)}
                                aria-label="Smazat položku"
                                className="rounded-lg p-1.5 text-ink-tertiary hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 2: Automatic Shopping List */}
      {activeTab === "shopping" ? (
        <div className="space-y-4">
          {shoppingGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
              <ShoppingCart className="mx-auto h-9 w-9 text-emerald-500" />
              <p className="mt-2 text-base font-semibold text-slate-900">Nákupní seznam je prázdný</p>
              <p className="mt-1 text-sm text-ink-secondary">
                Všechny skladové položky jsou nad minimálním množstvím.
              </p>
            </div>
          ) : (
            shoppingGroups.map(([supplier, groupItems]) => {
              const estCost = groupItems.reduce((sum, item) => {
                const suggested = Math.max(1, Math.ceil(item.min_quantity * 2 - item.quantity));
                return sum + suggested * item.purchase_price;
              }, 0);

              return (
                <div key={supplier} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{supplier}</h3>
                      <p className="text-xs text-ink-secondary">
                        Položek k doobjednání: {groupItems.length} · Odhad nákupu: {currencyFormatter.format(estCost)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => copyShoppingOrder(supplier, groupItems)}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Kopírovat objednávku
                    </Button>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {groupItems.map((item) => {
                      const suggested = Math.max(1, Math.ceil(item.min_quantity * 2 - item.quantity));
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <AlertTriangle
                                className={cn(
                                  "h-4 w-4",
                                  item.quantity <= 0 ? "text-red-500" : "text-amber-500"
                                )}
                              />
                              <span className="font-medium text-slate-900">{item.name}</span>
                              {item.sku ? (
                                <span className="font-mono text-xs text-ink-tertiary">{item.sku}</span>
                              ) : null}
                            </div>
                            <p className="mt-0.5 text-xs text-ink-secondary">
                              Skladem: {item.quantity} {item.unit} (minimum {item.min_quantity} {item.unit}) · Doporučeno objednat:{" "}
                              <strong className="text-slate-900">
                                {suggested} {item.unit}
                              </strong>
                            </p>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            disabled={isPending}
                            onClick={() => handleQuickAdjust(item, suggested, "Naskladněno z nákupního seznamu")}
                            className="h-8 bg-brand-600 text-xs text-white hover:bg-brand-700"
                          >
                            Naskladnit +{suggested} {item.unit}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {/* TAB 3: Pneuhotel */}
      {activeTab === "pneuhotel" ? (
        <PneuhotelPanel
          initialSets={initialTyreSets}
          customers={customers}
          vehicles={vehicles}
        />
      ) : null}

      {/* Create / Edit Inventory Item Modal */}
      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? "Upravit skladovou položku" : "Nová skladová položka"}
      >
        <form onSubmit={handleSaveItem} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Název dílu / kapaliny *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="např. Motorový olej 5W-30 LL"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kód / OEM (SKU)</label>
              <input
                value={form.sku}
                onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))}
                placeholder="CAST-5W30"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Kategorie</label>
              <select
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value as InventoryCategory }))}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                {Object.entries(INVENTORY_CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Jednotka</label>
              <select
                value={form.unit}
                onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                {INVENTORY_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Regál</label>
              <input
                value={form.location}
                onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                placeholder="A-02"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Aktuální stav na skladě</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={form.quantity}
                onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Minimální zásoba (alert)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={form.min_quantity}
                onChange={(e) => setForm((prev) => ({ ...prev, min_quantity: e.target.value }))}
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Nákupní cena bez DPH (Kč)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.purchase_price}
                onChange={(e) => setForm((prev) => ({ ...prev, purchase_price: e.target.value }))}
                placeholder="180"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Prodejní cena bez DPH (Kč)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.sale_price}
                onChange={(e) => setForm((prev) => ({ ...prev, sale_price: e.target.value }))}
                placeholder="350"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          {(Number(form.purchase_price || 0) > 0 || Number(form.sale_price || 0) > 0) ? (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
              Vypočtená marže:{" "}
              <strong className={previewMargin.profit >= 0 ? "text-emerald-700" : "text-red-600"}>
                {currencyFormatter.format(previewMargin.profit)} / {form.unit}
                {previewMargin.marginPct !== null ? ` (${previewMargin.marginPct} %)` : ""}
              </strong>
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Dodavatel (např. Auto Kelly, Elit)</label>
            <input
              value={form.supplier}
              onChange={(e) => setForm((prev) => ({ ...prev, supplier: e.target.value }))}
              placeholder="Auto Kelly"
              className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Zrušit
            </Button>
            <Button type="submit" disabled={isPending} className="bg-brand-600 text-white hover:bg-brand-700">
              {isPending ? "Ukládám..." : editingItem ? "Uložit změny" : "Přidat na sklad"}
            </Button>
          </div>
        </form>
      </FormModal>

      {/* Restock Modal */}
      <FormModal
        isOpen={Boolean(restockItem)}
        onClose={() => setRestockItem(null)}
        title={`Naskladnit: ${restockItem?.name ?? ""}`}
      >
        <form onSubmit={handleRestockSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Přidat množství ({restockItem?.unit ?? "ks"})
            </label>
            <input
              type="number"
              step="0.5"
              min="0.5"
              required
              value={restockAmount}
              onChange={(e) => setRestockAmount(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Poznámka / číslo dodacího listu</label>
            <input
              value={restockReason}
              onChange={(e) => setRestockReason(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRestockItem(null)}>
              Zrušit
            </Button>
            <Button type="submit" disabled={isPending} className="bg-brand-600 text-white hover:bg-brand-700">
              Naskladnit
            </Button>
          </div>
        </form>
      </FormModal>

      <ConfirmDialog
        isOpen={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        title="Smazat položku ze skladu?"
        description={`Opravdu chcete odstranit "${deletingItem?.name ?? ""}"? Stávající zakázky zůstanou nedotčené.`}
        confirmLabel="Smazat"
        onConfirm={handleDeleteItem}
      />
      <DeliveryNoteImportModal
        isOpen={isDeliveryImportOpen}
        onClose={() => setDeliveryImportOpen(false)}
      />
    </section>
  );
}
