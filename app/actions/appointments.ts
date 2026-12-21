"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database, TableRow } from "@/lib/database.types";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

type Appointment = TableRow<"appointments">;
type SupabaseMessageError = { message: string } | null;

type AppointmentSingleResult = Promise<{ data: Appointment | null; error: SupabaseMessageError }>;
type AppointmentDeleteResult = Promise<{ error: SupabaseMessageError }>;

export type AppointmentActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

async function getAuthenticatedContext() {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, userId: null as string | null, error: "Uživatel není přihlášen." };
  }

  const check = await assertWorkshopWriteAccess(supabase, user.id);
  if (!check.allowed) {
    return { supabase, userId: null as string | null, error: check.error };
  }

  return { supabase, userId: check.access.tenantUserId, error: null as string | null };
}

async function validateOwnership(
  supabase: ReturnType<typeof createServerActionClient<Database>>,
  userId: string,
  customerId?: string | null,
  vehicleId?: string | null,
  workOrderId?: string | null
) {
  if (customerId) {
    const { data } = await supabase
      .from("customers")
      .select("id")
      .eq("id", customerId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return "Zákazník nebyl nalezen.";
  }

  if (vehicleId) {
    const { data } = await supabase
      .from("vehicles")
      .select("id")
      .eq("id", vehicleId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return "Vozidlo nebylo nalezeno.";
  }

  if (workOrderId) {
    const { data } = await supabase
      .from("work_orders")
      .select("id")
      .eq("id", workOrderId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return "Zakázka nebyla nalezena.";
  }

  return null;
}

function parseDateInput(value: string, fieldLabel: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { value: null as Date | null, error: `Pole '${fieldLabel}' nemá platné datum a čas.` };
  }
  return { value: date, error: null as string | null };
}

function revalidateCalendarPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/kalendar");
}

function getAppointmentsTable(supabase: ReturnType<typeof createServerActionClient<Database>>) {
  return supabase.from("appointments") as unknown as {
    insert: (values: Record<string, unknown>) => {
      select: (query: string) => { single: () => AppointmentSingleResult };
    };
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          select: (query: string) => { single: () => AppointmentSingleResult };
        };
      };
    };
    delete: () => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => AppointmentDeleteResult;
      };
    };
  };
}

