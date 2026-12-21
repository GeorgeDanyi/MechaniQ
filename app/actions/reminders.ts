"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { Resend } from "resend";
import type { Database } from "@/lib/database.types";
import { escapeHtml, sanitizeEmailDisplayName } from "@/lib/html-escape";
import {
  buildRemindersForUser,
  type AutopilotSettings,
  type ReminderCandidate,
  type ReminderType,
} from "@/lib/reminders-engine";
import { sendSMS } from "@/lib/sms";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { assertWorkshopWriteAccess, type WorkshopPermission } from "@/lib/workshop-access";

type ActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

async function getAuth(requiredPermission?: WorkshopPermission) {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { supabase, userId: null as string | null, error: "Uživatel není přihlášen." };
  }
  const check = await assertWorkshopWriteAccess(supabase, user.id, requiredPermission);
  if (!check.allowed) {
    return { supabase, userId: null as string | null, error: check.error };
  }
  return { supabase, userId: check.access.tenantUserId, error: null as string | null };
}

function getReminderLogTable(supabase: ReturnType<typeof createServerActionClient<Database>>) {
  return (supabase as unknown as {
    from: (table: string) => {
      insert: (values: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    };
  }).from("service_reminders_log");
}

const REMINDER_SUBJECTS: Record<ReminderType, string> = {
  stk_expired: "Upozornění: vypršela platnost STK vašeho vozidla",
  stk_7d: "Připomínka: STK vašeho vozidla končí za pár dní",
  stk_30d: "Připomínka blížící se STK vašeho vozidla",
  oil_change: "Připomínka pravidelné výměny oleje",
  tyre_change: "Sezónní přezutí pneumatik",
  appointment_24h: "Připomínka vašeho termínu v servisu",
  review_aftercare: "Děkujeme za návštěvu servisu",
  invoice_overdue: "Připomínka neuhrazené faktury",
};

export async function saveAutopilotSettings(settings: AutopilotSettings): Promise<ActionResult> {
  const { supabase, userId, error: authError } = await getAuth("canManageTeam");
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const reviewUrl = settings.google_review_url.trim();
  if (reviewUrl && !/^https?:\/\//i.test(reviewUrl)) {
    return { success: false, error: "Odkaz na Google recenze musí začínat na https:// nebo http://." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      google_review_url: reviewUrl || null,
      autopilot_stk_enabled: Boolean(settings.autopilot_stk_enabled),
      autopilot_oil_enabled: Boolean(settings.autopilot_oil_enabled),
      autopilot_appointment_enabled: Boolean(settings.autopilot_appointment_enabled),
      autopilot_review_enabled: Boolean(settings.autopilot_review_enabled),
      autopilot_channel: settings.autopilot_channel,
    } as never)
    .eq("id", userId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/dashboard/pripominky");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function dispatchReminder(input: {
  candidate: ReminderCandidate;
  channel: "whatsapp" | "email" | "sms" | "dismissed";
  serviceName: string;
  customMessage?: string;
}): Promise<ActionResult> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { candidate, channel } = input;
  const message = (input.customMessage ?? candidate.suggestedMessage).trim();
  if (!message && channel !== "dismissed") {
    return { success: false, error: "Text připomínky nesmí být prázdný." };
  }

  // Always resolve recipient contact and workshop identity from DB (never trust client-supplied email/phone/from)
  const [{ data: customerRow }, { data: settingsRow }, { data: profileRow }, { data: authUserResult }] =
    await Promise.all([
      candidate.customerId
        ? supabase
            .from("customers")
            .select("id, full_name, phone, email, marketing_opt_out, opt_out_token")
            .eq("id", candidate.customerId)
            .eq("user_id", userId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("business_settings").select("company_name").eq("user_id", userId).maybeSingle(),
      supabase.from("profiles").select("business_name, full_name").eq("id", userId).maybeSingle(),
      supabase.auth.getUser(),
    ]);

  const dbCustomer = customerRow as unknown as {
    id: string;
    full_name: string | null;
    phone: string | null;
    email: string | null;
    marketing_opt_out?: boolean | null;
    opt_out_token?: string | null;
  } | null;

  if (channel !== "dismissed" && !dbCustomer) {
    return { success: false, error: "Zákazník nebyl nalezen v databázi servisu." };
  }
  const isTransactional = candidate.type === "appointment_24h" || candidate.type === "invoice_overdue";
  if (channel !== "dismissed" && !isTransactional && dbCustomer?.marketing_opt_out) {
    return { success: false, error: "Zákazník se odhlásil ze zasílání servisních a marketingových připomínek." };
  }

  const dbServiceName = sanitizeEmailDisplayName(
    (settingsRow as { company_name?: string | null } | null)?.company_name ||
      (profileRow as { business_name?: string | null } | null)?.business_name ||
      (profileRow as { full_name?: string | null } | null)?.full_name ||
      "MechaniQ Autoservis"
  );
  const replyToEmail = authUserResult.user?.email?.trim() || undefined;
  const verifiedCustomerId = dbCustomer?.id ?? null;
  const verifiedPhone = dbCustomer?.phone?.trim() || null;
  const verifiedEmail = dbCustomer?.email?.trim() || null;

  let status: "sent" | "failed" | "dismissed" = "sent";
  let recipient: string | null = verifiedPhone || verifiedEmail || null;

  if (channel === "dismissed") {
    status = "dismissed";
  } else if (channel === "email") {
    if (!verifiedEmail) {
      return { success: false, error: "Zákazník nemá vyplněný e-mail." };
    }
    recipient = verifiedEmail;
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      return {
        success: false,
        error: "Odesílání e-mailů není aktivní (chybí RESEND_API_KEY). Použijte WhatsApp.",
      };
    }

    const safeServiceName = escapeHtml(dbServiceName);
    const safeMessageHtml = escapeHtml(message).replace(/\n/g, "<br/>");
    const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || "https://mechaniq.cz").replace(/\/+$/, "");
    const unsubscribePageUrl =
      !isTransactional && dbCustomer?.opt_out_token
        ? `${appOrigin}/odhlasit/${encodeURIComponent(dbCustomer.opt_out_token)}`
        : null;
    const unsubscribePostUrl =
      !isTransactional && dbCustomer?.opt_out_token
        ? `${appOrigin}/api/public/unsubscribe/${encodeURIComponent(dbCustomer.opt_out_token)}`
        : null;
    const unsubscribeHtml = unsubscribePageUrl
      ? ` · <a href="${escapeHtml(unsubscribePageUrl)}" style="color: #64748b; text-decoration: underline;">Odhlásit připomínky</a>`
      : "";
    const resend = new Resend(apiKey);
    const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "notifikace@mechaniq.cz";
    const { error: mailError } = await resend.emails.send({
      from: `${dbServiceName} <${fromEmail}>`,
      ...(replyToEmail ? { replyTo: replyToEmail } : {}),
      ...(unsubscribePostUrl
        ? {
            headers: {
              "List-Unsubscribe": `<${unsubscribePostUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          }
        : {}),
      to: verifiedEmail,
      subject: `${REMINDER_SUBJECTS[candidate.type]} – ${dbServiceName}`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto; line-height: 1.55;">
          <h2 style="color: #3451D1; margin-bottom: 12px;">${safeServiceName}</h2>
          <p>${safeMessageHtml}</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          <p style="font-size: 12px; color: #64748b;">Automatická servisní připomínka · ${safeServiceName}${unsubscribeHtml}</p>
        </div>
      `,
    });

    if (mailError) {
      status = "failed";
      await getReminderLogTable(supabase).insert({
        user_id: userId,
        customer_id: verifiedCustomerId,
        vehicle_id: candidate.vehicleId,
        work_order_id: candidate.workOrderId,
        appointment_id: candidate.appointmentId,
        invoice_id: candidate.invoiceId,
        reminder_type: candidate.type,
        channel,
        recipient,
        message,
        status: "failed",
        target_date: candidate.dueDate,
      });
      return { success: false, error: `E-mail se nepodařilo odeslat: ${mailError.message}` };
    }
  } else if (channel === "sms") {
    if (!SMS_FEATURE_ENABLED) {
      return { success: false, error: "SMS modul je dočasně pozastaven. Použijte E-mail nebo WhatsApp." };
    }
    if (!verifiedPhone) {
      return { success: false, error: "Zákazník nemá vyplněný telefon." };
    }
    recipient = verifiedPhone;
    const smsResult = await sendSMS(verifiedPhone, message, {
      userId,
      workOrderId: candidate.workOrderId,
      customerId: verifiedCustomerId,
    });
    if (!smsResult.success) {
      await getReminderLogTable(supabase).insert({
        user_id: userId,
        customer_id: verifiedCustomerId,
        vehicle_id: candidate.vehicleId,
        work_order_id: candidate.workOrderId,
        appointment_id: candidate.appointmentId,
        invoice_id: candidate.invoiceId,
        reminder_type: candidate.type,
        channel,
        recipient,
        message,
        status: "failed",
        target_date: candidate.dueDate,
      });
      return { success: false, error: smsResult.error ?? "SMS se nepodařilo odeslat." };
    }
  } else if (channel === "whatsapp") {
    recipient = verifiedPhone || dbCustomer?.full_name || candidate.customerName;
  }

  const { error: logError } = await getReminderLogTable(supabase).insert({
    user_id: userId,
    customer_id: verifiedCustomerId,
    vehicle_id: candidate.vehicleId,
    work_order_id: candidate.workOrderId,
    appointment_id: candidate.appointmentId,
    invoice_id: candidate.invoiceId,
    reminder_type: candidate.type,
    channel,
    recipient,
    message,
    status,
    target_date: candidate.dueDate,
  });

  if (logError) {
    return { success: false, error: logError.message };
  }

  revalidatePath("/dashboard/pripominky");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function runAutopilotForCurrentUser(): Promise<
  ActionResult<{ sent: number; skipped: number; failed: number }>
> {
  const { supabase, userId, error: authError } = await getAuth();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const overview = await buildRemindersForUser(
    supabase as unknown as Parameters<typeof buildRemindersForUser>[0],
    userId
  );
  const { settings, activeReminders, serviceName } = overview;

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const candidate of activeReminders) {
    const enabled =
      (candidate.category === "stk" && settings.autopilot_stk_enabled) ||
      ((candidate.type === "oil_change" || candidate.type === "tyre_change") && settings.autopilot_oil_enabled) ||
      (candidate.category === "appointment" && settings.autopilot_appointment_enabled) ||
      (candidate.category === "review" && settings.autopilot_review_enabled);

    if (!enabled) {
      skipped += 1;
      continue;
    }

    const channels: Array<"email" | "sms"> =
      !SMS_FEATURE_ENABLED
        ? ["email"]
        : settings.autopilot_channel === "both"
          ? ["email", "sms"]
          : [settings.autopilot_channel];

    let deliveredAny = false;
    for (const ch of channels) {
      if (ch === "email" && !candidate.customerEmail) continue;
      if (ch === "sms" && !candidate.customerPhone) continue;

      const res = await dispatchReminder({
        candidate,
        channel: ch,
        serviceName,
      });
      if (res.success) {
        deliveredAny = true;
      } else {
        failed += 1;
      }
    }

    if (deliveredAny) {
      sent += 1;
    } else if (channels.length > 0) {
      skipped += 1;
    }
  }

  revalidatePath("/dashboard/pripominky");
  revalidatePath("/dashboard");
  return { success: true, data: { sent, skipped, failed } };
}
