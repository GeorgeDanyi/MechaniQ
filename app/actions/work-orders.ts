"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database, TableRow } from "@/lib/database.types";
import { parseDamageMarkers } from "@/lib/intake-types";
import { isSafeSignatureDataUrl } from "@/lib/media-validation";
import { hasSmsPlanAccess, sendSMS } from "@/lib/sms";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";
import {
  formatSmsPrice,
  renderSmsTemplatePreview,
  type SmsTemplateTrigger,
} from "@/lib/sms-templates";

type WorkOrder = TableRow<"work_orders">;
type WorkOrderItem = TableRow<"work_order_items">;
type WorkOrderNote = TableRow<"work_order_notes">;
type WorkOrderStatusLog = TableRow<"work_order_status_logs">;

export type WorkOrderActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
  sms?: {
    status: "sent" | "skipped" | "failed";
    reason?: string;
    templateTrigger?: SmsTemplateTrigger;
    messageId?: string;
  };
};

export type CreateWorkOrderResult = {
  id: string;
  order_number: string;
};

export type WorkOrderDetailData = {
  order: WorkOrder;
  items: WorkOrderItem[];
  logs: WorkOrderStatusLog[];
};

const statusLabel: Record<string, string> = {
  received: "Přijato",
  diagnosis: "Diagnostika",
  waiting_parts: "Čekající na díly",
  waiting_customer: "Čekající na zákazníka",
  in_progress: "Opravuje se",
  done: "Hotovo",
  delivered: "Vydáno",
  odlozeno: "Odloženo",
  pozastaveno: "Pozastaveno",
  zruseno: "Zrušeno",
};

function getSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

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

async function touchWorkOrder(
  supabase: ReturnType<typeof createServerActionClient<Database>>,
  id: string,
  userId: string
) {
  await supabase
    .from("work_orders")
    .update({ updated_at: new Date().toISOString() } as never)
    .eq("id", id)
    .eq("user_id", userId);
}

async function syncWorkOrderTotalPrice(
  supabase: ReturnType<typeof createServerActionClient<Database>>,
  workOrderId: string,
  userId: string
) {
  const { data: items } = await supabase
    .from("work_order_items")
    .select("quantity, unit_price, total_price")
    .eq("work_order_id", workOrderId);

  const typedItems = (items ?? []) as Array<{
    quantity: number | null;
    unit_price: number | null;
    total_price: number | null;
  }>;

  const computedTotal = Number(
    typedItems
      .reduce((sum, item) => {
        const lineTotal =
          item.total_price !== null && item.total_price !== undefined
            ? Number(item.total_price)
            : Number(item.quantity ?? 0) * Number(item.unit_price ?? 0);
        return sum + (Number.isFinite(lineTotal) ? lineTotal : 0);
      }, 0)
      .toFixed(2)
  );

  await supabase
    .from("work_orders")
    .update({
      total_price: computedTotal,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);
}

async function sendOrderDoneSmsIfEnabled(
  supabase: ReturnType<typeof createServerActionClient<Database>>,
  userId: string,
  workOrderId: string
) {
  try {
    const [{ data: orderData }, { data: profile }, { data: doneTemplate }] = await Promise.all([
      supabase
        .from("work_orders")
        .select(
          "order_number, total_price, customer_id, customer:customers(id, full_name, phone), vehicle:vehicles(license_plate)"
        )
        .eq("id", workOrderId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.from("profiles").select("plan, sms_credits, business_name, full_name").eq("id", userId).maybeSingle(),
      supabase
        .from("sms_templates")
        .select("id, message")
        .eq("user_id", userId)
        .eq("trigger", "order_done")
        .eq("is_active", true)
        .maybeSingle(),
    ]);

    const typedOrder = orderData as unknown as {
      order_number?: string | null;
      total_price?: number | null;
      customer_id?: string | null;
      customer?: { id?: string; full_name?: string | null; phone?: string | null } | Array<{ id?: string; full_name?: string | null; phone?: string | null }> | null;
      vehicle?: { license_plate?: string | null } | Array<{ license_plate?: string | null }> | null;
    } | null;
    const typedProfile = profile as { plan?: string | null; sms_credits?: number | null; business_name?: string | null; full_name?: string | null } | null;
    const typedTemplate = doneTemplate as { id?: string; message?: string | null } | null;

    const customer = getSingle(typedOrder?.customer);
    const phone = customer?.phone?.trim();
    if (!phone || !hasSmsPlanAccess(typedProfile?.plan, typedProfile?.sms_credits) || !typedTemplate?.message) {
      return;
    }

    const vehicle = getSingle(typedOrder?.vehicle);
    const message = renderSmsTemplatePreview(typedTemplate.message, {
      spz: vehicle?.license_plate ?? "",
      cislo_zakazky: typedOrder?.order_number ?? "",
      cena: typedOrder?.total_price != null ? String(Math.round(Number(typedOrder.total_price))) : "",
      nazev_servisu: typedProfile?.business_name ?? typedProfile?.full_name ?? "",
      jmeno: customer?.full_name ?? "",
      datum: "",
      cas: "",
    });

    await sendSMS(phone, message, {
      userId,
      workOrderId,
      customerId: typedOrder?.customer_id ?? customer?.id ?? null,
    });
  } catch {
    // SMS chyba neblokuje změnu stavu
  }
}

export async function touchWorkOrderUpdatedAt(
  id: string
): Promise<WorkOrderActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  await touchWorkOrder(supabase, id, userId);
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true };
}

