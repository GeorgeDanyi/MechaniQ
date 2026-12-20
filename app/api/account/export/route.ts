import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const [
    profileRes,
    businessRes,
    customersRes,
    vehiclesRes,
    workOrdersRes,
    workOrderItemsRes,
    appointmentsRes,
    invoicesRes,
    invoiceItemsRes,
    inventoryRes,
    tyreSetsRes,
    smsLogRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("business_settings").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("customers").select("*").eq("user_id", user.id),
    supabase.from("vehicles").select("*").eq("user_id", user.id),
    supabase.from("work_orders").select("*").eq("user_id", user.id),
    supabase.from("work_order_items").select("*"),
    supabase.from("appointments").select("*").eq("user_id", user.id),
    supabase.from("invoices").select("*").eq("user_id", user.id),
    supabase.from("invoice_items").select("*"),
    supabase.from("inventory_items").select("*").eq("user_id", user.id),
    supabase.from("tyre_sets").select("*").eq("user_id", user.id),
    supabase.from("sms_log").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(500),
  ]);

  const payload = {
    exported_at: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email,
      created_at: user.created_at,
    },
    profile: profileRes.data ?? null,
    business_settings: businessRes.data ?? null,
    customers: customersRes.data ?? [],
    vehicles: vehiclesRes.data ?? [],
    work_orders: workOrdersRes.data ?? [],
    work_order_items: workOrderItemsRes.data ?? [],
    appointments: appointmentsRes.data ?? [],
    invoices: invoicesRes.data ?? [],
    invoice_items: invoiceItemsRes.data ?? [],
    inventory_items: inventoryRes.data ?? [],
    tyre_sets: tyreSetsRes.data ?? [],
    sms_log: smsLogRes.data ?? [],
  };

  const filename = `mechaniq-export-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
