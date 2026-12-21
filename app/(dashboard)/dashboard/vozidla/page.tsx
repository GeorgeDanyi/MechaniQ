import { Suspense } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { VehiclesPageContent, type VehicleListRow } from "@/components/vehicles/vehicles-page-content";
import { DataLoadError } from "@/components/ui/data-load-error";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import type { Database, TableRow } from "@/lib/database.types";
import { formatCustomerName } from "@/lib/utils";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

type Vehicle = TableRow<"vehicles">;
type Customer = TableRow<"customers">;
type WorkOrder = Pick<TableRow<"work_orders">, "vehicle_id">;

export default function VozidlaPage({
  searchParams,
}: {
  searchParams: { customer?: string };
}) {
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám vozidla..." cards={3} />}>
      <VozidlaPageData searchParams={searchParams} />
    </Suspense>
  );
}

async function VozidlaPageData({
  searchParams,
}: {
  searchParams: { customer?: string };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const [{ data: vehicles, error: vehiclesError }, { data: customers, error: customersError }, { data: workOrders, error: ordersError }] = await Promise.all([
    supabase.from("vehicles").select("*").eq("user_id", tenantId).order("created_at", { ascending: false }),
    supabase.from("customers").select("*").eq("user_id", tenantId).order("full_name"),
    supabase.from("work_orders").select("vehicle_id").eq("user_id", tenantId),
  ]);

  if (vehiclesError || customersError || ordersError) {
    return (
      <DataLoadError
        title="Nepodařilo se načíst vozidla"
        message={vehiclesError?.message || customersError?.message || ordersError?.message}
      />
    );
  }

  const customerList = (customers ?? []) as Customer[];
  const customerMap = customerList.reduce<Record<string, Customer>>((acc, customer) => {
    acc[customer.id] = customer;
    return acc;
  }, {});

  const repairsMap = ((workOrders ?? []) as WorkOrder[]).reduce<Record<string, number>>((acc, order) => {
    acc[order.vehicle_id] = (acc[order.vehicle_id] ?? 0) + 1;
    return acc;
  }, {});

  const rows: VehicleListRow[] = ((vehicles ?? []) as Array<Vehicle & {
    current_tyre_type?: string | null;
    fuel_type?: string | null;
    engine_volume?: number | null;
    engine_power_kw?: number | null;
    color?: string | null;
    orv_number?: string | null;
  }>).map((vehicle) => ({
    id: vehicle.id,
    customer_id: vehicle.customer_id,
    license_plate: vehicle.license_plate,
    make: vehicle.make ?? "",
    model: vehicle.model ?? "",
    make_model: `${vehicle.make ?? "Neznámá značka"} ${vehicle.model ?? ""}`.trim(),
    vin: vehicle.vin ?? null,
    year: vehicle.year,
    mileage: vehicle.mileage ?? null,
    oil_change_km: vehicle.oil_change_km ?? null,
    oil_change_date: vehicle.oil_change_date ?? null,
    tyre_change_month: vehicle.tyre_change_month ?? null,
    current_tyre_type: vehicle.current_tyre_type ?? null,
    fuel_type: vehicle.fuel_type ?? null,
    engine_volume: vehicle.engine_volume ?? null,
    engine_power_kw: vehicle.engine_power_kw ?? null,
    color: vehicle.color ?? null,
    orv_number: vehicle.orv_number ?? null,
    notes: vehicle.notes ?? null,
    owner_name: customerMap[vehicle.customer_id]
      ? formatCustomerName(
          customerMap[vehicle.customer_id].first_name,
          customerMap[vehicle.customer_id].last_name,
          customerMap[vehicle.customer_id].full_name
        )
      : "Neznámý zákazník",
    repairs_count: repairsMap[vehicle.id] ?? 0,
    stk_due_date: vehicle.stk_due_date ?? null,
  }));

  return (
    <VehiclesPageContent
      vehicles={rows}
      customers={customerList.map((customer) => ({
        id: customer.id,
        full_name: formatCustomerName(customer.first_name, customer.last_name, customer.full_name),
      }))}
      initialCustomerId={searchParams.customer}
    />
  );
}
