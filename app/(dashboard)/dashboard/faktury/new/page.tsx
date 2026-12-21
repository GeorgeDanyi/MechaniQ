import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { InvoiceCreateContent } from "@/components/invoices/invoice-create-content";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

function getSingle<T>(value: T | T[] | null) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(base: Date, days: number) {
  const result = new Date(base);
  result.setDate(result.getDate() + days);
  return result;
}

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams?: { work_order_id?: string | string[] };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canAccessFinance) {
    redirect("/dashboard/zakazky");
  }
  const tenantId = access.tenantUserId;

  const workOrderIdRaw = searchParams?.work_order_id;
  const workOrderId = Array.isArray(workOrderIdRaw) ? workOrderIdRaw[0] : workOrderIdRaw;

  if (!workOrderId) {
    const [{ data: customersData }, { data: settings }, { data: profile }, { data: priceListData }] = await Promise.all([
      supabase
        .from("customers")
        .select("id, full_name, address, email, ico, dic, phone")
        .eq("user_id", tenantId)
        .order("full_name", { ascending: true }),
      supabase
        .from("business_settings")
        .select("company_name, address, ico, dic, is_vat_payer, default_due_days, bank_account, invoice_footer, logo_data_url")
        .eq("user_id", tenantId)
        .maybeSingle(),
      supabase.from("profiles").select("full_name, phone").eq("id", tenantId).maybeSingle(),
      supabase
        .from("price_list_items")
        .select("id, name, item_type, default_price")
        .eq("user_id", tenantId)
        .order("name", { ascending: true }),
    ]);

    const settingsRow = settings as
      | {
          company_name?: string | null;
          address?: string | null;
          ico?: string | null;
          dic?: string | null;
          is_vat_payer?: boolean | null;
          default_due_days?: number | null;
          bank_account?: string | null;
          invoice_footer?: string | null;
          logo_data_url?: string | null;
        }
      | null;
    const profileRow = profile as { full_name?: string | null; phone?: string | null } | null;

    const dueDaysRaw = Number(settingsRow?.default_due_days ?? 14);
    const dueDays = Number.isFinite(dueDaysRaw) && dueDaysRaw > 0 ? dueDaysRaw : 14;
    const today = new Date();
    const issueDate = toDateInputValue(today);
    const dueDate = toDateInputValue(addDays(today, dueDays));

    const availableCustomers = ((customersData ?? []) as Array<{
      id: string;
      full_name: string | null;
      address: string | null;
      email: string | null;
      ico: string | null;
      dic: string | null;
      phone: string | null;
    }>).map((c) => ({
      id: c.id,
      full_name: c.full_name ?? "Neznámý zákazník",
      address: c.address ?? null,
      email: c.email ?? null,
      ico: c.ico ?? null,
      dic: c.dic ?? null,
      phone: c.phone ?? null,
    }));

    return (
      <InvoiceCreateContent
        workOrderId={null}
        orderNumber={null}
        workOrderTitle="Samostatná faktura"
        workOrderStatus=""
        customerId={null}
        customerName=""
        customerAddress={null}
        customerIco={null}
        customerDic={null}
        customerEmail={null}
        customerPhone={null}
        availableCustomers={availableCustomers}
        vehicleLabel={null}
        vehicleId={null}
        vehiclePlate={null}
        vehicleMake={null}
        vehicleModel={null}
        workOrderDescription={null}
        items={[{ description: "", quantity: 1, unitPrice: 0 }]}
        defaultIssueDate={issueDate}
        defaultDueDate={dueDate}
        priceListItems={((priceListData ?? []) as Array<{
          id: string;
          name: string;
          item_type: string;
          default_price: number | null;
        }>).map((item) => ({
          id: item.id,
          name: item.name,
          item_type: (item.item_type === "part" ? "part" : "labor") as "labor" | "part",
          default_price: Number(item.default_price ?? 0),
        }))}
        businessSettings={{
          companyName: settingsRow?.company_name ?? profileRow?.full_name ?? "MechaniQ autoservis",
          address: settingsRow?.address ?? null,
          ico: settingsRow?.ico ?? null,
          dic: settingsRow?.dic ?? null,
          isVatPayer: settingsRow?.is_vat_payer ?? false,
          bankAccount: settingsRow?.bank_account ?? null,
          invoiceFooter: settingsRow?.invoice_footer ?? null,
          logoDataUrl: settingsRow?.logo_data_url ?? null,
          ownerFullName: profileRow?.full_name ?? null,
          ownerPhone: profileRow?.phone ?? null,
        }}
      />
    );
  }

  const { data: workOrderData } = await supabase
    .from("work_orders")
    .select(
      "id, order_number, title, status, description, notes, customer:customers(id, full_name, address, email, ico, dic, phone), vehicle:vehicles(id, license_plate, make, model)"
    )
    .eq("id", workOrderId)
    .eq("user_id", tenantId)
    .maybeSingle();
  const workOrder = workOrderData as unknown as
    | {
        id: string;
        order_number: string | null;
        title: string;
        status: string;
        description: string | null;
        notes: string | null;
        customer:
          | {
              id: string;
              full_name: string | null;
              address: string | null;
              email: string | null;
              ico: string | null;
              dic: string | null;
              phone: string | null;
            }
          | Array<{
              id: string;
              full_name: string | null;
              address: string | null;
              email: string | null;
              ico: string | null;
              dic: string | null;
              phone: string | null;
            }>
          | null;
        vehicle:
          | { id: string; license_plate: string | null; make: string | null; model: string | null }
          | Array<{ id: string; license_plate: string | null; make: string | null; model: string | null }>
          | null;
      }
    | null;

  if (!workOrder) {
    notFound();
  }

  const [{ data: existingInvoiceData }, { data: existingBatchLink }] = await Promise.all([
    supabase
      .from("invoices")
      .select("id")
      .eq("work_order_id", workOrderId)
      .eq("user_id", tenantId)
      .maybeSingle(),
    (supabase as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: string) => {
              maybeSingle: () => Promise<{ data: { invoice_id: string } | null }>;
            };
          };
        };
      };
    })
      .from("invoice_work_orders")
      .select("invoice_id")
      .eq("work_order_id", workOrderId)
      .eq("user_id", tenantId)
      .maybeSingle(),
  ]);
  const existingInvoice = existingInvoiceData as { id: string } | null;
  const linkedInvoiceId = existingInvoice?.id || existingBatchLink?.invoice_id || null;

  if (linkedInvoiceId) {
    redirect(`/dashboard/faktury/${linkedInvoiceId}`);
  }

  const [{ data: workOrderItems }, { data: settings }, { data: profile }, { data: priceListData }] = await Promise.all([
    supabase
      .from("work_order_items")
      .select("item_type, name, quantity, unit_price, total_price")
      .eq("work_order_id", workOrderId)
      .order("name", { ascending: true }),
    supabase
      .from("business_settings")
      .select("company_name, address, ico, dic, is_vat_payer, default_due_days, bank_account, invoice_footer, logo_data_url")
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase.from("profiles").select("full_name, phone").eq("id", tenantId).maybeSingle(),
    supabase
      .from("price_list_items")
      .select("id, name, item_type, default_price")
      .eq("user_id", tenantId)
      .order("name", { ascending: true }),
  ]);

  const customer = getSingle(workOrder.customer) as
    | {
        id?: string | null;
        full_name?: string | null;
        address?: string | null;
        email?: string | null;
        ico?: string | null;
        dic?: string | null;
        phone?: string | null;
      }
    | null;
  const vehicle = getSingle(workOrder.vehicle) as
    | { id?: string | null; license_plate?: string | null; make?: string | null; model?: string | null }
    | null;
  const settingsRow = settings as
    | {
        company_name?: string | null;
        address?: string | null;
        ico?: string | null;
        dic?: string | null;
        is_vat_payer?: boolean | null;
        default_due_days?: number | null;
        bank_account?: string | null;
        invoice_footer?: string | null;
        logo_data_url?: string | null;
      }
    | null;
  const profileRow = profile as { full_name?: string | null; phone?: string | null } | null;

  const licensePlate = vehicle?.license_plate?.trim() ?? "";
  const makeModel = `${vehicle?.make ?? ""} ${vehicle?.model ?? ""}`.trim();
  const vehicleLabel = [licensePlate, makeModel].filter(Boolean).join(" · ") || null;
  const workOrderDescription = workOrder.description?.trim() || workOrder.notes?.trim() || null;

  const dueDaysRaw = Number(settingsRow?.default_due_days ?? 14);
  const dueDays = Number.isFinite(dueDaysRaw) && dueDaysRaw > 0 ? dueDaysRaw : 14;
  const today = new Date();
  const issueDate = toDateInputValue(today);
  const dueDate = toDateInputValue(addDays(today, dueDays));

  return (
    <InvoiceCreateContent
      workOrderId={workOrder.id}
      orderNumber={workOrder.order_number ?? null}
      workOrderTitle={workOrder.title}
      workOrderStatus={workOrder.status}
      customerId={customer?.id ?? null}
      customerName={customer?.full_name ?? "Neznámý zákazník"}
      customerAddress={customer?.address ?? null}
      customerIco={customer?.ico ?? null}
      customerDic={customer?.dic ?? null}
      customerEmail={customer?.email ?? null}
      customerPhone={customer?.phone ?? null}
      vehicleLabel={vehicleLabel}
      vehicleId={vehicle?.id ?? null}
      vehiclePlate={licensePlate || null}
      vehicleMake={vehicle?.make?.trim() || null}
      vehicleModel={vehicle?.model?.trim() || null}
      workOrderDescription={workOrderDescription}
      items={((workOrderItems ?? []) as Array<{ name: string; quantity: number | null; unit_price: number | null }>).map((item) => ({
        description: item.name,
        quantity: Number(item.quantity ?? 0),
        unitPrice: Number(item.unit_price ?? 0),
      }))}
      defaultIssueDate={issueDate}
      defaultDueDate={dueDate}
      priceListItems={((priceListData ?? []) as Array<{
        id: string;
        name: string;
        item_type: string;
        default_price: number | null;
      }>).map((item) => ({
        id: item.id,
        name: item.name,
        item_type: (item.item_type === "part" ? "part" : "labor") as "labor" | "part",
        default_price: Number(item.default_price ?? 0),
      }))}
      businessSettings={{
        companyName: settingsRow?.company_name ?? profileRow?.full_name ?? "MechaniQ autoservis",
        address: settingsRow?.address ?? null,
        ico: settingsRow?.ico ?? null,
        dic: settingsRow?.dic ?? null,
        isVatPayer: settingsRow?.is_vat_payer ?? false,
        bankAccount: settingsRow?.bank_account ?? null,
        invoiceFooter: settingsRow?.invoice_footer ?? null,
        logoDataUrl: settingsRow?.logo_data_url ?? null,
        ownerFullName: profileRow?.full_name ?? null,
        ownerPhone: profileRow?.phone ?? null,
      }}
    />
  );
}
