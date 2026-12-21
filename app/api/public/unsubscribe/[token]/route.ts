import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: { token: string } }
) {
  const token = String(params.token ?? "").trim();
  if (!/^[a-f0-9]{16,64}$/i.test(token)) {
    return NextResponse.json({ error: "Neplatný odhlašovací token." }, { status: 400 });
  }

  let nextOptOut = true;
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await request.json()) as { action?: string };
      if (body.action === "resubscribe") {
        nextOptOut = false;
      }
    } catch {
      // Default to unsubscribe on empty/non-JSON POST (including RFC 8058 List-Unsubscribe=One-Click)
    }
  }

  const admin = createSupabaseAdminClient();
  const { data: customer } = await admin
    .from("customers")
    .select("id")
    .eq("opt_out_token", token)
    .maybeSingle();

  if (!customer) {
    return NextResponse.json({ error: "Odkaz nebyl nalezen." }, { status: 404 });
  }

  const { error } = await admin
    .from("customers")
    .update({ marketing_opt_out: nextOptOut } as never)
    .eq("id", (customer as { id: string }).id);

  if (error) {
    return NextResponse.json({ error: "Nastavení připomínek se nepodařilo aktualizovat." }, { status: 500 });
  }

  return NextResponse.json(
    { success: true, marketing_opt_out: nextOptOut },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
