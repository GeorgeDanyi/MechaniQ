import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { lookupVehicleInRsv } from "@/lib/rsv-api";

export const runtime = "nodejs";

type RsvLookupBody = {
  vin?: string;
  orv?: string;
  tp?: string;
};

export async function POST(request: Request) {
  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ success: false, error: "Uživatel není přihlášen." }, { status: 401 });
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
