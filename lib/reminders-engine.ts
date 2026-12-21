import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formatLicensePlate } from "@/lib/vehicle-format";

export type ReminderType =
  | "stk_expired"
  | "stk_7d"
  | "stk_30d"
  | "oil_change"
  | "tyre_change"
  | "appointment_24h"
  | "review_aftercare"
  | "invoice_overdue";

export type ReminderCategory = "stk" | "service" | "appointment" | "review" | "invoice";
export type ReminderUrgency = "critical" | "warning" | "info";
export type AutopilotChannel = "email" | "sms" | "both";

export type AutopilotSettings = {
  google_review_url: string;
  autopilot_stk_enabled: boolean;
  autopilot_oil_enabled: boolean;
  autopilot_appointment_enabled: boolean;
  autopilot_review_enabled: boolean;
  autopilot_channel: AutopilotChannel;
};

export type ReminderCandidate = {
  key: string;
  type: ReminderType;
  category: ReminderCategory;
  urgency: ReminderUrgency;
  title: string;
  badgeLabel: string;
  subtitle: string;
  dueDate: string | null;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  vehicleId: string | null;
  vehiclePlate: string | null;
  workOrderId: string | null;
  appointmentId: string | null;
  invoiceId: string | null;
  detailHref: string;
  suggestedMessage: string;
  alreadyHandled: boolean;
};

export type ReminderLogEntry = {
  id: string;
  reminder_type: ReminderType;
  channel: string;
  recipient: string | null;
  message: string | null;
  status: string;
  target_date: string | null;
  created_at: string;
  customer_name: string | null;
  vehicle_plate: string | null;
};

export type RemindersOverview = {
  serviceName: string;
  servicePhone: string | null;
  settings: AutopilotSettings;
  activeReminders: ReminderCandidate[];
  history: ReminderLogEntry[];
  summary: {
    totalActive: number;
    stkCount: number;
    serviceCount: number;
    appointmentAndReviewCount: number;
    overdueInvoicesCount: number;
  };
};

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium", timeStyle: "short" });

function getSingle<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

