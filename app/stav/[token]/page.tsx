import type { Metadata } from "next";
import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { CustomerPortalView, type PortalOrderData } from "@/components/portal/CustomerPortalView";
import { buildCzechSpaydString, formatInvoiceVariableSymbol, toCzechIban } from "@/lib/czech-iban";
import type { ApprovalStatus } from "@/lib/database.types";
import type { DviInspectionItem, DviSeverity } from "@/lib/dvi-types";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { sanitizeRasterLogoDataUrl } from "@/lib/media-validation";
import { resolveSignedPhotoUrl } from "@/lib/storage-photos";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { normalizeWorkOrderStatus } from "@/lib/work-order-statuses";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Stav zakázky",
  robots: { index: false, follow: false },
};

export default async function PublicWorkOrderPortalPage({
  params,
}: {
  params: { token: string };
}) {
  noStore();
  const token = String(params.token ?? "").trim();
  if (!/^[a-f0-9]{16,64}$/i.test(token)) {
    notFound();
  }

  const admin = createSupabaseAdminClient();

  const { data: orderData } = await admin
    .from("work_orders")
    .select(
      "id, user_id, order_number, title, description, status, approval_status, approval_responded_at, approval_customer_note, approval_approved_item_ids, public_token_expires_at, pickup_scheduled_at, estimated_completion, created_at, customer:customers(first_name, full_name), vehicle:vehicles(license_plate, make, model, year, mileage)"
    )
    .eq("public_token", token)
    .maybeSingle();

  if (!orderData) {
    notFound();
  }

  const order = orderData as unknown as {
    id: string;
    user_id: string;
    order_number: string | null;
    title: string;
    description: string | null;
    status: string;
    approval_status: ApprovalStatus | null;
    approval_responded_at: string | null;
    approval_customer_note: string | null;
    approval_approved_item_ids: unknown;
    public_token_expires_at: string | null;
    pickup_scheduled_at: string | null;
    estimated_completion: string | null;
    created_at: string;
    customer: { first_name?: string | null; full_name?: string | null } | Array<{ first_name?: string | null; full_name?: string | null }> | null;
    vehicle:
      | { license_plate?: string | null; make?: string | null; model?: string | null; year?: number | null; mileage?: number | null }
      | Array<{ license_plate?: string | null; make?: string | null; model?: string | null; year?: number | null; mileage?: number | null }>
      | null;
  };

  if (order.public_token_expires_at && new Date(order.public_token_expires_at).getTime() < Date.now()) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">Platnost odkazu vypršela</h1>
          <p className="mt-2 text-sm text-slate-600">
            Online přehled této servisní zakázky již není aktivní. Pokud potřebujete informace k opravě, kontaktujte prosím přímo svůj autoservis.
          </p>
        </div>
      </main>
    );
  }

  const customer = Array.isArray(order.customer) ? order.customer[0] : order.customer;
  const vehicle = Array.isArray(order.vehicle) ? order.vehicle[0] : order.vehicle;

  const [
    { data: profileData },
    { data: settingsData },
    { data: itemsData },
    { data: inspectionsData },
    { data: photosData },
    { data: invoicesData },
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("business_name, full_name, phone, service_address, service_logo_data_url")
      .eq("id", order.user_id)
      .maybeSingle(),
    admin
      .from("business_settings")
      .select("company_name, address, is_vat_payer, bank_account, logo_data_url")
      .eq("user_id", order.user_id)
      .maybeSingle(),
    admin
      .from("work_order_items")
      .select("id, item_type, name, quantity, unit_price, total_price")
      .eq("work_order_id", order.id)
      .order("name", { ascending: true }),
    (admin as unknown as {
      from: (t: string) => {
        select: (s: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: string) => {
              order: (c: string, o: { ascending: boolean }) => Promise<{ data: unknown[] | null }>;
            };
          };
        };
      };
    })
      .from("work_order_inspections")
      .select("id, work_order_id, category, item_name, severity, note, photo_url, estimated_price, sort_order, created_at")
      .eq("work_order_id", order.id)
      .eq("user_id", order.user_id)
      .order("sort_order", { ascending: true }),
    admin
      .from("work_order_photos")
      .select("id, url, storage_path, caption, description, phase")
      .eq("work_order_id", order.id)
      .order("created_at", { ascending: true }),
    admin
      .from("invoices")
      .select("invoice_number, status, issue_date, due_date, total")
      .eq("work_order_id", order.id)
      .neq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const profile = profileData as {
    business_name?: string | null;
    full_name?: string | null;
    phone?: string | null;
    service_address?: string | null;
    service_logo_data_url?: string | null;
  } | null;

  const settings = settingsData as {
    company_name?: string | null;
    address?: string | null;
    is_vat_payer?: boolean | null;
    bank_account?: string | null;
    logo_data_url?: string | null;
  } | null;

  const bankAccount = settings?.bank_account || null;
  const isVatPayer = Boolean(settings?.is_vat_payer ?? false);

  const latestInvoiceRaw = ((invoicesData ?? []) as Array<{
    invoice_number: string;
    status: string;
    issue_date: string;
    due_date: string;
    total: number;
  }>)[0];

  let portalInvoice: PortalOrderData["invoice"] = null;
  if (latestInvoiceRaw) {
    const variableSymbol = formatInvoiceVariableSymbol(latestInvoiceRaw.invoice_number);
    const iban = toCzechIban(bankAccount);
    const qrCodeDataUrl =
      iban && Number(latestInvoiceRaw.total) > 0 && latestInvoiceRaw.status !== "paid"
        ? await QRCode.toDataURL(
            buildCzechSpaydString({
              iban,
              amount: Number(latestInvoiceRaw.total),
              variableSymbol,
              dueDate: latestInvoiceRaw.due_date,
              recipientName: settings?.company_name || profile?.business_name || "Autoservis",
              message: `Faktura ${latestInvoiceRaw.invoice_number}`,
            }),
            { width: 220, margin: 0, errorCorrectionLevel: "M" }
          )
        : null;

    portalInvoice = {
      invoiceNumber: latestInvoiceRaw.invoice_number,
      status: latestInvoiceRaw.status,
      issueDate: latestInvoiceRaw.issue_date,
      dueDate: latestInvoiceRaw.due_date,
      total: Number(latestInvoiceRaw.total ?? 0),
      variableSymbol,
      qrCodeDataUrl,
    };
  }

  const inspections: DviInspectionItem[] = await Promise.all(
    ((inspectionsData ?? []) as Array<Record<string, unknown>>).map(async (row) => {
      const rawPhotoUrl = row.photo_url ? String(row.photo_url) : null;
      const signedPhotoUrl = rawPhotoUrl
        ? await resolveSignedPhotoUrl(admin, rawPhotoUrl, order.user_id)
        : null;
      return {
        id: String(row.id ?? ""),
        work_order_id: String(row.work_order_id ?? order.id),
        category: String(row.category ?? "Ostatní"),
        item_name: String(row.item_name ?? ""),
        severity: (row.severity === "urgent" || row.severity === "recommended" ? row.severity : "ok") as DviSeverity,
        note: row.note ? String(row.note) : null,
        photo_url: signedPhotoUrl || null,
        estimated_price:
          row.estimated_price !== null && row.estimated_price !== undefined ? Number(row.estimated_price) : null,
        sort_order: Number(row.sort_order ?? 0),
        created_at: String(row.created_at ?? ""),
      };
    })
  );

  const photos = (
    await Promise.all(
      ((photosData ?? []) as unknown as Array<Record<string, unknown>>).map(async (row) => {
        const storagePath = row.storage_path ? String(row.storage_path) : "";
        const directUrl = row.url ? String(row.url) : "";
        const resolvedUrl = await resolveSignedPhotoUrl(admin, storagePath || directUrl, order.user_id);
        return {
          id: String(row.id ?? ""),
          url: resolvedUrl,
          caption: row.caption ? String(row.caption) : row.description ? String(row.description) : null,
          phase: String(row.phase ?? "prijem"),
        };
      })
    )
  ).filter((p) => p.id && p.url);

  const firstName =
    customer?.first_name?.trim() ||
    (customer?.full_name ?? "").trim().split(/\s+/)[0] ||
    "zákazníku";

  const portalData: PortalOrderData = {
    token,
    orderNumber: order.order_number ?? "Zakázka",
    title: order.title,
    description: order.description,
    status: normalizeWorkOrderStatus(order.status),
    approvalStatus: (order.approval_status ?? "not_required") as ApprovalStatus,
    approvalRespondedAt: order.approval_responded_at ?? null,
    approvalCustomerNote: order.approval_customer_note ?? null,
    approvedItemIds: Array.isArray(order.approval_approved_item_ids)
      ? order.approval_approved_item_ids.map((id) => String(id))
      : null,
    pickupScheduledAt: order.pickup_scheduled_at ?? null,
    estimatedCompletion: order.estimated_completion ?? null,
    createdAt: order.created_at,
    isVatPayer,
    service: {
      name: settings?.company_name || profile?.business_name || "MechaniQ Autoservis",
      address: settings?.address || profile?.service_address || null,
      phone: profile?.phone || null,
      logoDataUrl:
        sanitizeRasterLogoDataUrl(settings?.logo_data_url) ||
        sanitizeRasterLogoDataUrl(profile?.service_logo_data_url),
      bankAccount,
    },
    customer: { firstName },
    vehicle: {
      licensePlate: formatLicensePlate(vehicle?.license_plate ?? ""),
      label: [vehicle?.make, vehicle?.model].filter(Boolean).join(" ") || "Vozidlo",
      year: vehicle?.year ?? null,
      mileage: vehicle?.mileage ?? null,
    },
    inspections,
    items: ((itemsData ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id ?? ""),
      item_type: (row.item_type === "part" ? "part" : "labor") as "labor" | "part",
      name: String(row.name ?? ""),
      quantity: Number(row.quantity ?? 1),
      unit_price: Number(row.unit_price ?? 0),
      total_price: Number(row.total_price ?? 0),
    })),
    photos,
    invoice: portalInvoice,
  };

  return <CustomerPortalView data={portalData} />;
}
