import { notFound } from "next/navigation";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { CustomerDetailContent } from "@/components/customers/customer-detail-content";
import type { Database, TableRow } from "@/lib/database.types";

type Vehicle = TableRow<"vehicles">;

export default async function CustomerDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const customerId = params.id;
  const [{ data: customer }, { data: vehicles }, { data: workOrders }] = await Promise.all([
    supabase
      .from("customers")
      .select("*")
      .eq("id", customerId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("vehicles")
      .select("*")
      .eq("customer_id", customerId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("work_orders")
      .select("id, order_number, status, updated_at, total_price")
      .eq("customer_id", customerId)
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false }),
  ]);

  if (!customer) {
    notFound();
  }

  const vehicleList = (vehicles ?? []) as Vehicle[];
  return <CustomerDetailContent customer={customer} vehicles={vehicleList} workOrders={workOrders ?? []} />;
}
