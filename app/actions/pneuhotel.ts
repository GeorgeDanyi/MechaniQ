"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import type { TyreRimType, TyreSeason, TyreSetStatus } from "@/lib/inventory-types";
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

function toNullableTread(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > 20) return null;
  return Number(n.toFixed(1));
}

export async function createTyreSet(input: {
  customer_id: string;
  vehicle_id?: string | null;
  season: TyreSeason;
  storage_location: string;
  tyre_size?: string;
  brand_model?: string;
  dot_code?: string;
  tread_fl_mm?: number | string | null;
  tread_fr_mm?: number | string | null;
  tread_rl_mm?: number | string | null;
  tread_rr_mm?: number | string | null;
  rim_type: TyreRimType;
  condition_notes?: string;
  status?: TyreSetStatus;
}): Promise<ActionResult<{ id: string }>> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const storageLocation = input.storage_location.trim();
  if (!input.customer_id) return { success: false, error: "Vyberte zákazníka." };
  if (!storageLocation) return { success: false, error: "Zadejte pozici v regálu (např. A-12)." };

  const rimType: TyreRimType = input.rim_type || "alu";
  const status: TyreSetStatus = input.status || "stored";

  // Prevent rack slot collisions for active stored sets
  if (status === "stored") {
    const { data: conflicting } = await supabase
      .from("tyre_sets")
      .select("id, storage_location")
      .eq("user_id", userId)
      .eq("status", "stored")
      .ilike("storage_location", storageLocation)
      .limit(1);
    if (conflicting && conflicting.length > 0) {
      return {
        success: false,
        error: `Pozice "${storageLocation}" je v Pneuhotelu již obsazena jinou uskladněnou sadou.`,
      };
    }
  }

  const { data, error } = await supabase
    .from("tyre_sets")
    .insert({
      user_id: userId,
      customer_id: input.customer_id,
      vehicle_id: input.vehicle_id || null,
      season: input.season || "winter",
      storage_location: storageLocation,
      tyre_size: input.tyre_size?.trim() || null,
      brand_model: input.brand_model?.trim() || null,
      dot_code: input.dot_code?.trim() || null,
      tread_fl_mm: toNullableTread(input.tread_fl_mm),
      tread_fr_mm: toNullableTread(input.tread_fr_mm),
      tread_rl_mm: toNullableTread(input.tread_rl_mm),
      tread_rr_mm: toNullableTread(input.tread_rr_mm),
      has_rims: rimType !== "none",
      rim_type: rimType,
      condition_notes: input.condition_notes?.trim() || null,
      status,
      stored_at: new Date().toISOString(),
    } as never)
    .select("id")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nepodařilo se uložit sadu kol." };
  }

  revalidatePath("/dashboard/sklad");
  if (input.vehicle_id) revalidatePath(`/dashboard/vozidla/${input.vehicle_id}`);
  return { success: true, data: { id: (data as { id: string }).id } };
}

export async function updateTyreSet(
  id: string,
  input: {
    season: TyreSeason;
    storage_location: string;
    tyre_size?: string;
    brand_model?: string;
    dot_code?: string;
    tread_fl_mm?: number | string | null;
    tread_fr_mm?: number | string | null;
    tread_rl_mm?: number | string | null;
    tread_rr_mm?: number | string | null;
    rim_type: TyreRimType;
    condition_notes?: string;
    status: TyreSetStatus;
    vehicle_id?: string | null;
  }
): Promise<ActionResult> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };
  if (!id) return { success: false, error: "Chybí ID sady." };

  const storageLocation = input.storage_location.trim();
  if (!storageLocation) return { success: false, error: "Zadejte pozici v regálu." };

  const rimType: TyreRimType = input.rim_type || "alu";
  const nowIso = new Date().toISOString();

  if (input.status === "stored") {
    const { data: conflicting } = await supabase
      .from("tyre_sets")
      .select("id, storage_location")
      .eq("user_id", userId)
      .eq("status", "stored")
      .neq("id", id)
      .ilike("storage_location", storageLocation)
      .limit(1);
    if (conflicting && conflicting.length > 0) {
      return {
        success: false,
        error: `Pozice "${storageLocation}" je v Pneuhotelu již obsazena jinou uskladněnou sadou.`,
      };
    }
  }

  const updatePayload: Record<string, unknown> = {
    season: input.season,
    storage_location: storageLocation,
    tyre_size: input.tyre_size?.trim() || null,
    brand_model: input.brand_model?.trim() || null,
    dot_code: input.dot_code?.trim() || null,
    tread_fl_mm: toNullableTread(input.tread_fl_mm),
    tread_fr_mm: toNullableTread(input.tread_fr_mm),
    tread_rl_mm: toNullableTread(input.tread_rl_mm),
    tread_rr_mm: toNullableTread(input.tread_rr_mm),
    has_rims: rimType !== "none",
    rim_type: rimType,
    condition_notes: input.condition_notes?.trim() || null,
    status: input.status,
    returned_at: input.status === "returned" ? nowIso : null,
    updated_at: nowIso,
  };
  if (input.vehicle_id !== undefined) {
    updatePayload.vehicle_id = input.vehicle_id || null;
  }

  const { error } = await supabase
    .from("tyre_sets")
    .update(updatePayload as never)
    .eq("id", id)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/sklad");
  if (input.vehicle_id) revalidatePath(`/dashboard/vozidla/${input.vehicle_id}`);
  return { success: true };
}

