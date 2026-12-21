import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { hasSmsPlanAccess, sendSMS } from "@/lib/sms";
import type { Database } from "@/lib/database.types";

type ConfirmSendPayload = {
  phone?: string;
  message?: string;
  workOrderId?: string | null;
  userId?: string;
};

export async function POST(request: Request) {
  if (!SMS_FEATURE_ENABLED) {
    return NextResponse.json(
      { success: false, error: "SMS modul je dočasně pozastaven. Použijte E-mail nebo WhatsApp." },
      { status: 503 }
    );
  }

  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.json({ success: false, error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("plan, sms_credits")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return NextResponse.json({ success: false, error: profileError.message }, { status: 400 });
  }

  const typedProfile = profile as { plan?: string | null; sms_credits?: number | null } | null;
  if (!hasSmsPlanAccess(typedProfile?.plan, typedProfile?.sms_credits)) {
    return NextResponse.json(
      {
        success: false,
        error: "Váš tarif neobsahuje SMS modul ani nemáte dobité SMS kredity.",
        code: "PLAN_NOT_ALLOWED",
      },
      { status: 403 }
    );
  }

  let body: ConfirmSendPayload;
  try {
    body = (await request.json()) as ConfirmSendPayload;
  } catch {
    return NextResponse.json({ success: false, error: "Neplatné JSON tělo požadavku." }, { status: 400 });
  }

  const message = String(body.message ?? "").trim();
  const workOrderId = String(body.workOrderId ?? "").trim();
  const claimedUserId = String(body.userId ?? "").trim();
  if (!message || !workOrderId) {
    return NextResponse.json(
      { success: false, error: "Pole 'message' a 'workOrderId' jsou povinná." },
      { status: 400 }
    );
  }
  if (claimedUserId && claimedUserId !== user.id) {
    return NextResponse.json({ success: false, error: "Neplatný uživatel." }, { status: 403 });
  }

  const { data: order, error: orderError } = await supabase
    .from("work_orders")
    .select("id, customer_id, customer:customers(phone)")
    .eq("id", workOrderId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (orderError) {
    return NextResponse.json({ success: false, error: orderError.message }, { status: 400 });
  }
  if (!order) {
    return NextResponse.json({ success: false, error: "Zakázka nebyla nalezena." }, { status: 404 });
  }

  const typedOrder = order as unknown as {
    id: string;
    customer_id: string | null;
    customer: { phone?: string | null } | Array<{ phone?: string | null }> | null;
  };
  const customerRow = Array.isArray(typedOrder.customer) ? typedOrder.customer[0] : typedOrder.customer;
  const dbPhone = String(customerRow?.phone ?? "").trim();
  if (!dbPhone) {
    return NextResponse.json(
      { success: false, error: "Zákazník u zakázky nemá vyplněné telefonní číslo." },
      { status: 400 }
    );
  }

  const result = await sendSMS(dbPhone, message, {
    userId: user.id,
    workOrderId: typedOrder.id,
    customerId: typedOrder.customer_id ?? null,
  });

  if (!result.success) {
    return NextResponse.json(
      { success: false, error: result.error ?? "Odeslání SMS selhalo.", code: result.code },
      { status: result.code === "PLAN_NOT_ALLOWED" ? 403 : 400 }
    );
  }

  return NextResponse.json({ success: true }, { status: 200 });
}
