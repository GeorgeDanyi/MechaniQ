import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { formatInvoiceVariableSymbol } from "@/lib/czech-iban";
import type { Database, InvoiceStatus } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function csvCell(value: unknown): string {
  let str = String(value ?? "").replace(/\r?\n/g, " ");
  // Neutralize Excel/Calc CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(";") || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatCzechDecimal(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  return num.toFixed(2).replace(".", ",");
}

const STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Rozpracovaná",
  sent: "Odeslaná",
  paid: "Zaplacená",
  overdue: "Po splatnosti",
};

const PAYMENT_LABELS: Record<string, string> = {
  transfer: "Převodem",
  cash: "Hotově",
  card: "Kartou",
};

export async function GET(request: Request) {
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

  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status") ?? "all";

  const { data, error } = await supabase
    .from("invoices")
    .select(
      "invoice_number, issue_date, tax_point_date, due_date, paid_at, status, payment_method, subtotal, tax_rate, tax_amount, total, customer_dic, customer:customers(full_name, ico, dic), work_order:work_orders(order_number)"
    )
    .eq("user_id", access.tenantUserId)
    .order("issue_date", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const enrichedRows = ((data ?? []) as Array<Record<string, unknown>>)
    .map((inv) => {
      const rawStatus = String(inv.status ?? "draft") as InvoiceStatus;
      const due = new Date(String(inv.due_date ?? ""));
      const displayStatus: InvoiceStatus =
        rawStatus === "paid"
          ? "paid"
          : rawStatus === "overdue" || (!Number.isNaN(due.getTime()) && due < today)
            ? "overdue"
            : rawStatus;
      return { inv, displayStatus };
    })
    .filter(({ displayStatus }) => {
      if (statusFilter === "paid") return displayStatus === "paid";
      if (statusFilter === "overdue") return displayStatus === "overdue";
      if (statusFilter === "unpaid") return displayStatus !== "paid";
      return true;
    });

  const header = [
    "Číslo faktury",
    "Variabilní symbol",
    "Datum vystavení",
    "DUZP",
    "Datum splatnosti",
    "Datum úhrady",
    "Stav",
    "Způsob úhrady",
    "Odběratel",
    "IČO",
    "DIČ",
    "Základ DPH (Kč)",
    "Sazba DPH (%)",
    "DPH (Kč)",
    "Celkem (Kč)",
    "Zakázka",
  ];

  const csvLines = [header.map(csvCell).join(";")];

  for (const { inv, displayStatus } of enrichedRows) {
    const customer = getSingle(
      inv.customer as { full_name?: string | null; ico?: string | null; dic?: string | null } | null
    );
    const workOrder = getSingle(inv.work_order as { order_number?: string | null } | null);
    const invNumber = String(inv.invoice_number ?? "");
    const vs = formatInvoiceVariableSymbol(invNumber);
    const payment = inv.payment_method ? PAYMENT_LABELS[String(inv.payment_method)] ?? String(inv.payment_method) : "";
    const dic = (typeof inv.customer_dic === "string" && inv.customer_dic) || customer?.dic || "";

    csvLines.push(
      [
        invNumber,
        vs,
        String(inv.issue_date ?? "").slice(0, 10),
        String(inv.tax_point_date ?? inv.issue_date ?? "").slice(0, 10),
        String(inv.due_date ?? "").slice(0, 10),
        inv.paid_at ? String(inv.paid_at).slice(0, 10) : "",
        STATUS_LABELS[displayStatus] ?? displayStatus,
        payment,
        customer?.full_name ?? "",
        customer?.ico ?? "",
        dic,
        formatCzechDecimal(Number(inv.subtotal ?? 0)),
        Number(inv.tax_rate ?? 0).toFixed(0),
        formatCzechDecimal(Number(inv.tax_amount ?? 0)),
        formatCzechDecimal(Number(inv.total ?? 0)),
        workOrder?.order_number ?? "",
      ]
        .map(csvCell)
        .join(";")
    );
  }

  const csvContent = `\uFEFF${csvLines.join("\r\n")}\r\n`;
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mechaniq-faktury-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
