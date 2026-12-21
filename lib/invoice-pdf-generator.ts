import { renderToBuffer } from "@react-pdf/renderer";
import type { SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import React from "react";
import {
  InvoicePdfDocument,
  type InvoicePdfData,
  type InvoicePdfVehicleRef,
} from "@/components/invoices/invoice-pdf";
import {
  buildCzechSpaydString,
  formatInvoiceVariableSymbol,
  toCzechIban,
} from "@/lib/czech-iban";
import type { Database, InvoicePaymentMethod } from "@/lib/database.types";
import { sanitizeRasterLogoDataUrl } from "@/lib/media-validation";
import { formatLicensePlate } from "@/lib/vehicle-format";

function getSingle<T>(value: T | T[] | null | undefined) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function toNumber(value: unknown, fallback = 0) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function sanitizeFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function toQrDataUrl(value: string) {
  return QRCode.toDataURL(value, {
    width: 240,
    margin: 0,
    errorCorrectionLevel: "M",
  });
}

type GenerateInvoicePdfResult =
  | {
      success: true;
      pdfBuffer: Buffer;
      invoiceNumber: string;
      fileName: string;
    }
  | {
      success: false;
      status: 400 | 404;
      error: string;
    };

export async function renderInvoicePdfBuffer(
  pdfData: InvoicePdfData
): Promise<{ pdfBuffer: Buffer; fileName: string }> {
  const pdfDocument = React.createElement(InvoicePdfDocument, { data: pdfData }) as unknown as React.ReactElement;
  const pdfBuffer = await renderToBuffer(pdfDocument);
  const fileName = sanitizeFileName(`${pdfData.invoiceNumber || "faktura"}.pdf`);
  return { pdfBuffer, fileName };
}

export async function generateInvoicePdf(
  supabase: SupabaseClient<Database>,
  userId: string,
  invoiceId: string
): Promise<GenerateInvoicePdfResult> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [
    { data: invoiceRow, error: invoiceError },
    { data: itemsRows, error: itemsError },
    { data: profileRow },
    { data: settingsRow },
  ] = await Promise.all([
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, issue_date, tax_point_date, due_date, status, subtotal, tax_rate, tax_amount, total, notes, payment_method, customer_dic, supplier_snapshot, customer_snapshot, customer:customers(full_name, address, ico, dic), work_order:work_orders(order_number, intake_mileage, vehicle:vehicles(license_plate, make, model, mileage))"
      )
      .eq("id", invoiceId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("invoice_items")
      .select("id, description, quantity, unit_price, total_price, sort_order")
      .eq("invoice_id", invoiceId)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true }),
    supabase.from("profiles").select("full_name, business_name, phone").eq("id", userId).maybeSingle(),
    supabase
      .from("business_settings")
      .select("company_name, address, ico, dic, is_vat_payer, bank_account, registry_note, invoice_footer, logo_data_url")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (invoiceError) {
    return { success: false, status: 400, error: invoiceError.message };
  }
  if (!invoiceRow) {
    return { success: false, status: 404, error: "Faktura nebyla nalezena." };
  }
  if (itemsError) {
    return { success: false, status: 400, error: itemsError.message };
  }

  const invoice = invoiceRow as unknown as {
    invoice_number: string | null;
    issue_date: string | null;
    tax_point_date: string | null;
    due_date: string | null;
    subtotal: number | null;
    tax_rate: number | null;
    tax_amount: number | null;
    total: number | null;
    notes: string | null;
    payment_method: string | null;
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
    customer: unknown;
    work_order: unknown;
  };
  const customer = getSingle(invoice.customer) as {
    full_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
  } | null;
  const workOrder = getSingle(invoice.work_order) as {
    order_number?: string | null;
    intake_mileage?: number | null;
    vehicle?:
      | { license_plate?: string | null; make?: string | null; model?: string | null; mileage?: number | null }
      | Array<{ license_plate?: string | null; make?: string | null; model?: string | null; mileage?: number | null }>
      | null;
  } | null;
  const vehicle = getSingle(workOrder?.vehicle);

  // Freeze VAT status from the saved invoice's own tax_rate (never mutate historical invoices)
  const taxRate = toNumber(invoice.tax_rate, 0);
  const isVatPayer = taxRate > 0;
  const subtotal = toNumber(invoice.subtotal, 0);
  const taxAmount = isVatPayer ? toNumber(invoice.tax_amount, 0) : 0;
  const total = isVatPayer ? toNumber(invoice.total, subtotal) : subtotal;

  const invoiceNumber = String(invoice.invoice_number ?? "");
  const paymentMethod = String(invoice.payment_method ?? "transfer") as InvoicePaymentMethod;
  const variableSymbol = formatInvoiceVariableSymbol(invoiceNumber);

  const settings = settingsRow as
    | {
        company_name?: string | null;
        address?: string | null;
        ico?: string | null;
        dic?: string | null;
        is_vat_payer?: boolean | null;
        bank_account?: string | null;
        registry_note?: string | null;
        invoice_footer?: string | null;
        logo_data_url?: string | null;
      }
    | null;
  const profile = profileRow as { business_name?: string | null; full_name?: string | null; phone?: string | null } | null;
  const invoiceItemsRows = (itemsRows ?? []) as Array<{
    id: string;
    description: string;
    quantity: number | null;
    unit_price: number | null;
    total_price: number | null;
  }>;

  const supSnap = invoice.supplier_snapshot ?? null;
  const custSnap = invoice.customer_snapshot ?? null;
  const issuerName =
    supSnap?.name || settings?.company_name || profile?.business_name || profile?.full_name || "Autoservis";
  const resolvedBankAccount = supSnap?.bank_account ?? settings?.bank_account ?? null;
  const iban = toCzechIban(resolvedBankAccount);

  // Only render bank-transfer QR SPAYD when payment method is transfer and amount matches printed total
  const qrCodeDataUrl =
    paymentMethod === "transfer" && iban && total > 0
      ? await toQrDataUrl(
          buildCzechSpaydString({
            iban,
            amount: total,
            variableSymbol,
            dueDate: invoice.due_date,
            recipientName: issuerName,
            message: `Faktura ${invoiceNumber}`,
          })
        )
      : null;

  const vehicleRef: InvoicePdfVehicleRef | null = workOrder
    ? {
        orderNumber: workOrder.order_number ?? null,
        licensePlate: vehicle?.license_plate ? formatLicensePlate(vehicle.license_plate) : null,
        vehicleLabel: [vehicle?.make, vehicle?.model].filter(Boolean).join(" ") || null,
        mileage: workOrder.intake_mileage ?? vehicle?.mileage ?? null,
      }
    : null;

  const pdfData: InvoicePdfData = {
    invoiceNumber,
    issueDate: String(invoice.issue_date ?? ""),
    taxPointDate: invoice.tax_point_date ?? invoice.issue_date ?? null,
    dueDate: String(invoice.due_date ?? ""),
    paymentMethod,
    variableSymbol,
    subtotal,
    taxRate,
    taxAmount,
    total,
    notes: typeof invoice.notes === "string" && invoice.notes.trim() ? invoice.notes.trim() : null,
    issuer: {
      name: issuerName,
      address: supSnap?.address ?? settings?.address ?? "",
      ico: supSnap?.ico ?? settings?.ico ?? "",
      dic: supSnap?.dic ?? settings?.dic ?? null,
      registryNote: supSnap?.registry_note ?? settings?.registry_note ?? null,
      phone: supSnap?.phone ?? profile?.phone ?? null,
      email: supSnap?.email ?? user?.email ?? null,
      bankAccount: resolvedBankAccount,
      iban,
    },
    customer: {
      name: custSnap?.name ?? customer?.full_name ?? "Neznámý zákazník",
      address: custSnap?.address ?? customer?.address ?? null,
      ico: custSnap?.ico ?? customer?.ico ?? null,
      dic: custSnap?.dic ?? invoice.customer_dic ?? customer?.dic ?? null,
    },
    vehicleRef,
    items: invoiceItemsRows.map((item) => ({
      id: item.id,
      description: item.description,
      quantity: toNumber(item.quantity, 0),
      unit_price: toNumber(item.unit_price, 0),
      total_price: toNumber(item.total_price, 0),
    })),
    isVatPayer,
    footerText: supSnap?.invoice_footer ?? settings?.invoice_footer ?? null,
    logoDataUrl: sanitizeRasterLogoDataUrl(settings?.logo_data_url),
    qrCodeDataUrl,
  };

  const { pdfBuffer, fileName } = await renderInvoicePdfBuffer(pdfData);

  return { success: true, pdfBuffer, invoiceNumber, fileName };
}

export type { GenerateInvoicePdfResult };
