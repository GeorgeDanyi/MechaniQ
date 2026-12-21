import { notFound } from "next/navigation";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { ensureDefaultSmsTemplates } from "@/app/actions/sms-templates";
import { WorkOrderDetailContent } from "@/components/work-orders/work-order-detail-content";
import type { ApprovalStatus, Database } from "@/lib/database.types";
import type { DviInspectionItem, DviSeverity } from "@/lib/dvi-types";
import { parseDamageMarkers } from "@/lib/intake-types";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { resolveSignedPhotoUrl } from "@/lib/storage-photos";
import { normalizeWorkOrderStatus, type WorkOrderStatus } from "@/lib/work-order-statuses";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: { id: string } }) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const baseSelect =
    "id, customer_id, vehicle_id, order_number, title, description, status, assigned_to, estimated_completion, total_price, created_at, updated_at, pickup_scheduled_at, customer:customers(id, full_name, phone, email), vehicle:vehicles(id, license_plate, make, model, year, mileage)";
  const extendedSelect =
    "id, customer_id, vehicle_id, order_number, title, description, status, approval_status, public_token, approval_requested_at, approval_responded_at, approval_customer_note, approval_approved_item_ids, assigned_to, estimated_completion, total_price, created_at, updated_at, pickup_scheduled_at, timer_total_seconds, timer_is_running, timer_started_at, internal_notes, customer_notes, intake_damage_markers, intake_fuel_level, intake_mileage, customer_signature_data_url, customer_signed_at, customer:customers(id, full_name, phone, email), vehicle:vehicles(id, license_plate, make, model, year, mileage)";

  let orderResult = await supabase
    .from("work_orders")
    .select(extendedSelect)
    .eq("id", params.id)
    .eq("user_id", tenantId)
    .maybeSingle();

  if (orderResult.error && /column .* does not exist/i.test(orderResult.error.message)) {
    orderResult = await supabase
      .from("work_orders")
      .select(baseSelect)
      .eq("id", params.id)
      .eq("user_id", tenantId)
      .maybeSingle();
  }

  const order = orderResult.data;

  if (!order) {
    notFound();
  }
  const orderRaw = order as unknown as {
    id: string;
    customer_id: string;
    vehicle_id: string;
    order_number: string | null;
    title: string;
    description: string | null;
    status: string;
    approval_status?: ApprovalStatus | null;
    public_token?: string | null;
    approval_requested_at?: string | null;
    approval_responded_at?: string | null;
    approval_customer_note?: string | null;
    approval_approved_item_ids?: unknown;
    assigned_to: string | null;
    estimated_completion: string | null;
    total_price: number | null;
    created_at: string;
    updated_at: string;
    timer_total_seconds?: number | null;
    timer_is_running?: boolean | null;
    timer_started_at?: string | null;
    internal_notes?: string | null;
    customer_notes?: string | null;
    intake_damage_markers?: unknown;
    intake_fuel_level?: number | null;
    intake_mileage?: number | null;
    customer_signature_data_url?: string | null;
    customer_signed_at?: string | null;
    customer: unknown;
    vehicle: unknown;
  };
  const orderRow = {
    ...orderRaw,
    status: normalizeWorkOrderStatus(orderRaw.status),
    approval_status: (orderRaw.approval_status ?? "not_required") as ApprovalStatus,
    public_token: orderRaw.public_token ?? null,
    approval_requested_at: orderRaw.approval_requested_at ?? null,
    approval_responded_at: orderRaw.approval_responded_at ?? null,
    approval_customer_note: orderRaw.approval_customer_note ?? null,
    approval_approved_item_ids: Array.isArray(orderRaw.approval_approved_item_ids)
      ? orderRaw.approval_approved_item_ids.map((id) => String(id))
      : null,
    timer_total_seconds: orderRaw.timer_total_seconds ?? 0,
    timer_is_running: orderRaw.timer_is_running ?? false,
    timer_started_at: orderRaw.timer_started_at ?? null,
    internal_notes: orderRaw.internal_notes ?? null,
    customer_notes: orderRaw.customer_notes ?? null,
    intake_damage_markers: parseDamageMarkers(orderRaw.intake_damage_markers),
    intake_fuel_level: orderRaw.intake_fuel_level ?? null,
    intake_mileage: orderRaw.intake_mileage ?? null,
    customer_signature_data_url: orderRaw.customer_signature_data_url ?? null,
    customer_signed_at: orderRaw.customer_signed_at ?? null,
  };

  const noteReadTable = supabase.from("work_order_note_reads") as unknown as {
    upsert: (
      values: { work_order_id: string; user_id: string; last_read_at: string },
      options: { onConflict: string }
    ) => Promise<unknown>;
  };

  await noteReadTable.upsert(
    {
      work_order_id: orderRow.id,
      user_id: user.id,
      last_read_at: new Date().toISOString(),
    },
    { onConflict: "work_order_id,user_id" }
  );
  if (SMS_FEATURE_ENABLED && access.canManageTeam && !access.isReadOnly) {
    await ensureDefaultSmsTemplates();
  }

  const [
    { data: itemsData },
    { data: logsData },
    { data: notesData },
    { data: smsLogsData },
    { data: invoicesData },
    { data: billingSettingsData },
    { data: priceListData },
    { data: inspectionsData },
    { data: photosData },
    { data: inventoryData },
    { data: mechanicsData },
    { data: smsTemplatesData },
    { data: profileRateData },
    { data: batchInvoiceLinksData },
  ] =
    await Promise.all([
    supabase
      .from("work_order_items")
      .select("id, item_type, name, quantity, unit_price, total_price, inventory_item_id, cost_price")
      .eq("work_order_id", orderRow.id),
    supabase
      .from("work_order_status_logs")
      .select("id, from_status, to_status, created_at, author:profiles(full_name)")
      .eq("work_order_id", orderRow.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("work_order_notes")
      .select("id, user_id, content, note_type, created_at, author:profiles(full_name)")
      .eq("work_order_id", orderRow.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("sms_log")
      .select("id, message, status, phone, created_at")
      .eq("work_order_id", orderRow.id)
      .eq("user_id", tenantId)
      .order("created_at", { ascending: false }),
    access.canAccessFinance
      ? supabase
          .from("invoices")
          .select("id, invoice_number, status, total, issue_date, due_date")
          .eq("work_order_id", params.id)
          .eq("user_id", tenantId)
          .order("issue_date", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
      .from("business_settings")
      .select("is_vat_payer")
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase
      .from("price_list_items")
      .select("id, name, item_type, default_price")
      .eq("user_id", tenantId)
      .order("name", { ascending: true }),
    (supabase as unknown as { from: (t: string) => { select: (s: string) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => { order: (c: string, o: { ascending: boolean }) => Promise<{ data: unknown[] | null }> } } } } })
      .from("work_order_inspections")
      .select("id, work_order_id, category, item_name, severity, note, photo_url, estimated_price, sort_order, created_at")
      .eq("work_order_id", orderRow.id)
      .eq("user_id", tenantId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("work_order_photos")
      .select("id, url, storage_path, caption, description")
      .eq("work_order_id", orderRow.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("inventory_items")
      .select("id, sku, name, unit, quantity, purchase_price, sale_price")
      .eq("user_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("mechanics")
      .select("id, name")
      .eq("user_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("sms_templates")
      .select("id, name, trigger, message, is_active")
      .eq("user_id", tenantId)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("profiles")
      .select("default_hourly_rate")
      .eq("id", tenantId)
      .maybeSingle(),
    access.canAccessFinance
      ? (supabase as unknown as {
          from: (table: string) => {
            select: (q: string) => {
              eq: (c: string, v: string) => {
                eq: (c: string, v: string) => Promise<{
                  data: Array<{
                    invoice:
                      | {
                          id: string;
                          invoice_number: string | null;
                          status: string;
                          total: number | null;
                          issue_date: string | null;
                          due_date: string | null;
                        }
                      | Array<{
                          id: string;
                          invoice_number: string | null;
                          status: string;
                          total: number | null;
                          issue_date: string | null;
                          due_date: string | null;
                        }>
                      | null;
                  }> | null;
                }>;
              };
            };
          };
        })
          .from("invoice_work_orders")
          .select("invoice:invoices(id, invoice_number, status, total, issue_date, due_date)")
          .eq("work_order_id", params.id)
          .eq("user_id", tenantId)
      : Promise.resolve({ data: [] }),
    ]);

  const initialInspections: DviInspectionItem[] = await Promise.all(
    ((inspectionsData ?? []) as Array<Record<string, unknown>>).map(async (row) => {
      const rawPhoto = row.photo_url ? String(row.photo_url) : null;
      const signedPhoto = rawPhoto ? await resolveSignedPhotoUrl(supabase, rawPhoto, tenantId) : null;
      return {
        id: String(row.id ?? ""),
        work_order_id: String(row.work_order_id ?? orderRow.id),
        category: String(row.category ?? "Ostatní"),
        item_name: String(row.item_name ?? ""),
        severity: (row.severity === "urgent" || row.severity === "recommended" ? row.severity : "ok") as DviSeverity,
        note: row.note ? String(row.note) : null,
        photo_url: signedPhoto || null,
        estimated_price: row.estimated_price !== null && row.estimated_price !== undefined ? Number(row.estimated_price) : null,
        sort_order: Number(row.sort_order ?? 0),
        created_at: String(row.created_at ?? ""),
      };
    })
  );

  const availablePhotos = (
    await Promise.all(
      ((photosData ?? []) as unknown as Array<Record<string, unknown>>).map(async (p) => {
        const storagePath = p.storage_path ? String(p.storage_path) : "";
        const directUrl = p.url ? String(p.url) : "";
        const resolvedUrl = await resolveSignedPhotoUrl(supabase, storagePath || directUrl, tenantId);
        return {
          id: String(p.id ?? ""),
          url: resolvedUrl,
          caption: p.caption ? String(p.caption) : p.description ? String(p.description) : null,
        };
      })
    )
  ).filter((p) => p.id && p.url);

  const priceListItems = ((priceListData ?? []) as Array<{
    id: string;
    name: string;
    item_type: string;
    default_price: number | null;
  }>).map((item) => ({
    id: item.id,
    name: item.name,
    item_type: (item.item_type === "part" ? "part" : "labor") as "labor" | "part",
    default_price: Number(item.default_price ?? 0),
  }));

  const isVatPayer = Boolean(
    (billingSettingsData as { is_vat_payer?: boolean | null } | null)?.is_vat_payer ?? false
  );

  const customerRaw = Array.isArray(orderRow.customer) ? orderRow.customer[0] : orderRow.customer;
  const vehicleRaw = Array.isArray(orderRow.vehicle) ? orderRow.vehicle[0] : orderRow.vehicle;
  const customerSource = (customerRaw as
    | { id?: string; full_name?: string | null; phone?: string | null; email?: string | null }
    | null) ?? null;
  const vehicleSource = (vehicleRaw as
    | {
        id?: string;
        license_plate?: string | null;
        make?: string | null;
        model?: string | null;
        year?: number | null;
        mileage?: number | null;
      }
    | null) ?? null;
  const customer = {
    id: customerSource?.id ?? orderRow.customer_id,
    full_name: customerSource?.full_name ?? "Neznámý zákazník",
    phone: customerSource?.phone ?? null,
    email: customerSource?.email ?? null,
  };
  const vehicle = {
    id: vehicleSource?.id ?? orderRow.vehicle_id,
    license_plate: vehicleSource?.license_plate ?? "",
    make: vehicleSource?.make ?? null,
    model: vehicleSource?.model ?? null,
    year: vehicleSource?.year ?? null,
    mileage: vehicleSource?.mileage ?? null,
  };

  const timeline = ((logsData ?? []) as Array<Record<string, unknown>>).map((entry) => ({
    id: String(entry.id ?? ""),
    from_status: entry.from_status ? normalizeWorkOrderStatus(String(entry.from_status)) : null,
    to_status: normalizeWorkOrderStatus(String(entry.to_status ?? "received")) as WorkOrderStatus,
    author_name: Array.isArray(entry.author)
      ? (entry.author[0] as { full_name?: string } | undefined)?.full_name ?? "Systém"
      : (entry.author as { full_name?: string } | null)?.full_name ?? "Systém",
    created_at: String(entry.created_at ?? ""),
  }));

  const notes = ((notesData ?? []) as Array<Record<string, unknown>>).map((entry) => ({
    id: String(entry.id ?? ""),
    user_id: String(entry.user_id ?? ""),
    content: String(entry.content ?? ""),
    note_type: entry.note_type as "internal" | "customer" | "status_change",
    created_at: String(entry.created_at ?? ""),
    author_name: Array.isArray(entry.author)
      ? (entry.author[0] as { full_name?: string } | undefined)?.full_name ?? "Uživatel"
      : (entry.author as { full_name?: string } | null)?.full_name ?? "Uživatel",
  }));

  const smsLogs = ((smsLogsData ?? []) as Array<Record<string, unknown>>).map((entry) => ({
    id: String(entry.id ?? ""),
    message: String(entry.message ?? ""),
    status: String(entry.status ?? "pending") as "sent" | "failed" | "pending",
    phone: String(entry.phone ?? ""),
    created_at: String(entry.created_at ?? ""),
  }));

  const directInvoices = ((invoicesData ?? []) as Array<Record<string, unknown>>).map((entry) => ({
    id: String(entry.id ?? ""),
    invoice_number: entry.invoice_number ? String(entry.invoice_number) : null,
    status: String(entry.status ?? "draft"),
    total: Number(entry.total ?? 0),
    issue_date: entry.issue_date ? String(entry.issue_date) : null,
    due_date: entry.due_date ? String(entry.due_date) : null,
  }));
  const seenInvoiceIds = new Set(directInvoices.map((inv) => inv.id));
  const batchInvoices = (batchInvoiceLinksData ?? [])
    .map((row) => (Array.isArray(row.invoice) ? row.invoice[0] : row.invoice))
    .filter((inv): inv is NonNullable<typeof inv> => Boolean(inv?.id && !seenInvoiceIds.has(inv.id)))
    .map((inv) => ({
      id: inv.id,
      invoice_number: inv.invoice_number,
      status: inv.status,
      total: Number(inv.total ?? 0),
      issue_date: inv.issue_date,
      due_date: inv.due_date,
    }));
  const invoices = [...directInvoices, ...batchInvoices];

  const inventoryItems = ((inventoryData ?? []) as Array<{
    id: string;
    sku: string | null;
    name: string;
    unit: string;
    quantity: number;
    purchase_price: number;
    sale_price: number;
  }>).map((item) => ({
    id: item.id,
    sku: item.sku,
    name: item.name,
    unit: item.unit,
    quantity: Number(item.quantity ?? 0),
    purchase_price: Number(item.purchase_price ?? 0),
    sale_price: Number(item.sale_price ?? 0),
  }));

  const mechanicNames = ((mechanicsData ?? []) as Array<{ id: string; name: string }>)
    .map((m) => m.name.trim())
    .filter(Boolean);

  const smsTemplates = ((smsTemplatesData ?? []) as Array<{
    id: string;
    name: string;
    trigger: string;
    message: string;
  }>).map((t) => ({
    id: t.id,
    name: t.name,
    trigger: t.trigger,
    message: t.message,
  }));

  return (
    <WorkOrderDetailContent
      order={orderRow}
      customer={customer}
      vehicle={vehicle}
      initialItems={itemsData ?? []}
      timeline={timeline}
      initialNotes={notes}
      currentUserId={user.id}
      tenantUserId={tenantId}
      canAccessFinance={access.canAccessFinance}
      smsLogs={smsLogs}
      invoices={invoices}
      isVatPayer={isVatPayer}
      priceListItems={priceListItems}
      inventoryItems={inventoryItems}
      initialInspections={initialInspections}
      availablePhotos={availablePhotos}
      mechanicNames={mechanicNames}
      smsTemplates={smsTemplates}
      defaultHourlyRate={Number(
        (profileRateData as { default_hourly_rate?: number | null } | null)?.default_hourly_rate ?? 950
      )}
    />
  );
}
