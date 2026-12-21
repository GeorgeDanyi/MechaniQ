"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies, headers } from "next/headers";
import { Resend } from "resend";
import type { Database } from "@/lib/database.types";
import { escapeHtml, sanitizeEmailDisplayName } from "@/lib/html-escape";
import {
  extractWorkOrderPhotoPath,
  isTenantOwnedPhotoPath,
  resolveSignedPhotoUrl,
} from "@/lib/storage-photos";
import { DEFAULT_DVI_CHECKLIST, type DviInspectionItem, type DviSeverity } from "@/lib/dvi-types";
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

function getInspectionsTable(supabase: ReturnType<typeof createServerActionClient<Database>>) {
  return (supabase as unknown as {
    from: (table: string) => {
      insert: (values: Record<string, unknown> | Array<Record<string, unknown>>) => {
        select: (query?: string) => Promise<{ data: DviInspectionItem[] | null; error: { message: string } | null }>;
      };
      update: (values: Record<string, unknown>) => {
        eq: (col: string, val: string) => {
          eq: (col: string, val: string) => {
            select: (query?: string) => {
              single: () => Promise<{ data: DviInspectionItem | null; error: { message: string } | null }>;
            };
          };
        };
      };
      delete: () => {
        eq: (col: string, val: string) => {
          eq: (col: string, val: string) => Promise<{ error: { message: string } | null }>;
        };
      };
    };
  }).from("work_order_inspections");
}

export async function addDviChecklistPreset(
  workOrderId: string
): Promise<ActionResult<DviInspectionItem[]>> {
  if (!workOrderId) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: order } = await supabase
    .from("work_orders")
    .select("id")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!order) return { success: false, error: "Zakázka nebyla nalezena." };

  const rows = DEFAULT_DVI_CHECKLIST.map((item, idx) => ({
    work_order_id: workOrderId,
    user_id: userId,
    category: item.category,
    item_name: item.item_name,
    severity: "ok",
    note: null,
    photo_url: null,
    estimated_price: null,
    sort_order: idx + 1,
  }));

  const { data, error } = await getInspectionsTable(supabase).insert(rows).select("*");
  if (error || !data) {
    return { success: false, error: error?.message ?? "Checklist se nepodařilo načíst." };
  }

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/stav", "layout");
  return { success: true, data };
}

export async function addDviItem(
  workOrderId: string,
  input: {
    category: string;
    item_name: string;
    severity: DviSeverity;
    note?: string | null;
    estimated_price?: number | null;
    photo_url?: string | null;
    sort_order?: number;
  }
): Promise<ActionResult<DviInspectionItem>> {
  const itemName = input.item_name.trim();
  if (!workOrderId || !itemName) {
    return { success: false, error: "Zadejte název kontrolovaného bodu." };
  }

  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: order } = await supabase
    .from("work_orders")
    .select("id")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!order) return { success: false, error: "Zakázka nebyla nalezena." };

  const rawInputPhoto = input.photo_url?.trim() || null;
  let safePhotoPath: string | null = null;
  if (rawInputPhoto) {
    if (!isTenantOwnedPhotoPath(rawInputPhoto, userId)) {
      return { success: false, error: "Neplatná cesta k fotografii." };
    }
    safePhotoPath = extractWorkOrderPhotoPath(rawInputPhoto);
  }

  const { data, error } = await getInspectionsTable(supabase)
    .insert({
      work_order_id: workOrderId,
      user_id: userId,
      category: input.category.trim() || "Ostatní",
      item_name: itemName,
      severity: input.severity,
      note: input.note?.trim() || null,
      estimated_price:
        input.estimated_price !== null && input.estimated_price !== undefined && Number.isFinite(input.estimated_price)
          ? input.estimated_price
          : null,
      photo_url: safePhotoPath,
      sort_order: input.sort_order ?? 100,
    })
    .select("*");

  if (error || !data?.[0]) {
    return { success: false, error: error?.message ?? "Položku prohlídky se nepodařilo přidat." };
  }

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/stav", "layout");
  return { success: true, data: data[0] };
}