export async function updateWorkOrderMechanic(
  id: string,
  assignedTo: string
): Promise<WorkOrderActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { error } = await supabase
    .from("work_orders")
    .update({
      assigned_to: assignedTo.trim() || null,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", id)
    .eq("user_id", userId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath("/dashboard/kalendar");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true };
}

export async function updateWorkOrderItem(
  id: string,
  workOrderId: string,
  input: {
    item_type: WorkOrderItem["item_type"];
    name: string;
    quantity: number;
    unit_price: number;
    cost_price?: number | null;
  }
): Promise<WorkOrderActionResult<WorkOrderItem>> {
  if (!id || !workOrderId) {
    return { success: false, error: "Chybí identifikátor položky nebo zakázky." };
  }
  const name = input.name.trim();
  const quantity = Number(input.quantity);
  const unitPrice = Number(input.unit_price);
  const costPrice =
    input.cost_price !== undefined && input.cost_price !== null && Number.isFinite(Number(input.cost_price))
      ? Number(input.cost_price)
      : null;

  if (!name) return { success: false, error: "Název položky je povinný." };
  if (!["labor", "part"].includes(input.item_type)) {
    return { success: false, error: "Typ položky musí být práce nebo díl." };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { success: false, error: "Množství musí být kladné číslo." };
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return { success: false, error: "Cena musí být nezáporné číslo." };
  }
  if (costPrice !== null && costPrice < 0) {
    return { success: false, error: "Nákupní cena nesmí být záporná." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { data: existingOrder } = await supabase
    .from("work_orders")
    .select("id")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!existingOrder) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  const { data: existingItem } = await supabase
    .from("work_order_items")
    .select("id, quantity, inventory_item_id")
    .eq("id", id)
    .eq("work_order_id", workOrderId)
    .maybeSingle();
  if (!existingItem) {
    return { success: false, error: "Položka nebyla nalezena." };
  }

  const typedExisting = existingItem as {
    id: string;
    quantity: number | null;
    inventory_item_id: string | null;
  };
  const oldQty = Number(typedExisting.quantity ?? 0);
  const totalPrice = Number((quantity * unitPrice).toFixed(2));

  const { data, error } = await supabase
    .from("work_order_items")
    .update({
      item_type: input.item_type,
      name,
      quantity,
      unit_price: unitPrice,
      total_price: totalPrice,
      cost_price: costPrice,
    } as never)
    .eq("id", id)
    .eq("work_order_id", workOrderId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Položku se nepodařilo upravit." };
  }

  // Adjust linked inventory atomically by the difference in quantity
  const qtyDiff = Number((quantity - oldQty).toFixed(2));
  if (typedExisting.inventory_item_id && qtyDiff !== 0) {
    const rpc = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    await rpc.rpc("adjust_inventory_stock_atomic", {
      p_item_id: typedExisting.inventory_item_id,
      p_delta: -qtyDiff,
      p_reason: "Úprava množství v zakázce",
      p_work_order_id: workOrderId,
    });
    revalidatePath("/dashboard/sklad");
  }

  await syncWorkOrderTotalPrice(supabase, workOrderId, userId);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/dashboard/statistiky");
  return { success: true, data: data as WorkOrderItem };
}

export async function updateWorkOrderDescription(
  id: string,
  title: string,
  description: string
): Promise<WorkOrderActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zakázky." };
  }

  const normalizedTitle = title.trim();
  if (!normalizedTitle) {
    return { success: false, error: "Název zakázky nesmí být prázdný." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { error } = await supabase
    .from("work_orders")
    .update({
      title: normalizedTitle,
      description: description.trim() || null,
    } as never)
    .eq("id", id)
    .eq("user_id", userId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true };
}


export async function updatePickupScheduledAt(
  id: string,
  pickupScheduledAt: string
): Promise<WorkOrderActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { error } = await supabase
    .from("work_orders")
    .update({
      pickup_scheduled_at: pickupScheduledAt.trim() || null,
    } as never)
    .eq("id", id)
    .eq("user_id", userId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true };
}


export async function updateWorkOrderStatus(
  id: string,
  status: WorkOrder["status"]
): Promise<WorkOrderActionResult<WorkOrder>> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { data: currentOrder } = await supabase
    .from("work_orders")
    .select("status, timer_is_running, timer_started_at, timer_total_seconds")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const currentRow = currentOrder as {
    status?: string | null;
    timer_is_running?: boolean | null;
    timer_started_at?: string | null;
    timer_total_seconds?: number | null;
  } | null;

  const updatePayload: Record<string, unknown> = { status };
  if (status === "done") {
    updatePayload.estimated_completion = new Date().toISOString();
  }
  if (status !== "done" && status !== "delivered") {
    updatePayload.estimated_completion = null;
  }

  // Auto-pause running mechanic timer when closing or cancelling a work order
  if ((status === "done" || status === "delivered" || status === "zruseno") && currentRow?.timer_is_running) {
    const startedMs = currentRow.timer_started_at ? new Date(currentRow.timer_started_at).getTime() : NaN;
    const elapsedSeconds = Number.isFinite(startedMs) ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000)) : 0;
    updatePayload.timer_is_running = false;
    updatePayload.timer_started_at = null;
    updatePayload.timer_total_seconds = Number(currentRow.timer_total_seconds ?? 0) + elapsedSeconds;
  }

  const { data, error } = await supabase
    .from("work_orders")
    .update(updatePayload as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nepodařilo se změnit stav zakázky." };
  }

  const fromStatus = currentRow?.status ?? null;

  // Restock deducted inventory items when transitioning to cancelled ('zruseno')
  if (status === "zruseno" && fromStatus !== "zruseno") {
    const { data: deductedItems } = await supabase
      .from("work_order_items")
      .select("inventory_item_id, quantity")
      .eq("work_order_id", id)
      .not("inventory_item_id", "is", null);

    const rpcClient = supabase as unknown as {
      rpc: (fn: string, params: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    let restockedAny = false;
    for (const item of (deductedItems ?? []) as Array<{ inventory_item_id: string | null; quantity: number | null }>) {
      const qty = Number(item.quantity ?? 0);
      if (item.inventory_item_id && qty > 0) {
        await rpcClient.rpc("adjust_inventory_stock_atomic", {
          p_item_id: item.inventory_item_id,
          p_delta: qty,
        });
        restockedAny = true;
      }
    }
    if (restockedAny) revalidatePath("/dashboard/sklad");
  }
  await supabase.from("work_order_status_logs").insert({
    work_order_id: id,
    user_id: userId,
    from_status: fromStatus,
    to_status: status,
  } as never);

  await supabase.from("work_order_notes").insert({
    work_order_id: id,
    user_id: userId,
    note_type: "status_change",
    content: fromStatus
      ? `Změna stavu: ${statusLabel[fromStatus] ?? fromStatus} -> ${statusLabel[status] ?? status}`
      : `Nastaven počáteční stav: ${statusLabel[status] ?? status}`,
  } as never);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);

  if (status === "done") {
    await sendOrderDoneSmsIfEnabled(supabase, userId, id);
  }

  return { success: true, data: data as WorkOrder };
}

