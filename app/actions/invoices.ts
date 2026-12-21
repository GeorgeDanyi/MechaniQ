"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { Resend } from "resend";
import { toCzechIban } from "@/lib/czech-iban";
import type { Database, InvoicePaymentMethod, InvoiceStatus, TableRow } from "@/lib/database.types";
import { escapeHtml, sanitizeEmailDisplayName } from "@/lib/html-escape";
import { generateInvoicePdf } from "@/lib/invoice-pdf-generator";
import { assertWorkshopWriteAccess, type WorkshopPermission } from "@/lib/workshop-access";

type Invoice = TableRow<"invoices">;
type BusinessSettings = TableRow<"business_settings">;

type CreateInvoiceItemInput = {
  description: string;
  quantity: number;
  unitPrice: number;
};

type CreateInvoiceOptions = {
  taxPointDate?: string;
  paymentMethod?: InvoicePaymentMethod;
  customerDic?: string | null;
  initialStatus?: "draft" | "sent";
};

export type InvoiceActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

const MAX_LOGO_DATA_URL_LENGTH = 750_000;

function roundTo2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeOptional(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function isValidLogoDataUrl(value: string | null): boolean {
  if (!value) return true;
  if (value.length > MAX_LOGO_DATA_URL_LENGTH) return false;
  return /^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/i.test(value);
}

async function getAuthenticatedContext(requiredPermission: WorkshopPermission = "canAccessFinance") {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, userId: null as string | null, userEmail: null as string | null, error: "Uživatel není přihlášen." };
  }

  const check = await assertWorkshopWriteAccess(supabase, user.id, requiredPermission);
  if (!check.allowed) {
    return { supabase, userId: null as string | null, userEmail: null as string | null, error: check.error };
  }

  return { supabase, userId: check.access.tenantUserId, userEmail: user.email ?? null, error: null as string | null };
}

function revalidateInvoicePaths(invoiceId?: string) {
  revalidatePath("/dashboard/faktury");
  if (invoiceId) revalidatePath(`/dashboard/faktury/${invoiceId}`);
}

export async function updateInvoiceStatus(
  id: string,
  status: InvoiceStatus
): Promise<InvoiceActionResult<Invoice>> {
  if (!id) return { success: false, error: "Chybí identifikátor faktury." };

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: current, error: fetchError } = await supabase
    .from("invoices")
    .select("status")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError) return { success: false, error: fetchError.message };
  if (!current) return { success: false, error: "Faktura nebyla nalezena." };

  const currentStatus = (current as { status: InvoiceStatus }).status;
  // Accounting immutability: once issued or paid, an invoice cannot be reverted to draft (and deleted)
  if (status === "draft" && currentStatus !== "draft") {
    return {
      success: false,
      error: "Vystavenou nebo zaplacenou fakturu nelze vrátit do stavu Rozpracovaná (účetní neměnnost dokladu).",
    };
  }
  if (currentStatus === "paid" && status !== "paid") {
    return {
      success: false,
      error: "Zaplacenou fakturu nelze přepnout zpět do nezaplaceného stavu.",
    };
  }

  const { data, error } = await supabase
    .from("invoices")
    .update({
      status,
      paid_at: status === "paid" ? new Date().toISOString() : null,
    } as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nepodařilo se změnit stav faktury." };
  }

  revalidateInvoicePaths(id);
  return { success: true, data };
}

