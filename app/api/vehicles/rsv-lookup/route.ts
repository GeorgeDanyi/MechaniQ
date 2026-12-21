import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { assertSameOrigin, checkRateLimit } from "@/lib/rate-limit";
import { lookupVehicleInRsv } from "@/lib/rsv-api";

export const runtime = "nodejs";

type RsvLookupBody = {
  vin?: string;
  orv?: string;
  tp?: string;
};

export async function POST(request: Request) {
  const originCheck = assertSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ success: false, error: originCheck.error }, { status: 403 });
  }

  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ success: false, error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const rl = checkRateLimit(`rsv-lookup:${user.id}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: "Překročen limit dotazů do registru vozidel. Zkuste to prosím za chvíli." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: RsvLookupBody;
  try {
    body = (await request.json()) as RsvLookupBody;
  } catch {
    return NextResponse.json({ success: false, error: "Neplatný požadavek." }, { status: 400 });
  }

  const result = await lookupVehicleInRsv({
    vin: body.vin,
    orv: body.orv,
    tp: body.tp,
  });

  return NextResponse.json(result, { status: 200 });
}
