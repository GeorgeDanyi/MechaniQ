"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database, TableRow } from "@/lib/database.types";
import { lookupVehicleInRsv } from "@/lib/rsv-api";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

type Vehicle = TableRow<"vehicles">;
type SupabaseMessageError = { message: string } | null;

export type VehicleActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

export type AddVehicleToCustomerInput = {
  customer_id: string;
  license_plate: string;
  make: string;
  model: string;
};

export type AddVehicleToCustomerResult = {
  success: boolean;
  error?: string;
  vehicleId?: string;
  licensePlate?: string;
  vehicleLabel?: string;
};

function normalizeOptional(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function normalizeNumber(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeDate(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function normalizeMonth(value: FormDataEntryValue | null) {
  const parsed = normalizeNumber(value);
  if (parsed === null) return null;
  if (parsed < 1 || parsed > 12) return null;
  return parsed;
}

function getVehiclesTable(supabase: ReturnType<typeof createServerActionClient<Database>>) {
  type VehicleSelectChain = {
    eq: (column: string, value: string) => VehicleSelectChain;
    maybeSingle: () => Promise<{ data: Vehicle | null; error: SupabaseMessageError }>;
  };

  return supabase.from("vehicles") as unknown as {
    insert: (values: Record<string, unknown>) => {
      select: (query: string) => {
        single: () => Promise<{ data: Vehicle | null; error: SupabaseMessageError }>;
      };
    };
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          select: (query: string) => {
            single: () => Promise<{ data: Vehicle | null; error: SupabaseMessageError }>;
          };
        };
      };
    };
    delete: () => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => Promise<{ error: SupabaseMessageError }>;
      };
    };
    select: (query: string) => {
      eq: (column: string, value: string) => VehicleSelectChain;
    };
  };
}