export async function updateTyreSetStatus(
  id: string,
  status: TyreSetStatus,
  vehicleId?: string | null
): Promise<ActionResult> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  if (status === "stored") {
    const { data: currentSet } = await supabase
      .from("tyre_sets")
      .select("storage_location")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    const location = (currentSet as { storage_location?: string | null } | null)?.storage_location?.trim();
    if (location) {
      const { data: conflicting } = await supabase
        .from("tyre_sets")
        .select("id")
        .eq("user_id", userId)
        .eq("status", "stored")
        .neq("id", id)
        .ilike("storage_location", location)
        .limit(1);
      if (conflicting && conflicting.length > 0) {
        return {
          success: false,
          error: `Pozice "${location}" je již obsazena jinou uskladněnou sadou. Změňte pozici v úpravě sady.`,
        };
      }
    }
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from("tyre_sets")
    .update({
      status,
      stored_at: status === "stored" ? nowIso : undefined,
      returned_at: status === "returned" ? nowIso : null,
      updated_at: nowIso,
    } as never)
    .eq("id", id)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/sklad");
  if (vehicleId) revalidatePath(`/dashboard/vozidla/${vehicleId}`);
  return { success: true };
}

export async function deleteTyreSet(id: string, vehicleId?: string | null): Promise<ActionResult> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await supabase
    .from("tyre_sets")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/sklad");
  if (vehicleId) revalidatePath(`/dashboard/vozidla/${vehicleId}`);
  return { success: true };
}

export async function createTireChangeWorkOrderFromPneuhotel(
  tyreSetId: string
): Promise<ActionResult<{ workOrderId: string }>> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };
  if (!tyreSetId) return { success: false, error: "Chybí ID sady kol." };

  const { data: setRow, error: fetchError } = await supabase
    .from("tyre_sets")
    .select("id, customer_id, vehicle_id, season, storage_location, tyre_size, brand_model")
    .eq("id", tyreSetId)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !setRow) {
    return { success: false, error: "Sada kol nebyla nalezena." };
  }

  const typed = setRow as {
    id: string;
    customer_id: string;
    vehicle_id: string | null;
    season: TyreSeason;
    storage_location: string;
    tyre_size: string | null;
    brand_model: string | null;
  };

  if (!typed.vehicle_id) {
    return {
      success: false,
      error: "Sada kol nemá přiřazené vozidlo. Přiřaďte vozidlo v úpravě sady a zkuste to znovu.",
    };
  }

  const seasonLabel =
    typed.season === "winter" ? "zimní" : typed.season === "summer" ? "letní" : "celoroční";
  const details = [
    `Pneuhotel pozice: ${typed.storage_location}`,
    typed.tyre_size ? `Rozměr: ${typed.tyre_size}` : null,
    typed.brand_model ? `Pneu: ${typed.brand_model}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const { data: order, error: createError } = await supabase
    .from("work_orders")
    .insert({
      user_id: userId,
      customer_id: typed.customer_id,
      vehicle_id: typed.vehicle_id,
      title: `Sezónní přezutí (${seasonLabel} sada)`,
      description: details,
      status: "received",
    } as never)
    .select("id")
    .single();

  if (createError || !order) {
    return { success: false, error: createError?.message ?? "Nepodařilo se založit zakázku." };
  }

  const createdId = (order as { id: string }).id;
  await supabase.from("work_order_status_logs").insert({
    work_order_id: createdId,
    user_id: userId,
    from_status: null,
    to_status: "received",
  } as never);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  return { success: true, data: { workOrderId: createdId } };
}
