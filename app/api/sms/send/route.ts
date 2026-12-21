import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { hasSmsPlanAccess, sendSMS } from "@/lib/sms";
import type { Database } from "@/lib/database.types";

type SendSmsPayload = {
  phone?: string;
  message?: string;
  workOrderId?: string | null;
  customerId?: string | null;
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
  const profileRow = profile as { plan?: string | null; sms_credits?: number | null } | null;

  if (!hasSmsPlanAccess(profileRow?.plan, profileRow?.sms_credits)) {
    return NextResponse.json(
      {
        success: false,
        error: "Váš tarif neobsahuje SMS modul ani nemáte dobité SMS kredity.",
        code: "PLAN_NOT_ALLOWED",
      },
      { status: 403 }
    );
  }

  let body: SendSmsPayload;
  try {
    body = (await request.json()) as SendSmsPayload;
  } catch {
    return NextResponse.json({ success: false, error: "Neplatné JSON tělo požadavku." }, { status: 400 });
  }

  const phone = String(body.phone ?? "").trim();
  const message = String(body.message ?? "").trim();
  if (!phone || !message) {
    return NextResponse.json({ success: false, error: "Pole 'phone' a 'message' jsou povinná." }, { status: 400 });
  }

  const result = await sendSMS(phone, message, {
    userId: user.id,
    workOrderId: body.workOrderId ?? null,
    customerId: body.customerId ?? null,
  });

  if (!result.success) {
    return NextResponse.json(result, { status: 400 });
  }

  return NextResponse.json(result, { status: 200 });
}