async function getAuthenticatedContext() {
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

export async function addVehicleToCustomer(
  input: AddVehicleToCustomerInput
): Promise<AddVehicleToCustomerResult> {
  const customerId = String(input.customer_id ?? "").trim();
  const licensePlate = formatLicensePlate(String(input.license_plate ?? ""));
  const make = String(input.make ?? "").trim();
  const model = String(input.model ?? "").trim();

  if (!customerId || !licensePlate || !make || !model) {
    return {
      success: false,
      error: "Vyplňte povinná pole: zákazník, SPZ, značka a model.",
    };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const vehiclesTable = getVehiclesTable(supabase);
  const { data: createdVehicle, error } = await vehiclesTable
    .insert({
      user_id: userId,
      customer_id: customerId,
      license_plate: licensePlate,
      make,
      model,
    })
    .select("id")
    .single();

  if (error || !createdVehicle) {
    return { success: false, error: error?.message ?? "Vozidlo se nepodařilo vytvořit." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/vozidla");
  revalidatePath(`/dashboard/zakaznici/${customerId}`);

  return {
    success: true,
    vehicleId: createdVehicle.id,
    licensePlate,
    vehicleLabel: `${make} ${model}`.trim(),
  };
}

export async function createVehicle(formData: FormData): Promise<VehicleActionResult<Vehicle>> {
  const licensePlate = formatLicensePlate(String(formData.get("license_plate") ?? ""));
  const customerId = String(formData.get("customer_id") ?? "").trim();
  const make = String(formData.get("make") ?? "").trim();
  const model = String(formData.get("model") ?? "").trim();
  const mileage = normalizeNumber(formData.get("mileage"));

  if (!licensePlate || !customerId || !make || !model) {
    return {
      success: false,
      error: "Vyplňte povinná pole: SPZ, Zákazník, Značka a Model.",
    };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const payload: Database["public"]["Tables"]["vehicles"]["Insert"] = {
    user_id: userId,
    customer_id: customerId,
    license_plate: licensePlate,
    make,
    model,
    year: normalizeNumber(formData.get("year")),
    vin: normalizeOptional(formData.get("vin")),
    mileage,
    mileage_updated_at: mileage !== null ? new Date().toISOString() : null,
    stk_due_date: normalizeDate(formData.get("stk_due_date")),
    oil_change_km: normalizeNumber(formData.get("oil_change_km")),
    oil_change_date: normalizeDate(formData.get("oil_change_date")),
    tyre_change_month: normalizeMonth(formData.get("tyre_change_month")),
    current_tyre_type: normalizeOptional(formData.get("current_tyre_type")),
    fuel_type: normalizeOptional(formData.get("fuel_type")),
    engine_volume: normalizeNumber(formData.get("engine_volume")),
    engine_power_kw: normalizeNumber(formData.get("engine_power_kw")),
    color: normalizeOptional(formData.get("color")),
    orv_number: normalizeOptional(formData.get("orv_number")),
    rsv_synced_at: normalizeOptional(formData.get("rsv_synced_at")),
    notes: normalizeOptional(formData.get("notes")),
  };

  const vehiclesTable = getVehiclesTable(supabase);
  const { data, error } = await vehiclesTable.insert(payload).select("*").single();
  if (error || !data) {
    return { success: false, error: error?.message ?? "Vozidlo se nepodařilo vytvořit." };
  }

  revalidatePath("/dashboard/vozidla");
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/zakaznici/${customerId}`);
  return { success: true, data };
}

export async function updateVehicle(
  id: string,
  formData: FormData
): Promise<VehicleActionResult<Vehicle>> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor vozidla." };
  }

  const licensePlate = formatLicensePlate(String(formData.get("license_plate") ?? ""));
  const customerId = String(formData.get("customer_id") ?? "").trim();
  const make = String(formData.get("make") ?? "").trim();
  const model = String(formData.get("model") ?? "").trim();
  const mileage = normalizeNumber(formData.get("mileage"));

  if (!licensePlate || !customerId || !make || !model) {
    return {
      success: false,
      error: "Vyplňte povinná pole: SPZ, Zákazník, Značka a Model.",
    };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const vehiclesTable = getVehiclesTable(supabase);
  const { data: oldVehicle } = await vehiclesTable
    .select("customer_id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const payload: Database["public"]["Tables"]["vehicles"]["Update"] = {
    customer_id: customerId,
    license_plate: licensePlate,
    make,
    model,
    year: normalizeNumber(formData.get("year")),
    vin: normalizeOptional(formData.get("vin")),
    mileage,
    stk_due_date: normalizeDate(formData.get("stk_due_date")),
    oil_change_km: normalizeNumber(formData.get("oil_change_km")),
    oil_change_date: normalizeDate(formData.get("oil_change_date")),
    tyre_change_month: normalizeMonth(formData.get("tyre_change_month")),
    current_tyre_type: normalizeOptional(formData.get("current_tyre_type")),
    fuel_type: normalizeOptional(formData.get("fuel_type")),
    engine_volume: normalizeNumber(formData.get("engine_volume")),
    engine_power_kw: normalizeNumber(formData.get("engine_power_kw")),
    color: normalizeOptional(formData.get("color")),
    orv_number: normalizeOptional(formData.get("orv_number")),
    notes: normalizeOptional(formData.get("notes")),
  };
  const rsvSyncedAt = normalizeOptional(formData.get("rsv_synced_at"));
  if (rsvSyncedAt) {
    payload.rsv_synced_at = rsvSyncedAt;
  }
  if (mileage !== null) {
    payload.mileage_updated_at = new Date().toISOString();
  }

  const { data, error } = await vehiclesTable
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Vozidlo se nepodařilo uložit." };
  }

  revalidatePath("/dashboard/vozidla");
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/vozidla/${id}`);
  revalidatePath(`/dashboard/zakaznici/${customerId}`);
  if (oldVehicle?.customer_id && oldVehicle.customer_id !== customerId) {
    revalidatePath(`/dashboard/zakaznici/${oldVehicle.customer_id}`);
  }
  return { success: true, data };
}

export async function updateVehicleBasicInfo(
  id: string,
  licensePlate: string,
  make: string,
  model: string
): Promise<VehicleActionResult<Vehicle>> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor vozidla." };
  }

  const normalizedLicensePlate = formatLicensePlate(String(licensePlate ?? ""));
  const normalizedMake = String(make ?? "").trim();
  const normalizedModel = String(model ?? "").trim();

  if (!normalizedLicensePlate || !normalizedMake || !normalizedModel) {
    return {
      success: false,
      error: "Vyplňte povinná pole: SPZ, Značka a Model.",
    };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const vehiclesTable = getVehiclesTable(supabase);
  const { data: oldVehicle } = await vehiclesTable
    .select("customer_id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const payload: Database["public"]["Tables"]["vehicles"]["Update"] = {
    license_plate: normalizedLicensePlate,
    make: normalizedMake,
    model: normalizedModel,
  };

  const { data, error } = await vehiclesTable
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Vozidlo se nepodařilo uložit." };
  }

  revalidatePath("/dashboard/vozidla");
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/vozidla/${id}`);
  if (data.customer_id) {
    revalidatePath(`/dashboard/zakaznici/${data.customer_id}`);
  }
  if (oldVehicle?.customer_id && oldVehicle.customer_id !== data.customer_id) {
    revalidatePath(`/dashboard/zakaznici/${oldVehicle.customer_id}`);
  }
  return { success: true, data };
}

export async function updateServiceInterval(
  vehicleId: string,
  data: { oil_change_km?: string; oil_change_date?: string; mileage?: string }
): Promise<{ success: boolean; error?: string }> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Nejste přihlášeni." };

  const payload: Database["public"]["Tables"]["vehicles"]["Update"] = {};
  if (data.oil_change_km) payload.oil_change_km = Number(data.oil_change_km);
  if (data.oil_change_date) payload.oil_change_date = data.oil_change_date;
  if (data.mileage) {
    payload.mileage = Number(data.mileage);
    payload.mileage_updated_at = new Date().toISOString();
  }

  const vehiclesTable = getVehiclesTable(supabase);
  const { error } = await vehiclesTable
    .update(payload)
    .eq("id", vehicleId)
    .eq("user_id", userId)
    .select("id")
    .single();

  if (error) return { success: false, error: error.message };

  revalidatePath(`/dashboard/vozidla/${vehicleId}`);
  return { success: true };
}

export async function syncVehicleWithRsv(
  vehicleId: string
): Promise<{ success: boolean; error?: string; updatedFields?: string[] }> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Nejste přihlášeni." };

  const vehiclesTable = getVehiclesTable(supabase);
  const { data: vehicle, error: fetchError } = await vehiclesTable
    .select("*")
    .eq("id", vehicleId)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !vehicle) {
    return { success: false, error: fetchError?.message ?? "Vozidlo nebylo nalezeno." };
  }

  if (!vehicle.vin && !vehicle.orv_number) {
    return {
      success: false,
      error: "Pro ověření v Registru silničních vozidel nejdříve doplňte VIN nebo číslo ORV v úpravě vozidla.",
    };
  }

  const rsv = await lookupVehicleInRsv({
    vin: vehicle.vin,
    orv: vehicle.orv_number,
  });

  if (!rsv.success) {
    return { success: false, error: rsv.error };
  }

  const updatedFields: string[] = [];
  const updatePayload: Database["public"]["Tables"]["vehicles"]["Update"] = {
    rsv_synced_at: new Date().toISOString(),
  };

  if (rsv.data.make) {
    updatePayload.make = rsv.data.make;
    updatedFields.push("značka");
  }
  if (rsv.data.model) {
    updatePayload.model = rsv.data.model;
    updatedFields.push("model");
  }
  if (rsv.data.year) {
    updatePayload.year = rsv.data.year;
    updatedFields.push("rok");
  }
  if (rsv.data.fuel_type) {
    updatePayload.fuel_type = rsv.data.fuel_type;
    updatedFields.push("palivo");
  }
  if (rsv.data.engine_volume) {
    updatePayload.engine_volume = rsv.data.engine_volume;
    updatedFields.push("objem");
  }
  if (rsv.data.engine_power_kw) {
    updatePayload.engine_power_kw = rsv.data.engine_power_kw;
    updatedFields.push("výkon");
  }
  if (rsv.data.color) {
    updatePayload.color = rsv.data.color;
    updatedFields.push("barva");
  }
  if (rsv.data.stk_due_date) {
    updatePayload.stk_due_date = rsv.data.stk_due_date;
    updatedFields.push("STK");
  }
  if (rsv.data.vin && !vehicle.vin) {
    updatePayload.vin = rsv.data.vin;
  }
  if (rsv.data.orv_number && !vehicle.orv_number) {
    updatePayload.orv_number = rsv.data.orv_number;
  }

  const { error: updateError } = await vehiclesTable
    .update(updatePayload)
    .eq("id", vehicleId)
    .eq("user_id", userId)
    .select("id")
    .single();

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidatePath("/dashboard/vozidla");
  revalidatePath(`/dashboard/vozidla/${vehicleId}`);
  return { success: true, updatedFields };
}

export async function deleteVehicle(id: string): Promise<VehicleActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor vozidla." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const vehiclesTable = getVehiclesTable(supabase);
  const { data: vehicle, error: vehicleError } = await vehiclesTable
    .select("id, customer_id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (vehicleError || !vehicle) {
    return { success: false, error: vehicleError?.message ?? "Vozidlo nebylo nalezeno." };
  }

  const { count, error: countError } = await supabase
    .from("work_orders")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("vehicle_id", id);

  if (countError) {
    return { success: false, error: countError.message };
  }
  if ((count ?? 0) > 0) {
    return {
      success: false,
      error: "Vozidlo nelze smazat, protože má existující servisní zakázky.",
    };
  }

  const { error } = await vehiclesTable.delete().eq("id", id).eq("user_id", userId);
  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/vozidla");
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/vozidla/${id}`);
  revalidatePath(`/dashboard/zakaznici/${vehicle.customer_id}`);
  return { success: true };
}
