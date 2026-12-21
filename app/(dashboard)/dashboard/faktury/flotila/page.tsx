import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  FleetBatchInvoiceContent,
  type FleetCustomerOption,
  type UnbilledWorkOrderOption,
} from "@/components/invoices/fleet-batch-invoice-content";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export default async function FleetBatchInvoicingPage() {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canAccessFinance) {
    redirect("/dashboard");
  }
  const tenantId = access.tenantUserId;

  const [
    { data: customersData },
    { data: ordersData },
    { data: directInvoicesData },
    { data: batchLinksData },
    { data: billingData },
  ] = await Promise.all([
    supabase
      .from("customers")
      .select("id, full_name, customer_type, ico, dic")
      .eq("user_id", tenantId)
      .order("full_name", { ascending: true }),
    supabase
      .from("work_orders")
      .select("id, customer_id, order_number, title, status, total_price, updated_at, vehicle:vehicles(license_plate, make, model)")
      .eq("user_id", tenantId)
      .in("status", ["done", "dokonceno", "delivered"])
      .order("updated_at", { ascending: false }),
    supabase
      .from("invoices")
      .select("work_order_id")
      .eq("user_id", tenantId)
      .not("work_order_id", "is", null),
    (supabase as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => Promise<{ data: Array<{ work_order_id: string }> | null }>;
        };
      };
    })
      .from("invoice_work_orders")
      .select("work_order_id")
      .eq("user_id", tenantId),
    supabase
      .from("business_settings")
      .select("is_vat_payer, default_vat_rate")
      .eq("user_id", tenantId)
      .maybeSingle(),
  ]);

  const billedOrderIds = new Set<string>();
  for (const row of (directInvoicesData ?? []) as Array<{ work_order_id: string | null }>) {
    if (row.work_order_id) billedOrderIds.add(row.work_order_id);
  }
  for (const row of batchLinksData ?? []) {
    if (row.work_order_id) billedOrderIds.add(row.work_order_id);
  }

  const customers: FleetCustomerOption[] = ((customersData ?? []) as Array<{
    id: string;
    full_name: string;
    customer_type: string;
    ico: string | null;
    dic?: string | null;
  }>).map((c) => ({
    id: c.id,
    full_name: c.full_name,
    customer_type: c.customer_type,
    ico: c.ico,
    dic: c.dic ?? null,
  }));

  const unbilledOrders: UnbilledWorkOrderOption[] = ((ordersData ?? []) as unknown as Array<{
    id: string;
    customer_id: string;
    order_number: string | null;
    title: string | null;
    status: string;
    total_price: number | null;
    updated_at: string;
    vehicle:
      | { license_plate?: string | null; make?: string | null; model?: string | null }
      | Array<{ license_plate?: string | null; make?: string | null; model?: string | null }>
      | null;
  }>)
    .filter((order) => !billedOrderIds.has(order.id))
    .map((order) => {
      const veh = Array.isArray(order.vehicle) ? order.vehicle[0] : order.vehicle;
      return {
        id: order.id,
        customer_id: order.customer_id,
        order_number: order.order_number,
        title: order.title || "Servisní zakázka",
        status: order.status,
        total_price: Number(order.total_price ?? 0),
        updated_at: order.updated_at,
        vehicle_plate: veh?.license_plate ?? null,
        vehicle_name: `${veh?.make ?? ""} ${veh?.model ?? ""}`.trim() || "Vozidlo",
      };
    });

  const billingRow = billingData as { is_vat_payer?: boolean | null; default_vat_rate?: number | null } | null;

  return (
    <FleetBatchInvoiceContent
      customers={customers}
      unbilledOrders={unbilledOrders}
      isVatPayer={Boolean(billingRow?.is_vat_payer)}
      vatRate={Number(billingRow?.default_vat_rate ?? 21)}
    />
  );
}