export async function createAppointment(formData: FormData): Promise<AppointmentActionResult<Appointment>> {
  const appointmentType = String(formData.get("appointment_type") ?? "intake").trim() as Appointment["appointment_type"];
  const customerId = String(formData.get("customer_id") ?? "").trim() || null;
  const vehicleId = String(formData.get("vehicle_id") ?? "").trim() || null;
  const workOrderId = String(formData.get("work_order_id") ?? "").trim() || null;
  const assignedTo = String(formData.get("assigned_to") ?? "").trim() || null;
  const title = String(formData.get("title") ?? "").trim();
  const startTimeRaw = String(formData.get("start_time") ?? "").trim();
  const endTimeRaw = String(formData.get("end_time") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim() || null;

  if (!title || !startTimeRaw || !endTimeRaw) {
    return { success: false, error: "Vyplňte název, začátek a konec termínu." };
  }
  if (!["intake", "diagnosis", "pickup", "blocked", "other"].includes(appointmentType)) {
    return { success: false, error: "Neplatný typ termínu." };
  }
  if (appointmentType !== "blocked" && (!customerId || !vehicleId)) {
    return { success: false, error: "Pro tento typ termínu vyberte zákazníka i vozidlo." };
  }

  const startTimeResult = parseDateInput(startTimeRaw, "Začátek");
  const endTimeResult = parseDateInput(endTimeRaw, "Konec");
  if (!startTimeResult.value || !endTimeResult.value) {
    return { success: false, error: startTimeResult.error ?? endTimeResult.error ?? "Neplatné datum termínu." };
  }
  if (endTimeResult.value <= startTimeResult.value) {
    return { success: false, error: "Čas konce musí být později než čas začátku." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const ownershipError = await validateOwnership(supabase, userId, customerId, vehicleId, workOrderId);
  if (ownershipError) {
    return { success: false, error: ownershipError };
  }

  const appointmentsTable = getAppointmentsTable(supabase);
  const { data, error } = await appointmentsTable
    .insert({
      user_id: userId,
      appointment_type: appointmentType,
      customer_id: customerId,
      vehicle_id: vehicleId,
      work_order_id: workOrderId,
      assigned_to: assignedTo,
      title,
      start_time: startTimeResult.value.toISOString(),
      end_time: endTimeResult.value.toISOString(),
      notes,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Termín se nepodařilo vytvořit." };
  }

  revalidateCalendarPaths();
  return { success: true, data };
}

export async function updateAppointment(
  id: string,
  formData: FormData
): Promise<AppointmentActionResult<Appointment>> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor termínu." };
  }

  const appointmentType = String(formData.get("appointment_type") ?? "intake").trim() as Appointment["appointment_type"];
  const customerId = String(formData.get("customer_id") ?? "").trim() || null;
  const vehicleId = String(formData.get("vehicle_id") ?? "").trim() || null;
  const workOrderId = String(formData.get("work_order_id") ?? "").trim() || null;
  const assignedTo = String(formData.get("assigned_to") ?? "").trim() || null;
  const title = String(formData.get("title") ?? "").trim();
  const startTimeRaw = String(formData.get("start_time") ?? "").trim();
  const endTimeRaw = String(formData.get("end_time") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim() || null;

  if (!title || !startTimeRaw || !endTimeRaw) {
    return { success: false, error: "Vyplňte název, začátek a konec termínu." };
  }
  if (!["intake", "diagnosis", "pickup", "blocked", "other"].includes(appointmentType)) {
    return { success: false, error: "Neplatný typ termínu." };
  }
  if (appointmentType !== "blocked" && (!customerId || !vehicleId)) {
    return { success: false, error: "Pro tento typ termínu vyberte zákazníka i vozidlo." };
  }

  const startTimeResult = parseDateInput(startTimeRaw, "Začátek");
  const endTimeResult = parseDateInput(endTimeRaw, "Konec");
  if (!startTimeResult.value || !endTimeResult.value) {
    return { success: false, error: startTimeResult.error ?? endTimeResult.error ?? "Neplatné datum termínu." };
  }
  if (endTimeResult.value <= startTimeResult.value) {
    return { success: false, error: "Čas konce musí být později než čas začátku." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const ownershipError = await validateOwnership(supabase, userId, customerId, vehicleId, workOrderId);
  if (ownershipError) {
    return { success: false, error: ownershipError };
  }

  const appointmentsTable = getAppointmentsTable(supabase);
  const { data, error } = await appointmentsTable
    .update({
      appointment_type: appointmentType,
      customer_id: customerId,
      vehicle_id: vehicleId,
      work_order_id: workOrderId,
      assigned_to: assignedTo,
      title,
      start_time: startTimeResult.value.toISOString(),
      end_time: endTimeResult.value.toISOString(),
      notes,
    })
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Termín se nepodařilo upravit." };
  }

  revalidateCalendarPaths();
  return { success: true, data };
}

export async function updateAppointmentTime(
  id: string,
  startTime: string,
  endTime: string
): Promise<AppointmentActionResult<Appointment>> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor termínu." };
  }

  const startTimeResult = parseDateInput(startTime, "Začátek");
  const endTimeResult = parseDateInput(endTime, "Konec");
  if (!startTimeResult.value || !endTimeResult.value) {
    return { success: false, error: startTimeResult.error ?? endTimeResult.error ?? "Neplatné datum termínu." };
  }
  if (endTimeResult.value <= startTimeResult.value) {
    return { success: false, error: "Čas konce musí být později než čas začátku." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const appointmentsTable = getAppointmentsTable(supabase);
  const { data, error } = await appointmentsTable
    .update({
      start_time: startTimeResult.value.toISOString(),
      end_time: endTimeResult.value.toISOString(),
    })
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Termín se nepodařilo přesunout." };
  }

  revalidateCalendarPaths();
  return { success: true, data };
}

export async function deleteAppointment(id: string): Promise<AppointmentActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor termínu." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const appointmentsTable = getAppointmentsTable(supabase);
  const { error } = await appointmentsTable.delete().eq("id", id).eq("user_id", userId);
  if (error) {
    return { success: false, error: error.message };
  }

  revalidateCalendarPaths();
  return { success: true };
}

export async function acceptVehicle(appointmentId: string): Promise<{ success: boolean; error?: string; workOrderId?: string }> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Nepřihlášen" };

  const { data: appt } = await supabase
    .from("appointments")
    .select("id, title, customer_id, vehicle_id, vehicle:vehicles(customer_id)")
    .eq("id", appointmentId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!appt) return { success: false, error: "Termín nenalezen" };

  const apptRow = appt as unknown as {
    id: string;
    title?: string | null;
    customer_id?: string | null;
    vehicle_id?: string | null;
    vehicle?: { customer_id?: string | null } | Array<{ customer_id?: string | null }> | null;
  };

  const vehicle = Array.isArray(apptRow.vehicle) ? apptRow.vehicle[0] : apptRow.vehicle;
  const customerId = apptRow.customer_id ?? vehicle?.customer_id ?? null;
  const vehicleId = apptRow.vehicle_id ?? null;

  if (!customerId || !vehicleId) return { success: false, error: "Vozidlo nebo zákazník chybí" };

  const { data: createdOrder, error: insertError } = await supabase
    .from("work_orders")
    .insert({
      user_id: userId,
      customer_id: customerId,
      vehicle_id: vehicleId,
      title: apptRow.title || "Servisní zakázka",
      status: "received",
    } as never)
    .select("id")
    .single();

  if (insertError || !createdOrder) {
    return { success: false, error: insertError?.message ?? "Zakázku se nepodařilo vytvořit." };
  }

  const workOrderId = (createdOrder as { id: string }).id;
  await Promise.all([
    supabase.from("work_order_status_logs").insert({
      work_order_id: workOrderId,
      user_id: userId,
      from_status: null,
      to_status: "received",
    } as never),
    supabase
      .from("appointments")
      .update({ work_order_id: workOrderId } as never)
      .eq("id", appointmentId)
      .eq("user_id", userId),
  ]);

  revalidateCalendarPaths();
  revalidatePath("/dashboard/zakazky");
  return { success: true, workOrderId };
}

export async function updateBookingRequestStatus(
  bookingId: string,
  status: "confirmed" | "cancelled"
): Promise<{ success: boolean; error?: string }> {
  if (!bookingId) return { success: false, error: "Chybí ID rezervace." };
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const rawSupabase = supabase as unknown as {
    from: (table: string) => {
      select: (q: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            maybeSingle: () => Promise<{ data: { id: string; appointment_id: string | null } | null }>;
          };
        };
      };
      update: (v: Record<string, unknown>) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => Promise<{ error: { message: string } | null }>;
        };
      };
    };
  };

  const { data: booking } = await rawSupabase
    .from("booking_requests")
    .select("id, appointment_id")
    .eq("id", bookingId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!booking) return { success: false, error: "Online rezervace nebyla nalezena." };

  const { error } = await rawSupabase
    .from("booking_requests")
    .update({ status })
    .eq("id", bookingId)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  // When dismissing/cancelling a booking request, also remove its auto-created calendar appointment
  if (status === "cancelled" && booking.appointment_id) {
    await supabase
      .from("appointments")
      .delete()
      .eq("id", booking.appointment_id)
      .eq("user_id", userId);
  }

  revalidateCalendarPaths();
  return { success: true };
}

