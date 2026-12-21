import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { InvoiceDetailContent } from "@/components/invoices/invoice-detail-content";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

function getSingle<T>(value: T | T[] | null) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function FakturaDetailPage({
  params,
}: {
  params: { id: string };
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

  const invoiceId = params.id;

  const [{ data: invoice }, { data: items }, { data: settings }, { data: profile }] = await Promise.all([
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, issue_date, tax_point_date, due_date, status, subtotal, tax_rate, tax_amount, total, notes, payment_method, paid_at, customer_dic, supplier_snapshot, customer_snapshot, customer:customers(full_name, address, ico, dic), work_order_id"
      )
      .eq("id", invoiceId)
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase
      .from("invoice_items")
      .select("id, description, quantity, unit_price, total_price, sort_order")
      .eq("invoice_id", invoiceId)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("business_settings")
      .select("company_name, address, ico, dic, is_vat_payer, bank_account, registry_note, invoice_footer")
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase.from("profiles").select("full_name, phone").eq("id", tenantId).maybeSingle(),
  ]);

  if (!invoice) {
    notFound();
  }

  const invoiceRow = invoice as unknown as {
    id: string;
    invoice_number: string;
    issue_date: string;
    tax_point_date: string | null;
    due_date: string;
    status: "draft" | "sent" | "paid" | "overdue";
    subtotal: number | null;
    tax_rate: number | null;
    tax_amount: number | null;
    total: number | null;
    notes: string | null;
    payment_method: "cash" | "card" | "transfer" | null;
    paid_at: string | null;
    customer_dic: string | null;
    supplier_snapshot?: {
      name?: string | null;
      address?: string | null;
      ico?: string | null;
      dic?: string | null;
      bank_account?: string | null;
      registry_note?: string | null;
      invoice_footer?: string | null;
      phone?: string | null;
      email?: string | null;
    } | null;
    customer_snapshot?: {
      name?: string | null;
      address?: string | null;
      ico?: string | null;
      dic?: string | null;
    } | null;
    work_order_id: string | null;
    customer: unknown;
  };

  const customer = getSingle(invoiceRow.customer) as {
    full_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
  } | null;
  const invoiceItems = ((items ?? []) as Array<{
    id: string;
    description: string;
    quantity: number | null;
    unit_price: number | null;
    total_price: number | null;
  }>).map((item) => ({
    id: item.id,
    description: item.description,
    quantity: Number(item.quantity ?? 0),
    unit_price: Number(item.unit_price ?? 0),
    total_price: Number(item.total_price ?? 0),
  }));
  const settingsRow = settings as
    | {
        company_name?: string | null;
        address?: string | null;
        ico?: string | null;
        dic?: string | null;
        is_vat_payer?: boolean | null;
        bank_account?: string | null;
        invoice_footer?: string | null;
      }
    | null;
  const profileRow = profile as { full_name?: string | null; phone?: string | null } | null;
  let workOrderCustomerNote: string | null = null;

  if (invoiceRow.work_order_id) {
    const { data: workOrder } = await supabase
      .from("work_orders")
      .select("customer_notes")
      .eq("id", invoiceRow.work_order_id)
      .eq("user_id", tenantId)
      .maybeSingle();
    workOrderCustomerNote = (workOrder as { customer_notes?: string | null } | null)?.customer_notes ?? null;
  }
  const supSnap = invoiceRow.supplier_snapshot ?? null;
  const custSnap = invoiceRow.customer_snapshot ?? null;
  const invoiceDetail = {
    id: invoiceRow.id,
    invoice_number: invoiceRow.invoice_number,
    issue_date: invoiceRow.issue_date,
    tax_point_date: invoiceRow.tax_point_date ?? invoiceRow.issue_date,
    due_date: invoiceRow.due_date,
    status: invoiceRow.status,
    subtotal: Number(invoiceRow.subtotal ?? 0),
    tax_rate: Number(invoiceRow.tax_rate ?? 0),
    tax_amount: Number(invoiceRow.tax_amount ?? 0),
    total: Number(invoiceRow.total ?? 0),
    notes: invoiceRow.notes,
    payment_method: invoiceRow.payment_method,
    paid_at: invoiceRow.paid_at,
    customer_name: custSnap?.name ?? customer?.full_name ?? "Neznámý zákazník",
    customer_address: custSnap?.address ?? customer?.address ?? null,
    customer_ico: custSnap?.ico ?? customer?.ico ?? null,
    customer_dic: custSnap?.dic ?? invoiceRow.customer_dic ?? customer?.dic ?? null,
    issuer_name: supSnap?.name ?? settingsRow?.company_name ?? profileRow?.full_name ?? "Autoservis",
    issuer_address: supSnap?.address ?? settingsRow?.address ?? null,
    issuer_ico: supSnap?.ico ?? settingsRow?.ico ?? null,
    issuer_dic: supSnap?.dic ?? settingsRow?.dic ?? null,
    issuer_phone: supSnap?.phone ?? profileRow?.phone ?? null,
    issuer_email: supSnap?.email ?? user.email ?? null,
    issuer_bank_account: supSnap?.bank_account ?? settingsRow?.bank_account ?? null,
    issuer_footer: supSnap?.invoice_footer ?? settingsRow?.invoice_footer ?? null,
    // Freeze historical VAT status from the saved invoice's tax_rate
    issuer_is_vat_payer: Number(invoiceRow.tax_rate ?? 0) > 0,
  };

  const combinedNote = invoiceRow.notes?.trim() || workOrderCustomerNote;
  return <InvoiceDetailContent invoice={invoiceDetail} items={invoiceItems} customerNote={combinedNote} />;
}
