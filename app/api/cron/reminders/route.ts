import crypto from "crypto";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { escapeHtml, sanitizeEmailDisplayName } from "@/lib/html-escape";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { buildRemindersForUser, type ReminderType } from "@/lib/reminders-engine";
import { hasSmsPlanAccess, sendSMS } from "@/lib/sms";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const { data: profilesData, error: profilesError } = await admin
    .from("profiles")
    .select("id, plan, sms_credits");

  if (profilesError) {
    return NextResponse.json({ success: false, error: profilesError.message }, { status: 500 });
  }

  const profiles = (profilesData ?? []) as Array<{ id: string; plan?: string | null; sms_credits?: number | null }>;
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const resend = resendApiKey ? new Resend(resendApiKey) : null;

  const logTable = (admin as unknown as {
    from: (table: string) => {
      insert: (values: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    };
  }).from("service_reminders_log");

  let processedUsers = 0;
  let sentCount = 0;
  let failedCount = 0;

  for (const profile of profiles) {
    try {
      processedUsers += 1;
      const canSendSms = hasSmsPlanAccess(profile.plan, profile.sms_credits);
      const overview = await buildRemindersForUser(admin, profile.id);
      const { settings, activeReminders, serviceName } = overview;
      const safeFromName = sanitizeEmailDisplayName(serviceName, "MechaniQ Autoservis");
      const safeServiceHtml = escapeHtml(safeFromName);

      for (const candidate of activeReminders) {
        const enabled =
          (candidate.category === "stk" && settings.autopilot_stk_enabled) ||
          ((candidate.type === "oil_change" || candidate.type === "tyre_change") && settings.autopilot_oil_enabled) ||
          (candidate.category === "appointment" && settings.autopilot_appointment_enabled) ||
          (candidate.category === "review" && settings.autopilot_review_enabled);

        if (!enabled) continue;

        const channels: Array<"email" | "sms"> =
          !SMS_FEATURE_ENABLED
            ? ["email"]
            : settings.autopilot_channel === "both"
              ? ["email", "sms"]
              : [settings.autopilot_channel];

        for (const ch of channels) {
          if (ch === "email") {
            if (!candidate.customerEmail || !resend) continue;
            const isTransactional = candidate.type === "appointment_24h" || candidate.type === "invoice_overdue";
            let unsubscribeHtml = "";
            let unsubscribePostUrl: string | null = null;
            if (!isTransactional && candidate.customerId) {
              const { data: cRow } = await admin
                .from("customers")
                .select("opt_out_token")
                .eq("id", candidate.customerId)
                .maybeSingle();
              const optToken = (cRow as { opt_out_token?: string | null } | null)?.opt_out_token;
              if (optToken) {
                const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || "https://mechaniq.cz").replace(/\/+$/, "");
                unsubscribePostUrl = `${appOrigin}/api/public/unsubscribe/${encodeURIComponent(optToken)}`;
                unsubscribeHtml = `<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" /><p style="font-size: 12px; color: #64748b;">Automatická servisní připomínka · ${safeServiceHtml} · <a href="${escapeHtml(`${appOrigin}/odhlasit/${encodeURIComponent(optToken)}`)}" style="color: #64748b; text-decoration: underline;">Odhlásit připomínky</a></p>`;
              }
            }
            const safeMsgHtml = escapeHtml(candidate.suggestedMessage).replace(/\n/g, "<br/>");
            const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "notifikace@mechaniq.cz";
            const { error: mailError } = await resend.emails.send({
              from: `${safeFromName} <${fromEmail}>`,
              ...(unsubscribePostUrl
                ? {
                    headers: {
                      "List-Unsubscribe": `<${unsubscribePostUrl}>`,
                      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
                    },
                  }
                : {}),
              to: candidate.customerEmail,
              subject: `${REMINDER_SUBJECTS[candidate.type]} – ${safeFromName}`,
              html: `<div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 560px; line-height: 1.55;"><h2 style="color: #3451D1;">${safeServiceHtml}</h2><p>${safeMsgHtml}</p>${unsubscribeHtml}</div>`,
            });

            await logTable.insert({
              user_id: profile.id,
              customer_id: candidate.customerId,
              vehicle_id: candidate.vehicleId,
              work_order_id: candidate.workOrderId,
              appointment_id: candidate.appointmentId,
              invoice_id: candidate.invoiceId,
              reminder_type: candidate.type,
              channel: "email",
              recipient: candidate.customerEmail,
              message: candidate.suggestedMessage,
              status: mailError ? "failed" : "sent",
              target_date: candidate.dueDate,
            });
            if (mailError) failedCount += 1;
            else sentCount += 1;
          } else if (ch === "sms") {
            if (!canSendSms || !candidate.customerPhone) continue;
            const smsRes = await sendSMS(candidate.customerPhone, candidate.suggestedMessage, {
              userId: profile.id,
              workOrderId: candidate.workOrderId,
              customerId: candidate.customerId,
            });
            await logTable.insert({
              user_id: profile.id,
              customer_id: candidate.customerId,
              vehicle_id: candidate.vehicleId,
              work_order_id: candidate.workOrderId,
              appointment_id: candidate.appointmentId,
              invoice_id: candidate.invoiceId,
              reminder_type: candidate.type,
              channel: "sms",
              recipient: candidate.customerPhone,
              message: candidate.suggestedMessage,
              status: smsRes.success ? "sent" : "failed",
              target_date: candidate.dueDate,
            });
            if (smsRes.success) sentCount += 1;
            else failedCount += 1;
          }
        }
      }
    } catch {
      failedCount += 1;
    }
  }

  return NextResponse.json({
    success: true,
    processedUsers,
    sentCount,
    failedCount,
  });
}
