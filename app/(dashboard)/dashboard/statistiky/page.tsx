import Link from "next/link";
import { Suspense } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Clock3, MessageSquare, Percent, Receipt, TrendingUp, Wrench } from "lucide-react";
import { DashboardAnalytics } from "@/components/dashboard/dashboard-analytics";
import { Button } from "@/components/ui/button";
import { DataLoadError } from "@/components/ui/data-load-error";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import { cn } from "@/lib/utils";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

type Period = "week" | "month" | "year";

const periodOptions: Array<{ key: Period; label: string }> = [
  { key: "week", label: "Tento týden" },
  { key: "month", label: "Tento měsíc" },
  { key: "year", label: "Tento rok" },
];

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

function parsePeriod(value: string | string[] | undefined): Period {
  const single = Array.isArray(value) ? value[0] : value;
  if (single === "week" || single === "month" || single === "year") return single;
  return "year";
}

function getPeriodBounds(period: Period) {
  const now = new Date();
  if (period === "week") {
    const start = new Date(now);
    const day = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { start, end };
  }

  if (period === "year") {
    const start = new Date(now.getFullYear(), 0, 1);
    const end = new Date(now.getFullYear() + 1, 0, 1);
    return { start, end };
  }

  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return { start, end };
}

export default function DashboardStatisticsPage({
  searchParams,
}: {
  searchParams?: { period?: string | string[] };
}) {
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám statistiky..." cards={4} />}>
      <DashboardStatisticsPageData searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardStatisticsPageData({
  searchParams,
}: {
  searchParams?: { period?: string | string[] };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm text-slate-600">Uživatel není přihlášen.</p>
      </section>
    );
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canAccessAnalytics) {
    redirect("/dashboard");
  }
  const tenantId = access.tenantUserId;

  const period = parsePeriod(searchParams?.period);
  const { start, end } = getPeriodBounds(period);
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args?: Record<string, unknown>
    ) => Promise<{ data: unknown[] | null; error: { message: string } | null }>;
  };

  const [
    ordersSeriesResult,
    revenueSeriesResult,
    statusResult,
    topCustomersResult,
    periodRevenueOrdersResult,
    pipelineOrdersResult,
    smsSentResult,
    profileResult,
  ] = await Promise.all([
    rpcClient.rpc("dashboard_orders_last_30_days", { p_user_id: tenantId }),
    rpcClient.rpc("dashboard_revenue_last_6_months", { p_user_id: tenantId }),
    rpcClient.rpc("dashboard_status_overview", {
      p_user_id: tenantId,
      p_from: startIso,
      p_to: endIso,
    }),
    rpcClient.rpc("dashboard_top_customers", {
      p_user_id: tenantId,
      p_from: startIso,
      p_to: endIso,
      p_limit: 10,
    }),
    supabase
      .from("work_orders")
      .select("id, total_price")
      .eq("user_id", tenantId)
      .in("status", ["done", "delivered"])
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    supabase
      .from("work_orders")
      .select("id, total_price, approval_status")
      .eq("user_id", tenantId)
      .in("status", ["received", "diagnosis", "in_progress", "waiting_parts", "waiting_customer"]),
    supabase
      .from("sms_log")
      .select("id", { count: "exact", head: true })
      .eq("user_id", tenantId)
      .eq("status", "sent")
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    supabase
      .from("profiles")
      .select("plan")
      .eq("id", tenantId)
      .maybeSingle(),
  ]);

  if (
    ordersSeriesResult.error ||
    revenueSeriesResult.error ||
    statusResult.error ||
    topCustomersResult.error ||
    periodRevenueOrdersResult.error ||
    smsSentResult.error
  ) {
    return (
      <DataLoadError
        title="Nepodařilo se načíst dashboard statistiky"
        message={
          ordersSeriesResult.error?.message ||
          revenueSeriesResult.error?.message ||
          statusResult.error?.message ||
          topCustomersResult.error?.message ||
          periodRevenueOrdersResult.error?.message ||
          smsSentResult.error?.message
        }
      />
    );
  }

  const ordersSeries = ((ordersSeriesResult.data ?? []) as Array<Record<string, unknown>>).map((item) => ({
    date: new Intl.DateTimeFormat("cs-CZ", { day: "2-digit", month: "2-digit" }).format(
      new Date(String(item.day ?? ""))
    ),
    received: Number(item.received_count ?? 0),
    completed: Number(item.completed_count ?? 0),
  }));

  const revenueSeries = ((revenueSeriesResult.data ?? []) as Array<Record<string, unknown>>).map((item) => ({
    month: new Intl.DateTimeFormat("cs-CZ", { month: "short" }).format(new Date(String(item.month_start ?? ""))),
    revenue: Number(item.revenue ?? 0),
  }));

  const statusSeries = ((statusResult.data ?? []) as Array<Record<string, unknown>>).map((item) => ({
    status: String(item.status ?? "received"),
    count: Number(item.orders_count ?? 0),
  }));

  const topCustomers = ((topCustomersResult.data ?? []) as Array<Record<string, unknown>>).map((item) => ({
    customer_id: String(item.customer_id ?? ""),
    customer_name: String(item.customer_name ?? ""),
    orders_count: Number(item.orders_count ?? 0),
    total_spent: Number(item.total_spent ?? 0),
  }));

  const totalOrders = statusSeries.reduce((sum, item) => sum + item.count, 0);
  const completedOrders = statusSeries
    .filter((item) => item.status === "done" || item.status === "delivered")
    .reduce((sum, item) => sum + item.count, 0);
  const periodCompletedRows = (periodRevenueOrdersResult.data ?? []) as Array<{
    id: string;
    total_price: number | null;
  }>;
  const periodRevenue = periodCompletedRows.reduce(
    (sum, item) => sum + Number(item.total_price ?? 0),
    0
  );
  const averageOrderValue =
    periodCompletedRows.length > 0 ? periodRevenue / periodCompletedRows.length : 0;

  let laborRevenue = 0;
  let partsRevenue = 0;
  let trackedPartsRevenue = 0;
  let trackedPartsCost = 0;

  if (periodCompletedRows.length > 0) {
    const completedIds = periodCompletedRows.map((o) => o.id);
    const { data: periodItemsData } = await supabase
      .from("work_order_items")
      .select("item_type, quantity, total_price, cost_price")
      .in("work_order_id", completedIds);

    for (const item of (periodItemsData ?? []) as Array<{
      item_type: string;
      quantity: number | null;
      total_price: number | null;
      cost_price: number | null;
    }>) {
      const totalLine = Number(item.total_price ?? 0);
      if (item.item_type === "labor") {
        laborRevenue += totalLine;
      } else {
        partsRevenue += totalLine;
        if (item.cost_price !== null && item.cost_price !== undefined) {
          trackedPartsRevenue += totalLine;
          trackedPartsCost += Number(item.cost_price) * Number(item.quantity ?? 1);
        }
      }
    }
  }

  const totalItemsRevenue = laborRevenue + partsRevenue;
  const laborSharePct = totalItemsRevenue > 0 ? Math.round((laborRevenue / totalItemsRevenue) * 100) : 0;
  const partsSharePct = totalItemsRevenue > 0 ? 100 - laborSharePct : 0;
  const partsGrossProfit = trackedPartsRevenue - trackedPartsCost;
  const partsMarginPct =
    trackedPartsRevenue > 0 ? Math.round((partsGrossProfit / trackedPartsRevenue) * 100) : null;

  const pipelineRows = (pipelineOrdersResult.data ?? []) as Array<{
    id: string;
    total_price: number | null;
    approval_status: string | null;
  }>;
  const pipelineTotal = pipelineRows.reduce((sum, o) => sum + Number(o.total_price ?? 0), 0);
  const pendingApprovalValue = pipelineRows
    .filter((o) => o.approval_status === "pending_approval")
    .reduce((sum, o) => sum + Number(o.total_price ?? 0), 0);
  const pendingApprovalCount = pipelineRows.filter((o) => o.approval_status === "pending_approval").length;

  const smsSentPeriod = smsSentResult.count ?? 0;
  const currentPlan = String((profileResult.data as { plan?: string | null } | null)?.plan ?? "free").toUpperCase();

  return (
    <section className="space-y-4">
      <header className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-slate-600">Grafy výkonu servisu za posledních 30 dní a 6 měsíců.</p>
          </div>
          <div className="rounded-lg border border-slate-300 p-1">
            {periodOptions.map((option) => (
              <Button
                key={option.key}
                asChild
                variant="ghost"
                className={cn(
                  "h-8 px-3 text-sm",
                  period === option.key ? "bg-brand-600 text-white hover:bg-brand-700" : "text-slate-700"
                )}
              >
                <Link href={`/dashboard/statistiky?period=${option.key}`}>{option.label}</Link>
              </Button>
            ))}
          </div>
        </div>
      </header>

      <div className="grid gap-3 md:grid-cols-4">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs uppercase tracking-wide text-ink-secondary">Zakázky v období</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{totalOrders}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs uppercase tracking-wide text-ink-secondary">Dokončené zakázky</p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">{completedOrders}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1 text-xs uppercase tracking-wide text-ink-secondary">
            <TrendingUp className="h-3.5 w-3.5" />
            Tržby v období
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{currencyFormatter.format(periodRevenue)}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1 text-xs uppercase tracking-wide text-ink-secondary">
            <MessageSquare className="h-3.5 w-3.5" />
            SMS statistiky
          </p>
          <p className="mt-2 text-sm text-slate-700">Odesláno v období: <span className="font-semibold">{smsSentPeriod}</span></p>
          <p className="mt-1 text-sm text-slate-700">
            Tarif: <span className="font-semibold">{currentPlan}</span>
          </p>
        </article>
      </div>

      {/* Profitability & Workshop KPIs (ARO, Labor/Parts split, Margin, Pending Pipeline) */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-ink-secondary">
            <Receipt className="h-3.5 w-3.5 text-brand-600" />
            Průměrná zakázka (ARO)
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {currencyFormatter.format(averageOrderValue)}
          </p>
          <p className="mt-1 text-xs text-ink-tertiary">
            Z {periodCompletedRows.length} dokončených zakázek
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-ink-secondary">
            <Wrench className="h-3.5 w-3.5 text-blue-500" />
            Poměr práce vs. díly
          </p>
          <p className="mt-2 text-lg font-bold text-slate-900">
            {laborSharePct} % / {partsSharePct} %
          </p>
          <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="bg-brand-600" style={{ width: `${laborSharePct}%` }} />
            <div className="bg-amber-400" style={{ width: `${partsSharePct}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-ink-tertiary">
            Práce {currencyFormatter.format(laborRevenue)} · Díly {currencyFormatter.format(partsRevenue)}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-ink-secondary">
            <Percent className="h-3.5 w-3.5 text-emerald-600" />
            Hrubá marže z dílů
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {partsMarginPct !== null ? `${partsMarginPct} %` : "—"}
          </p>
          <p className="mt-1 text-xs text-ink-tertiary">
            {partsMarginPct !== null
              ? `Zisk ${currencyFormatter.format(partsGrossProfit)} (nákup ${currencyFormatter.format(trackedPartsCost)})`
              : "Přidejte díly ze skladu nebo zadejte nákupní cenu"}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-ink-secondary">
            <Clock3 className="h-3.5 w-3.5 text-amber-500" />
            Rozpracováno v dílně
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {currencyFormatter.format(pipelineTotal)}
          </p>
          <p className="mt-1 text-xs text-ink-tertiary">
            {pendingApprovalCount > 0
              ? `Čeká na schválení: ${pendingApprovalCount} (${currencyFormatter.format(pendingApprovalValue)})`
              : `Celkem ${pipelineRows.length} otevřených zakázek`}
          </p>
        </article>
      </div>

      <DashboardAnalytics
        ordersSeries={ordersSeries}
        revenueSeries={revenueSeries}
        statusSeries={statusSeries}
        topCustomers={topCustomers}
      />
    </section>
  );
}
