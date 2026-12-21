"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

type TimerState = {
  timer_is_running: boolean;
  timer_started_at: string | null;
  timer_total_seconds: number;
};

type TimerActionResult = {
  success: boolean;
  error?: string;
  timer?: TimerState;
  billedHours?: number;
  billedAmount?: number;
};

async function getAuth() {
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

function computeElapsedSeconds(row: {
  timer_is_running?: boolean | null;
  timer_started_at?: string | null;
  timer_total_seconds?: number | null;
}): number {
  const base = Math.max(0, Math.floor(Number(row.timer_total_seconds ?? 0)));
  if (!row.timer_is_running || !row.timer_started_at) return base;
  const startedMs = new Date(row.timer_started_at).getTime();
  if (!Number.isFinite(startedMs)) return base;
  const delta = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
  return base + delta;
}

export async function startWorkOrderTimer(workOrderId: string): Promise<TimerActionResult> {
  if (!workOrderId) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: order, error: fetchError } = await supabase
    .from("work_orders")
    .select("id, timer_is_running, timer_started_at, timer_total_seconds")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !order) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  const typed = order as unknown as TimerState;
  if (typed.timer_is_running && typed.timer_started_at) {
    return {
      success: true,
      timer: {
        timer_is_running: true,
        timer_started_at: typed.timer_started_at,
        timer_total_seconds: Number(typed.timer_total_seconds ?? 0),
      },
    };
  }

  const nowIso = new Date().toISOString();
  const nextTimer: TimerState = {
    timer_is_running: true,
    timer_started_at: nowIso,
    timer_total_seconds: Math.max(0, Math.floor(Number(typed.timer_total_seconds ?? 0))),
  };

  const { error: updateError } = await supabase
    .from("work_orders")
    .update({
      timer_is_running: true,
      timer_started_at: nowIso,
      updated_at: nowIso,
    } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return { success: true, timer: nextTimer };
}

export async function pauseWorkOrderTimer(workOrderId: string): Promise<TimerActionResult> {
  if (!workOrderId) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: order, error: fetchError } = await supabase
    .from("work_orders")
    .select("id, timer_is_running, timer_started_at, timer_total_seconds")
    .eq("id", workOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !order) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  const totalSeconds = computeElapsedSeconds(order as unknown as TimerState);
  const nowIso = new Date().toISOString();

  const { error: updateError } = await supabase
    .from("work_orders")
    .update({
      timer_is_running: false,
      timer_started_at: null,
      timer_total_seconds: totalSeconds,
      updated_at: nowIso,
    } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return {
    success: true,
    timer: {
      timer_is_running: false,
      timer_started_at: null,
      timer_total_seconds: totalSeconds,
    },
  };
}

export async function resetWorkOrderTimer(workOrderId: string): Promise<TimerActionResult> {
  if (!workOrderId) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error: updateError } = await supabase
    .from("work_orders")
    .update({
      timer_is_running: false,
      timer_started_at: null,
      timer_total_seconds: 0,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return {
    success: true,
    timer: {
      timer_is_running: false,
      timer_started_at: null,
      timer_total_seconds: 0,
    },
  };
}

export async function billWorkOrderTimerToLabor(
  workOrderId: string,
  hourlyRateInput?: number,
  descriptionInput?: string
): Promise<TimerActionResult> {
  if (!workOrderId) return { success: false, error: "Chybí ID zakázky." };
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const [{ data: order, error: orderError }, { data: profile }] = await Promise.all([
    supabase
      .from("work_orders")
      .select("id, timer_is_running, timer_started_at, timer_total_seconds")
      .eq("id", workOrderId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("default_hourly_rate")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  if (orderError || !order) {
    return { success: false, error: "Zakázka nebyla nalezena." };
  }

  const totalSeconds = computeElapsedSeconds(order as unknown as TimerState);
  if (totalSeconds < 60) {
    return { success: false, error: "Na stopkách musí být naměřena alespoň 1 minuta." };
  }

  const fallbackRate = Number(
    (profile as { default_hourly_rate?: number | null } | null)?.default_hourly_rate ?? 950
  );
  const hourlyRate =
    typeof hourlyRateInput === "number" && Number.isFinite(hourlyRateInput) && hourlyRateInput > 0
      ? Math.round(hourlyRateInput)
      : fallbackRate;

  // Round up to nearest 15-minute (0.25 h) increment, minimum 0.25 h
  const rawHours = totalSeconds / 3600;
  const billedHours = Math.max(0.25, Math.ceil(rawHours * 4) / 4);
  const billedAmount = Math.round(billedHours * hourlyRate);
  const minutesTotal = Math.round(totalSeconds / 60);
  const description =
    descriptionInput?.trim() || `Práce mechanika (naměřeno ${minutesTotal} min)`;

  const { error: insertError } = await supabase.from("work_order_items").insert({
    work_order_id: workOrderId,
    item_type: "labor",
    name: description,
    quantity: billedHours,
    unit_price: hourlyRate,
    total_price: billedAmount,
  } as never);

  if (insertError) {
    return { success: false, error: insertError.message };
  }

  // Pause and reset timer after converting to billable labor item
  await supabase
    .from("work_orders")
    .update({
      timer_is_running: false,
      timer_started_at: null,
      timer_total_seconds: 0,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", workOrderId)
    .eq("user_id", userId);

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/zakazky/${workOrderId}`);
  return {
    success: true,
    billedHours,
    billedAmount,
    timer: {
      timer_is_running: false,
      timer_started_at: null,
      timer_total_seconds: 0,
    },
  };
}
