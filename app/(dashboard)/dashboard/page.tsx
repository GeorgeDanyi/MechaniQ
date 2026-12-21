import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import {
  DashboardKpiFilters,
  type DashboardRadarAlerts,
  type DashboardWorkOrderItem as DashboardWorkOrderItemBase,
} from "@/components/dashboard/dashboard-kpi-filters";
import {
  OnboardingChecklist,
  type OnboardingStep,
} from "@/components/dashboard/onboarding-checklist";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

type DashboardWorkOrderItem = DashboardWorkOrderItemBase & {
  pause_note: string | null;
};

type ActiveStatus = "received" | "in_progress" | "waiting_parts" | "waiting_customer" | "diagnosis";
type DashboardStatus = ActiveStatus | "done";
type RawStatus =
  | DashboardStatus
  | "ceka_na_prijem"
  | "probiha"
  | "ceka_na_dil"
  | "dokonceno"
  | "pozastaveno";

type WorkOrderRow = {
  id: string;
  status: RawStatus;
  title?: string | null;
  description?: string | null;
  pause_reason?: string | null;
  pause_note?: string | null;
  invoice_pending?: boolean | null;
  scheduled_date?: string | null;
  estimated_completion?: string | null;
  created_at: string;
  updated_at: string;
  pickup_scheduled_at?: string | null;
  timer_started_at?: string | null;
  timer_total_seconds?: number | null;
  timer_is_running?: boolean | null;
  customers:
    | {
        full_name?: string | null;
        phone?: string | null;
      }
    | null
    | Array<{
        full_name?: string | null;
        phone?: string | null;
      }>;
  vehicles:
    | {
        license_plate?: string | null;
        make?: string | null;
        model?: string | null;
        year?: number | null;
      }
    | null
    | Array<{
        license_plate?: string | null;
        make?: string | null;
        model?: string | null;
        year?: number | null;
      }>;
};

type StatusLogRow = Pick<
  Database["public"]["Tables"]["work_order_status_logs"]["Row"],
  "work_order_id" | "to_status" | "created_at"
>;

function getSingle<T>(value: T | T[] | null | undefined) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function normalizeStatus(status: string): DashboardStatus | null {
  if (status === "received" || status === "ceka_na_prijem") return "received";
  if (status === "in_progress" || status === "probiha") return "in_progress";
  if (status === "waiting_parts" || status === "ceka_na_dil") return "waiting_parts";
  if (status === "waiting_customer" || status === "pozastaveno") return "waiting_customer";
  if (status === "diagnosis") return "diagnosis";
  if (status === "done" || status === "dokonceno") return "done";
  return null;
}

