"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database, TableRow } from "@/lib/database.types";
import { isValidEmail, normalizePhone } from "@/lib/validation";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { assertWorkshopWriteAccess, getWorkshopAccessForUser } from "@/lib/workshop-access";

type Customer = TableRow<"customers">;
type SupabaseMessageError = { message: string } | null;

export type CustomerActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

export type ImportCustomerInput = {
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
};

export type ImportCustomersPayload = {
  rows: ImportCustomerInput[];
  duplicateStrategy: "skip" | "update";
};

export type ImportCustomersResult = {
  imported: number;
  updated: number;
  skipped: number;
  skippedItems: Array<{ row: number; reason: string; name?: string }>;
};

export type CreateCustomerWithVehicleInput = {
  first_name: string;
  last_name: string;
  phone: string;
  license_plate: string;
  make: string;
  model: string;
};

export type CreateCustomerWithVehicleResult = {
  success: boolean;
  error?: string;
  customerId?: string;
  vehicleId?: string;
  customerName?: string;
  licensePlate?: string;
  vehicleLabel?: string;
};

export async function fetchAresData(
  ico: string
): Promise<{ success: boolean; data?: { name: string; street: string; city: string; zip: string; dic?: string }; error?: string }> {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { success: false, error: "Uživatel není přihlášen." };
  }

  if (!/^\d{8}$/.test(ico)) {
    return { success: false, error: "IČO musí mít přesně 8 číslic." };
  }
  try {
    const res = await fetch(
      `https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/${ico}`,
      { next: { revalidate: 3600 } }
    );
    if (!res.ok) return { success: false, error: "Subjekt nenalezen v ARES." };
    const json = await res.json();
    const sidlo = json.sidlo ?? {};
    const street = [sidlo.nazevUlice, sidlo.cisloDomovni, sidlo.cisloOrientacni].filter(Boolean).join(" ");
    return {
      success: true,
      data: {
        name: json.obchodniJmeno ?? "",
        street: street,
        city: sidlo.nazevObce ?? "",
        zip: String(sidlo.psc ?? "").replace(/(\d{3})(\d{2})/, "$1 $2"),
        dic: typeof json.dic === "string" ? json.dic : "",
      },
    };
  } catch {
    return { success: false, error: "Nepodařilo se spojit s ARES." };
  }
}

function normalizeOptional(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function buildAddress(formData: FormData) {
  const street = String(formData.get("street") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const zip = String(formData.get("zip") ?? "").trim();
  return [street, city, zip].filter(Boolean).join(", ") || null;
}

function getCustomersTable(supabase: ReturnType<typeof createServerActionClient<Database>>) {
  type CustomerSelectChain = {
    eq: (column: string, value: string) => CustomerSelectChain;
    order: (column: string) => Promise<{ data: Customer[] | null; error: SupabaseMessageError }>;
    maybeSingle: () => Promise<{ data: Customer | null; error: SupabaseMessageError }>;
  };

  return supabase.from("customers") as unknown as {
    insert: (values: Record<string, unknown>) => {
      select: (query: string) => {
        single: () => Promise<{ data: Customer | null; error: SupabaseMessageError }>;
      };
    };
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          select: (query: string) => {
            single: () => Promise<{ data: Customer | null; error: SupabaseMessageError }>;
          };
        };
        then?: unknown;
      };
    };
    delete: () => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => Promise<{ error: SupabaseMessageError }>;
      };
    };
    select: (query: string) => {
      eq: (column: string, value: string) => CustomerSelectChain;
    };
  };
}

async function getAuthenticatedContext(mode: "write" | "read" = "write") {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, userId: null as string | null, error: "Uživatel není přihlášen." };
  }

  if (mode === "read") {
    const access = await getWorkshopAccessForUser(supabase, user.id);
    return { supabase, userId: access.tenantUserId, error: null as string | null };
  }

  const check = await assertWorkshopWriteAccess(supabase, user.id);
  if (!check.allowed) {
    return { supabase, userId: null as string | null, error: check.error };
  }

  return { supabase, userId: check.access.tenantUserId, error: null as string | null };
}