export async function markPartsUnavailable(
  workOrderId: string,
  note: string
): Promise<WorkOrderActionResult> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await supabase
    .from("work_orders")
    .update({ status: "waiting_customer", pause_reason: "parts_unavailable" } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: workOrderId,
    user_id: userId,
    from_status: "waiting_parts",
    to_status: "waiting_customer",
  } as never);

  if (note.trim()) {
    await supabase.from("work_order_notes").insert({
      work_order_id: workOrderId,
      user_id: userId,
      note_type: "internal",
      content: note.trim(),
    } as never);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true };
}

export async function postponeWorkOrder(
  workOrderId: string
): Promise<WorkOrderActionResult> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await supabase
    .from("work_orders")
    .update({ status: "odlozeno", scheduled_date: null } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: workOrderId,
    user_id: userId,
    from_status: "received",
    to_status: "odlozeno",
  } as never);

  await supabase.from("work_order_notes").insert({
    work_order_id: workOrderId,
    user_id: userId,
    note_type: "internal",
    content: `Zákazník nedorazil · přesunuto na jindy · ${new Intl.DateTimeFormat("cs-CZ").format(new Date())}`,
  } as never);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true };
}

export async function cancelWorkOrder(
  workOrderId: string
): Promise<WorkOrderActionResult> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: existingOrder } = await supabase
    .from("work_orders")
    .select("status")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  const currentStatus = (existingOrder as { status?: string } | null)?.status;

  const { error } = await supabase
    .from("work_orders")
    .update({ status: "zruseno" } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  // Restock any inventory parts previously deducted for this work order (only if not already cancelled)
  if (currentStatus !== "zruseno") {
    const { data: orderItems } = await supabase
      .from("work_order_items")
      .select("inventory_item_id, quantity")
      .eq("work_order_id", workOrderId);

    const rpc = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    let restockedAny = false;
    for (const item of (orderItems ?? []) as Array<{ inventory_item_id?: string | null; quantity?: number }>) {
      if (item.inventory_item_id && Number(item.quantity ?? 0) > 0) {
        await rpc.rpc("adjust_inventory_stock_atomic", {
          p_item_id: item.inventory_item_id,
          p_delta: Number(item.quantity),
          p_reason: "Vráceno na sklad (zrušení zakázky)",
          p_work_order_id: workOrderId,
        });
        restockedAny = true;
      }
    }
    if (restockedAny) revalidatePath("/dashboard/sklad");
  }

  await supabase.from("work_order_status_logs").insert({
    work_order_id: workOrderId,
    user_id: userId,
    from_status: currentStatus ?? "received",
    to_status: "zruseno",
  } as never);

  await supabase.from("work_order_notes").insert({
    work_order_id: workOrderId,
    user_id: userId,
    note_type: "internal",
    content: `Zakázka zrušena zákazníkem · ${new Intl.DateTimeFormat("cs-CZ").format(new Date())}`,
  } as never);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true };
}

