import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import type { InvoicePdfData, InvoicePdfVehicleRef } from "@/components/invoices/invoice-pdf";
import { buildCzechSpaydString, toCzechIban } from "@/lib/czech-iban";
import type { Database } from "@/lib/database.types";
import { renderInvoicePdfBuffer } from "@/lib/invoice-pdf-generator";
import { sanitizeRasterLogoDataUrl } from "@/lib/media-validation";
import { assertSameOrigin } from "@/lib/rate-limit";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const runtime = "nodejs";

const MAX_PREVIEW_ITEMS = 200;

type PreviewItemInput = {
  description: string;
  quantity: number;
  unitPrice: number;
};

type PreviewRequestBody = {
  work_order_id?: string | null;
  customer_id?: string | null;
  issueDate?: string;
  taxPointDate?: string;
  dueDate?: string;
  paymentMethod?: string;
  notes?: string;
  customerOverride?: {
    name?: string;
    address?: string;
    ico?: string;
    dic?: string;
  };
  items?: PreviewItemInput[];
};

function roundTo2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export async function POST(request: Request) {
  const originCheck = assertSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.error }, { status: 403 });
  }

  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canAccessFinance) {
    return NextResponse.json({ error: "Nemáte oprávnění pracovat s fakturací." }, { status: 403 });
  }
  const tenantId = access.tenantUserId;

  let body: PreviewRequestBody;
  try {
    body = (await request.json()) as PreviewRequestBody;
  } catch {
    return NextResponse.json({ error: "Neplatný JSON payload." }, { status: 400 });
  }

  const workOrderId = String(body.work_order_id ?? "").trim();
  const directCustomerId = String(body.customer_id ?? "").trim();
  const issueDate = String(body.issueDate ?? "").trim();
  const taxPointDate = String(body.taxPointDate ?? issueDate).trim();
  const dueDate = String(body.dueDate ?? "").trim();
  const paymentMethod =
    body.paymentMethod === "cash" || body.paymentMethod === "card" ? body.paymentMethod : "transfer";
  const notes = typeof body.notes === "string" ? body.notes.slice(0, 2000) : "";
  const items = Array.isArray(body.items) ? body.items : [];

  if (!workOrderId && !directCustomerId) {
    return NextResponse.json({ error: "Vyberte zákazníka nebo zakázku." }, { status: 400 });
  }
  if (!issueDate || !dueDate) {
    return NextResponse.json({ error: "Chybí datum vystavení nebo splatnosti." }, { status: 400 });
  }
  if (!items.length || items.length > MAX_PREVIEW_ITEMS) {
    return NextResponse.json(
      { error: `Počet položek musí být mezi 1 a ${MAX_PREVIEW_ITEMS}.` },
      { status: 400 }
    );
  }

  const normalizedItems: Array<{ description: string; quantity: number; unitPrice: number; totalPrice: number }> = [];
  for (const item of items) {
    const description = String(item.description ?? "").trim().slice(0, 300);
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);

    if (!description) {
      return NextResponse.json({ error: "Každá položka musí mít popis." }, { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ error: "Množství položky musí být kladné číslo." }, { status: 400 });
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return NextResponse.json({ error: "Jednotková cena položky musí být nezáporné číslo." }, { status: 400 });
    }

    normalizedItems.push({
      description,
      quantity,
      unitPrice,
      totalPrice: roundTo2(quantity * unitPrice),
    });
  }

  let resolvedCustomerId = directCustomerId;
  let vehicleRef: InvoicePdfVehicleRef | null = null;
  if (workOrderId) {
    const { data: workOrderData, error: workOrderError } = await supabase
      .from("work_orders")
      .select("customer_id, order_number, intake_mileage, vehicle:vehicles(license_plate, make, model, mileage)")
      .eq("id", workOrderId)
      .eq("user_id", tenantId)
      .maybeSingle();
    if (workOrderError) {
      return NextResponse.json({ error: "Nepodařilo se načíst zakázku." }, { status: 400 });
    }
    const workOrder = workOrderData as unknown as {
      customer_id: string;
      order_number: string | null;
      intake_mileage: number | null;
      vehicle:
        | { license_plate?: string | null; make?: string | null; model?: string | null; mileage?: number | null }
        | Array<{ license_plate?: string | null; make?: string | null; model?: string | null; mileage?: number | null }>
        | null;
    } | null;
    if (!workOrder) {
      return NextResponse.json({ error: "Zakázka nebyla nalezena." }, { status: 404 });
    }
    resolvedCustomerId = workOrder.customer_id;
    const veh = getSingle(workOrder.vehicle);
    vehicleRef = {
      orderNumber: workOrder.order_number ?? null,
      licensePlate: veh?.license_plate ? formatLicensePlate(veh.license_plate) : null,
      vehicleLabel: [veh?.make, veh?.model].filter(Boolean).join(" ") || null,
      mileage: workOrder.intake_mileage ?? veh?.mileage ?? null,
    };
  }

  const [{ data: customer, error: customerError }, { data: profileRow, error: profileError }, { data: settingsRow, error: settingsError }] =
    await Promise.all([
      supabase
        .from("customers")
        .select("full_name, address, ico, dic")
        .eq("id", resolvedCustomerId)
        .eq("user_id", tenantId)
        .maybeSingle(),
      supabase.from("profiles").select("full_name, business_name, phone").eq("id", tenantId).maybeSingle(),
      supabase
        .from("business_settings")
        .select("company_name, address, ico, dic, is_vat_payer, bank_account, registry_note, invoice_footer, logo_data_url")
        .eq("user_id", tenantId)
        .maybeSingle(),
    ]);

  if (customerError || profileError || settingsError) {
    return NextResponse.json({ error: "Nepodařilo se načíst podklady pro náhled faktury." }, { status: 400 });
  }
  if (!customer) {
    return NextResponse.json({ error: "Zákazník nebyl nalezen." }, { status: 404 });
  }

  const profile = profileRow as { business_name?: string | null; full_name?: string | null; phone?: string | null } | null;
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
  const customerRow = customer as {
    full_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
  };

  const isVatPayer = settings?.is_vat_payer ?? false;
  const taxRate = isVatPayer ? 21 : 0;
  const subtotal = roundTo2(normalizedItems.reduce((sum, item) => sum + item.totalPrice, 0));
  const taxAmount = roundTo2((subtotal * taxRate) / 100);
  const total = roundTo2(subtotal + taxAmount);

  const issuerName = settings?.company_name || profile?.business_name || profile?.full_name || "Autoservis";
  const iban = toCzechIban(settings?.bank_account);

  const qrCodeDataUrl =
    paymentMethod === "transfer" && iban && total > 0
      ? await QRCode.toDataURL(
          buildCzechSpaydString({
            iban,
            amount: total,
            variableSymbol: "0000000000",
            dueDate,
            recipientName: issuerName,
            message: "Nahled faktury",
          }),
          { width: 220, margin: 0, errorCorrectionLevel: "M" }
        )
      : null;

  const override = body.customerOverride;
  const pdfData: InvoicePdfData = {
    invoiceNumber: "NÁHLED (bude přiděleno)",
    issueDate,
    taxPointDate,
    dueDate,
    paymentMethod,
    variableSymbol: "bude přiděleno",
    subtotal,
    taxRate,
    taxAmount,
    total,
    notes: notes.trim() ? notes.trim() : null,
    issuer: {
      name: issuerName,
      address: settings?.address ?? "",
      ico: settings?.ico ?? "",
      dic: settings?.dic ?? null,
      registryNote: settings?.registry_note ?? null,
      phone: profile?.phone ?? null,
      email: user.email ?? null,
      bankAccount: settings?.bank_account ?? null,
      iban,
    },
    customer: {
      name: (override?.name?.trim() || customerRow.full_name || "Neznámý zákazník").slice(0, 200),
      address: override?.address !== undefined ? override.address.trim() || null : customerRow.address ?? null,
      ico: override?.ico !== undefined ? override.ico.trim() || null : customerRow.ico ?? null,
      dic: override?.dic !== undefined ? override.dic.trim() || null : customerRow.dic ?? null,
    },
    vehicleRef,
    items: normalizedItems.map((item, index) => ({
      id: `preview-item-${index + 1}`,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      total_price: item.totalPrice,
    })),
    isVatPayer,
    footerText: settings?.invoice_footer ?? null,
    logoDataUrl: sanitizeRasterLogoDataUrl(settings?.logo_data_url),
    qrCodeDataUrl,
  };

  const { pdfBuffer } = await renderInvoicePdfBuffer(pdfData);
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "no-store",
      "Content-Disposition": 'inline; filename="nahled-faktury.pdf"',
    },
  });
}
