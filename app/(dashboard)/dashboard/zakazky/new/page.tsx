import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NewWorkOrderContent } from "@/components/work-orders/new-work-order-content";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export default async function NewWorkOrderPage() {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const [{ data: customersData }, { data: vehiclesData }, { data: priceListData }] = await Promise.all([
    supabase.from("customers").select("id, full_name, phone, email").eq("user_id", tenantId).order("full_name"),
    supabase
      .from("vehicles")
      .select("id, customer_id, license_plate, make, model, year")
      .eq("user_id", tenantId)
      .order("created_at", { ascending: false }),
    supabase
      .from("price_list_items")
      .select("id, name, item_type, default_price")
      .eq("user_id", tenantId)
      .order("name", { ascending: true }),
  ]);

  const vehicleRows = (vehiclesData ?? []) as Array<{
    id: string;
    customer_id: string;
    license_plate: string;
    make: string | null;
    model: string | null;
    year: number | null;
  }>;
  const customerRows = (customersData ?? []) as Array<{
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
  }>;

  const vehiclesByCustomer = vehicleRows.reduce<
    Record<string, Array<{ id: string; license_plate: string; make: string | null; model: string | null; year: number | null }>>
  >((acc, vehicle) => {
    if (!acc[vehicle.customer_id]) acc[vehicle.customer_id] = [];
    acc[vehicle.customer_id].push({
      id: vehicle.id,
      license_plate: vehicle.license_plate,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
    });
    return acc;
  }, {});

  const customers = customerRows.map((customer) => ({
    id: customer.id,
    full_name: customer.full_name,
    phone: customer.phone,
    email: customer.email,
    vehicles: vehiclesByCustomer[customer.id] ?? [],
  }));

  const priceListItems = ((priceListData ?? []) as Array<{
    id: string;
    name: string;
    item_type: string;
    default_price: number | null;
  }>).map((item) => ({
    id: item.id,
    name: item.name,
    item_type: (item.item_type === "part" ? "part" : "labor") as "labor" | "part",
    default_price: Number(item.default_price ?? 0),
  }));

  return <NewWorkOrderContent initialCustomers={customers} priceListItems={priceListItems} />;
}
