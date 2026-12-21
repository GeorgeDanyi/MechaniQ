import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import {
  CalendarPageContent,
  type CalendarAppointment,
  type PendingBookingRequestItem,
} from "@/components/calendar/calendar-page-content";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

function getSingle<T>(value: T | T[] | null) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function toDateKey(value: string | null | undefined) {
  if (!value) return null;
  return value.slice(0, 10);
}

function getTodayDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default async function KalendarPage({
  searchParams,
}: {
  searchParams?: { reschedule?: string };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const [
    { data: appointmentsData },
    { data: workOrdersCalendarData },
    { data: customersData },
    { data: vehiclesData },
    { data: workOrdersData },
    { data: profileData },
    { data: mechanicsData },
    { data: workingHoursData },
    { data: pendingBookingsData },
  ] =
    await Promise.all([
      supabase
        .from("appointments")
        .select(
          "id, appointment_type, title, start_time, end_time, notes, customer_id, vehicle_id, work_order_id, assigned_to, customer:customers(full_name, phone), vehicle:vehicles(license_plate, make, model), work_order:work_orders(order_number, title)"
        )
        .eq("user_id", tenantId)
        .order("start_time", { ascending: true }),
      supabase
        .from("work_orders")
        .select(`
          id,
          order_number,
          title,
          status,
          assigned_to,
          estimated_completion,
          scheduled_date,
          created_at,
          updated_at,
          pickup_scheduled_at,
          customer:customers(full_name, phone),
          vehicle:vehicles(license_plate, make, model)
        `)
        .eq("user_id", tenantId)
        .order("estimated_completion", { ascending: true }),
      supabase
        .from("customers")
        .select("id, full_name")
        .eq("user_id", tenantId)
        .order("full_name"),
      supabase
        .from("vehicles")
        .select("id, customer_id, license_plate, make, model")
        .eq("user_id", tenantId)
        .order("license_plate"),
      supabase
        .from("work_orders")
        .select("id, customer_id, order_number, title")
        .eq("user_id", tenantId)
        .order("updated_at", { ascending: false }),
      supabase.from("profiles").select("business_name, full_name").eq("id", tenantId).maybeSingle(),
      supabase.from("mechanics").select("id, name, is_me").eq("user_id", tenantId).order("name"),
      supabase
        .from("working_hours")
        .select("weekday, is_closed, opens_at, closes_at")
        .eq("user_id", tenantId)
        .order("weekday", { ascending: true }),
      (supabase as unknown as {
        from: (table: string) => {
          select: (q: string) => {
            eq: (c: string, v: string) => {
              eq: (c: string, v: string) => {
                order: (c: string, o: { ascending: boolean }) => Promise<{ data: PendingBookingRequestItem[] | null }>;
              };
            };
          };
        };
      })
        .from("booking_requests")
        .select(
          "id, customer_name, customer_phone, customer_email, license_plate, vehicle_info, service_type, preferred_date, preferred_time, note, created_at"
        )
        .eq("user_id", tenantId)
        .eq("status", "new")
        .order("created_at", { ascending: false }),
    ]);

  const calendarWorkOrdersRaw = (workOrdersCalendarData ?? []) as Array<Record<string, unknown>>;
  const doneOrDeliveredIds = calendarWorkOrdersRaw
    .filter((item) => {
      const status = String(item.status ?? "");
      return status === "done" || status === "delivered";
    })
    .map((item) => String(item.id ?? ""))
    .filter(Boolean);

  const statusLogClosedAtByOrderId = new Map<string, string>();
  if (doneOrDeliveredIds.length > 0) {
    const { data: logsData } = await supabase
      .from("work_order_status_logs")
      .select("work_order_id, to_status, created_at")
      .in("work_order_id", doneOrDeliveredIds)
      .in("to_status", ["done", "delivered"])
      .order("created_at", { ascending: false });

    for (const log of (logsData ?? []) as Array<{ work_order_id: string; created_at: string }>) {
      if (!statusLogClosedAtByOrderId.has(log.work_order_id)) {
        statusLogClosedAtByOrderId.set(log.work_order_id, log.created_at);
      }
    }
  }

  const odlozenoIds = calendarWorkOrdersRaw
    .filter((item) => String(item.status ?? "") === "odlozeno")
    .map((item) => String(item.id ?? ""))
    .filter(Boolean);
  const noShowDateByOrderId = new Map<string, string>();
  if (odlozenoIds.length > 0) {
    const { data: noShowLogs } = await supabase
      .from("work_order_status_logs")
      .select("work_order_id, to_status, created_at")
      .in("work_order_id", odlozenoIds)
      .eq("to_status", "odlozeno")
      .order("created_at", { ascending: false });
    for (const log of (noShowLogs ?? []) as Array<{ work_order_id: string; created_at: string }>) {
      if (!noShowDateByOrderId.has(log.work_order_id)) {
        noShowDateByOrderId.set(log.work_order_id, log.created_at);
      }
    }
  }

  const rescheduleOrderId = searchParams?.reschedule ?? null;
  let rescheduleOrder: {
    id: string;
    customer_id: string | null;
    vehicle_id: string | null;
    customer_name: string | null;
    vehicle_plate: string | null;
    vehicle_make: string | null;
    vehicle_model: string | null;
    title: string | null;
    order_number: string | null;
  } | null = null;

  if (rescheduleOrderId) {
    const { data: ro } = await supabase
      .from("work_orders")
      .select("id, customer_id, vehicle_id, order_number, title, customer:customers(full_name), vehicle:vehicles(license_plate, make, model)")
      .eq("id", rescheduleOrderId)
      .eq("user_id", tenantId)
      .maybeSingle();

    if (ro) {
      const roData = ro as {
        id: string;
        customer_id?: string | null;
        vehicle_id?: string | null;
        order_number?: string | null;
        title?: string | null;
        customer?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null;
        vehicle?:
          | { license_plate?: string | null; make?: string | null; model?: string | null }
          | Array<{ license_plate?: string | null; make?: string | null; model?: string | null }>
          | null;
      };
      const roCust = Array.isArray(roData.customer) ? roData.customer[0] : roData.customer;
      const roVeh = Array.isArray(roData.vehicle) ? roData.vehicle[0] : roData.vehicle;
      rescheduleOrder = {
        id: roData.id,
        customer_id: roData.customer_id ?? null,
        vehicle_id: roData.vehicle_id ?? null,
        order_number: roData.order_number ?? null,
        title: roData.title ?? null,
        customer_name: roCust?.full_name ?? null,
        vehicle_plate: roVeh?.license_plate ?? null,
        vehicle_make: roVeh?.make ?? null,
        vehicle_model: roVeh?.model ?? null,
      };
    }
  }

  const appointments: CalendarAppointment[] = ((appointmentsData ?? []) as Array<Record<string, unknown>>).map((item) => {
    const vehicle = getSingle(item.vehicle) as { license_plate?: string; make?: string | null; model?: string | null } | null;
    const customer = getSingle(item.customer) as { full_name?: string; phone?: string | null } | null;
    const workOrder = getSingle(item.work_order) as { order_number?: string | null; title?: string } | null;

    return {
      id: String(item.id ?? ""),
      appointment_type: String(item.appointment_type ?? "other") as CalendarAppointment["appointment_type"],
      title: String(item.title ?? ""),
      start_time: String(item.start_time ?? ""),
      end_time: String(item.end_time ?? ""),
      notes: typeof item.notes === "string" ? item.notes : null,
      customer_id: typeof item.customer_id === "string" ? item.customer_id : null,
      vehicle_id: typeof item.vehicle_id === "string" ? item.vehicle_id : null,
      work_order_id: typeof item.work_order_id === "string" ? item.work_order_id : null,
      customer_name: customer?.full_name ?? null,
      customer_phone: customer?.phone ?? null,
      vehicle_plate: vehicle?.license_plate ?? null,
      vehicle_model: [vehicle?.make, vehicle?.model].filter(Boolean).join(" ") || null,
      work_order_label: workOrder ? `${workOrder.order_number ?? "Zakázka"} · ${workOrder.title ?? ""}` : null,
      assigned_to: typeof item.assigned_to === "string" ? item.assigned_to : null,
    };
  });
  const customers = (customersData ?? []) as Array<{ id: string; full_name: string }>;
  const vehicles = (vehiclesData ?? []) as Array<{
    id: string;
    customer_id: string;
    license_plate: string;
    make: string | null;
    model: string | null;
  }>;
  const workOrders = (workOrdersData ?? []) as Array<{
    id: string;
    customer_id: string;
    order_number: string | null;
    title: string;
  }>;
  const todayDateKey = getTodayDateKey();
  const workOrdersForCalendar = calendarWorkOrdersRaw.map((item) => {
    const vehicle = getSingle(item.vehicle) as { license_plate?: string; make?: string | null; model?: string | null } | null;
    const customer = getSingle(item.customer) as { full_name?: string; phone?: string | null } | null;
    const id = String(item.id ?? "");
    const status = String(item.status ?? "");
    const scheduledDate = typeof item.scheduled_date === "string" ? item.scheduled_date : null;
    const createdAt = typeof item.created_at === "string" ? item.created_at : null;
    const updatedAt = typeof item.updated_at === "string" ? item.updated_at : null;
    const estimatedCompletion = typeof item.estimated_completion === "string" ? item.estimated_completion : null;
    const pickupScheduledAt = typeof item.pickup_scheduled_at === "string" ? item.pickup_scheduled_at : null;
    const startDateKey = toDateKey(scheduledDate) ?? toDateKey(createdAt) ?? todayDateKey;

    let endDateKey = todayDateKey;
    if (status === "done" || status === "delivered") {
      endDateKey =
        toDateKey(statusLogClosedAtByOrderId.get(id)) ??
        toDateKey(updatedAt) ??
        toDateKey(estimatedCompletion) ??
        startDateKey;
    } else {
      const pickupDateKey = toDateKey(pickupScheduledAt);
      endDateKey = pickupDateKey && pickupDateKey > todayDateKey ? pickupDateKey : todayDateKey;
    }

    if (endDateKey < startDateKey) {
      endDateKey = startDateKey;
    }

    return {
      id,
      order_number: typeof item.order_number === "string" ? item.order_number : null,
      title: typeof item.title === "string" ? item.title : null,
      status,
      assigned_to: typeof item.assigned_to === "string" ? item.assigned_to : null,
      estimated_completion: estimatedCompletion,
      scheduled_date: scheduledDate,
      created_at: createdAt,
      updated_at: updatedAt,
      pickup_scheduled_at: typeof item.pickup_scheduled_at === "string" ? item.pickup_scheduled_at : null,
      noShowDateKey:
        status === "odlozeno"
          ? (toDateKey(noShowDateByOrderId.get(id)) ?? toDateKey(createdAt) ?? startDateKey)
          : null,
      barPeriod: {
        start: startDateKey,
        end: endDateKey,
      },
      customer_name: customer?.full_name ?? null,
      customer_phone: customer?.phone ?? null,
      vehicle_plate: vehicle?.license_plate ?? null,
      vehicle_model: [vehicle?.make, vehicle?.model].filter(Boolean).join(" ") || null,
    };
  });
  const mechanicsRows = (mechanicsData ?? []) as Array<{ id: string; name: string; is_me: boolean }>;
  const mechanicNames: string[] = mechanicsRows.map((m) => m.name).sort();
  const currentMechanicName: string | null = mechanicsRows.find((m) => m.is_me)?.name ?? null;
  const workingHours = (workingHoursData ?? []) as Array<{
    weekday: number;
    is_closed: boolean;
    opens_at: string | null;
    closes_at: string | null;
  }>;

  return (
    <CalendarPageContent
      initialAppointments={appointments}
      customers={customers}
      vehicles={vehicles}
      workOrders={workOrders}
      workOrdersCalendar={workOrdersForCalendar}
      mechanicNames={mechanicNames}
      businessName={((profileData as { business_name?: string } | null)?.business_name ?? "Autoservis")}
      currentUserName={currentMechanicName}
      workingHours={workingHours.map((row) => ({
        weekday: Number(row.weekday),
        is_closed: Boolean(row.is_closed),
        opens_at: row.opens_at,
        closes_at: row.closes_at,
      }))}
      rescheduleOrder={rescheduleOrder}
      pendingBookings={(pendingBookingsData ?? []) as PendingBookingRequestItem[]}
    />
  );
}