export async function interruptWorkOrder(
  workOrderId: string,
  toStatus: "waiting_parts" | "waiting_customer",
  note: string
): Promise<WorkOrderActionResult> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  let appliedStatus: "waiting_parts" | "waiting_customer" | "pozastaveno" = toStatus;

  const initialUpdate = await supabase
    .from("work_orders")
    .update({
      status: toStatus,
      pause_reason: toStatus === "waiting_customer" ? "awaiting_approval" : null,
      pause_note: toStatus === "waiting_customer" ? note.trim() || null : null,
    } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  let updateError = initialUpdate.error;
  if (updateError && /pause_reason/i.test(updateError.message)) {
    const fallbackUpdate = await supabase
      .from("work_orders")
      .update({
        status: toStatus,
        pause_note: toStatus === "waiting_customer" ? note.trim() || null : null,
      } as never)
      .eq("id", workOrderId)
      .eq("user_id", userId);
    updateError = fallbackUpdate.error;
  }
  if (updateError && toStatus === "waiting_customer") {
    const legacyPauseUpdate = await supabase
      .from("work_orders")
      .update({
        status: "pozastaveno",
        pause_reason: "awaiting_approval",
        pause_note: note.trim() || null,
      } as never)
      .eq("id", workOrderId)
      .eq("user_id", userId);

    updateError = legacyPauseUpdate.error;
    if (!updateError) {
      appliedStatus = "pozastaveno";
    } else if (/pause_reason/i.test(updateError.message)) {
      const legacyFallbackUpdate = await supabase
        .from("work_orders")
        .update({ status: "pozastaveno", pause_note: note.trim() || null } as never)
        .eq("id", workOrderId)
        .eq("user_id", userId);
      updateError = legacyFallbackUpdate.error;
      if (!updateError) {
        appliedStatus = "pozastaveno";
      }
    }
  }

  if (updateError) return { success: false, error: updateError.message };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: workOrderId,
    user_id: userId,
    from_status: "in_progress",
    to_status: appliedStatus,
  } as never);

  if (note.trim()) {
    await supabase.from("work_order_notes").insert({
      work_order_id: workOrderId,
      user_id: userId,
      note_type: "internal",
      content: note.trim(),
    } as never);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true };
}

export async function completeWorkOrder(
  workOrderId: string,
  note: string
): Promise<WorkOrderActionResult> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: currentOrder } = await supabase
    .from("work_orders")
    .select("status")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  const { error } = await supabase
    .from("work_orders")
    .update({ status: "done", estimated_completion: new Date().toISOString() } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: workOrderId,
    user_id: userId,
    from_status: (currentOrder as { status?: string | null } | null)?.status ?? "in_progress",
    to_status: "done",
  } as never);

  if (note.trim()) {
    await supabase.from("work_order_notes").insert({
      work_order_id: workOrderId,
      user_id: userId,
      note_type: "internal",
      content: note.trim(),
    } as never);
  }

  await sendOrderDoneSmsIfEnabled(supabase, userId, workOrderId);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true };
}

