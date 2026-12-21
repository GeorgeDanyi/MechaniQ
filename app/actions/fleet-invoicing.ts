"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database, InvoicePaymentMethod } from "@/lib/database.types";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

type CreateFleetBatchInvoiceInput = {
  customerId: string;
  workOrderIds: string[];
  issueDate: string;
  taxPointDate: string;
  dueDate: string;
  paymentMethod: InvoicePaymentMethod;
  notes?: string;
};

type CreateFleetBatchInvoiceResult = {
  success: boolean;
  error?: string;
  invoiceId?: string;
};

export async function createFleetBatchInvoice(
  input: CreateFleetBatchInvoiceInput
): Promise<CreateFleetBatchInvoiceResult> {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Uživatel není přihlášen." };
  }

  const writeCheck = await assertWorkshopWriteAccess(supabase, user.id, "canAccessFinance");
  if (!writeCheck.allowed) {
    return { success: false, error: writeCheck.error };
  }
  const tenantUserId = writeCheck.access.tenantUserId;

  const uniqueOrderIds = Array.from(new Set(input.workOrderIds.map((id) => id.trim()).filter(Boolean)));
  if (!input.customerId || uniqueOrderIds.length === 0) {
    return { success: false, error: "Vyberte firemního zákazníka a alespoň jednu zakázku." };
  }

  if (!input.issueDate || !input.dueDate) {
    return { success: false, error: "Vyplňte datum vystavení a datum splatnosti." };
  }

  const [
    { data: customer },
    { data: billing, error: billingError },
    { data: profileRow },
    { data: orders },
    { data: existingDirect },
    { data: existingBatch },
  ] =
    await Promise.all([
      supabase
        .from("customers")
        .select("id, full_name, address, ico, dic, email, phone")
        .eq("id", input.customerId)
        .eq("user_id", tenantUserId)
        .maybeSingle(),
      supabase
        .from("business_settings")
        .select("company_name, address, ico, dic, is_vat_payer, default_vat_rate, bank_account, registry_note, invoice_footer")
        .eq("user_id", tenantUserId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("business_name, full_name, phone")
        .eq("id", tenantUserId)
        .maybeSingle(),
      supabase
        .from("work_orders")
        .select(
          "id, order_number, title, total_price, customer_id, vehicle:vehicles(license_plate, make, model)"
        )
        .eq("user_id", tenantUserId)
        .eq("customer_id", input.customerId)
        .in("id", uniqueOrderIds),
      supabase
        .from("invoices")
        .select("work_order_id")
        .eq("user_id", tenantUserId)
        .in("work_order_id", uniqueOrderIds),
      (supabase as unknown as {
        from: (table: string) => {
          select: (q: string) => {
            eq: (c: string, v: string) => {
              in: (c: string, v: string[]) => Promise<{ data: Array<{ work_order_id: string }> | null }>;
            };
          };
        };
      })
        .from("invoice_work_orders")
        .select("work_order_id")
        .eq("user_id", tenantUserId)
        .in("work_order_id", uniqueOrderIds),
    ]);

  if (billingError) {
    return { success: false, error: "Nepodařilo se načíst fakturační nastavení DPH." };
  }

  if (!customer) {
    return { success: false, error: "Zákazník nebyl nalezen." };
  }

  const typedOrders = (orders ?? []) as unknown as Array<{
    id: string;
    order_number: string | null;
    title: string | null;
    total_price: number | null;
    vehicle:
      | { license_plate?: string | null; make?: string | null; model?: string | null }
      | Array<{ license_plate?: string | null; make?: string | null; model?: string | null }>
      | null;
  }>;

  if (typedOrders.length !== uniqueOrderIds.length) {
    return { success: false, error: "Některé vybrané zakázky nepatří vybranému zákazníkovi." };
  }

  const alreadyBilledIds = new Set<string>();
  for (const row of (existingDirect ?? []) as Array<{ work_order_id: string | null }>) {
    if (row.work_order_id) alreadyBilledIds.add(row.work_order_id);
  }
  for (const row of existingBatch ?? []) {
    if (row.work_order_id) alreadyBilledIds.add(row.work_order_id);
  }
  if (alreadyBilledIds.size > 0) {
    return {
      success: false,
      error: "Jedna nebo více vybraných zakázek již byla vyfakturována. Obnovte stránku a zkontrolujte výběr.",
    };
  }

  const { data: orderItemsRaw } = await supabase
    .from("work_order_items")
    .select("work_order_id, name, quantity, unit_price, total_price")
    .in("work_order_id", uniqueOrderIds);

  const itemsByOrderId = new Map<
    string,
    Array<{ name: string; quantity: number; unit_price: number; total_price: number }>
  >();
  for (const row of (orderItemsRaw ?? []) as Array<{
    work_order_id: string;
    name: string;
    quantity: number;
    unit_price: number | null;
    total_price: number | null;
  }>) {
    const list = itemsByOrderId.get(row.work_order_id) ?? [];
    list.push({
      name: row.name,
      quantity: Number(row.quantity ?? 1),
      unit_price: Number(row.unit_price ?? 0),
      total_price: Number(row.total_price ?? 0),
    });
    itemsByOrderId.set(row.work_order_id, list);
  }

  const invoiceItemRows: Array<{
    description: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    sort_order: number;
  }> = [];

  let sortOrder = 0;
  for (const order of typedOrders) {
    const veh = Array.isArray(order.vehicle) ? order.vehicle[0] : order.vehicle;
    const plate = veh?.license_plate ? formatLicensePlate(veh.license_plate) : "Vozidlo";
    const orderTag = order.order_number ? `${plate} · ${order.order_number}` : plate;
    const orderItems = itemsByOrderId.get(order.id) ?? [];

    if (orderItems.length > 0) {
      for (const item of orderItems) {
        sortOrder += 1;
        invoiceItemRows.push({
          description: `[${orderTag}] ${item.name}`,
          quantity: item.quantity,
          unit_price: item.unit_price,
          total_price: item.total_price,
          sort_order: sortOrder,
        });
      }
    } else if (Number(order.total_price ?? 0) > 0) {
      sortOrder += 1;
      const amount = Number(order.total_price ?? 0);
      invoiceItemRows.push({
        description: `[${orderTag}] ${order.title || "Servisní práce"}`,
        quantity: 1,
        unit_price: amount,
        total_price: amount,
        sort_order: sortOrder,
      });
    }
  }

  if (invoiceItemRows.length === 0) {
    return {
      success: false,
      error: "Vybrané zakázky neobsahují žádné fakturovatelné položky s cenou.",
    };
  }

  const billingRow = billing as {
    company_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
    is_vat_payer?: boolean | null;
    default_vat_rate?: number | null;
    bank_account?: string | null;
    registry_note?: string | null;
    invoice_footer?: string | null;
  } | null;
  const profileData = profileRow as {
    business_name?: string | null;
    full_name?: string | null;
    phone?: string | null;
  } | null;
  const isVatPayer = Boolean(billingRow?.is_vat_payer);
  const issuerName = billingRow?.company_name?.trim() || profileData?.business_name?.trim() || profileData?.full_name?.trim() || "";
  const issuerAddress = billingRow?.address?.trim() || "";
  const issuerIco = billingRow?.ico?.trim() || "";
  const issuerDic = billingRow?.dic?.trim() || "";

  if (!issuerName || !issuerAddress) {
    return {
      success: false,
      error: "Před vystavením faktury doplňte v Nastavení -> Fakturace název firmy a sídlo dodavatele.",
    };
  }
  if (isVatPayer && (!issuerIco || !issuerDic)) {
    return {
      success: false,
      error: "Plátce DPH musí mít v Nastavení -> Fakturace vyplněné IČO i DIČ (§ 29 zákona o DPH).",
    };
  }
  if (input.paymentMethod === "transfer" && !billingRow?.bank_account?.trim()) {
    return {
      success: false,
      error: "Pro platbu převodem doplňte bankovní účet v Nastavení -> Fakturace.",
    };
  }

  const taxRate = isVatPayer ? Number(billingRow?.default_vat_rate ?? 21) : 0;

  const subtotal = Math.round(
    invoiceItemRows.reduce((sum, item) => sum + Number(item.total_price || 0), 0) * 100
  ) / 100;
  const taxAmount = isVatPayer ? Math.round(subtotal * (taxRate / 100) * 100) / 100 : 0;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;

  const customerRow = customer as {
    id: string;
    full_name: string;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
    email?: string | null;
    phone?: string | null;
  };
  const autoNote = `Hromadná faktura za ${typedOrders.length} servisních zakázek (${typedOrders
    .map((o) => o.order_number)
    .filter(Boolean)
    .join(", ")}).`;

  const supplierSnapshot = {
    name: issuerName,
    address: issuerAddress || null,
    ico: issuerIco || null,
    dic: isVatPayer ? issuerDic || null : null,
    is_vat_payer: isVatPayer,
    bank_account: billingRow?.bank_account?.trim() || null,
    registry_note: billingRow?.registry_note?.trim() || null,
    invoice_footer: billingRow?.invoice_footer?.trim() || null,
    phone: profileData?.phone?.trim() || null,
    email: user.email ?? null,
  };

  const customerSnapshot = {
    name: customerRow.full_name?.trim() || "Neznámý zákazník",
    address: customerRow.address?.trim() || null,
    ico: customerRow.ico?.trim() || null,
    dic: customerRow.dic?.trim() || null,
    email: customerRow.email?.trim() || null,
    phone: customerRow.phone?.trim() || null,
  };

  const { data: createdInvoice, error: invoiceError } = await supabase
    .from("invoices")
    .insert({
      user_id: tenantUserId,
      customer_id: customerRow.id,
      work_order_id: null,
      issue_date: input.issueDate,
      tax_point_date: isVatPayer ? input.taxPointDate || input.issueDate : null,
      due_date: input.dueDate,
      status: "sent",
      subtotal,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total,
      payment_method: input.paymentMethod,
      customer_dic: customerRow.dic ?? null,
      supplier_snapshot: supplierSnapshot,
      customer_snapshot: customerSnapshot,
      notes: input.notes?.trim() ? `${input.notes.trim()}\n${autoNote}` : autoNote,
    } as never)
    .select("id")
    .single();

  if (invoiceError || !createdInvoice) {
    return { success: false, error: invoiceError?.message ?? "Souhrnnou fakturu se nepodařilo vytvořit." };
  }

  const invoiceId = (createdInvoice as { id: string }).id;

  const { error: itemsError } = await supabase.from("invoice_items").insert(
    invoiceItemRows.map((item) => ({
      invoice_id: invoiceId,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total_price: item.total_price,
      sort_order: item.sort_order,
    })) as never
  );

  if (itemsError) {
    await supabase.from("invoices").delete().eq("id", invoiceId).eq("user_id", tenantUserId);
    return { success: false, error: itemsError.message };
  }

  // Link all work orders in invoice_work_orders & clear invoice_pending (roll back on conflict)
  const { error: linkError } = await (supabase as unknown as {
    from: (table: string) => {
      insert: (rows: Array<Record<string, unknown>>) => Promise<{ error: { code?: string; message?: string } | null }>;
    };
  })
    .from("invoice_work_orders")
    .insert(
      uniqueOrderIds.map((workOrderId) => ({
        invoice_id: invoiceId,
        work_order_id: workOrderId,
        user_id: tenantUserId,
      }))
    );

  if (linkError) {
    await supabase.from("invoices").delete().eq("id", invoiceId).eq("user_id", tenantUserId);
    const isDuplicate = linkError.code === "23505";
    return {
      success: false,
      error: isDuplicate
        ? "Některá z vybraných zakázek byla mezitím již vyfakturována."
        : "Nepodařilo se provázat zakázky s hromadnou fakturou.",
    };
  }

  await supabase
    .from("work_orders")
    .update({ invoice_pending: false } as never)
    .in("id", uniqueOrderIds)
    .eq("user_id", tenantUserId);

  revalidatePath("/dashboard/faktury");
  revalidatePath("/dashboard/zakazky");
  revalidatePath("/dashboard");
  return { success: true, invoiceId };
}
