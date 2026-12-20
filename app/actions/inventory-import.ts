"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";

export type DeliveryNoteImportRow = {
  sku: string;
  name: string;
  quantity: number;
  unit: string;
  purchase_price: number;
  sale_price: number;
};

type ImportResult = {
  success: boolean;
  error?: string;
  createdCount?: number;
  updatedCount?: number;
};

export async function importDeliveryNoteItems(input: {
  supplier: string;
  items: DeliveryNoteImportRow[];
}): Promise<ImportResult> {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Uživatel není přihlášen." };
  }

  const validItems = (input.items ?? []).filter(
    (item) => item.name.trim().length > 0 && Number(item.quantity) > 0
  );

  if (validItems.length === 0) {
    return { success: false, error: "Žádné platné položky k naskladnění." };
  }

  const supplier = input.supplier.trim() || null;

  const { data: existingRows } = await supabase
    .from("inventory_items")
    .select("id, sku, name")
    .eq("user_id", user.id);

  const bySku = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const row of (existingRows ?? []) as Array<{ id: string; sku: string | null; name: string }>) {
    if (row.sku?.trim()) bySku.set(row.sku.trim().toLowerCase(), row.id);
    if (row.name?.trim()) byName.set(row.name.trim().toLowerCase(), row.id);
  }

  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      params: Record<string, unknown>
    ) => Promise<{ data: number | null; error: { message?: string } | null }>;
  };

  let createdCount = 0;
  let updatedCount = 0;

  for (const item of validItems) {
    const cleanSku = item.sku.trim();
    const cleanName = item.name.trim();
    const qty = Math.max(0.1, Number(item.quantity));
    const purchasePrice = Math.max(0, Math.round(Number(item.purchase_price) || 0));
    const salePrice = Math.max(0, Math.round(Number(item.sale_price) || purchasePrice));
    const unit = item.unit.trim() || "ks";

    const existingId =
      (cleanSku ? bySku.get(cleanSku.toLowerCase()) : undefined) ??
      byName.get(cleanName.toLowerCase());

    if (existingId) {
      const { error: rpcError } = await rpcClient.rpc("adjust_inventory_stock_atomic", {
        p_item_id: existingId,
        p_delta: qty,
      });
      if (rpcError) {
        return { success: false, error: `Chyba aktualizace skladu (${cleanName}): ${rpcError.message}` };
      }

      await supabase
        .from("inventory_items")
        .update({
          purchase_price: purchasePrice,
          sale_price: salePrice,
          ...(supplier ? { supplier } : {}),
          updated_at: new Date().toISOString(),
        } as never)
        .eq("id", existingId)
        .eq("user_id", user.id);

      updatedCount += 1;
    } else {
      const { data: inserted, error: insertError } = await supabase
        .from("inventory_items")
        .insert({
          user_id: user.id,
          sku: cleanSku || null,
          name: cleanName,
          category: "other",
          unit,
          quantity: qty,
          min_quantity: 1,
          purchase_price: purchasePrice,
          sale_price: salePrice,
          supplier,
          notes: "Naskladněno z dodacího listu",
        } as never)
        .select("id")
        .single();

      if (insertError) {
        return { success: false, error: `Chyba vložení (${cleanName}): ${insertError.message}` };
      }

      const newId = (inserted as { id?: string } | null)?.id;
      if (newId) {
        if (cleanSku) bySku.set(cleanSku.toLowerCase(), newId);
        byName.set(cleanName.toLowerCase(), newId);
      }
      createdCount += 1;
    }
  }

  revalidatePath("/dashboard/sklad");
  return { success: true, createdCount, updatedCount };
}