export default async function DashboardPage() {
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
  const tenantId = access.tenantUserId;

  const activeStatusesRaw: RawStatus[] = [
    "received",
    "ceka_na_prijem",
    "in_progress",
    "probiha",
    "diagnosis",
    "waiting_parts",
    "ceka_na_dil",
    "waiting_customer",
    "pozastaveno",
  ];

  const extendedSelect =
    "id, status, title, description, pause_reason, pause_note, invoice_pending, scheduled_date, estimated_completion, created_at, updated_at, pickup_scheduled_at, timer_started_at, timer_total_seconds, timer_is_running, customers(full_name, phone), vehicles(license_plate, make, model, year)";
  const baseSelect =
    "id, status, title, description, pause_reason, pause_note, invoice_pending, scheduled_date, estimated_completion, created_at, updated_at, pickup_scheduled_at, customers(full_name, phone), vehicles(license_plate, make, model, year)";
  const minimalSelect =
    "id, status, title, description, created_at, updated_at, customers(full_name, phone), vehicles(license_plate, make, model, year)";
  const selectVariants = [extendedSelect, baseSelect, minimalSelect];

  let activeRows: Array<Record<string, unknown>> = [];
  for (const selectExpr of selectVariants) {
    const attempt = await supabase
      .from("work_orders")
      .select(selectExpr)
      .eq("user_id", tenantId)
      .in("status", activeStatusesRaw)
      .order("created_at", { ascending: false });
    if (!attempt.error) {
      activeRows = (attempt.data ?? []) as Array<Record<string, unknown>>;
      break;
    }
    if (!/column .* does not exist/i.test(attempt.error.message)) {
      break;
    }
  }

  const startOfMonth = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    1
  ).toISOString();

  const { count: monthlyOrderCount } = await supabase
    .from("work_orders")
    .select("*", { count: "exact", head: true })
    .eq("user_id", tenantId)
    .gte("created_at", startOfMonth);

  const monthlyCount = monthlyOrderCount ?? 0;

  let doneRows: Array<Record<string, unknown>> = [];
  for (const selectExpr of selectVariants) {
    const attempt = await supabase
      .from("work_orders")
      .select(selectExpr)
      .eq("user_id", tenantId)
      .in("status", ["done", "dokonceno"])
      .order("updated_at", { ascending: false });
    if (!attempt.error) {
      doneRows = (attempt.data ?? []) as Array<Record<string, unknown>>;
      break;
    }
    if (!/column .* does not exist/i.test(attempt.error.message)) {
      break;
    }
  }

  const workOrders = activeRows.map((row) => ({
    id: String(row.id ?? ""),
    status: String(row.status ?? "received") as RawStatus,
    title: typeof row.title === "string" ? row.title : null,
    description: typeof row.description === "string" ? row.description : null,
    pause_reason: typeof row.pause_reason === "string" ? row.pause_reason : null,
    pause_note: typeof row.pause_note === "string" ? row.pause_note : null,
    invoice_pending: typeof row.invoice_pending === "boolean" ? row.invoice_pending : null,
    scheduled_date: typeof row.scheduled_date === "string" ? row.scheduled_date : null,
    estimated_completion: typeof row.estimated_completion === "string" ? row.estimated_completion : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
    pickup_scheduled_at: typeof row.pickup_scheduled_at === "string" ? row.pickup_scheduled_at : null,
    timer_started_at: typeof row.timer_started_at === "string" ? row.timer_started_at : null,
    timer_total_seconds:
      typeof row.timer_total_seconds === "number" ? row.timer_total_seconds : Number(row.timer_total_seconds ?? 0),
    timer_is_running: typeof row.timer_is_running === "boolean" ? row.timer_is_running : false,
    customers: (row.customers ?? null) as WorkOrderRow["customers"],
    vehicles: (row.vehicles ?? null) as WorkOrderRow["vehicles"],
  })) as WorkOrderRow[];
  const doneTodayOrdersRaw = doneRows.map((row) => ({
    id: String(row.id ?? ""),
    status: String(row.status ?? "done") as RawStatus,
    title: typeof row.title === "string" ? row.title : null,
    description: typeof row.description === "string" ? row.description : null,
    pause_reason: typeof row.pause_reason === "string" ? row.pause_reason : null,
    pause_note: typeof row.pause_note === "string" ? row.pause_note : null,
    invoice_pending: typeof row.invoice_pending === "boolean" ? row.invoice_pending : null,
    scheduled_date: typeof row.scheduled_date === "string" ? row.scheduled_date : null,
    estimated_completion: typeof row.estimated_completion === "string" ? row.estimated_completion : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
    pickup_scheduled_at: typeof row.pickup_scheduled_at === "string" ? row.pickup_scheduled_at : null,
    timer_started_at: typeof row.timer_started_at === "string" ? row.timer_started_at : null,
    timer_total_seconds:
      typeof row.timer_total_seconds === "number" ? row.timer_total_seconds : Number(row.timer_total_seconds ?? 0),
    timer_is_running: typeof row.timer_is_running === "boolean" ? row.timer_is_running : false,
    customers: (row.customers ?? null) as WorkOrderRow["customers"],
    vehicles: (row.vehicles ?? null) as WorkOrderRow["vehicles"],
  })) as WorkOrderRow[];
  const workOrderIds = workOrders.map((order) => order.id);

  let statusLogs: StatusLogRow[] = [];
  if (workOrderIds.length > 0) {
    const { data: logsData, error: logsError } = await supabase
      .from("work_order_status_logs")
      .select("work_order_id, to_status, created_at")
      .eq("user_id", tenantId)
      .in("work_order_id", workOrderIds)
      .order("created_at", { ascending: false });

    if (!logsError) {
      statusLogs = (logsData ?? []) as StatusLogRow[];
    }
  }

  const statusByOrderId = new Map(
    workOrders
      .map((order) => ({ id: order.id, status: normalizeStatus(order.status) }))
      .filter((item): item is { id: string; status: DashboardStatus } => item.status !== null)
      .map((item) => [item.id, item.status])
  );
  const statusEnteredAtByOrderId = new Map<string, string>();

  for (const log of statusLogs) {
    const currentStatus = statusByOrderId.get(log.work_order_id);
    if (!currentStatus) continue;
    if (statusEnteredAtByOrderId.has(log.work_order_id)) continue;
    if (normalizeStatus(log.to_status) === currentStatus) {
      statusEnteredAtByOrderId.set(log.work_order_id, log.created_at);
    }
  }

  const mapRowToDashboardItem = (
    order: WorkOrderRow,
    statusEnteredAtById: Map<string, string>
  ): DashboardWorkOrderItem | null => {
    const normalizedStatus = normalizeStatus(order.status);
    if (!normalizedStatus) return null;

    const customer = getSingle(order.customers);
    const vehicle = getSingle(order.vehicles);

    return {
      id: order.id,
      status: normalizedStatus,
      title: order.title ?? null,
      description: order.description ?? null,
      pause_reason: order.pause_reason ?? null,
      pause_note: order.pause_note ?? null,
      invoice_pending: order.invoice_pending ?? null,
      scheduled_date: order.scheduled_date ?? null,
      estimated_completion: order.estimated_completion ?? null,
      created_at: order.created_at,
      updated_at: order.updated_at,
      pickup_scheduled_at: order.pickup_scheduled_at ?? null,
      timer_started_at: order.timer_started_at ?? null,
      timer_total_seconds: order.timer_total_seconds ?? 0,
      timer_is_running: Boolean(order.timer_is_running),
      status_entered_at: statusEnteredAtById.get(order.id) ?? order.updated_at,
      customer_name: customer?.full_name ?? null,
      customer_phone: customer?.phone ?? null,
      vehicle_plate: vehicle?.license_plate ?? null,
      vehicle_make: vehicle?.make ?? null,
      vehicle_model: vehicle?.model ?? null,
      vehicle_year: vehicle?.year ?? null,
    };
  };

  const mappedOrders: DashboardWorkOrderItem[] = workOrders
    .map((order) => mapRowToDashboardItem(order, statusEnteredAtByOrderId))
    .filter((order): order is DashboardWorkOrderItem => order !== null);

  const doneTodayOrders: DashboardWorkOrderItem[] = doneTodayOrdersRaw
    .map((order) => mapRowToDashboardItem(order, new Map()))
    .filter((order): order is DashboardWorkOrderItem => order !== null)
    .filter((order) => order.status === "done");

  const receivedOrders = mappedOrders
    .filter((order) => order.status === "received")
    .sort((a, b) => +new Date(a.scheduled_date ?? a.created_at) - +new Date(b.scheduled_date ?? b.created_at));
  const inProgressOrders = mappedOrders
    .filter(
      (order) =>
        order.status === "in_progress" ||
        order.status === "waiting_parts" ||
        order.status === "waiting_customer" ||
        order.status === "diagnosis"
    )
    .sort((a, b) => +new Date(b.status_entered_at) - +new Date(a.status_entered_at));

  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);
  const in30DaysDate = new Date(todayDate);
  in30DaysDate.setDate(in30DaysDate.getDate() + 30);
  const in45DaysDate = new Date(todayDate);
  in45DaysDate.setDate(in45DaysDate.getDate() + 45);
  const todayIso = todayDate.toISOString().slice(0, 10);
  const in30DaysIso = in30DaysDate.toISOString().slice(0, 10);
  const in45DaysIso = in45DaysDate.toISOString().slice(0, 10);

  const [
    vehiclesRadarRes,
    pendingApprovalRes,
    overdueInvoicesRes,
    profileOnboardingRes,
    businessBillingRes,
    customersCountRes,
    totalOrdersCountRes,
    totalInvoicesCountRes,
  ] = await Promise.all([
    supabase
      .from("vehicles")
      .select("stk_due_date, oil_change_date, oil_change_km, mileage")
      .eq("user_id", tenantId),
    supabase
      .from("work_orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", tenantId)
      .eq("approval_status", "pending_approval")
      .neq("status", "zruseno"),
    access.canAccessFinance
      ? supabase
          .from("invoices")
          .select("id", { count: "exact", head: true })
          .eq("user_id", tenantId)
          .neq("status", "paid")
          .lt("due_date", todayIso)
      : Promise.resolve({ count: 0 }),
    supabase
      .from("profiles")
      .select("onboarding_dismissed")
      .eq("id", tenantId)
      .maybeSingle(),
    supabase
      .from("business_settings")
      .select("company_name, ico, bank_account")
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("user_id", tenantId),
    supabase
      .from("work_orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", tenantId),
    access.canAccessFinance
      ? supabase
          .from("invoices")
          .select("id", { count: "exact", head: true })
          .eq("user_id", tenantId)
      : Promise.resolve({ count: 0 }),
  ]);

  const onboardingDismissed = Boolean(
    (profileOnboardingRes.data as { onboarding_dismissed?: boolean | null } | null)?.onboarding_dismissed
  );
  const billingInfo = businessBillingRes.data as {
    company_name?: string | null;
    ico?: string | null;
    bank_account?: string | null;
  } | null;
  const hasBillingConfigured = Boolean(
    billingInfo?.company_name?.trim() && (billingInfo?.ico?.trim() || billingInfo?.bank_account?.trim())
  );
  const onboardingSteps: OnboardingStep[] = [
    {
      id: "billing",
      title: "Údaje servisu",
      description: "Vyplňte IČO, bankovní účet a údaje pro fakturaci.",
      href: "/dashboard/nastaveni/fakturace",
      completed: hasBillingConfigured,
    },
    {
      id: "customer",
      title: "První zákazník",
      description: "Přidejte zákazníka ručně nebo přes ARES / CSV.",
      href: "/dashboard/zakaznici",
      completed: (customersCountRes.count ?? 0) > 0,
    },
    {
      id: "vehicle",
      title: "První vozidlo",
      description: "Zapište SPZ, VIN a hlídání STK i oleje.",
      href: "/dashboard/vozidla",
      completed: (vehiclesRadarRes.data?.length ?? 0) > 0,
    },
    {
      id: "work_order",
      title: "První zakázka",
      description: "Vytvořte příjem vozu a rozpis prací i dílů.",
      href: "/dashboard/zakazky/new",
      completed: (totalOrdersCountRes.count ?? 0) > 0,
    },
    {
      id: "invoice",
      title: "První faktura",
      description: "Vystavte PDF doklad s QR platbou a ISDOC.",
      href: "/dashboard/faktury/new",
      completed: (totalInvoicesCountRes.count ?? 0) > 0,
    },
  ];

  let stkDueCount = 0;
  let oilServiceCount = 0;
  for (const v of (vehiclesRadarRes.data ?? []) as Array<{
    stk_due_date: string | null;
    oil_change_date: string | null;
    oil_change_km: number | null;
    mileage: number | null;
  }>) {
    if (v.stk_due_date && v.stk_due_date <= in45DaysIso) {
      stkDueCount += 1;
    }
    const oilDueByDate = Boolean(v.oil_change_date && v.oil_change_date <= in30DaysIso);
    const oilDueByKm = Boolean(
      typeof v.oil_change_km === "number" &&
        typeof v.mileage === "number" &&
        v.mileage >= v.oil_change_km
    );
    if (oilDueByDate || oilDueByKm) {
      oilServiceCount += 1;
    }
  }

  const radarAlerts: DashboardRadarAlerts = {
    stkDueCount,
    oilServiceCount,
    pendingApprovalCount: pendingApprovalRes.count ?? 0,
    overdueInvoicesCount: overdueInvoicesRes.count ?? 0,
  };

  return (
    <section className="space-y-6">
      {!onboardingDismissed && access.canManageTeam ? <OnboardingChecklist steps={onboardingSteps} /> : null}
      <DashboardKpiFilters
        receivedOrders={receivedOrders}
        inProgressOrders={inProgressOrders}
        doneTodayOrders={doneTodayOrders}
        monthlyCount={monthlyCount}
        radarAlerts={radarAlerts}
      />
    </section>
  );
}