export async function sendWorkOrderSmsFromTemplate(
  workOrderId: string,
  templateId: string
): Promise<WorkOrderActionResult<{ messageId?: string }>> {
  if (!workOrderId || !templateId) {
    return { success: false, error: "Chybí identifikátor zakázky nebo šablony." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const [{ data: profile }, { data: template }, { data: order }] = await Promise.all([
    supabase.from("profiles").select("plan, sms_credits, business_name, full_name").eq("id", userId).maybeSingle(),
    supabase
      .from("sms_templates")
      .select("id, user_id, name, trigger, message, is_active")
      .eq("id", templateId)
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("work_orders")
      .select("id, order_number, total_price, customer_id, customer:customers(id, full_name, phone), vehicle:vehicles(license_plate)")
      .eq("id", workOrderId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  const typedProfile = profile as { plan?: string | null; sms_credits?: number | null; business_name?: string | null; full_name?: string | null } | null;
  const typedTemplate = template as { id: string; message: string } | null;
  const typedOrder = order as unknown as {
    id: string;
    order_number: string | null;
    total_price: number | null;
    customer_id: string | null;
    customer: { id?: string; full_name?: string | null; phone?: string | null } | Array<{ id?: string; full_name?: string | null; phone?: string | null }> | null;
    vehicle: { license_plate?: string | null } | Array<{ license_plate?: string | null }> | null;
  } | null;

  if (!hasSmsPlanAccess(typedProfile?.plan, typedProfile?.sms_credits)) {
    return { success: false, error: "Tarif neobsahuje SMS modul ani nemáte dobité SMS kredity." };
  }
  if (!typedTemplate) {
    return { success: false, error: "Aktivní šablona nebyla nalezena." };
  }
  if (!typedOrder) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  const customer = getSingle(typedOrder.customer);
  const vehicle = getSingle(typedOrder.vehicle);
  if (!customer?.phone) {
    return { success: false, error: "Zákazník nemá vyplněné telefonní číslo." };
  }

  const smsMessage = renderSmsTemplatePreview(typedTemplate.message, {
    jmeno: customer.full_name ?? "zákazníku",
    spz: vehicle?.license_plate ?? "-",
    cislo_zakazky: typedOrder.order_number ?? "-",
    nazev_servisu: typedProfile?.business_name || typedProfile?.full_name || "MechaniQ",
    datum: new Date().toLocaleDateString("cs-CZ"),
    cas: new Date().toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" }),
    cena: formatSmsPrice(typedOrder.total_price),
  });

  const sent = await sendSMS(customer.phone, smsMessage, {
    userId,
    workOrderId,
    customerId: customer.id ?? typedOrder.customer_id ?? null,
  });

  if (!sent.success) {
    return { success: false, error: sent.error ?? "Odeslání SMS selhalo." };
  }

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/dashboard");
  return { success: true, data: { messageId: sent.messageId } };
}

export async function createWorkOrder(
  formData: FormData
): Promise<WorkOrderActionResult<CreateWorkOrderResult>> {
  const customerId = String(formData.get("customer_id") ?? "").trim();
  const vehicleId = String(formData.get("vehicle_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const scheduledDate = String(formData.get("scheduled_date") ?? "").trim();
  const pickupScheduledAt = String(formData.get("pickup_scheduled_at") ?? "").trim();
  const assignedTo = String(formData.get("assigned_to") ?? "").trim();
  const totalPriceRaw = String(formData.get("total_price") ?? "").trim();
  const totalPrice = totalPriceRaw ? Number(totalPriceRaw) : null;

  if (!customerId || !vehicleId || !title) {
    return {
      success: false,
      error: "Vyplňte povinná pole: zákazník, vozidlo a název zakázky.",
    };
  }
  if (totalPriceRaw && !Number.isFinite(totalPrice)) {
    return { success: false, error: "Odhadovaná cena musí být platné číslo." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  // Let Postgres trg_generate_work_order_number generate an atomic, collision-free per-tenant order_number
  const { data, error } = await supabase
    .from("work_orders")
    .insert({
      user_id: userId,
      customer_id: customerId,
      vehicle_id: vehicleId,
      title,
      description: description || null,
      scheduled_date: scheduledDate || null,
      pickup_scheduled_at: pickupScheduledAt || null,
      assigned_to: assignedTo || null,
      total_price: totalPrice,
      status: "received",
    } as never)
    .select("id, order_number")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nepodařilo se vytvořit zakázku." };
  }

  const created = data as { id: string; order_number: string | null };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: created.id,
    user_id: userId,
    from_status: null,
    to_status: "received",
  } as never);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  return {
    success: true,
    data: { id: created.id, order_number: created.order_number ?? "" },
  };
}

export async function createQuickIntake(
  formData: FormData
): Promise<{ success: boolean; error?: string; workOrderId?: string }> {
  const rawLicensePlate = String(formData.get("license_plate") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  if (!rawLicensePlate || !phone) {
    return { success: false, error: "Vyplňte SPZ vozidla a telefon zákazníka." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const normalizedSpz = rawLicensePlate.replace(/\s+/g, "").toUpperCase();

  const { data: existingVehicle, error: vehicleFetchError } = await supabase
    .from("vehicles")
    .select("id, customer_id")
    .eq("user_id", userId)
    .eq("license_plate", normalizedSpz)
    .maybeSingle();

  if (vehicleFetchError) {
    return { success: false, error: vehicleFetchError.message };
  }

  const typedExistingVehicle = existingVehicle as { id: string; customer_id: string | null } | null;
  let customerId = typedExistingVehicle?.customer_id ?? null;

  if (!customerId) {
    const { data: createdCustomer, error: customerCreateError } = await supabase
      .from("customers")
      .insert({
        user_id: userId,
        full_name: `Zákazník – ${normalizedSpz}`,
        phone,
      } as never)
      .select("id")
      .single();

    if (customerCreateError || !createdCustomer) {
      return { success: false, error: customerCreateError?.message ?? "Nepodařilo se vytvořit zákazníka." };
    }

    customerId = (createdCustomer as { id: string }).id;
  }

  let vehicleId = typedExistingVehicle?.id ?? null;
  if (!vehicleId) {
    const { data: createdVehicle, error: vehicleCreateError } = await supabase
      .from("vehicles")
      .insert({
        user_id: userId,
        customer_id: customerId,
        license_plate: normalizedSpz,
      } as never)
      .select("id")
      .single();

    if (vehicleCreateError || !createdVehicle) {
      return { success: false, error: vehicleCreateError?.message ?? "Nepodařilo se vytvořit vozidlo." };
    }
    vehicleId = (createdVehicle as { id: string }).id;
  } else if (!typedExistingVehicle?.customer_id) {
    await supabase
      .from("vehicles")
      .update({ customer_id: customerId } as never)
      .eq("id", vehicleId)
      .eq("user_id", userId);
  }

  const { data: order, error: createOrderError } = await supabase
    .from("work_orders")
    .insert({
      user_id: userId,
      customer_id: customerId,
      vehicle_id: vehicleId,
      title: `Rychlý příjem – ${normalizedSpz}`,
      description: note || null,
      status: "received",
    } as never)
    .select("id")
    .single();

  if (createOrderError || !order) {
    return { success: false, error: createOrderError?.message ?? "Nepodařilo se vytvořit zakázku." };
  }

  const createdOrder = order as { id: string };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: createdOrder.id,
    user_id: userId,
    from_status: null,
    to_status: "received",
  } as never);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${createdOrder.id}`);
  return { success: true, workOrderId: createdOrder.id };
}

export async function addWorkOrderItem(
  formData: FormData
): Promise<WorkOrderActionResult<WorkOrderItem>> {
  const workOrderId = String(formData.get("work_order_id") ?? "").trim();
  const itemType = String(formData.get("item_type") ?? "").trim() as WorkOrderItem["item_type"];
  const name = String(formData.get("name") ?? "").trim();
  const quantityRaw = String(formData.get("quantity") ?? "1").trim();
  const unitPriceRaw = String(formData.get("unit_price") ?? "").trim();
  const inventoryItemId = String(formData.get("inventory_item_id") ?? "").trim() || null;
  const costPriceRaw = String(formData.get("cost_price") ?? "").trim();
  const quantity = Number(quantityRaw || "1");
  const unitPrice = unitPriceRaw ? Number(unitPriceRaw) : 0;
  let costPrice = costPriceRaw !== "" && Number.isFinite(Number(costPriceRaw)) ? Number(costPriceRaw) : null;

  if (!workOrderId || !name || !itemType) {
    return { success: false, error: "Vyplňte typ, název a zakázku položky." };
  }
  if (!["labor", "part"].includes(itemType)) {
    return { success: false, error: "Typ položky musí být práce nebo díl." };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { success: false, error: "Množství musí být kladné číslo." };
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return { success: false, error: "Cena musí být nezáporné číslo." };
  }
  if (costPrice !== null && costPrice < 0) {
    return { success: false, error: "Nákupní cena nesmí být záporná." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { data: orderExists } = await supabase
    .from("work_orders")
    .select("id")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!orderExists) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  let matchedInventory: { id: string; quantity: number; purchase_price: number } | null = null;
  if (inventoryItemId) {
    const { data: invRow } = await supabase
      .from("inventory_items")
      .select("id, quantity, purchase_price")
      .eq("id", inventoryItemId)
      .eq("user_id", userId)
      .maybeSingle();
    if (invRow) {
      const typed = invRow as { id: string; quantity: number; purchase_price: number };
      matchedInventory = {
        id: typed.id,
        quantity: Number(typed.quantity ?? 0),
        purchase_price: Number(typed.purchase_price ?? 0),
      };
      if (costPrice === null) {
        costPrice = matchedInventory.purchase_price;
      }
    }
  }

  const totalPrice = Number((quantity * unitPrice).toFixed(2));
  const { data, error } = await supabase
    .from("work_order_items")
    .insert({
      work_order_id: workOrderId,
      item_type: itemType,
      name,
      quantity,
      unit_price: unitPrice,
      total_price: totalPrice,
      inventory_item_id: matchedInventory?.id ?? null,
      cost_price: costPrice,
    } as never)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Nepodařilo se přidat položku." };
  }

  if (matchedInventory) {
    const rpc = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    await rpc.rpc("adjust_inventory_stock_atomic", {
      p_item_id: matchedInventory.id,
      p_delta: -quantity,
      p_reason: "Výdej na zakázku",
      p_work_order_id: workOrderId,
    });
    revalidatePath("/dashboard/sklad");
  }

  await syncWorkOrderTotalPrice(supabase, workOrderId, userId);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/dashboard/statistiky");
  return { success: true, data: data as WorkOrderItem };
}

export async function deleteWorkOrderItem(
  id: string,
  workOrderId: string
): Promise<WorkOrderActionResult> {
  if (!id || !workOrderId) {
    return { success: false, error: "Chybí identifikátor položky nebo zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { data: existingItem } = await supabase
    .from("work_order_items")
    .select("inventory_item_id, quantity")
    .eq("id", id)
    .eq("work_order_id", workOrderId)
    .maybeSingle();

  const { error } = await supabase
    .from("work_order_items")
    .delete()
    .eq("id", id)
    .eq("work_order_id", workOrderId);

  if (error) {
    return { success: false, error: error.message };
  }

  const invRef = existingItem as { inventory_item_id?: string | null; quantity?: number } | null;
  if (invRef?.inventory_item_id && Number(invRef.quantity ?? 0) > 0) {
    const qtyToReturn = Number(invRef.quantity ?? 0);
    const rpc = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    await rpc.rpc("adjust_inventory_stock_atomic", {
      p_item_id: invRef.inventory_item_id,
      p_delta: qtyToReturn,
      p_reason: "Vráceno na sklad (smazání ze zakázky)",
      p_work_order_id: workOrderId,
    });
    revalidatePath("/dashboard/sklad");
  }

  await syncWorkOrderTotalPrice(supabase, workOrderId, userId);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath("/dashboard/statistiky");
  return { success: true };
}

export async function addWorkOrderNote(
  formData: FormData
): Promise<WorkOrderActionResult<WorkOrderNote>> {
  const workOrderId = String(formData.get("work_order_id") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  const noteType = String(formData.get("note_type") ?? "internal").trim() as WorkOrderNote["note_type"];

  if (!workOrderId || !content) {
    return { success: false, error: "Vyplňte zakázku i text poznámky." };
  }
  if (!["internal", "customer", "status_change"].includes(noteType)) {
    return { success: false, error: "Typ poznámky není platný." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { data: orderExists } = await supabase
    .from("work_orders")
    .select("id")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!orderExists) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  const { data, error } = await supabase
    .from("work_order_notes")
    .insert({
      work_order_id: workOrderId,
      user_id: userId,
      content,
      note_type: noteType,
    } as never)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Poznámku se nepodařilo uložit." };
  }

  await touchWorkOrder(supabase, workOrderId, userId);

  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true, data: data as WorkOrderNote };
}

export async function deleteWorkOrderNote(
  id: string,
  workOrderId: string
): Promise<WorkOrderActionResult> {
  if (!id || !workOrderId) {
    return { success: false, error: "Chybí identifikátor poznámky nebo zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { error } = await supabase
    .from("work_order_notes")
    .delete()
    .eq("id", id)
    .eq("work_order_id", workOrderId)
    .eq("user_id", userId);

  if (error) {
    return { success: false, error: error.message };
  }

  await touchWorkOrder(supabase, workOrderId, userId);

  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true };
}

export async function deleteWorkOrder(id: string): Promise<WorkOrderActionResult> {
  if (!id) {
    return { success: false, error: "Chybí identifikátor zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { data: orderMeta } = await supabase
    .from("work_orders")
    .select("status")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  // Restock deducted inventory items before cascade deletion (unless already restocked on cancellation)
  if ((orderMeta as { status?: string } | null)?.status !== "zruseno") {
    const { data: orderItems } = await supabase
      .from("work_order_items")
      .select("inventory_item_id, quantity")
      .eq("work_order_id", id);

    const rpc = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    let restockedAny = false;
    for (const item of (orderItems ?? []) as Array<{ inventory_item_id?: string | null; quantity?: number }>) {
      if (item.inventory_item_id && Number(item.quantity ?? 0) > 0) {
        await rpc.rpc("adjust_inventory_stock_atomic", {
          p_item_id: item.inventory_item_id,
          p_delta: Number(item.quantity),
          p_reason: "Vráceno na sklad (smazání zakázky)",
          p_work_order_id: null,
        });
        restockedAny = true;
      }
    }
    if (restockedAny) revalidatePath("/dashboard/sklad");
  }

  const { error } = await supabase.from("work_orders").delete().eq("id", id).eq("user_id", userId);
  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true };
}


export async function resolveCustomerRejection(
  id: string,
  resolution: "no_repair" | "partial_repair",
  note?: string
): Promise<WorkOrderActionResult<WorkOrder>> {
  if (!id) return { success: false, error: "Chybí ID zakázky." };

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: currentOrder } = await supabase
    .from("work_orders")
    .select("status")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const nextStatus = resolution === "no_repair" ? "done" : "in_progress";
  const updatePayload: Record<string, unknown> =
    resolution === "no_repair"
      ? { status: "done", pause_reason: "no_repair", estimated_completion: new Date().toISOString() }
      : { status: "in_progress", pause_reason: null, pause_note: note?.trim() || null };

  const { data, error } = await supabase
    .from("work_orders")
    .update(updatePayload as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) return { success: false, error: error?.message ?? "Změnu se nepodařilo uložit." };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: id,
    user_id: userId,
    from_status: (currentOrder as { status?: string | null } | null)?.status ?? "waiting_customer",
    to_status: nextStatus,
  } as never);

  if (note?.trim()) {
    await supabase.from("work_order_notes").insert({
      work_order_id: id,
      user_id: userId,
      content: note.trim(),
      note_type: "internal",
    } as never);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true, data: data as WorkOrder };
}

export async function deliverVehicle(
  id: string,
  note?: string
): Promise<WorkOrderActionResult<WorkOrder>> {
  if (!id) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: currentOrder } = await supabase
    .from("work_orders")
    .select("status")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const { data, error } = await supabase
    .from("work_orders")
    .update({ status: "delivered" } as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) return { success: false, error: error?.message ?? "Vydání vozidla selhalo." };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: id,
    user_id: userId,
    from_status: (currentOrder as { status?: string | null } | null)?.status ?? "done",
    to_status: "delivered",
  } as never);

  if (note?.trim()) {
    await supabase.from("work_order_notes").insert({
      work_order_id: id,
      user_id: userId,
      content: note.trim(),
      note_type: "internal",
    } as never);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true, data: data as WorkOrder };
}

export async function returnToRepairForComplaint(
  id: string,
  reason: string
): Promise<WorkOrderActionResult<WorkOrder>> {
  if (!id) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: currentOrder } = await supabase
    .from("work_orders")
    .select("status")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const { data, error } = await supabase
    .from("work_orders")
    .update({ status: "in_progress", pause_reason: "complaint", pause_note: reason.trim() || null } as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) return { success: false, error: error?.message ?? "Vrácení do opravy selhalo." };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: id,
    user_id: userId,
    from_status: (currentOrder as { status?: string | null } | null)?.status ?? "done",
    to_status: "in_progress",
  } as never);

  if (reason.trim()) {
    await supabase.from("work_order_notes").insert({
      work_order_id: id,
      user_id: userId,
      content: `Reklamace: ${reason.trim()}`,
      note_type: "internal",
    } as never);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true, data: data as WorkOrder };
}

export async function deliverOnInvoice(
  id: string
): Promise<WorkOrderActionResult<WorkOrder>> {
  if (!id) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: currentOrder } = await supabase
    .from("work_orders")
    .select("status")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  const { data, error } = await supabase
    .from("work_orders")
    .update({ status: "delivered", invoice_pending: true } as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) return { success: false, error: error?.message ?? "Vydání na fakturu selhalo." };

  await supabase.from("work_order_status_logs").insert({
    work_order_id: id,
    user_id: userId,
    from_status: (currentOrder as { status?: string | null } | null)?.status ?? "done",
    to_status: "delivered",
  } as never);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/zakazky");
  revalidatePath(`/dashboard/zakazky/${id}`);
  return { success: true, data: data as WorkOrder };
}

export async function saveWorkOrderIntake(
  workOrderId: string,
  payload: {
    intake_damage_markers: Array<{
      id: string;
      x: number;
      y: number;
      type: string;
      note: string;
    }>;
    intake_fuel_level: number | null;
    intake_mileage: number | null;
    customer_signature_data_url: string | null;
    customer_signed_at: string | null;
    syncVehicleMileage?: boolean;
  }
): Promise<{ success: boolean; error?: string }> {
  if (!workOrderId) {
    return { success: false, error: "Chybí ID zakázky." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) {
    return { success: false, error: authError ?? "Uživatel není přihlášen." };
  }

  const { data: existingOrder, error: fetchError } = await supabase
    .from("work_orders")
    .select("id, vehicle_id")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !existingOrder) {
    return { success: false, error: fetchError?.message ?? "Zakázka nebyla nalezena." };
  }

  const normalizedFuel =
    payload.intake_fuel_level !== null && Number.isFinite(payload.intake_fuel_level)
      ? Math.max(0, Math.min(100, Math.round(payload.intake_fuel_level)))
      : null;

  const normalizedMileage =
    payload.intake_mileage !== null && Number.isFinite(payload.intake_mileage) && payload.intake_mileage >= 0
      ? Math.round(payload.intake_mileage)
      : null;

  const safeMarkers = parseDamageMarkers(payload.intake_damage_markers)
    .slice(0, 50)
    .map((marker) => ({
      ...marker,
      note: marker.note.slice(0, 300),
    }));

  const rawSignature = payload.customer_signature_data_url?.trim() || null;
  if (rawSignature && !isSafeSignatureDataUrl(rawSignature)) {
    return { success: false, error: "Podpis zákazníka má neplatný formát nebo překračuje limit." };
  }

  const signedAtIso = rawSignature ? new Date().toISOString() : null;
  const signatureHash = rawSignature
    ? crypto
        .createHash("sha256")
        .update(
          JSON.stringify({
            workOrderId,
            intake_mileage: normalizedMileage,
            intake_fuel_level: normalizedFuel,
            intake_damage_markers: safeMarkers,
            signed_at: signedAtIso,
            signature: rawSignature,
          })
        )
        .digest("hex")
    : null;

  const { error: updateError } = await supabase
    .from("work_orders")
    .update({
      intake_damage_markers: safeMarkers,
      intake_fuel_level: normalizedFuel,
      intake_mileage: normalizedMileage,
      customer_signature_data_url: rawSignature,
      customer_signed_at: signedAtIso,
      customer_signature_hash: signatureHash,
    } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  const typedExistingOrder = existingOrder as { id: string; vehicle_id: string | null };
  if (payload.syncVehicleMileage && normalizedMileage !== null && typedExistingOrder.vehicle_id) {
    await supabase
      .from("vehicles")
      .update({
        mileage: normalizedMileage,
        mileage_updated_at: new Date().toISOString(),
      } as never)
      .eq("id", typedExistingOrder.vehicle_id)
      .eq("user_id", userId);
    revalidatePath(`/dashboard/vozidla/${typedExistingOrder.vehicle_id}`);
  }

  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  revalidatePath(`/dashboard/zakazky/${workOrderId}/protokol`);
  return { success: true };
}