function diffDaysFromToday(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(parsed);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function toDateIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

const URGENCY_RANK: Record<ReminderUrgency, number> = {
  critical: 1,
  warning: 2,
  info: 3,
};

export async function buildRemindersForUser(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<RemindersOverview> {
  const now = new Date();
  const in48HoursIso = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
  const days14AgoIso = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const days60AgoIso = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString();
  const todayIso = now.toISOString().slice(0, 10);

  const rawSupabase = supabase as unknown as {
    from: (table: string) => {
      select: (cols: string) => {
        eq: (col: string, val: string) => {
          gte: (col: string, val: string) => {
            order: (col: string, opts: { ascending: boolean }) => {
              limit: (n: number) => Promise<{ data: unknown[] | null }>;
            };
          };
        };
      };
    };
  };

  const [
    { data: profileData },
    { data: settingsData },
    { data: vehiclesData },
    { data: appointmentsData },
    { data: deliveredOrdersData },
    { data: invoicesData },
    { data: tyreSetsData },
    { data: logsData },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "business_name, full_name, phone, google_review_url, autopilot_stk_enabled, autopilot_oil_enabled, autopilot_appointment_enabled, autopilot_review_enabled, autopilot_channel"
      )
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("business_settings")
      .select("company_name")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("vehicles")
      .select(
        "id, license_plate, make, model, mileage, stk_due_date, oil_change_km, oil_change_date, tyre_change_month, current_tyre_type, customer:customers(id, full_name, phone, email, marketing_opt_out)"
      )
      .eq("user_id", userId),
    supabase
      .from("appointments")
      .select(
        "id, title, start_time, appointment_type, customer:customers(id, full_name, phone, email), vehicle:vehicles(id, license_plate, make, model)"
      )
      .eq("user_id", userId)
      .gte("start_time", now.toISOString())
      .lte("start_time", in48HoursIso)
      .order("start_time", { ascending: true }),
    supabase
      .from("work_orders")
      .select(
        "id, order_number, title, updated_at, customer:customers(id, full_name, phone, email, marketing_opt_out), vehicle:vehicles(id, license_plate, make, model)"
      )
      .eq("user_id", userId)
      .eq("status", "delivered")
      .gte("updated_at", days14AgoIso)
      .order("updated_at", { ascending: false }),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, due_date, total, status, customer:customers(id, full_name, phone, email)"
      )
      .eq("user_id", userId)
      .neq("status", "paid")
      .lt("due_date", todayIso)
      .order("due_date", { ascending: true }),
    supabase
      .from("tyre_sets")
      .select(
        "id, season, storage_location, tyre_size, brand_model, tread_fl_mm, tread_fr_mm, tread_rl_mm, tread_rr_mm, status, customer:customers(id, full_name, phone, email, marketing_opt_out), vehicle:vehicles(id, license_plate, make, model)"
      )
      .eq("user_id", userId)
      .eq("status", "stored"),
    rawSupabase
      .from("service_reminders_log")
      .select(
        "id, reminder_type, channel, recipient, message, status, target_date, created_at, vehicle_id, work_order_id, appointment_id, customer_id, invoice_id, customer:customers(full_name), vehicle:vehicles(license_plate)"
      )
      .eq("user_id", userId)
      .gte("created_at", days60AgoIso)
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const profile = profileData as unknown as {
    business_name?: string | null;
    full_name?: string | null;
    phone?: string | null;
    google_review_url?: string | null;
    autopilot_stk_enabled?: boolean | null;
    autopilot_oil_enabled?: boolean | null;
    autopilot_appointment_enabled?: boolean | null;
    autopilot_review_enabled?: boolean | null;
    autopilot_channel?: string | null;
  } | null;

  const billing = settingsData as { company_name?: string | null } | null;
  const serviceName = billing?.company_name || profile?.business_name || "Náš autoservis";
  const servicePhone = profile?.phone || null;
  const phoneSuffix = servicePhone ? ` Tel.: ${servicePhone}.` : "";

  const autopilotChannelRaw = profile?.autopilot_channel;
  const autopilotSettings: AutopilotSettings = {
    google_review_url: profile?.google_review_url ?? "",
    autopilot_stk_enabled: profile?.autopilot_stk_enabled ?? false,
    autopilot_oil_enabled: profile?.autopilot_oil_enabled ?? false,
    autopilot_appointment_enabled: profile?.autopilot_appointment_enabled ?? false,
    autopilot_review_enabled: profile?.autopilot_review_enabled ?? false,
    autopilot_channel:
      autopilotChannelRaw === "sms" || autopilotChannelRaw === "both" ? autopilotChannelRaw : "email",
  };

  const logRows = (logsData ?? []) as Array<{
    id: string;
    reminder_type: ReminderType;
    channel: string;
    recipient: string | null;
    message: string | null;
    status: string;
    target_date: string | null;
    created_at: string;
    vehicle_id: string | null;
    work_order_id: string | null;
    appointment_id: string | null;
    customer_id: string | null;
    invoice_id?: string | null;
    customer?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null;
    vehicle?: { license_plate?: string | null } | Array<{ license_plate?: string | null }> | null;
  }>;

  const wasHandled = (params: {
    types: ReminderType[];
    vehicleId?: string | null;
    workOrderId?: string | null;
    appointmentId?: string | null;
    customerId?: string | null;
    invoiceId?: string | null;
    targetDate?: string | null;
    withinDays?: number;
  }) => {
    const cutoff = params.withinDays
      ? now.getTime() - params.withinDays * 24 * 60 * 60 * 1000
      : 0;
    return logRows.some((log) => {
      if (log.status === "failed") return false;
      if (!params.types.includes(log.reminder_type)) return false;
      if (cutoff && new Date(log.created_at).getTime() < cutoff) return false;
      if (params.vehicleId && log.vehicle_id !== params.vehicleId) return false;
      if (params.workOrderId && log.work_order_id !== params.workOrderId) return false;
      if (params.appointmentId && log.appointment_id !== params.appointmentId) return false;
      if (params.customerId && log.customer_id !== params.customerId) return false;
      if (params.invoiceId && log.invoice_id && log.invoice_id !== params.invoiceId) return false;
      if (params.targetDate && log.target_date && log.target_date !== params.targetDate) return false;
      return true;
    });
  };

  const candidates: ReminderCandidate[] = [];
  const currentMonth = now.getMonth() + 1;
  const isSpringSeason = currentMonth >= 3 && currentMonth <= 5;
  const isAutumnSeason = currentMonth >= 9 && currentMonth <= 11;

  // 1. Vehicles -> STK, Oil change, Tyre change
  const vehicles = (vehiclesData ?? []) as Array<{
    id: string;
    license_plate: string;
    make: string | null;
    model: string | null;
    mileage: number | null;
    stk_due_date: string | null;
    oil_change_km: number | null;
    oil_change_date: string | null;
    tyre_change_month: number | null;
    current_tyre_type: string | null;
    customer:
      | { id: string; full_name: string; phone: string | null; email: string | null; marketing_opt_out?: boolean | null }
      | Array<{ id: string; full_name: string; phone: string | null; email: string | null; marketing_opt_out?: boolean | null }>
      | null;
  }>;

  const tyreCandidateVehicleIds = new Set<string>();

  for (const v of vehicles) {
    const customer = getSingle(v.customer);
    if (customer?.marketing_opt_out) continue;
    const customerName = customer?.full_name ?? "Neznámý zákazník";
    const plate = formatLicensePlate(v.license_plate);
    const vehicleLabel = [v.make, v.model].filter(Boolean).join(" ") || "Vozidlo";
    const subtitle = `${plate} · ${vehicleLabel}`;

    // STK check (<= 45 days or expired)
    const stkDays = diffDaysFromToday(v.stk_due_date);
    if (stkDays !== null && stkDays <= 45) {
      const stkDateLabel = dateFormatter.format(new Date(v.stk_due_date!));
      const stkTarget = toDateIso(v.stk_due_date);
      const type: ReminderType =
        stkDays < 0 ? "stk_expired" : stkDays <= 7 ? "stk_7d" : "stk_30d";
      const urgency: ReminderUrgency = stkDays <= 7 ? "critical" : "warning";
      const badgeLabel =
        stkDays < 0
          ? `Propadlá před ${Math.abs(stkDays)} dny`
          : stkDays === 0
            ? "Končí dnes"
            : `Zbývá ${stkDays} dní`;
      const handled = wasHandled({
        types: [type],
        vehicleId: v.id,
        targetDate: stkTarget,
        withinDays: stkDays <= 7 ? 7 : 30,
      });

      const suggestedMessage =
        stkDays < 0
          ? `Dobrý den ${customerName}, u vašeho vozidla ${vehicleLabel} (${plate}) vypršela platnost STK dne ${stkDateLabel}. Rádi vám vůz připravíme a STK zajistíme v ${serviceName}.${phoneSuffix}`
          : `Dobrý den ${customerName}, připomínáme blížící se konec platnosti STK u vozidla ${vehicleLabel} (${plate}) dne ${stkDateLabel}. Ozvěte se nám do ${serviceName}, rádi vám zarezervujeme termín přípravy a STK.${phoneSuffix}`;

      candidates.push({
        key: `stk-${v.id}-${type}`,
        type,
        category: "stk",
        urgency,
        title: stkDays < 0 ? "Propadlá STK" : `Blížící se STK (${stkDateLabel})`,
        badgeLabel,
        subtitle,
        dueDate: stkTarget,
        customerId: customer?.id ?? null,
        customerName,
        customerPhone: customer?.phone ?? null,
        customerEmail: customer?.email ?? null,
        vehicleId: v.id,
        vehiclePlate: plate,
        workOrderId: null,
        appointmentId: null,
        invoiceId: null,
        detailHref: `/dashboard/vozidla/${v.id}`,
        suggestedMessage,
        alreadyHandled: handled,
      });
    }

    // Oil change check (date <= 30d or km exceeded)
    const oilDays = diffDaysFromToday(v.oil_change_date);
    const kmExceeded = v.oil_change_km !== null && v.mileage !== null && v.mileage >= v.oil_change_km;
    if (kmExceeded || (oilDays !== null && oilDays <= 30)) {
      const oilTarget = toDateIso(v.oil_change_date);
      const handled = wasHandled({
        types: ["oil_change"],
        vehicleId: v.id,
        withinDays: 30,
      });
      const isOverdue = kmExceeded || (oilDays !== null && oilDays < 0);
      const badgeLabel = kmExceeded
        ? `Limit ${v.oil_change_km?.toLocaleString("cs-CZ")} km dosažen`
        : oilDays !== null && oilDays < 0
          ? `Po termínu (${Math.abs(oilDays)} dní)`
          : `Za ${oilDays} dní`;

      candidates.push({
        key: `oil-${v.id}`,
        type: "oil_change",
        category: "service",
        urgency: isOverdue ? "critical" : "warning",
        title: "Servisní výměna oleje",
        badgeLabel,
        subtitle,
        dueDate: oilTarget,
        customerId: customer?.id ?? null,
        customerName,
        customerPhone: customer?.phone ?? null,
        customerEmail: customer?.email ?? null,
        vehicleId: v.id,
        vehiclePlate: plate,
        workOrderId: null,
        appointmentId: null,
        invoiceId: null,
        detailHref: `/dashboard/vozidla/${v.id}`,
        suggestedMessage: `Dobrý den ${customerName}, u vozidla ${vehicleLabel} (${plate}) se blíží termín pravidelné výměny motorového oleje a filtrů. Rádi vám domluvíme termín v ${serviceName}.${phoneSuffix}`,
        alreadyHandled: handled,
      });
    }

    // Seasonal tyre change check
    const needsSummer = isSpringSeason && v.current_tyre_type === "zimni";
    const needsWinter = isAutumnSeason && v.current_tyre_type === "letni";
    if (needsSummer || needsWinter) {
      tyreCandidateVehicleIds.add(v.id);
      const handled = wasHandled({
        types: ["tyre_change"],
        vehicleId: v.id,
        withinDays: 45,
      });
      candidates.push({
        key: `tyre-${v.id}-${currentMonth}`,
        type: "tyre_change",
        category: "service",
        urgency: "info",
        title: needsSummer ? "Sezónní přezutí na letní pneu" : "Sezónní přezutí na zimní pneu",
        badgeLabel: needsSummer ? "Aktuálně zimní" : "Aktuálně letní",
        subtitle,
        dueDate: todayIso,
        customerId: customer?.id ?? null,
        customerName,
        customerPhone: customer?.phone ?? null,
        customerEmail: customer?.email ?? null,
        vehicleId: v.id,
        vehiclePlate: plate,
        workOrderId: null,
        appointmentId: null,
        invoiceId: null,
        detailHref: `/dashboard/vozidla/${v.id}`,
        suggestedMessage: `Dobrý den ${customerName}, nastává čas sezónního přezutí pro vaše vozidlo ${vehicleLabel} (${plate}). Rezervujte si u nás v ${serviceName} termín bez čekání.${phoneSuffix}`,
        alreadyHandled: handled,
      });
    }
  }

  // 1b. Pneuhotel stored sets -> seasonal tire change & low-tread upsell reminders
  const storedTyreSets = (tyreSetsData ?? []) as unknown as Array<{
    id: string;
    season: "summer" | "winter" | "all_season";
    storage_location: string;
    tyre_size: string | null;
    brand_model: string | null;
    tread_fl_mm: number | null;
    tread_fr_mm: number | null;
    tread_rl_mm: number | null;
    tread_rr_mm: number | null;
    customer:
      | { id: string; full_name: string; phone: string | null; email: string | null; marketing_opt_out?: boolean | null }
      | Array<{ id: string; full_name: string; phone: string | null; email: string | null; marketing_opt_out?: boolean | null }>
      | null;
    vehicle:
      | { id: string; license_plate: string; make: string | null; model: string | null }
      | Array<{ id: string; license_plate: string; make: string | null; model: string | null }>
      | null;
  }>;

  for (const set of storedTyreSets) {
    const customer = getSingle(set.customer);
    if (!customer || customer.marketing_opt_out) continue;
    const vehicle = getSingle(set.vehicle);
    const shouldMountNow =
      (isSpringSeason && set.season === "summer") || (isAutumnSeason && set.season === "winter");
    if (!shouldMountNow) continue;
    if (vehicle?.id && tyreCandidateVehicleIds.has(vehicle.id)) continue;

    const treads = [set.tread_fl_mm, set.tread_fr_mm, set.tread_rl_mm, set.tread_rr_mm]
      .filter((t): t is number => typeof t === "number" && Number.isFinite(t));
    const minTread = treads.length > 0 ? Math.min(...treads) : null;
    const lowTreadLimit = set.season === "winter" ? 4.0 : 1.6;
    const isLowTread = minTread !== null && minTread < lowTreadLimit;

    const plate = vehicle ? formatLicensePlate(vehicle.license_plate) : null;
    const vehicleLabel = vehicle ? [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "vozidlo" : "vozidlo";
    const handled = wasHandled({
      types: ["tyre_change"],
      vehicleId: vehicle?.id ?? null,
      customerId: customer.id,
      withinDays: 45,
    });

    const seasonLabel = set.season === "winter" ? "zimní" : "letní";
    const treadOffer = isLowTread
      ? ` U uložené sady jsme naměřili vzorek ${minTread} mm (pod bezpečnou hranicí ${lowTreadLimit} mm) — rádi vám předem připravíme nabídku nových pneumatik${set.tyre_size ? ` (${set.tyre_size})` : ""}.`
      : "";

    candidates.push({
      key: `pneuhotel-${set.id}-${currentMonth}`,
      type: "tyre_change",
      category: "service",
      urgency: isLowTread ? "warning" : "info",
      title: isLowTread
        ? `Pneuhotel: přezutí + sjetý vzorek (${minTread} mm)`
        : `Pneuhotel: připravená ${seasonLabel} sada (${set.storage_location})`,
      badgeLabel: isLowTread ? `Dezén ${minTread} mm` : `Regál ${set.storage_location}`,
      subtitle: `${plate ? `${plate} · ` : ""}${customer.full_name}${set.tyre_size ? ` · ${set.tyre_size}` : ""}`,
      dueDate: todayIso,
      customerId: customer.id,
      customerName: customer.full_name,
      customerPhone: customer.phone ?? null,
      customerEmail: customer.email ?? null,
      vehicleId: vehicle?.id ?? null,
      vehiclePlate: plate,
      workOrderId: null,
      appointmentId: null,
      invoiceId: null,
      detailHref: "/dashboard/sklad?tab=pneuhotel",
      suggestedMessage: `Dobrý den ${customer.full_name}, v našem Pneuhotelu (${serviceName}) máte připravenou ${seasonLabel} sadu kol pro ${vehicleLabel}${plate ? ` (${plate})` : ""}.${treadOffer} Rezervujte si prosím termín přezutí.${phoneSuffix}`,
      alreadyHandled: handled,
    });
  }

  // 2. Upcoming appointments within 48h
  const appointments = (appointmentsData ?? []) as Array<{
    id: string;
    title: string;
    start_time: string;
    appointment_type: string;
    customer:
      | { id: string; full_name: string; phone: string | null; email: string | null }
      | Array<{ id: string; full_name: string; phone: string | null; email: string | null }>
      | null;
    vehicle:
      | { id: string; license_plate: string; make: string | null; model: string | null }
      | Array<{ id: string; license_plate: string; make: string | null; model: string | null }>
      | null;
  }>;

  for (const appt of appointments) {
    if (appt.appointment_type === "blocked") continue;
    const customer = getSingle(appt.customer);
    const vehicle = getSingle(appt.vehicle);
    if (!customer) continue;

    const plate = vehicle ? formatLicensePlate(vehicle.license_plate) : null;
    const timeLabel = dateTimeFormatter.format(new Date(appt.start_time));
    const handled = wasHandled({
      types: ["appointment_24h"],
      appointmentId: appt.id,
    });

    candidates.push({
      key: `appt-${appt.id}`,
      type: "appointment_24h",
      category: "appointment",
      urgency: "info",
      title: `Připomínka termínu: ${appt.title}`,
      badgeLabel: timeLabel,
      subtitle: plate ? `${plate} · ${customer.full_name}` : customer.full_name,
      dueDate: toDateIso(appt.start_time),
      customerId: customer.id,
      customerName: customer.full_name,
      customerPhone: customer.phone ?? null,
      customerEmail: customer.email ?? null,
      vehicleId: vehicle?.id ?? null,
      vehiclePlate: plate,
      workOrderId: null,
      appointmentId: appt.id,
      invoiceId: null,
      detailHref: "/dashboard/kalendar",
      suggestedMessage: `Dobrý den ${customer.full_name}, připomínáme váš objednaný termín v ${serviceName} dne ${timeLabel}${plate ? ` (${plate})` : ""}. Těšíme se na vás.${phoneSuffix}`,
      alreadyHandled: handled,
    });
  }

  // 3. Aftercare & Google Review request (delivered 2..14 days ago)
  const deliveredOrders = (deliveredOrdersData ?? []) as Array<{
    id: string;
    order_number: string | null;
    title: string;
    updated_at: string;
    customer:
      | { id: string; full_name: string; phone: string | null; email: string | null; marketing_opt_out?: boolean | null }
      | Array<{ id: string; full_name: string; phone: string | null; email: string | null; marketing_opt_out?: boolean | null }>
      | null;
    vehicle:
      | { id: string; license_plate: string; make: string | null; model: string | null }
      | Array<{ id: string; license_plate: string; make: string | null; model: string | null }>
      | null;
  }>;

  for (const order of deliveredOrders) {
    const daysSince = Math.floor((now.getTime() - new Date(order.updated_at).getTime()) / (1000 * 60 * 60 * 24));
    if (daysSince < 2) continue;
    const customer = getSingle(order.customer);
    const vehicle = getSingle(order.vehicle);
    if (!customer || customer.marketing_opt_out) continue;

    const plate = vehicle ? formatLicensePlate(vehicle.license_plate) : null;
    const handled = wasHandled({
      types: ["review_aftercare"],
      workOrderId: order.id,
    });
    const reviewLink = autopilotSettings.google_review_url.trim();
    const reviewSentence = reviewLink
      ? ` Budeme moc rádi za krátké hodnocení na Googlu: ${reviewLink}`
      : " Budeme moc rádi za vaši zpětnou vazbu nebo hodnocení na Googlu.";

    candidates.push({
      key: `review-${order.id}`,
      type: "review_aftercare",
      category: "review",
      urgency: "info",
      title: `Aftercare a Google recenze (${order.order_number ?? "zakázka"})`,
      badgeLabel: `Vydáno před ${daysSince} dny`,
      subtitle: `${plate ? `${plate} · ` : ""}${order.title}`,
      dueDate: toDateIso(order.updated_at),
      customerId: customer.id,
      customerName: customer.full_name,
      customerPhone: customer.phone ?? null,
      customerEmail: customer.email ?? null,
      vehicleId: vehicle?.id ?? null,
      vehiclePlate: plate,
      workOrderId: order.id,
      appointmentId: null,
      invoiceId: null,
      detailHref: `/dashboard/zakazky/${order.id}`,
      suggestedMessage: `Dobrý den ${customer.full_name}, děkujeme za návštěvu v ${serviceName}. Doufáme, že s vozem${plate ? ` (${plate})` : ""} vše šlape jak má.${reviewSentence}`,
      alreadyHandled: handled,
    });
  }

  // 4. Overdue unpaid invoices
  const overdueInvoices = (invoicesData ?? []) as Array<{
    id: string;
    invoice_number: string;
    due_date: string;
    total: number;
    status: string;
    customer:
      | { id: string; full_name: string; phone: string | null; email: string | null }
      | Array<{ id: string; full_name: string; phone: string | null; email: string | null }>
      | null;
  }>;

  for (const inv of overdueInvoices) {
    const customer = getSingle(inv.customer);
    const overdueDays = Math.abs(diffDaysFromToday(inv.due_date) ?? 1);
    const handled = wasHandled({
      types: ["invoice_overdue"],
      customerId: customer?.id ?? null,
      invoiceId: inv.id,
      targetDate: toDateIso(inv.due_date),
      withinDays: 7,
    });

    candidates.push({
      key: `invoice-${inv.id}`,
      type: "invoice_overdue",
      category: "invoice",
      urgency: "critical",
      title: `Faktura ${inv.invoice_number} po splatnosti`,
      badgeLabel: `${overdueDays} dní po splatnosti`,
      subtitle: `${customer?.full_name ?? "Neznámý zákazník"} · ${Number(inv.total ?? 0).toLocaleString("cs-CZ")} Kč`,
      dueDate: toDateIso(inv.due_date),
      customerId: customer?.id ?? null,
      customerName: customer?.full_name ?? "Neznámý zákazník",
      customerPhone: customer?.phone ?? null,
      customerEmail: customer?.email ?? null,
      vehicleId: null,
      vehiclePlate: null,
      workOrderId: null,
      appointmentId: null,
      invoiceId: inv.id,
      detailHref: `/dashboard/faktury/${inv.id}`,
      suggestedMessage: `Dobrý den ${customer?.full_name ?? ""}, dovolujeme si připomenout neuhrazenou fakturu ${inv.invoice_number} na částku ${Number(inv.total ?? 0).toLocaleString("cs-CZ")} Kč se splatností ${dateFormatter.format(new Date(inv.due_date))}. Pokud již platba odešla, považujte prosím tuto zprávu za bezpředmětnou. Děkujeme, ${serviceName}.`,
      alreadyHandled: handled,
    });
  }

  const activeReminders = candidates
    .filter((c) => !c.alreadyHandled)
    .sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);

  const history: ReminderLogEntry[] = logRows.slice(0, 100).map((row) => {
    const cust = getSingle(row.customer);
    const veh = getSingle(row.vehicle);
    return {
      id: row.id,
      reminder_type: row.reminder_type,
      channel: row.channel,
      recipient: row.recipient,
      message: row.message,
      status: row.status,
      target_date: row.target_date,
      created_at: row.created_at,
      customer_name: cust?.full_name ?? null,
      vehicle_plate: veh?.license_plate ? formatLicensePlate(veh.license_plate) : null,
    };
  });

  const summary = {
    totalActive: activeReminders.length,
    stkCount: activeReminders.filter((r) => r.category === "stk").length,
    serviceCount: activeReminders.filter((r) => r.category === "service").length,
    appointmentAndReviewCount: activeReminders.filter(
      (r) => r.category === "appointment" || r.category === "review"
    ).length,
    overdueInvoicesCount: activeReminders.filter((r) => r.category === "invoice").length,
  };

  return {
    serviceName,
    servicePhone,
    settings: autopilotSettings,
    activeReminders,
    history,
    summary,
  };
}
