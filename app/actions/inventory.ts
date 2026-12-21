"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import type { InventoryCategory, InventoryItemRow } from "@/lib/inventory-types";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

type ActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

async function getAuth() {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { supabase, userId: null as string | null, error: "Uživatel není přihlášen." };
  }
  const check = await assertWorkshopWriteAccess(supabase, user.id);
  if (!check.allowed) {
    return { supabase, userId: null as string | null, error: check.error };
  }
  return { supabase, userId: check.access.tenantUserId, error: null as string | null };
}

function toNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : fallback;
}

function mapItem(row: Record<string, unknown>): InventoryItemRow {
  return {
    id: String(row.id ?? ""),
    sku: typeof row.sku === "string" ? row.sku : null,
    name: String(row.name ?? ""),
    category: (String(row.category ?? "other") as InventoryCategory),
    unit: String(row.unit ?? "ks"),
    quantity: Number(row.quantity ?? 0),
    min_quantity: Number(row.min_quantity ?? 0),
    purchase_price: Number(row.purchase_price ?? 0),
    sale_price: Number(row.sale_price ?? 0),
    supplier: typeof row.supplier === "string" ? row.supplier : null,
    location: typeof row.location === "string" ? row.location : null,
    notes: typeof row.notes === "string" ? row.notes : null,
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
}

export async function createInventoryItem(input: {
  sku?: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  quantity: number;
  min_quantity: number;
  purchase_price: number;
  sale_price: number;
  supplier?: string;
  location?: string;
  notes?: string;
}): Promise<ActionResult<InventoryItemRow>> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const name = input.name.trim();
  if (!name) return { success: false, error: "Zadejte název položky." };

  const quantity = Math.max(0, toNum(input.quantity));
  const minQuantity = Math.max(0, toNum(input.min_quantity));
  const purchasePrice = Math.max(0, toNum(input.purchase_price));
  const salePrice = Math.max(0, toNum(input.sale_price));

  const { data, error } = await supabase
    .from("inventory_items")
    .insert({
      user_id: userId,
      sku: input.sku?.trim() || null,
      name,
      category: input.category || "other",
      unit: input.unit?.trim() || "ks",
      quantity,
      min_quantity: minQuantity,
      purchase_price: purchasePrice,
      sale_price: salePrice,
      supplier: input.supplier?.trim() || null,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
    } as never)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nepodařilo se uložit položku." };
  }

  const created = mapItem(data as unknown as Record<string, unknown>);
  if (quantity > 0) {
    await supabase.from("inventory_movements").insert({
      user_id: userId,
      inventory_item_id: created.id,
      delta: quantity,
      reason: "Počáteční naskladnění",
    } as never);
  }

  revalidatePath("/dashboard/sklad");
  return { success: true, data: created };
}

export async function updateInventoryItem(
  id: string,
  input: {
    sku?: string;
    name: string;
    category: InventoryCategory;
    unit: string;
    quantity: number;
    min_quantity: number;
    purchase_price: number;
    sale_price: number;
    supplier?: string;
    location?: string;
    notes?: string;
  }
): Promise<ActionResult<InventoryItemRow>> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const name = input.name.trim();
  if (!id || !name) return { success: false, error: "Chybí ID nebo název položky." };

  const { data: existing } = await supabase
    .from("inventory_items")
    .select("quantity")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const oldQty = Number((existing as { quantity?: number } | null)?.quantity ?? 0);
  const newQty = Math.max(0, toNum(input.quantity));
  const delta = Number((newQty - oldQty).toFixed(2));

  const { data, error } = await supabase
    .from("inventory_items")
    .update({
      sku: input.sku?.trim() || null,
      name,
      category: input.category || "other",
      unit: input.unit?.trim() || "ks",
      quantity: newQty,
      min_quantity: Math.max(0, toNum(input.min_quantity)),
      purchase_price: Math.max(0, toNum(input.purchase_price)),
      sale_price: Math.max(0, toNum(input.sale_price)),
      supplier: input.supplier?.trim() || null,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nepodařilo se upravit položku." };
  }

  if (delta !== 0) {
    await supabase.from("inventory_movements").insert({
      user_id: userId,
      inventory_item_id: id,
      delta,
      reason: "Ruční úprava stavu",
    } as never);
  }

  revalidatePath("/dashboard/sklad");
  return { success: true, data: mapItem(data as unknown as Record<string, unknown>) };
}

export async function adjustInventoryStock(
  id: string,
  delta: number,
  reason = "Ruční pohyb"
): Promise<ActionResult<{ quantity: number }>> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };
  if (!id || !Number.isFinite(delta) || delta === 0) {
    return { success: false, error: "Zadejte platnou změnu množství." };
  }

  const rpc = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data: number | null; error: { message: string } | null }>;
  };

  const { data: nextQty, error: rpcError } = await rpc.rpc("adjust_inventory_stock_atomic", {
    p_item_id: id,
    p_delta: Number(delta.toFixed(2)),
    p_reason: reason.trim() || "Ruční pohyb",
    p_work_order_id: null,
  });

  if (rpcError || nextQty === null || nextQty === undefined) {
    return { success: false, error: rpcError?.message ?? "Nepodařilo se upravit stav skladu." };
  }

  revalidatePath("/dashboard/sklad");
  return { success: true, data: { quantity: Number(nextQty) } };
}

export async function deleteInventoryItem(id: string): Promise<ActionResult> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };
  if (!id) return { success: false, error: "Chybí ID položky." };

  const { error } = await supabase
    .from("inventory_items")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/sklad");
  return { success: true };
}