export async function updateDviItem(
  workOrderId: string,
  itemId: string,
  patch: {
    severity?: DviSeverity;
    note?: string | null;
    estimated_price?: number | null;
    photo_url?: string | null;
    category?: string;
    item_name?: string;
  }
): Promise<ActionResult<DviInspectionItem>> {
  if (!workOrderId || !itemId) return { success: false, error: "Chybí ID položky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const updateValues: Record<string, unknown> = {};
  if (patch.severity !== undefined) updateValues.severity = patch.severity;
  if (patch.note !== undefined) updateValues.note = patch.note?.trim() || null;
  if (patch.photo_url !== undefined) {
    const rawPhoto = patch.photo_url?.trim() || null;
    if (!rawPhoto) {
      updateValues.photo_url = null;
    } else {
      if (!isTenantOwnedPhotoPath(rawPhoto, userId)) {
        return { success: false, error: "Neplatná cesta k fotografii." };
      }
      updateValues.photo_url = extractWorkOrderPhotoPath(rawPhoto);
    }
  }
  if (patch.category !== undefined) updateValues.category = patch.category.trim() || "Ostatní";
  if (patch.item_name !== undefined && patch.item_name.trim()) updateValues.item_name = patch.item_name.trim();
  if (patch.estimated_price !== undefined) {
    updateValues.estimated_price =
      patch.estimated_price !== null && Number.isFinite(patch.estimated_price) ? patch.estimated_price : null;
  }

  const { data, error } = await getInspectionsTable(supabase)
    .update(updateValues)
    .eq("id", itemId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Změnu se nepodařilo uložit." };
  }

  const signedPhotoUrl = data.photo_url
    ? await resolveSignedPhotoUrl(supabase, data.photo_url, userId)
    : null;
  const hydratedItem: DviInspectionItem = {
    ...data,
    photo_url: signedPhotoUrl || null,
  };

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/stav", "layout");
  return { success: true, data: hydratedItem };
}

export async function deleteDviItem(workOrderId: string, itemId: string): Promise<ActionResult> {
  if (!workOrderId || !itemId) return { success: false, error: "Chybí ID položky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await getInspectionsTable(supabase).delete().eq("id", itemId).eq("user_id", userId);
  if (error) return { success: false, error: error.message };

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/stav", "layout");
  return { success: true };
}

export async function ensurePublicPortalToken(
  workOrderId: string
): Promise<ActionResult<{ token: string }>> {
  if (!workOrderId) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: order, error: fetchError } = await supabase
    .from("work_orders")
    .select("id, public_token")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !order) {
    return { success: false, error: fetchError?.message ?? "Zakázka nebyla nalezena." };
  }

  const expiresAtIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const existingToken = (order as { public_token?: string | null }).public_token;
  if (existingToken) {
    return { success: true, data: { token: existingToken } };
  }

  const token = crypto.randomBytes(16).toString("hex");
  const { error: updateError } = await supabase
    .from("work_orders")
    .update({ public_token: token, public_token_expires_at: expiresAtIso } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true, data: { token } };
}

