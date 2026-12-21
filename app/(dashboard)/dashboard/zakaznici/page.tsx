import { Suspense } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { CustomersPageContent, type CustomerListRow } from "@/components/customers/customers-page-content";
import { DataLoadError } from "@/components/ui/data-load-error";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import type { Database, TableRow } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

type Customer = TableRow<"customers">;
type Vehicle = TableRow<"vehicles">;
type WorkOrder = TableRow<"work_orders">;

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", {
  dateStyle: "medium",
});

export default function ZakazniciPage() {
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám zákazníky..." cards={3} />}>
      <ZakazniciPageData />
    </Suspense>
  );
}

async function ZakazniciPageData() {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const [{ data: customers, error: customersError }, { data: vehicles, error: vehiclesError }, { data: orders, error: ordersError }] = await Promise.all([
    supabase
      .from("customers")
      .select("*")
      .eq("user_id", tenantId)
      .order("created_at", { ascending: false }),
    supabase.from("vehicles").select("id, customer_id").eq("user_id", tenantId),
    supabase
      .from("work_orders")
      .select("id, customer_id, order_number, created_at, updated_at")
      .eq("user_id", tenantId),
  ]);

  if (customersError || vehiclesError || ordersError) {
    return (
      <DataLoadError
        title="Nepodařilo se načíst zákazníky"
        message={customersError?.message || vehiclesError?.message || ordersError?.message}
      />
    );
  }

  const customersList = customers ?? [];
  const vehiclesList = (vehicles ?? []) as Pick<Vehicle, "id" | "customer_id">[];
  const ordersList = (orders ?? []) as Pick<
    WorkOrder,
    "id" | "customer_id" | "order_number" | "created_at" | "updated_at"
  >[];

  const vehicleCountMap = vehiclesList.reduce<Record<string, number>>((acc, vehicle) => {
    acc[vehicle.customer_id] = (acc[vehicle.customer_id] ?? 0) + 1;
    return acc;
  }, {});

  const latestOrderMap = ordersList.reduce<Record<string, Pick<WorkOrder, "order_number" | "updated_at">>>(
    (acc, order) => {
      const existing = acc[order.customer_id];
      const currentDate = new Date(order.updated_at).getTime();
      const existingDate = existing ? new Date(existing.updated_at).getTime() : 0;
      if (!existing || currentDate > existingDate) {
        acc[order.customer_id] = {
          order_number: order.order_number,
          updated_at: order.updated_at,
        };
      }
      return acc;
    },
    {}
  );

  const rows: CustomerListRow[] = (customersList as Customer[]).map((customer) => {
    const latestOrder = latestOrderMap[customer.id];
    return {
      id: customer.id,
      first_name: customer.first_name,
      last_name: customer.last_name,
      full_name: customer.full_name,
      customer_type: customer.customer_type,
      phone: customer.phone,
      email: customer.email,
      vehicleCount: vehicleCountMap[customer.id] ?? 0,
      lastOrder: latestOrder
        ? `${latestOrder.order_number ?? "Bez čísla"} (${dateFormatter.format(new Date(latestOrder.updated_at))})`
        : "Žádná",
      last_order_date: latestOrder ? latestOrder.updated_at : null,
    };
  });

  return <CustomersPageContent customers={rows} />;
}
