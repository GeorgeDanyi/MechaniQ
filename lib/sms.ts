import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import type { Database } from "@/lib/database.types";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";

export const SMS_ENABLED_PLANS = new Set(["dilna", "pro", "business", "enterprise"]);

export function hasSmsPlanAccess(plan: string | null | undefined, smsCredits?: number | null): boolean {
  if (!SMS_FEATURE_ENABLED) return false;
  if (typeof smsCredits === "number" && smsCredits > 0) return true;
  if (!plan) return false;
  return SMS_ENABLED_PLANS.has(plan.trim().toLowerCase());
}

export function estimateSmsSegments(message: string): number {
  const length = message.trim().length;
  if (length <= 160) return 1;
  return Math.max(1, Math.ceil(length / 153));
}

type SendSmsResult = {
  success: boolean;
  messageId?: string;
  error?: string;
  code?:
    | "PLAN_NOT_ALLOWED"
    | "INSUFFICIENT_CREDITS"
    | "INVALID_PHONE"
    | "MISSING_CONFIG"
    | "PROVIDER_ERROR";
};

type SmsCreditResult = {
  success: boolean;
  points?: number;
  error?: string;
};

type SendSmsOptions = {
  userId: string;
  workOrderId?: string | null;
  customerId?: string | null;
};

type SmsApiSuccessResponse = {
  count?: number;
  list?: Array<{ id?: string; points?: number }>;
  error?: string;
};

type SmsApiUserResponse = {
  points?: number | string;
  error?: string;
};

function normalizePhone(input: string): string {
  const cleaned = input.replace(/[^\d+]/g, "").trim();
  if (!cleaned) return "";
  if (/^\d{9}$/.test(cleaned)) {
    return `+420${cleaned}`;
  }
  if (/^00\d{9,14}$/.test(cleaned)) {
    return `+${cleaned.slice(2)}`;
  }
  return cleaned;
}

function isAllowedRecipientPhone(normalizedPhone: string): boolean {
  // Allow Czech/Slovak numbers and standard E.164 numbers (9-15 digits), rejecting shortcodes/premium patterns
  return /^\+?[1-9]\d{8,14}$/.test(normalizedPhone);
}

function resolveMessageId(payload: SmsApiSuccessResponse) {
  const firstId = payload.list?.[0]?.id;
  return firstId && String(firstId).trim() ? String(firstId) : undefined;
}

async function createSmsLog(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  payload: Database["public"]["Tables"]["sms_log"]["Insert"]
) {
  const { data } = await supabase.from("sms_log").insert(payload as never).select("id").maybeSingle();
  return (data as { id?: string } | null)?.id ?? null;
}

async function updateSmsLog(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  logId: string | null,
  payload: Database["public"]["Tables"]["sms_log"]["Update"]
) {
  if (!logId) return;
  await supabase.from("sms_log").update(payload as never).eq("id", logId);
}

