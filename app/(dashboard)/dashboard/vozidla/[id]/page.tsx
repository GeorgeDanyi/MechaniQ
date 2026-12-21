import { notFound } from "next/navigation";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { VehicleDetailContent } from "@/components/vehicles/vehicle-detail-content";
import type { Database, TableRow } from "@/lib/database.types";
import type { TyreRimType, TyreSeason, TyreSetRow, TyreSetStatus } from "@/lib/inventory-types";
import { formatCustomerName } from "@/lib/utils";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

type Vehicle = TableRow<"vehicles">;
type Customer = TableRow<"customers">;
type WorkOrder = Pick<
  TableRow<"work_orders">,
  "id" | "order_number" | "status" | "updated_at" | "total_price" | "title"
>;

export default async function VehicleDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const vehicleId = params.id;
  const [{ data: vehicle }, { data: customers }, { data: workOrders }, { data: tyreSetsData }] = await Promise.all([
    supabase
      .from("vehicles")
      .select("*")
      .eq("id", vehicleId)
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase.from("customers").select("*").eq("user_id", tenantId).order("full_name"),
    supabase
      .from("work_orders")
      .select("id, order_number, status, updated_at, total_price, title")
      .eq("vehicle_id", vehicleId)
      .eq("user_id", tenantId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("tyre_sets")
      .select("*")
      .eq("vehicle_id", vehicleId)
      .eq("user_id", tenantId)
      .order("stored_at", { ascending: false }),
  ]);

  if (!vehicle) {
    notFound();
  }
  const vehicleRow = vehicle as Vehicle;

  const customerList = (customers ?? []) as Customer[];
  const owner = customerList.find((item) => item.id === vehicleRow.customer_id);
  if (!owner) {
    notFound();
  }

  const ownerDisplayName = owner.full_name ?? formatCustomerName(owner.first_name, owner.last_name);
  const formattedPlate = formatLicensePlate(vehicleRow.license_plate);
  const vehicleLabel = [vehicleRow.make, vehicleRow.model].filter(Boolean).join(" ") || null;

  const tyreSets: TyreSetRow[] = ((tyreSetsData ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ""),
    customer_id: String(row.customer_id ?? owner.id),
    vehicle_id: typeof row.vehicle_id === "string" ? row.vehicle_id : vehicleRow.id,
    season: String(row.season ?? "winter") as TyreSeason,
    storage_location: String(row.storage_location ?? ""),
    tyre_size: typeof row.tyre_size === "string" ? row.tyre_size : null,
    brand_model: typeof row.brand_model === "string" ? row.brand_model : null,
    dot_code: typeof row.dot_code === "string" ? row.dot_code : null,
    tread_fl_mm: row.tread_fl_mm !== null && row.tread_fl_mm !== undefined ? Number(row.tread_fl_mm) : null,
    tread_fr_mm: row.tread_fr_mm !== null && row.tread_fr_mm !== undefined ? Number(row.tread_fr_mm) : null,
    tread_rl_mm: row.tread_rl_mm !== null && row.tread_rl_mm !== undefined ? Number(row.tread_rl_mm) : null,
    tread_rr_mm: row.tread_rr_mm !== null && row.tread_rr_mm !== undefined ? Number(row.tread_rr_mm) : null,
    has_rims: Boolean(row.has_rims),
    rim_type: String(row.rim_type ?? "alu") as TyreRimType,
    condition_notes: typeof row.condition_notes === "string" ? row.condition_notes : null,
    status: String(row.status ?? "stored") as TyreSetStatus,
    stored_at: String(row.stored_at ?? ""),
    returned_at: typeof row.returned_at === "string" ? row.returned_at : null,
    customer_name: ownerDisplayName,
    customer_phone: owner.phone ?? null,
    vehicle_plate: formattedPlate,
    vehicle_label: vehicleLabel,
  }));

  return (
    <VehicleDetailContent
      vehicle={vehicleRow}
      owner={owner}
      customers={customerList.map((customer) => ({
        id: customer.id,
        full_name: formatCustomerName(customer.first_name, customer.last_name),
      }))}
      workOrders={(workOrders ?? []) as WorkOrder[]}
      tyreSets={tyreSets}
    />
  );
}
