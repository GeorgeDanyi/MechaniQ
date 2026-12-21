import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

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

  // Export is allowed even in Read-Only mode (GDPR data portability), but restricted to the workshop owner.
  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canManageBilling) {
    return NextResponse.json(
      { error: "Kompletní export dat servisu může stáhnout pouze majitel účtu." },
      { status: 403 }
    );
  }

  const tenantId = access.tenantUserId;
  const rawTable = (table: string) =>
    (supabase as unknown as {
      from: (t: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => Promise<{ data: unknown[] | null }>;
        } & Promise<{ data: unknown[] | null }>;
      };
    }).from(table);

  const [
    profileRes,
    businessRes,
    customersRes,
    vehiclesRes,
    workOrdersRes,
    workOrderItemsRes,
    workOrderNotesRes,
    workOrderStatusLogsRes,
    workOrderInspectionsRes,
    workOrderPhotosRes,
    appointmentsRes,
    invoicesRes,
    invoiceItemsRes,
    invoiceWorkOrdersRes,
    inventoryRes,
    inventoryMovementsRes,
    tyreSetsRes,
    priceListRes,
    mechanicsRes,
    workingHoursRes,
    remindersLogRes,
    smsTemplatesRes,
    smsLogRes,
    smsCreditTxRes,
    workshopMembersRes,
    legalAcceptancesRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", tenantId).maybeSingle(),
    supabase.from("business_settings").select("*").eq("user_id", tenantId).maybeSingle(),
    supabase.from("customers").select("*").eq("user_id", tenantId),
    supabase.from("vehicles").select("*").eq("user_id", tenantId),
    supabase.from("work_orders").select("*").eq("user_id", tenantId),
    supabase.from("work_order_items").select("*"),
    supabase.from("work_order_notes").select("*"),
    supabase.from("work_order_status_logs").select("*").eq("user_id", tenantId),
    rawTable("work_order_inspections").select("*").eq("user_id", tenantId),
    supabase
      .from("work_order_photos")
      .select("id, work_order_id, filename, caption, phase, photo_type, storage_path, created_at"),
    supabase.from("appointments").select("*").eq("user_id", tenantId),
    supabase.from("invoices").select("*").eq("user_id", tenantId),
    supabase.from("invoice_items").select("*"),
    rawTable("invoice_work_orders").select("*").eq("user_id", tenantId),
    supabase.from("inventory_items").select("*").eq("user_id", tenantId),
    rawTable("inventory_movements").select("*").eq("user_id", tenantId),
    supabase.from("tyre_sets").select("*").eq("user_id", tenantId),
    supabase.from("price_list_items").select("*").eq("user_id", tenantId),
    supabase.from("mechanics").select("*").eq("user_id", tenantId),
    supabase.from("working_hours").select("*").eq("user_id", tenantId),
    rawTable("service_reminders_log").select("*").eq("user_id", tenantId),
    supabase.from("sms_templates").select("*").eq("user_id", tenantId),
    supabase.from("sms_log").select("*").eq("user_id", tenantId).order("created_at", { ascending: false }),
    rawTable("sms_credit_transactions").select("*").eq("user_id", tenantId),
    rawTable("workshop_members")
      .select("id, email, full_name, role, status, created_at, accepted_at")
      .eq("owner_id", tenantId),
    rawTable("legal_acceptances").select("*").eq("user_id", user.id),
  ]);

  const payload = {
    exported_at: new Date().toISOString(),
    gdpr_export_type: "full_workshop_account_export",
    account: {
      id: user.id,
      email: user.email,
      created_at: user.created_at,
    },
    profile: profileRes.data ?? null,
    business_settings: businessRes.data ?? null,
    legal_acceptances: legalAcceptancesRes.data ?? [],
    workshop_members: workshopMembersRes.data ?? [],
    mechanics: mechanicsRes.data ?? [],
    working_hours: workingHoursRes.data ?? [],
    price_list_items: priceListRes.data ?? [],
    customers: customersRes.data ?? [],
    vehicles: vehiclesRes.data ?? [],
    work_orders: workOrdersRes.data ?? [],
    work_order_items: workOrderItemsRes.data ?? [],
    work_order_notes: workOrderNotesRes.data ?? [],
    work_order_status_logs: workOrderStatusLogsRes.data ?? [],
    work_order_inspections: workOrderInspectionsRes.data ?? [],
    work_order_photos: workOrderPhotosRes.data ?? [],
    appointments: appointmentsRes.data ?? [],
    invoices: invoicesRes.data ?? [],
    invoice_items: invoiceItemsRes.data ?? [],
    invoice_work_orders: invoiceWorkOrdersRes.data ?? [],
    inventory_items: inventoryRes.data ?? [],
    inventory_movements: inventoryMovementsRes.data ?? [],
    tyre_sets: tyreSetsRes.data ?? [],
    service_reminders_log: remindersLogRes.data ?? [],
    sms_templates: smsTemplatesRes.data ?? [],
    sms_log: smsLogRes.data ?? [],
    sms_credit_transactions: smsCreditTxRes.data ?? [],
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
