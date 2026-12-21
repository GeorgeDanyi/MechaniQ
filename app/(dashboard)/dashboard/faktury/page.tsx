import { Suspense } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DataLoadError } from "@/components/ui/data-load-error";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import { InvoicesPageContent, type InvoiceListRow } from "@/components/invoices/invoices-page-content";
import type { Database, InvoiceStatus } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

function getTodayDateStart() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function getDisplayStatus(status: InvoiceStatus, dueDate: string, today: Date): InvoiceStatus {
  if (status === "paid") return "paid";
  if (status === "overdue") return "overdue";
  const due = new Date(dueDate);
  if (!Number.isNaN(due.getTime()) && due < today) return "overdue";
  return status;
}

export default function FakturyPage({
  searchParams,
}: {
  searchParams?: { status?: string | string[] };
}) {
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám faktury..." cards={3} />}>
      <FakturyPageData searchParams={searchParams} />
    </Suspense>
  );
}

async function FakturyPageData({
  searchParams,
}: {
  searchParams?: { status?: string | string[] };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canAccessFinance) {
    redirect("/dashboard");
  }

  const today = getTodayDateStart();
  const initialFilter = Array.isArray(searchParams?.status) ? searchParams?.status[0] : searchParams?.status;

  const { data, error: invoicesError } = await supabase
    .from("invoices")
    .select(
      "id, invoice_number, issue_date, due_date, status, total, customer_id, work_order_id, customer:customers(full_name), work_order:work_orders(order_number)"
    )
    .eq("user_id", access.tenantUserId)
    .order("issue_date", { ascending: false });

  if (invoicesError) {
    return (
      <DataLoadError
        title="Nepodařilo se načíst faktury"
        message={invoicesError.message}
      />
    );
  }

  const invoices = ((data ?? []) as Array<Record<string, unknown>>).map((invoice) => {
    const customerValue = invoice.customer as { full_name?: string } | Array<{ full_name?: string }> | null;
    const workOrderValue =
      invoice.work_order as { order_number?: string | null } | Array<{ order_number?: string | null }> | null;
    const customerName = Array.isArray(customerValue)
      ? customerValue[0]?.full_name ?? "Neznámý zákazník"
      : customerValue?.full_name ?? "Neznámý zákazník";
    const workOrderNumber = Array.isArray(workOrderValue)
      ? workOrderValue[0]?.order_number ?? null
      : workOrderValue?.order_number ?? null;

    return {
      id: String(invoice.id ?? ""),
      invoice_number: String(invoice.invoice_number ?? ""),
      issue_date: String(invoice.issue_date ?? ""),
      due_date: String(invoice.due_date ?? ""),
      status: String(invoice.status ?? "draft") as InvoiceStatus,
      total: Number(invoice.total ?? 0),
      customer_id: String(invoice.customer_id ?? ""),
      work_order_id: typeof invoice.work_order_id === "string" ? invoice.work_order_id : null,
      work_order_number: workOrderNumber,
      customer_name: customerName,
    } satisfies InvoiceListRow;
  });

  const invoicesWithDisplayStatus = invoices.map((invoice) => ({
    ...invoice,
    displayStatus: getDisplayStatus(invoice.status, invoice.due_date, today),
  }));

  const summary = invoicesWithDisplayStatus.reduce(
    (acc, invoice) => {
      acc.totalIssued += invoice.total;
      if (
        invoice.displayStatus === "draft" ||
        invoice.displayStatus === "sent" ||
        invoice.displayStatus === "overdue"
      ) {
        acc.unpaid += invoice.total;
      }
      if (invoice.displayStatus === "paid") {
        acc.paid += invoice.total;
      }
      return acc;
    },
    { totalIssued: 0, unpaid: 0, paid: 0 }
  );

  return (
    <InvoicesPageContent
      initialInvoices={invoicesWithDisplayStatus}
      summary={summary}
      initialFilter={initialFilter}
    />
  );
}