export async function requestCustomerApproval(
  workOrderId: string,
  moveStatusToWaitingCustomer = true
): Promise<ActionResult<{ token: string }>> {
  const tokenResult = await ensurePublicPortalToken(workOrderId);
  if (!tokenResult.success || !tokenResult.data) {
    return tokenResult;
  }

  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const updatePayload: Record<string, unknown> = {
    approval_status: "pending_approval",
    approval_requested_at: new Date().toISOString(),
    approval_responded_at: null,
    public_token_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
  if (moveStatusToWaitingCustomer) {
    updatePayload.status = "waiting_customer";
  }

  const { error: updateError } = await supabase
    .from("work_orders")
    .update(updatePayload as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  await supabase.from("work_order_notes").insert({
    work_order_id: workOrderId,
    user_id: userId,
    content: "Zákazníkovi byl připraven klientský portál ke schválení rozpočtu a prohlídky.",
    note_type: "status_change",
  } as never);

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/dashboard/zakazky");
  revalidatePath("/dashboard");
  return { success: true, data: { token: tokenResult.data.token } };
}

export async function sendPortalLinkByEmail(
  workOrderId: string,
  _clientPortalUrl?: string
): Promise<ActionResult> {
  void _clientPortalUrl;
  if (!workOrderId) {
    return { success: false, error: "Chybí identifikátor zakázky." };
  }
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const [{ data: orderData }, { data: settingsData }, { data: profileData }, { data: authUserResult }] =
    await Promise.all([
      supabase
        .from("work_orders")
        .select(
          "id, order_number, title, public_token, customer:customers(full_name, email), vehicle:vehicles(license_plate, make, model)"
        )
        .eq("id", workOrderId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.from("business_settings").select("company_name").eq("user_id", userId).maybeSingle(),
      supabase.from("profiles").select("business_name, full_name").eq("id", userId).maybeSingle(),
      supabase.auth.getUser(),
    ]);

  if (!orderData) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  const order = orderData as unknown as {
    order_number: string | null;
    title: string;
    public_token: string | null;
    customer: { full_name?: string | null; email?: string | null } | Array<{ full_name?: string | null; email?: string | null }> | null;
    vehicle: { license_plate?: string | null; make?: string | null; model?: string | null } | Array<{ license_plate?: string | null; make?: string | null; model?: string | null }> | null;
  };

  let token = order.public_token?.trim() || "";
  if (!token) {
    const tokenResult = await ensurePublicPortalToken(workOrderId);
    if (!tokenResult.success || !tokenResult.data?.token) {
      return { success: false, error: "Nepodařilo se vygenerovat odkaz na klientský portál." };
    }
    token = tokenResult.data.token;
  }

  // Always construct portal URL server-side to prevent open-redirect / phishing link injection
  const configuredBaseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  let origin = configuredBaseUrl || "";
  if (!origin) {
    const reqHeaders = headers();
    const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
    const proto = reqHeaders.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
    origin = host ? `${proto}://${host}` : "https://mechaniq.cz";
  }
  const safePortalUrl = `${origin}/stav/${encodeURIComponent(token)}`;

  const customer = Array.isArray(order.customer) ? order.customer[0] : order.customer;
  const vehicle = Array.isArray(order.vehicle) ? order.vehicle[0] : order.vehicle;

  const toEmail = customer?.email?.trim();
  if (!toEmail) {
    return { success: false, error: "Zákazník nemá vyplněný e-mail." };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "Odesílání e-mailů není aktivní (chybí RESEND_API_KEY). Použijte WhatsApp nebo zkopírujte odkaz.",
    };
  }

  const serviceName = sanitizeEmailDisplayName(
    (settingsData as { company_name?: string | null } | null)?.company_name ||
      (profileData as { business_name?: string | null } | null)?.business_name ||
      "MechaniQ Servis"
  );
  const replyToEmail = authUserResult.user?.email?.trim() || undefined;

  const plateLabel = vehicle?.license_plate ?? "";
  const vehicleLabel = [vehicle?.make, vehicle?.model].filter(Boolean).join(" ");
  const safeServiceHtml = escapeHtml(serviceName);
  const safeCustomerHtml = escapeHtml(customer?.full_name ?? "");
  const safeOrderNumHtml = escapeHtml(order.order_number ?? "");
  const safeVehicleHtml = escapeHtml(`${plateLabel} ${vehicleLabel}`.trim());
  const safeUrlHtml = escapeHtml(safePortalUrl);

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from: `${serviceName} <notifikace@mechaniq.cz>`,
    ...(replyToEmail ? { replyTo: replyToEmail } : {}),
    to: toEmail,
    subject: `Stav zakázky ${order.order_number ?? ""} ${plateLabel ? `(${plateLabel})` : ""} – ${serviceName}`.trim(),
    html: `
      <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto;">
        <h2 style="color: #3451D1; margin-bottom: 8px;">${safeServiceHtml}</h2>
        <p>Dobrý den ${safeCustomerHtml},</p>
        <p>připravili jsme pro Vás online přehled servisní zakázky <strong>${safeOrderNumHtml}</strong> pro vozidlo <strong>${safeVehicleHtml}</strong>.</p>
        <p>V přehledu uvidíte aktuální stav opravy, výsledky kontroly vozidla s fotkami a můžete jedním kliknutím schválit navržený rozpočet:</p>
        <p style="margin: 24px 0;">
          <a href="${safeUrlHtml}" style="display: inline-block; background: #3451D1; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
            Otevřít přehled zakázky
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">Pokud tlačítko nefunguje, otevřete tento odkaz: ${safeUrlHtml}</p>
      </div>
    `,
  });

  if (error) {
    return { success: false, error: `Odeslání e-mailu selhalo: ${error.message}` };
  }

  return { success: true };
}