export async function createInvoice(
  workOrderId: string | null,
  issueDate: string,
  dueDate: string,
  notes: string | undefined,
  items: CreateInvoiceItemInput[],
  standaloneCustomerId?: string | null,
  options?: CreateInvoiceOptions
): Promise<InvoiceActionResult<{ id: string; invoice_number: string }>> {
  const normalizedWorkOrderId = workOrderId?.trim() || null;
  const normalizedCustomerId = standaloneCustomerId?.trim() || null;
  if (!normalizedWorkOrderId && !normalizedCustomerId) {
    return { success: false, error: "Vyberte zákazníka nebo zakázku pro vystavení faktury." };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { success: false, error: "Faktura musí obsahovat alespoň jednu položku." };
  }

  const issueDateValue = new Date(issueDate);
  const dueDateValue = new Date(dueDate);
  if (Number.isNaN(issueDateValue.getTime())) return { success: false, error: "Datum vystavení není platné." };
  if (Number.isNaN(dueDateValue.getTime())) return { success: false, error: "Datum splatnosti není platné." };
  if (dueDateValue < issueDateValue) {
    return { success: false, error: "Datum splatnosti nesmí být před datem vystavení." };
  }

  const taxPointDate = (options?.taxPointDate ?? issueDate).trim();
  if (Number.isNaN(new Date(taxPointDate).getTime())) {
    return { success: false, error: "Datum uskutečnění zdanitelného plnění (DUZP) není platné." };
  }

  const paymentMethod: InvoicePaymentMethod =
    options?.paymentMethod === "cash" || options?.paymentMethod === "card"
      ? options.paymentMethod
      : "transfer";

  const initialStatus: "draft" | "sent" = options?.initialStatus === "draft" ? "draft" : "sent";

  const normalizedItems: { description: string; quantity: number; unitPrice: number; totalPrice: number }[] = [];
  for (const item of items) {
    const description = item.description.trim();
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);

    if (!description) return { success: false, error: "Každá položka musí mít popis." };
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { success: false, error: "Množství položky musí být kladné číslo." };
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return { success: false, error: "Jednotková cena položky musí být nezáporné číslo." };
    }

    normalizedItems.push({
      description,
      quantity,
      unitPrice,
      totalPrice: roundTo2(quantity * unitPrice),
    });
  }

  const { supabase, userId, userEmail, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  let resolvedCustomerId = normalizedCustomerId;
  if (normalizedWorkOrderId) {
    const [{ data: workOrderData, error: workOrderError }, { data: existingDirect }, { data: existingBatch }] =
      await Promise.all([
        supabase
          .from("work_orders")
          .select("customer_id")
          .eq("id", normalizedWorkOrderId)
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("invoices")
          .select("id")
          .eq("work_order_id", normalizedWorkOrderId)
          .eq("user_id", userId)
          .limit(1),
        (supabase as unknown as {
          from: (table: string) => {
            select: (q: string) => {
              eq: (c: string, v: string) => {
                eq: (c: string, v: string) => {
                  limit: (n: number) => Promise<{ data: Array<{ invoice_id: string }> | null }>;
                };
              };
            };
          };
        })
          .from("invoice_work_orders")
          .select("invoice_id")
          .eq("work_order_id", normalizedWorkOrderId)
          .eq("user_id", userId)
          .limit(1),
      ]);
    if (workOrderError) return { success: false, error: workOrderError.message };
    const workOrder = workOrderData as { customer_id: string } | null;
    if (!workOrder) return { success: false, error: "Zakázka nebyla nalezena." };
    if ((existingDirect && existingDirect.length > 0) || (existingBatch && existingBatch.length > 0)) {
      return {
        success: false,
        error: "Pro tuto zakázku již byla vystavena faktura (samostatná nebo hromadná B2B).",
      };
    }
    resolvedCustomerId = workOrder.customer_id;
  }

  if (!resolvedCustomerId) {
    return { success: false, error: "Nepodařilo se určit zákazníka faktury." };
  }

  const [{ data: customerRow, error: customerError }, { data: rawSettings, error: settingsError }, { data: rawProfile }] =
    await Promise.all([
      supabase
        .from("customers")
        .select("id, full_name, address, ico, dic, email, phone")
        .eq("id", resolvedCustomerId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("business_settings")
        .select("company_name, address, ico, dic, is_vat_payer, default_vat_rate, bank_account, registry_note, invoice_footer")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("business_name, full_name, phone")
        .eq("id", userId)
        .maybeSingle(),
    ]);

  if (customerError) return { success: false, error: customerError.message };
  if (!customerRow) return { success: false, error: "Vybraný zákazník nebyl nalezen." };
  if (settingsError) return { success: false, error: settingsError.message };

  const settings = rawSettings as {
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
  const profile = rawProfile as {
    business_name?: string | null;
    full_name?: string | null;
    phone?: string | null;
  } | null;
  const customerData = customerRow as {
    id: string;
    full_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
    email?: string | null;
    phone?: string | null;
  };

  const isVatPayer = settings?.is_vat_payer ?? false;
  const issuerName = settings?.company_name?.trim() || profile?.business_name?.trim() || profile?.full_name?.trim() || "";
  const issuerAddress = settings?.address?.trim() || "";
  const issuerIco = settings?.ico?.trim() || "";
  const issuerDic = settings?.dic?.trim() || "";

  // Mandatory Czech accounting & VAT Act (§ 29 ZDPH / § 435 OZ) validation when issuing an invoice
  if (initialStatus !== "draft") {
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
    if (paymentMethod === "transfer" && !settings?.bank_account?.trim()) {
      return {
        success: false,
        error: "Pro platbu převodem doplňte bankovní účet v Nastavení -> Fakturace.",
      };
    }
  }

  const taxRate = isVatPayer ? Number(settings?.default_vat_rate ?? 21) : 0;

  const subtotal = roundTo2(normalizedItems.reduce((sum, item) => sum + item.totalPrice, 0));
  const taxAmount = roundTo2((subtotal * taxRate) / 100);
  const total = roundTo2(subtotal + taxAmount);

  const resolvedCustomerDic =
    (options?.customerDic !== undefined ? options.customerDic : customerData.dic)?.trim() || null;

  const supplierSnapshot = {
    name: issuerName || "Autoservis",
    address: issuerAddress || null,
    ico: issuerIco || null,
    dic: isVatPayer ? issuerDic || null : null,
    is_vat_payer: isVatPayer,
    bank_account: settings?.bank_account?.trim() || null,
    registry_note: settings?.registry_note?.trim() || null,
    invoice_footer: settings?.invoice_footer?.trim() || null,
    phone: profile?.phone?.trim() || null,
    email: userEmail ?? null,
  };

  const customerSnapshot = {
    name: customerData.full_name?.trim() || "Neznámý zákazník",
    address: customerData.address?.trim() || null,
    ico: customerData.ico?.trim() || null,
    dic: resolvedCustomerDic,
    email: customerData.email?.trim() || null,
    phone: customerData.phone?.trim() || null,
  };

  const { data: invoiceData, error: invoiceError } = await supabase
    .from("invoices")
    .insert({
      user_id: userId,
      work_order_id: normalizedWorkOrderId,
      customer_id: resolvedCustomerId,
      issue_date: issueDate,
      tax_point_date: taxPointDate,
      due_date: dueDate,
      payment_method: paymentMethod,
      customer_dic: resolvedCustomerDic,
      supplier_snapshot: supplierSnapshot,
      customer_snapshot: customerSnapshot,
      status: initialStatus,
      subtotal,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total,
      notes: notes?.trim() ? notes.trim() : null,
    } as never)
    .select("id, invoice_number")
    .single();
  const invoice = invoiceData as { id: string; invoice_number: string } | null;
  if (invoiceError || !invoice) {
    return { success: false, error: invoiceError?.message ?? "Nepodařilo se vytvořit fakturu." };
  }

  const { error: itemsError } = await supabase.from("invoice_items").insert(
    normalizedItems.map((item, idx) => ({
      invoice_id: invoice.id,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      total_price: item.totalPrice,
      sort_order: idx,
    })) as never
  );
  if (itemsError) {
    // Roll back orphaned invoice header so no empty invoice stays in the ledger
    await supabase.from("invoices").delete().eq("id", invoice.id).eq("user_id", userId);
    return { success: false, error: itemsError.message };
  }

  if (normalizedWorkOrderId) {
    await supabase
      .from("work_orders")
      .update({ invoice_pending: false } as never)
      .eq("id", normalizedWorkOrderId)
      .eq("user_id", userId);
    revalidatePath(`/dashboard/zakazky/${normalizedWorkOrderId}`);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/faktury");
  return { success: true, data: { id: invoice.id, invoice_number: invoice.invoice_number } };
}

export async function markInvoiceAsPaid(
  id: string,
  paidAt: string,
  paymentMethod: InvoicePaymentMethod
): Promise<InvoiceActionResult<Invoice>> {
  if (!id) return { success: false, error: "Chybí identifikátor faktury." };
  const paidAtDate = new Date(paidAt);
  if (Number.isNaN(paidAtDate.getTime())) {
    return { success: false, error: "Datum úhrady není platné." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data, error } = await supabase
    .from("invoices")
    .update({
      status: "paid",
      paid_at: paidAtDate.toISOString(),
      payment_method: paymentMethod,
    } as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Fakturu se nepodařilo označit jako zaplacenou." };
  }

  revalidateInvoicePaths(id);
  return { success: true, data };
}

export async function deleteInvoiceDraft(id: string): Promise<InvoiceActionResult> {
  if (!id) return { success: false, error: "Chybí identifikátor faktury." };

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: invoice, error: fetchError } = await supabase
    .from("invoices")
    .select("status")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError) return { success: false, error: fetchError.message };
  if (!invoice) return { success: false, error: "Faktura nebyla nalezena." };
  const invoiceRow = invoice as { status?: InvoiceStatus } | null;
  if (invoiceRow?.status !== "draft") return { success: false, error: "Smazat lze pouze rozpracovanou fakturu." };

  const { error } = await supabase.from("invoices").delete().eq("id", id).eq("user_id", userId);
  if (error) return { success: false, error: error.message };

  revalidateInvoicePaths(id);
  return { success: true };
}

export async function sendInvoiceToCustomerPlaceholder(id: string): Promise<InvoiceActionResult> {
  if (!id) return { success: false, error: "Chybí identifikátor faktury." };

  const { supabase, userId, userEmail, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const [{ data, error }, { data: settingsRow }, { data: profileRow }] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, invoice_number, status, customer:customers(full_name, email)")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("business_settings").select("company_name").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("business_name, full_name").eq("id", userId).maybeSingle(),
  ]);

  if (error) return { success: false, error: error.message };
  if (!data) return { success: false, error: "Faktura nebyla nalezena." };
  if (!process.env.RESEND_API_KEY?.trim()) {
    return { success: false, error: "Odesílání e-mailů není nakonfigurováno (chybí RESEND_API_KEY)." };
  }

  const invoiceRow = data as {
    id: string;
    invoice_number?: string | null;
    status?: InvoiceStatus | null;
    customer?: unknown;
  };
  const customerRaw = Array.isArray(invoiceRow.customer) ? invoiceRow.customer[0] : invoiceRow.customer;
  const customer = customerRaw as { full_name?: string | null; email?: string | null } | null;
  const customerEmail = customer?.email?.trim() ?? "";
  if (!customerEmail) return { success: false, error: "Zákazník nemá vyplněný e-mail." };

  const pdfResult = await generateInvoicePdf(
    supabase as unknown as Parameters<typeof generateInvoicePdf>[0],
    userId,
    id
  );
  if (!pdfResult.success) return { success: false, error: pdfResult.error };

  const resend = new Resend(process.env.RESEND_API_KEY.trim());
  const invoiceNumber = invoiceRow.invoice_number ?? "faktura";
  const customerName = customer?.full_name?.trim() || "zákazníku";
  const serviceName = sanitizeEmailDisplayName(
    (settingsRow as { company_name?: string | null } | null)?.company_name ||
      (profileRow as { business_name?: string | null } | null)?.business_name ||
      (profileRow as { full_name?: string | null } | null)?.full_name ||
      "MechaniQ Autoservis"
  );

  const safeCustomerHtml = escapeHtml(customerName);
  const safeInvoiceHtml = escapeHtml(invoiceNumber);
  const safeServiceHtml = escapeHtml(serviceName);

  try {
    const { error: resendError } = await resend.emails.send({
      from: `${serviceName} <fakturace@mechaniq.cz>`,
      ...(userEmail ? { replyTo: userEmail } : {}),
      to: customerEmail,
      subject: `Faktura ${invoiceNumber} – ${serviceName}`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto; line-height: 1.55;">
          <h2 style="color: #3451D1; margin-bottom: 12px;">${safeServiceHtml}</h2>
          <p>Dobrý den ${safeCustomerHtml},</p>
          <p>v příloze Vám zasíláme fakturu <strong>${safeInvoiceHtml}</strong> ve formátu PDF.</p>
          <p style="margin-top: 18px;">Děkujeme za Vaši důvěru.<br/><strong>${safeServiceHtml}</strong></p>
        </div>
      `,
      attachments: [
        {
          filename: pdfResult.fileName,
          content: pdfResult.pdfBuffer,
        },
      ],
    });

    if (resendError) {
      return { success: false, error: `Odeslání e-mailu selhalo: ${resendError.message}` };
    }
  } catch (sendError) {
    const message =
      sendError instanceof Error
        ? sendError.message
        : typeof sendError === "object" && sendError && "message" in sendError
          ? String((sendError as { message?: unknown }).message ?? "Odeslání e-mailu selhalo.")
          : "Odeslání e-mailu selhalo.";
    return { success: false, error: message };
  }

  if (invoiceRow.status === "draft") {
    const statusResult = await updateInvoiceStatus(id, "sent");
    if (!statusResult.success) {
      return { success: false, error: statusResult.error ?? "Nepodařilo se změnit stav faktury." };
    }
  }

  return { success: true };
}

export async function upsertBusinessSettings(formData: FormData): Promise<InvoiceActionResult<BusinessSettings>> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext("canManageTeam");
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const defaultDueDaysRaw = String(formData.get("default_due_days") ?? "14").trim();
  const defaultDueDays = Number(defaultDueDaysRaw);
  if (!Number.isFinite(defaultDueDays) || defaultDueDays < 1 || defaultDueDays > 365) {
    return { success: false, error: "Výchozí splatnost musí být mezi 1 a 365 dny." };
  }

  const bankAccount = normalizeOptional(formData.get("bank_account"));
  if (bankAccount && !toCzechIban(bankAccount)) {
    return {
      success: false,
      error: "Neplatné číslo bankovního účtu (zkontrolujte předčíslí, číslo účtu a kód banky nebo CZ IBAN).",
    };
  }

  const logoDataUrl = normalizeOptional(formData.get("logo_data_url"));
  if (!isValidLogoDataUrl(logoDataUrl)) {
    return {
      success: false,
      error: "Logo musí být ve formátu PNG nebo JPG a mít velikost nejvýše 500 kB.",
    };
  }

  const payload: Database["public"]["Tables"]["business_settings"]["Insert"] & { registry_note?: string | null } = {
    user_id: userId,
    company_name: normalizeOptional(formData.get("company_name")),
    address: normalizeOptional(formData.get("address")),
    ico: normalizeOptional(formData.get("ico")),
    dic: normalizeOptional(formData.get("dic")),
    is_vat_payer: String(formData.get("is_vat_payer") ?? "") === "on",
    default_due_days: defaultDueDays,
    bank_account: bankAccount,
    registry_note: normalizeOptional(formData.get("registry_note")),
    invoice_footer: normalizeOptional(formData.get("invoice_footer")),
    logo_data_url: logoDataUrl,
  };

  const { data, error } = await supabase
    .from("business_settings")
    .upsert(payload as never, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nastavení fakturace se nepodařilo uložit." };
  }

  revalidatePath("/dashboard/nastaveni/fakturace");
  return { success: true, data };
}

export async function updateBusinessIssuerInfo(
  companyName: string,
  address: string,
  ico: string,
  dic: string
): Promise<InvoiceActionResult<BusinessSettings>> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext("canManageTeam");
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const payload: Database["public"]["Tables"]["business_settings"]["Insert"] = {
    user_id: userId,
    company_name: companyName.trim() || null,
    address: address.trim() || null,
    ico: ico.trim() || null,
    dic: dic.trim() || null,
  };

  const { data, error } = await supabase
    .from("business_settings")
    .upsert(payload as never, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Údaje vystavitele se nepodařilo uložit." };
  }

  revalidateInvoicePaths();
  return { success: true, data };
}