export async function createCustomerWithVehicle(
  input: CreateCustomerWithVehicleInput
): Promise<CreateCustomerWithVehicleResult> {
  const firstName = String(input.first_name ?? "").trim();
  const lastName = String(input.last_name ?? "").trim();
  const fullName = `${firstName} ${lastName}`.trim();
  const phone = String(input.phone ?? "").trim();
  const licensePlate = formatLicensePlate(String(input.license_plate ?? ""));
  const make = String(input.make ?? "").trim();
  const model = String(input.model ?? "").trim();

  if (!firstName || !lastName || !phone || !licensePlate || !make || !model) {
    return {
      success: false,
      error: "Vyplňte povinná pole: jméno, příjmení, telefon, SPZ, značka a model.",
    };
  }
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    return { success: false, error: "Telefon není ve správném formátu." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const customersTable = getCustomersTable(supabase);
  const { data: createdCustomer, error: customerError } = await customersTable
    .insert({
      user_id: userId,
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      phone: normalizedPhone,
    })
    .select("id")
    .single();

  if (customerError || !createdCustomer) {
    return { success: false, error: customerError?.message ?? "Zákazníka se nepodařilo vytvořit." };
  }

  const vehiclesTable = supabase.from("vehicles") as unknown as {
    insert: (values: Database["public"]["Tables"]["vehicles"]["Insert"]) => {
      select: (query: string) => {
        single: () => Promise<{ data: Pick<TableRow<"vehicles">, "id"> | null; error: SupabaseMessageError }>;
      };
    };
  };

  const { data: createdVehicle, error: vehicleError } = await vehiclesTable
    .insert({
      user_id: userId,
      customer_id: createdCustomer.id,
      license_plate: licensePlate,
      make,
      model,
    })
    .select("id")
    .single();

  if (vehicleError || !createdVehicle) {
    return { success: false, error: vehicleError?.message ?? "Vozidlo se nepodařilo vytvořit." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakaznici");
  revalidatePath("/dashboard/vozidla");

  return {
    success: true,
    customerId: createdCustomer.id,
    vehicleId: createdVehicle.id,
    customerName: fullName,
    licensePlate,
    vehicleLabel: `${make} ${model}`.trim(),
  };
}

export async function createCustomer(formData: FormData): Promise<CustomerActionResult<Customer>> {
  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const fullName = String(formData.get("full_name") ?? `${firstName} ${lastName}`.trim()).trim();
  const customerType = String(formData.get("customer_type") ?? "fyzicka");
  const phone = String(formData.get("phone") ?? "").trim();
  const email = normalizeOptional(formData.get("email"));

  if (!phone) {
    return { success: false, error: "Vyplňte povinná pole: Telefon." };
  }
  if (customerType === "firma") {
    const ico = String(formData.get("ico") ?? "").trim();
    if (!ico || !/^\d{8}$/.test(ico)) {
      return { success: false, error: "Vyplňte platné IČO (8 číslic)." };
    }
  } else if (!firstName || !lastName) {
    return { success: false, error: "Vyplňte Jméno a Příjmení." };
  }
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    return { success: false, error: "Telefon není ve správném formátu." };
  }
  if (email && !isValidEmail(email)) {
    return { success: false, error: "E-mail není ve správném formátu." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const payload: Database["public"]["Tables"]["customers"]["Insert"] & { marketing_opt_out?: boolean } = {
    user_id: userId,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    customer_type: customerType,
    ico: normalizeOptional(formData.get("ico")),
    dic: normalizeOptional(formData.get("dic")),
    phone: normalizedPhone,
    email,
    address: buildAddress(formData),
    notes: normalizeOptional(formData.get("notes")),
    marketing_opt_out: String(formData.get("marketing_opt_out") ?? "") === "true",
  };

  const customersTable = getCustomersTable(supabase);
  const { data, error } = await customersTable.insert(payload).select("*").single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Zákazníka se nepodařilo vytvořit." };
  }

  revalidatePath("/dashboard/zakaznici");
  return { success: true, data };
}

export async function updateCustomer(
  id: string,
  formData: FormData
): Promise<CustomerActionResult<Customer>> {
  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const fullName = String(formData.get("full_name") ?? `${firstName} ${lastName}`.trim()).trim();
  const customerType = String(formData.get("customer_type") ?? "fyzicka");
  const phone = String(formData.get("phone") ?? "").trim();
  const email = normalizeOptional(formData.get("email"));

  if (!id) {
    return { success: false, error: "Chybí identifikátor zákazníka." };
  }
  if (!phone) {
    return { success: false, error: "Vyplňte povinná pole: Telefon." };
  }
  if (customerType === "firma") {
    const ico = String(formData.get("ico") ?? "").trim();
    if (!ico || !/^\d{8}$/.test(ico)) {
      return { success: false, error: "Vyplňte platné IČO (8 číslic)." };
    }
  } else if (!firstName || !lastName) {
    return { success: false, error: "Vyplňte Jméno a Příjmení." };
  }
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    return { success: false, error: "Telefon není ve správném formátu." };
  }
  if (email && !isValidEmail(email)) {
    return { success: false, error: "E-mail není ve správném formátu." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const payload: Database["public"]["Tables"]["customers"]["Update"] & { marketing_opt_out?: boolean } = {
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    customer_type: customerType,
    ico: normalizeOptional(formData.get("ico")),
    dic: normalizeOptional(formData.get("dic")),
    phone: normalizedPhone,
    email,
    address: buildAddress(formData),
    notes: normalizeOptional(formData.get("notes")),
    ...(formData.has("marketing_opt_out")
      ? { marketing_opt_out: String(formData.get("marketing_opt_out") ?? "") === "true" }
      : {}),
  };

  const customersTable = getCustomersTable(supabase);
  const { data, error } = await customersTable
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Zákazníka se nepodařilo uložit." };
  }

  revalidatePath("/dashboard/zakaznici");
  revalidatePath(`/dashboard/zakaznici/${id}`);
  return { success: true, data };
}

export async function updateCustomerBillingInfo(
  id: string,
  fullName: string,
  address: string,
  ico: string,
  email?: string | null,
  phone?: string | null,
  dic?: string | null
): Promise<CustomerActionResult<Customer>> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zákazníka." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const payload: Record<string, unknown> = {
    full_name: fullName.trim() || null,
    address: address.trim() || null,
    ico: ico.trim() || null,
  };
  if (email !== undefined) {
    payload.email = email?.trim() || null;
  }
  if (phone !== undefined) {
    payload.phone = phone?.trim() || null;
  }
  if (dic !== undefined) {
    payload.dic = dic?.trim() || null;
  }

  const customersTable = getCustomersTable(supabase);
  const { data, error } = await customersTable
    .update(payload as Database["public"]["Tables"]["customers"]["Update"])
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Fakturační údaje zákazníka se nepodařilo uložit." };
  }

  revalidatePath("/dashboard/zakaznici");
  revalidatePath(`/dashboard/zakaznici/${id}`);
  return { success: true, data };
}

