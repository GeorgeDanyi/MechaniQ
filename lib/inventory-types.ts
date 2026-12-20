export type InventoryCategory = "oil" | "filter" | "brake" | "bulb" | "fluid" | "tyre" | "other";

export type InventoryItemRow = {
  id: string;
  sku: string | null;
  name: string;
  category: InventoryCategory;
  unit: string;
  quantity: number;
  min_quantity: number;
  purchase_price: number;
  sale_price: number;
  supplier: string | null;
  location: string | null;
  notes: string | null;
  updated_at: string;
};

export type TyreSeason = "summer" | "winter" | "all_season";
export type TyreRimType = "alu" | "steel" | "none";
export type TyreSetStatus = "stored" | "mounted" | "returned";

export type TyreSetRow = {
  id: string;
  customer_id: string;
  vehicle_id: string | null;
  season: TyreSeason;
  storage_location: string;
  tyre_size: string | null;
  brand_model: string | null;
  dot_code: string | null;
  tread_fl_mm: number | null;
  tread_fr_mm: number | null;
  tread_rl_mm: number | null;
  tread_rr_mm: number | null;
  has_rims: boolean;
  rim_type: TyreRimType;
  condition_notes: string | null;
  status: TyreSetStatus;
  stored_at: string;
  returned_at: string | null;
  customer_name: string;
  customer_phone: string | null;
  vehicle_plate: string | null;
  vehicle_label: string | null;
};

export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  oil: "Oleje",
  filter: "Filtry",
  brake: "Brzdy",
  bulb: "Žárovky a elektro",
  fluid: "Provozní kapaliny",
  tyre: "Pneu a ventily",
  other: "Ostatní díly",
};

export const INVENTORY_UNITS = ["ks", "l", "sada", "m", "bal"] as const;

export const TYRE_SEASON_LABELS: Record<TyreSeason, string> = {
  summer: "Letní",
  winter: "Zimní",
  all_season: "Celoroční",
};

export const TYRE_RIM_LABELS: Record<TyreRimType, string> = {
  alu: "Alu disky",
  steel: "Plechové disky",
  none: "Pouze pneu",
};

export const TYRE_STATUS_LABELS: Record<TyreSetStatus, string> = {
  stored: "Uskladněno",
  mounted: "Na vozidle",
  returned: "Vráceno zákazníkovi",
};

export function calculateMargin(purchasePrice: number, salePrice: number): {
  profit: number;
  marginPct: number | null;
} {
  const profit = Number((salePrice - purchasePrice).toFixed(2));
  if (salePrice <= 0) return { profit, marginPct: null };
  const marginPct = Math.round((profit / salePrice) * 100);
  return { profit, marginPct };
}

export function getMinTreadMm(set: Pick<TyreSetRow, "tread_fl_mm" | "tread_fr_mm" | "tread_rl_mm" | "tread_rr_mm">): number | null {
  const vals = [set.tread_fl_mm, set.tread_fr_mm, set.tread_rl_mm, set.tread_rr_mm].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (vals.length === 0) return null;
  return Math.min(...vals);
}
