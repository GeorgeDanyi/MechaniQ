import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  // Allowed even in Read-Only mode (GDPR Art. 15 / 20 data subject access & portability)
  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;
  const customerId = params.id;

  const { data: customer } = await supabase
    .from("customers")
    .select("*")
    .eq("id", customerId)
    .eq("user_id", tenantId)
    .maybeSingle();

  if (!customer) {
    return NextResponse.json({ error: "Zákazník nebyl nalezen." }, { status: 404 });
  }

  const rawSupabase = supabase as unknown as {
    from: (table: string) => {
      select: (q: string) => {
        eq: (c: string, v: string) => {
          eq?: (c: string, v: string) => Promise<{ data: unknown[] | null }>;
        } & Promise<{ data: unknown[] | null }>;
        in: (c: string, v: string[]) => Promise<{ data: unknown[] | null }>;
      };
    };
  };

  const [
    vehiclesRes,
    workOrdersRes,
    appointmentsRes,
    tyreSetsRes,
    invoicesRes,
    remindersRes,
    smsLogRes,
  ] = await Promise.all([
    supabase.from("vehicles").select("*").eq("customer_id", customerId).eq("user_id", tenantId),
    supabase.from("work_orders").select("*").eq("customer_id", customerId).eq("user_id", tenantId),
    supabase.from("appointments").select("*").eq("customer_id", customerId).eq("user_id", tenantId),
    supabase.from("tyre_sets").select("*").eq("customer_id", customerId).eq("user_id", tenantId),
    access.canAccessFinance
      ? supabase.from("invoices").select("*").eq("customer_id", customerId).eq("user_id", tenantId)
      : Promise.resolve({ data: [] }),
    (supabase as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: string) => Promise<{ data: unknown[] | null }>;
          };
        };
      };
    })
      .from("service_reminders_log")
      .select("*")
      .eq("customer_id", customerId)
      .eq("user_id", tenantId),
    supabase.from("sms_log").select("*").eq("customer_id", customerId).eq("user_id", tenantId),
  ]);

  const workOrderIds = ((workOrdersRes.data ?? []) as Array<{ id: string }>).map((w) => w.id);
  const invoiceIds = ((invoicesRes.data ?? []) as Array<{ id: string }>).map((i) => i.id);

  const [workOrderItemsRes, workOrderNotesRes, workOrderInspectionsRes, workOrderPhotosRes, invoiceItemsRes] =
    await Promise.all([
      workOrderIds.length > 0
        ? supabase.from("work_order_items").select("*").in("work_order_id", workOrderIds)
        : Promise.resolve({ data: [] }),
      workOrderIds.length > 0
        ? supabase.from("work_order_notes").select("*").in("work_order_id", workOrderIds)
        : Promise.resolve({ data: [] }),
      workOrderIds.length > 0
        ? rawSupabase.from("work_order_inspections").select("*").in("work_order_id", workOrderIds)
        : Promise.resolve({ data: [] }),
      workOrderIds.length > 0
        ? supabase
            .from("work_order_photos")
            .select("id, work_order_id, filename, caption, phase, created_at")
            .in("work_order_id", workOrderIds)
        : Promise.resolve({ data: [] }),
      invoiceIds.length > 0
        ? supabase.from("invoice_items").select("*").in("invoice_id", invoiceIds)
        : Promise.resolve({ data: [] }),
    ]);

  const payload = {
    exported_at: new Date().toISOString(),
    gdpr_export_type: "customer_data_subject_export",
    customer,
    vehicles: vehiclesRes.data ?? [],
    work_orders: workOrdersRes.data ?? [],
    work_order_items: workOrderItemsRes.data ?? [],
    work_order_notes: workOrderNotesRes.data ?? [],
    work_order_inspections: workOrderInspectionsRes.data ?? [],
    work_order_photos_metadata: workOrderPhotosRes.data ?? [],
    appointments: appointmentsRes.data ?? [],
    tyre_sets: tyreSetsRes.data ?? [],
    invoices: invoicesRes.data ?? [],
    invoice_items: invoiceItemsRes.data ?? [],
    service_reminders_log: remindersRes.data ?? [],
    sms_log: smsLogRes.data ?? [],
  };

  const safeId = customerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12);
  const filename = `gdpr-zakaznik-${safeId}-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