export async function convertBookingRequestToWorkOrder(
  bookingId: string
): Promise<{ success: boolean; error?: string; workOrderId?: string }> {
  if (!bookingId) return { success: false, error: "Chybí ID rezervace." };
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const rawSupabase = supabase as unknown as {
    from: (table: string) => {
      select: (q: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            maybeSingle: () => Promise<{
              data: {
                id: string;
                customer_id: string | null;
                vehicle_id: string | null;
                appointment_id: string | null;
                service_type: string;
                note: string | null;
                preferred_date: string;
              } | null;
            }>;
          };
        };
      };
      update: (v: Record<string, unknown>) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => Promise<{ error: { message: string } | null }>;
        };
      };
    };
  };

  const { data: booking } = await rawSupabase
    .from("booking_requests")
    .select("id, customer_id, vehicle_id, appointment_id, service_type, note, preferred_date")
    .eq("id", bookingId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!booking) return { success: false, error: "Online rezervace nebyla nalezena." };
  if (!booking.customer_id || !booking.vehicle_id) {
    return { success: false, error: "Rezervace nemá přiřazeného zákazníka nebo vozidlo." };
  }

  const { data: createdOrder, error: orderError } = await supabase
    .from("work_orders")
    .insert({
      user_id: userId,
      customer_id: booking.customer_id,
      vehicle_id: booking.vehicle_id,
      title: booking.service_type || "Online rezervace",
      description: booking.note || null,
      status: "received",
      scheduled_date: booking.preferred_date || null,
    } as never)
    .select("id")
    .single();

  if (orderError || !createdOrder) {
    return { success: false, error: orderError?.message ?? "Zakázku se nepodařilo vytvořit." };
  }

  const workOrderId = (createdOrder as { id: string }).id;
  await Promise.all([
    supabase.from("work_order_status_logs").insert({
      work_order_id: workOrderId,
      user_id: userId,
      from_status: null,
      to_status: "received",
    } as never),
    rawSupabase
      .from("booking_requests")
      .update({ status: "converted" })
      .eq("id", bookingId)
      .eq("user_id", userId),
    booking.appointment_id
      ? supabase
          .from("appointments")
          .update({ work_order_id: workOrderId } as never)
          .eq("id", booking.appointment_id)
          .eq("user_id", userId)
      : Promise.resolve(),
  ]);

  revalidateCalendarPaths();
  revalidatePath("/dashboard/zakazky");
  return { success: true, workOrderId };
}