export async function deleteCustomer(id: string): Promise<CustomerActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zákazníka." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { count, error: countError } = await supabase
    .from("work_orders")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("customer_id", id);

  if (countError) {
    return { success: false, error: countError.message };
  }
  if ((count ?? 0) > 0) {
    return { success: false, error: "Zákazníka nelze smazat, protože má existující zakázky." };
  }

  const customersTable = getCustomersTable(supabase);
  const { error } = await customersTable.delete().eq("id", id).eq("user_id", userId);
  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/zakaznici");
  revalidatePath(`/dashboard/zakaznici/${id}`);
  return { success: true };
}

export async function getCustomerById(id: string): Promise<CustomerActionResult<Customer | null>> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zákazníka." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext("read");
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const customersTable = getCustomersTable(supabase);
  const { data, error } = await customersTable
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, data: data ?? null };
}

export async function importCustomers(
  payload: ImportCustomersPayload
): Promise<CustomerActionResult<ImportCustomersResult>> {
  const rows = payload.rows ?? [];
  const duplicateStrategy = payload.duplicateStrategy ?? "skip";

  if (!rows.length) {
    return { success: false, error: "Nebyly předány žádné řádky k importu." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const customersTable = getCustomersTable(supabase);
  const { data: existingCustomers, error: existingError } = await customersTable
    .select("id, full_name, phone, email")
    .eq("user_id", userId)
    .order("full_name");

  if (existingError) {
    return { success: false, error: existingError.message };
  }

  const byPhone = new Map<string, string>();
  const byEmail = new Map<string, string>();
  for (const customer of existingCustomers ?? []) {
    if (customer.phone) {
      byPhone.set(normalizePhone(customer.phone) ?? customer.phone.trim().toLowerCase(), customer.id);
    }
    if (customer.email) byEmail.set(customer.email.trim().toLowerCase(), customer.id);
  }

  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const skippedItems: ImportCustomersResult["skippedItems"] = [];

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const fullName = String(row.full_name ?? "").trim();
    const phone = String(row.phone ?? "").trim();
    const email = String(row.email ?? "").trim();
    const address = String(row.address ?? "").trim();
    const notes = String(row.notes ?? "").trim();

    if (!fullName) {
      skipped += 1;
      skippedItems.push({ row: index + 1, reason: "Chybí jméno zákazníka." });
      continue;
    }

    const normalizedPhone = phone ? normalizePhone(phone) : null;
    if (phone && !normalizedPhone) {
      skipped += 1;
      skippedItems.push({ row: index + 1, reason: "Neplatný telefon", name: fullName });
      continue;
    }
    if (email && !isValidEmail(email)) {
      skipped += 1;
      skippedItems.push({ row: index + 1, reason: "Neplatný e-mail", name: fullName });
      continue;
    }

    const phoneKey = normalizedPhone;
    const emailKey = email ? email.toLowerCase() : null;

    const duplicateId = (phoneKey && byPhone.get(phoneKey)) || (emailKey && byEmail.get(emailKey)) || null;

    if (duplicateId && duplicateStrategy === "skip") {
      skipped += 1;
      skippedItems.push({
        row: index + 1,
        reason: "Duplicitní zákazník (telefon/email).",
        name: fullName,
      });
      continue;
    }

    if (duplicateId && duplicateStrategy === "update") {
      const splitParts = fullName.split(" ").filter(Boolean);
      const splitFirstName = splitParts.slice(0, -1).join(" ") || fullName;
      const splitLastName = splitParts.slice(-1)[0] || "";
      const { error: updateError } = await customersTable
        .update({
          first_name: splitFirstName,
          last_name: splitLastName,
          full_name: fullName,
          phone: normalizedPhone,
          email: email || null,
          address: address || null,
          notes: notes || null,
        })
        .eq("id", duplicateId)
        .eq("user_id", userId)
        .select("*")
        .single();

      if (updateError) {
        skipped += 1;
        skippedItems.push({
          row: index + 1,
          reason: `Aktualizace selhala: ${updateError.message}`,
          name: fullName,
        });
        continue;
      }

      updated += 1;
      if (phoneKey) byPhone.set(phoneKey, duplicateId);
      if (emailKey) byEmail.set(emailKey, duplicateId);
      continue;
    }

    const splitParts = fullName.split(" ").filter(Boolean);
    const splitFirstName = splitParts.slice(0, -1).join(" ") || fullName;
    const splitLastName = splitParts.slice(-1)[0] || "";
    const { data: inserted, error: insertError } = await customersTable
      .insert({
        user_id: userId,
        first_name: splitFirstName,
        last_name: splitLastName,
        full_name: fullName,
        phone: normalizedPhone,
        email: email || null,
        address: address || null,
        notes: notes || null,
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      skipped += 1;
      skippedItems.push({
        row: index + 1,
        reason: `Import selhal: ${insertError?.message ?? "Neznámá chyba"}`,
        name: fullName,
      });
      continue;
    }

    imported += 1;
    if (phoneKey) byPhone.set(phoneKey, inserted.id);
    if (emailKey) byEmail.set(emailKey, inserted.id);
  }

  revalidatePath("/dashboard/zakaznici");
  return {
    success: true,
    data: {
      imported,
      updated,
      skipped,
      skippedItems,
    },
  };
}

export async function anonymizeCustomer(id: string): Promise<CustomerActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zákazníka." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from("customers")
    .update({
      first_name: "Anonymizovaný",
      last_name: "zákazník",
      full_name: "Anonymizovaný zákazník",
      phone: null,
      email: null,
      address: null,
      notes: null,
      ico: null,
      dic: null,
      marketing_opt_out: true,
      anonymized_at: nowIso,
    } as never)
    .eq("id", id)
    .eq("user_id", userId);

  if (error) {
    return { success: false, error: error.message };
  }

  // Also clear signatures and customer-identifying approval notes on associated work orders
  await supabase
    .from("work_orders")
    .update({
      customer_signature_data_url: null,
      customer_notes: null,
      approval_customer_note: null,
    } as never)
    .eq("customer_id", id)
    .eq("user_id", userId);

  revalidatePath("/dashboard/zakaznici");
  revalidatePath(`/dashboard/zakaznici/${id}`);
  revalidatePath("/dashboard/zakazky");
  return { success: true };
}