export async function sendSMS(
  phone: string,
  message: string,
  options: SendSmsOptions
): Promise<SendSmsResult> {
  if (!SMS_FEATURE_ENABLED) {
    return {
      success: false,
      error: "SMS modul je dočasně pozastaven. Použijte E-mail nebo WhatsApp.",
      code: "PLAN_NOT_ALLOWED",
    };
  }

  const token = process.env.SMSAPI_TOKEN;
  const sender = (process.env.SMSAPI_SENDER ?? "").trim();
  const normalizedPhone = normalizePhone(phone);
  const trimmedMessage = message.trim();
  const supabase = createSupabaseAdminClient();

  if (!options.userId) {
    return { success: false, error: "Chybí identifikátor uživatele." };
  }

  // Central server-side plan & credit check — cannot be bypassed by any route, server action, or cron
  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select("plan, sms_credits")
    .eq("id", options.userId)
    .maybeSingle();

  const typedProfile = profileData as { plan?: string | null; sms_credits?: number | null } | null;
  const currentCredits = Number(typedProfile?.sms_credits ?? 0);

  if (profileError || !hasSmsPlanAccess(typedProfile?.plan, currentCredits)) {
    return {
      success: false,
      error: "Váš tarif neobsahuje SMS modul ani nemáte dobité SMS kredity.",
      code: "PLAN_NOT_ALLOWED",
    };
  }

  // Validate tenant ownership of referenced workOrderId / customerId before logging with admin client
  let verifiedWorkOrderId: string | null = null;
  let verifiedCustomerId: string | null = null;

  if (options.workOrderId) {
    const { data: wo } = await supabase
      .from("work_orders")
      .select("id")
      .eq("id", options.workOrderId)
      .eq("user_id", options.userId)
      .maybeSingle();
    if (wo) verifiedWorkOrderId = options.workOrderId;
  }

  if (options.customerId) {
    const { data: cust } = await supabase
      .from("customers")
      .select("id")
      .eq("id", options.customerId)
      .eq("user_id", options.userId)
      .maybeSingle();
    if (cust) verifiedCustomerId = options.customerId;
  }

  if (!normalizedPhone || !isAllowedRecipientPhone(normalizedPhone) || !trimmedMessage) {
    return {
      success: false,
      error: "Platné telefonní číslo a text zprávy jsou povinné.",
      code: "INVALID_PHONE",
    };
  }

  const segments = estimateSmsSegments(trimmedMessage);
  const logId = await createSmsLog(supabase, {
    user_id: options.userId,
    work_order_id: verifiedWorkOrderId,
    customer_id: verifiedCustomerId,
    phone: normalizedPhone,
    message: trimmedMessage,
    status: "pending",
    provider_message_id: null,
  });

  if (!token) {
    const error = "Chybí SMSAPI_TOKEN v prostředí serveru.";
    await updateSmsLog(supabase, logId, { status: "failed", provider_message_id: error });
    return { success: false, error, code: "MISSING_CONFIG" };
  }

  if (sender.length > 11) {
    const error = "SMSAPI_SENDER musí mít maximálně 11 znaků.";
    await updateSmsLog(supabase, logId, { status: "failed", provider_message_id: error });
    return { success: false, error, code: "MISSING_CONFIG" };
  }

  // Atomically reserve SMS credits before hitting the external SMS gateway
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      params: Record<string, unknown>
    ) => Promise<{ data: number | null; error: { message?: string } | null }>;
  };

  const { error: reserveError } = await rpcClient.rpc("adjust_sms_credits_atomic", {
    p_user_id: options.userId,
    p_delta: -segments,
    p_reason: "sms_sent",
    p_reference_id: logId,
    p_note: `Odeslání SMS na ${normalizedPhone} (${segments} ${segments === 1 ? "segment" : "segmenty"})`,
  });

  if (reserveError) {
    const isInsufficient = String(reserveError.message ?? "").includes("INSUFFICIENT_SMS_CREDITS");
    const error = isInsufficient
      ? "Nedostatek SMS kreditů. Dobijte prosím kredity v Nastavení -> Předplatné."
      : "Nepodařilo se odečíst SMS kredity.";
    await updateSmsLog(supabase, logId, { status: "failed", provider_message_id: error });
    return {
      success: false,
      error,
      code: isInsufficient ? "INSUFFICIENT_CREDITS" : "PROVIDER_ERROR",
    };
  }

  const refundReservedCredits = async (reasonNote: string) => {
    await rpcClient.rpc("adjust_sms_credits_atomic", {
      p_user_id: options.userId,
      p_delta: segments,
      p_reason: "sms_refund",
      p_reference_id: logId,
      p_note: `Vrácení kreditů po neúspěšném odeslání: ${reasonNote}`,
    });
  };

  try {
    // normalize=1 converts Czech diacritics to GSM-7 ASCII (160 chars/SMS instead of 67 chars/SMS)
    const body = new URLSearchParams({
      to: normalizedPhone,
      message: trimmedMessage,
      normalize: "1",
      format: "json",
      ...(sender ? { from: sender } : {}),
    });

    const response = await fetch("https://api.smsapi.com/sms.do", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as
      | SmsApiSuccessResponse
      | { error?: string; message?: string }
      | null;

    if (!response.ok || !payload || ("error" in payload && payload.error)) {
      const error =
        (payload && typeof payload.error === "string" && payload.error) ||
        (payload && "message" in payload && typeof payload.message === "string" && payload.message) ||
        `SMSAPI vrátilo HTTP ${response.status}.`;
      await refundReservedCredits(error);
      await updateSmsLog(supabase, logId, { status: "failed", provider_message_id: error });
      return { success: false, error, code: "PROVIDER_ERROR" };
    }

    const messageId = resolveMessageId(payload as SmsApiSuccessResponse);
    await updateSmsLog(supabase, logId, {
      status: "sent",
      provider_message_id: messageId ?? null,
    });
    return { success: true, messageId };
  } catch (error) {
    const messageText = error instanceof Error ? error.message : "Odeslání SMS selhalo.";
    await refundReservedCredits(messageText);
    await updateSmsLog(supabase, logId, { status: "failed", provider_message_id: messageText });
    return { success: false, error: messageText, code: "PROVIDER_ERROR" };
  }
}

export async function getSmsCredit(): Promise<SmsCreditResult> {
  const token = process.env.SMSAPI_TOKEN;
  if (!token) {
    return { success: false, error: "Chybí SMSAPI_TOKEN v prostředí serveru." };
  }

  try {
    const response = await fetch("https://api.smsapi.com/user.do?format=json", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as SmsApiUserResponse | null;
    const points = Number(payload?.points);
    if (!response.ok || !payload || !Number.isFinite(points)) {
      return {
        success: false,
        error:
          payload?.error ||
          `SMSAPI kredit endpoint vrátil HTTP ${response.status}.`,
      };
    }

    return { success: true, points };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Načtení SMS kreditu selhalo.",
    };
  }
}

export type { SendSmsResult, SendSmsOptions, SmsCreditResult };
