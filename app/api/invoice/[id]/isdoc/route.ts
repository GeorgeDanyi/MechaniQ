import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { generateIsdocXml } from "@/lib/isdoc-generator";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canAccessFinance) {
    return NextResponse.json({ error: "Nemáte oprávnění pro export faktur." }, { status: 403 });
  }
  const tenantUserId = access.tenantUserId;

  const invoiceId = params.id;
  const [{ data: invoice }, { data: items }, { data: settings }, { data: profile }] = await Promise.all([
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, issue_date, tax_point_date, due_date, payment_method, subtotal, tax_rate, tax_amount, total, notes, customer_dic, supplier_snapshot, customer_snapshot, customer:customers(full_name, address, ico, dic, email, phone)"
      )
      .eq("id", invoiceId)
      .eq("user_id", tenantUserId)
      .maybeSingle(),
    supabase
      .from("invoice_items")
      .select("description, quantity, unit_price, total_price, sort_order")
      .eq("invoice_id", invoiceId)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("business_settings")
      .select("company_name, address, ico, dic, is_vat_payer, bank_account, registry_note")
      .eq("user_id", tenantUserId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("full_name, business_name, phone")
      .eq("id", tenantUserId)
      .maybeSingle(),
  ]);

  if (!invoice) {
    return NextResponse.json({ error: "Faktura nebyla nalezena." }, { status: 404 });
  }

  const row = invoice as unknown as {
    id: string;
    invoice_number: string;
    issue_date: string;
    tax_point_date: string | null;
    due_date: string;
    payment_method: string | null;
    subtotal: number | null;
    tax_rate: number | null;
    tax_amount: number | null;
    total: number | null;
    notes: string | null;
    customer_dic: string | null;
    supplier_snapshot?: {
      name?: string | null;
      address?: string | null;
      ico?: string | null;
      dic?: string | null;
      bank_account?: string | null;
      registry_note?: string | null;
      phone?: string | null;
      email?: string | null;
    } | null;
    customer_snapshot?: {
      name?: string | null;
      address?: string | null;
      ico?: string | null;
      dic?: string | null;
      email?: string | null;
      phone?: string | null;
    } | null;
    customer: unknown;
  };

  const customer = getSingle(row.customer) as {
    full_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;

  const settingsRow = settings as {
    company_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
    is_vat_payer?: boolean | null;
    bank_account?: string | null;
    registry_note?: string | null;
  } | null;

  const profileRow = profile as { full_name?: string | null; business_name?: string | null; phone?: string | null } | null;

  // Freeze VAT status and party identities from historical invoice snapshot when present
  const taxRate = Number(row.tax_rate ?? 0);
  const isVatPayer = taxRate > 0;
  const supSnap = row.supplier_snapshot ?? null;
  const custSnap = row.customer_snapshot ?? null;

  const xml = generateIsdocXml({
    id: row.id,
    invoiceNumber: row.invoice_number,
    issueDate: row.issue_date,
    taxPointDate: row.tax_point_date ?? row.issue_date,
    dueDate: row.due_date,
    paymentMethod: row.payment_method ?? "transfer",
    subtotal: Number(row.subtotal ?? 0),
    taxRate,
    taxAmount: isVatPayer ? Number(row.tax_amount ?? 0) : 0,
    total: isVatPayer ? Number(row.total ?? 0) : Number(row.subtotal ?? 0),
    isVatPayer,
    notes: row.notes,
    supplier: {
      name:
        supSnap?.name ??
        settingsRow?.company_name ??
        profileRow?.business_name ??
        profileRow?.full_name ??
        "Autoservis",
      address: supSnap?.address ?? settingsRow?.address ?? null,
      ico: supSnap?.ico ?? settingsRow?.ico ?? null,
      dic: isVatPayer ? (supSnap?.dic ?? settingsRow?.dic ?? null) : null,
      registryNote: supSnap?.registry_note ?? settingsRow?.registry_note ?? null,
      bankAccount: supSnap?.bank_account ?? settingsRow?.bank_account ?? null,
      email: supSnap?.email ?? user.email ?? null,
      phone: supSnap?.phone ?? profileRow?.phone ?? null,
    },
    customer: {
      name: custSnap?.name ?? customer?.full_name ?? "Zákazník",
      address: custSnap?.address ?? customer?.address ?? null,
      ico: custSnap?.ico ?? customer?.ico ?? null,
      dic: custSnap?.dic ?? row.customer_dic ?? customer?.dic ?? null,
      email: custSnap?.email ?? customer?.email ?? null,
      phone: custSnap?.phone ?? customer?.phone ?? null,
    },
    items: ((items ?? []) as Array<{
      description: string;
      quantity: number | null;
      unit_price: number | null;
      total_price: number | null;
    }>).map((item) => ({
      description: item.description,
      quantity: Number(item.quantity ?? 1),
      unitPrice: Number(item.unit_price ?? 0),
      totalPrice: Number(item.total_price ?? 0),
    })),
  });

  const safeFilename = row.invoice_number.replace(/[^a-zA-Z0-9_-]/g, "_") || row.id;
  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="faktura-${safeFilename}.isdoc"`,
      "Cache-Control": "no-store",
    },
  });
}
