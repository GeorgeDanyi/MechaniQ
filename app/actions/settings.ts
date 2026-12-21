"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { isSafeRasterLogoDataUrl, sanitizeWebsiteUrl } from "@/lib/media-validation";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

export type SettingsActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

type WorkingHourInput = {
  weekday: number;
  is_closed: boolean;
  opens_at: string | null;
  closes_at: string | null;
};

async function getAuthenticatedContext() {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, user: null as typeof user | null, userId: null as string | null, error: "Uživatel není přihlášen." };
  }

  const check = await assertWorkshopWriteAccess(supabase, user.id, "canManageTeam");
  if (!check.allowed) {
    return { supabase, user: null as typeof user | null, userId: null as string | null, error: check.error };
  }

  return { supabase, user, userId: check.access.tenantUserId, error: null as string | null };
}

function normalizeOptional(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

export async function saveProfileAndServiceSettings(formData: FormData): Promise<SettingsActionResult> {
  const { supabase, user, userId, error: authError } = await getAuthenticatedContext();
  if (!userId || !user) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const fullName = String(formData.get("full_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!fullName || !email) {
    return { success: false, error: "Jméno majitele a email jsou povinné." };
  }

  const rawLogo = normalizeOptional(formData.get("service_logo_data_url"));
  if (rawLogo && !isSafeRasterLogoDataUrl(rawLogo)) {
    return {
      success: false,
      error: "Logo musí být obrázek PNG nebo JPG (max. 750 KB).",
    };
  }

  const rawWebsite = normalizeOptional(formData.get("service_website"));
  const safeWebsite = rawWebsite ? sanitizeWebsiteUrl(rawWebsite) : null;
  if (rawWebsite && !safeWebsite) {
    return { success: false, error: "Webová adresa musí být platný odkaz http:// nebo https://." };
  }

  const updates: Database["public"]["Tables"]["profiles"]["Update"] = {
    full_name: fullName,
    business_name: normalizeOptional(formData.get("business_name")),
    phone: normalizeOptional(formData.get("phone")),
    service_address: normalizeOptional(formData.get("service_address")),
    service_website: safeWebsite,
    service_logo_data_url: rawLogo,
  };

  const { error: profileError } = await supabase.from("profiles").update(updates as never).eq("id", userId);
  if (profileError) {
    return { success: false, error: profileError.message };
  }

  if (email !== (user.email ?? "").toLowerCase()) {
    const { error: authUpdateError } = await supabase.auth.updateUser({ email });
    if (authUpdateError) {
      return { success: false, error: `Profil uložen, ale email se nepodařilo změnit: ${authUpdateError.message}` };
    }
  }

  const logoDataUrl = updates.service_logo_data_url ?? null;
  if (logoDataUrl) {
    await supabase
      .from("business_settings")
      .upsert(
        {
          user_id: userId,
          logo_data_url: logoDataUrl,
        } as never,
        { onConflict: "user_id" }
      );
  }

  revalidatePath("/dashboard/nastaveni");
  revalidatePath("/dashboard/kalendar");
  revalidatePath("/dashboard/nastaveni/fakturace");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function updateOwnerContactInfo(fullName: string, phone: string): Promise<SettingsActionResult> {
  const { supabase, user, userId, error: authError } = await getAuthenticatedContext();
  if (!userId || !user) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const normalizedFullName = String(fullName ?? "").trim();
  const normalizedPhone = String(phone ?? "").trim();
  if (!normalizedFullName) {
    return { success: false, error: "Jméno majitele je povinné." };
  }

  const updates: Database["public"]["Tables"]["profiles"]["Update"] = {
    full_name: normalizedFullName,
    phone: normalizedPhone || null,
  };

  const { error } = await supabase.from("profiles").update(updates as never).eq("id", userId);
  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/nastaveni");
  return { success: true };
}

export async function addMechanic(name: string): Promise<SettingsActionResult> {
  const normalized = name.trim();
  if (!normalized) return { success: false, error: "Jméno mechanika je povinné." };

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await supabase.from("mechanics").insert({ user_id: userId, name: normalized } as never);
  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/nastaveni");
  revalidatePath("/dashboard/zakazky/new");
  return { success: true };
}

export async function deleteMechanic(id: string): Promise<SettingsActionResult> {
  if (!id) return { success: false, error: "Chybí identifikátor mechanika." };

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await supabase.from("mechanics").delete().eq("id", id).eq("user_id", userId);
  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/nastaveni");
  revalidatePath("/dashboard/zakazky/new");
  return { success: true };
}

export async function setMechanicAsMe(id: string): Promise<SettingsActionResult> {
  if (!id) return { success: false, error: "Chybí identifikátor mechanika." };

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error: clearError } = await supabase
    .from("mechanics")
    .update({ is_me: false } as never)
    .eq("user_id", userId);
  if (clearError) return { success: false, error: clearError.message };

  const { error: setError } = await supabase
    .from("mechanics")
    .update({ is_me: true } as never)
    .eq("id", id)
    .eq("user_id", userId);
  if (setError) return { success: false, error: setError.message };

  revalidatePath("/dashboard/nastaveni");
  revalidatePath("/dashboard/kalendar");
  revalidatePath("/dashboard/zakazky/new");
  return { success: true };
}

export async function saveWorkingHours(entries: WorkingHourInput[]): Promise<SettingsActionResult> {
  if (!entries.length) return { success: false, error: "Chybí data pracovní doby." };

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const payload = entries.map((entry) => ({
    user_id: userId,
    weekday: entry.weekday,
    is_closed: entry.is_closed,
    opens_at: entry.is_closed ? null : entry.opens_at,
    closes_at: entry.is_closed ? null : entry.closes_at,
  }));

  const { error } = await supabase.from("working_hours").upsert(payload as never, { onConflict: "user_id,weekday" });
  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/nastaveni");
  revalidatePath("/dashboard/kalendar");
  return { success: true };
}

type PriceListItemRow = {
  id: string;
  item_type: "labor" | "part";
  name: string;
  default_price: number;
};

export async function upsertPriceListItem(
  formData: FormData
): Promise<SettingsActionResult & { item?: PriceListItemRow }> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const id = String(formData.get("id") ?? "").trim();
  const itemType = String(formData.get("item_type") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const defaultPriceRaw = String(formData.get("default_price") ?? "0").trim();
  const defaultPrice = Number(defaultPriceRaw);

  if (!name) return { success: false, error: "Název položky je povinný." };
  if (!["labor", "part"].includes(itemType)) return { success: false, error: "Typ položky musí být práce nebo díl." };
  if (!Number.isFinite(defaultPrice) || defaultPrice < 0) return { success: false, error: "Cena musí být nezáporné číslo." };

  let savedItem: PriceListItemRow | undefined;

  if (id) {
    const { data, error } = await supabase
      .from("price_list_items")
      .update({
        item_type: itemType as "labor" | "part",
        name,
        default_price: defaultPrice,
      } as never)
      .eq("id", id)
      .eq("user_id", userId)
      .select("id, item_type, name, default_price")
      .single();
    if (error) return { success: false, error: error.message };
    const row = data as unknown as { id: string; item_type: "labor" | "part"; name: string; default_price: number | null };
    savedItem = {
      id: row.id,
      item_type: row.item_type,
      name: row.name,
      default_price: Number(row.default_price ?? 0),
    };
  } else {
    const { data, error } = await supabase
      .from("price_list_items")
      .insert({
        user_id: userId,
        item_type: itemType as "labor" | "part",
        name,
        default_price: defaultPrice,
      } as never)
      .select("id, item_type, name, default_price")
      .single();
    if (error) return { success: false, error: error.message };
    const row = data as unknown as { id: string; item_type: "labor" | "part"; name: string; default_price: number | null };
    savedItem = {
      id: row.id,
      item_type: row.item_type,
      name: row.name,
      default_price: Number(row.default_price ?? 0),
    };
  }

  revalidatePath("/dashboard/nastaveni");
  revalidatePath("/dashboard/zakazky");
  revalidatePath("/dashboard/zakazky/new");
  revalidatePath("/dashboard/faktury/new");
  return { success: true, item: savedItem };
}

export async function deletePriceListItem(id: string): Promise<SettingsActionResult> {
  if (!id) return { success: false, error: "Chybí identifikátor položky ceníku." };
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await supabase.from("price_list_items").delete().eq("id", id).eq("user_id", userId);
  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/nastaveni");
  revalidatePath("/dashboard/zakazky");
  revalidatePath("/dashboard/zakazky/new");
  revalidatePath("/dashboard/faktury/new");
  return { success: true };
}
