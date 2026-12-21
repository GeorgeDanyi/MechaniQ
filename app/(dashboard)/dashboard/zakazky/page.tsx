import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { WorkOrdersPageContent, type WorkOrderListItem } from "@/components/work-orders/work-orders-page-content";
import { DataLoadError } from "@/components/ui/data-load-error";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import type { Database } from "@/lib/database.types";
import { formatCustomerName } from "@/lib/utils";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { normalizeWorkOrderStatus } from "@/lib/work-order-statuses";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

function getName(value: unknown) {
  if (!value) return "Neznámý zákazník";
  if (Array.isArray(value)) return value[0]?.full_name ?? "Neznámý zákazník";
  return (value as { full_name?: string }).full_name ?? "Neznámý zákazník";
}

function getVehicle(value: unknown) {
  if (!value) return { plate: formatLicensePlate(""), make: "", model: "" };
  if (Array.isArray(value)) {
    const v = value[0] as { license_plate?: string; make?: string; model?: string } | undefined;
    return {
      plate: formatLicensePlate(v?.license_plate ?? ""),
      make: v?.make ?? "",
      model: v?.model ?? "",
    };
  }
  const v = value as { license_plate?: string; make?: string; model?: string };
  return {
    plate: formatLicensePlate(v.license_plate ?? ""),
    make: v.make ?? "",
    model: v.model ?? "",
  };
}

export default function ZakazkyPage({
  searchParams,
}: {
  searchParams: { customer_id?: string; vehicle_id?: string; spz?: string; status?: string; order?: string };
}) {
  if (searchParams.order) {
    redirect(`/dashboard/zakazky/${searchParams.order}`);
  }
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám zakázky..." cards={4} />}>
      <ZakazkyPageData searchParams={searchParams} />
    </Suspense>
  );
}

async function ZakazkyPageData({
  searchParams,
}: {
  searchParams: { customer_id?: string; vehicle_id?: string; spz?: string; status?: string; order?: string };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const { data, error: ordersError } = await supabase
    .from("work_orders")
    .select(
      "id, order_number, title, description, status, approval_status, estimated_completion, total_price, created_at, updated_at, customer:customers(full_name), vehicle:vehicles(license_plate, make, model)"
    )
    .eq("user_id", tenantId)
    .order("updated_at", { ascending: false });

  const orderRows = (data ?? []) as Array<{
    id: string;
    order_number: string | null;
    title: string;
    description: string | null;
    status: WorkOrderListItem["status"];
    approval_status?: string | null;
    estimated_completion: string | null;
    total_price: number | null;
    created_at: string;
    updated_at: string;
    customer: unknown;
    vehicle: unknown;
  }>;

  const orderIds = orderRows.map((order) => order.id);

  const [{ data: noteRows, error: noteError }, { data: readRows, error: readError }] = orderIds.length
    ? await Promise.all([
        supabase
          .from("work_order_notes")
          .select("work_order_id, created_at, user_id, note_type")
          .in("work_order_id", orderIds)
          .or(`note_type.eq.customer,user_id.neq.${user.id}`),
        supabase
          .from("work_order_note_reads")
          .select("work_order_id, last_read_at")
          .eq("user_id", user.id)
          .in("work_order_id", orderIds),
      ])
    : [{ data: [] }, { data: [] }];

  if (ordersError || noteError || readError) {
    return (
      <DataLoadError
        title="Nepodařilo se načíst zakázky"
        message={ordersError?.message || noteError?.message || readError?.message}
      />
    );
  }

  const readRowsTyped = (readRows ?? []) as Array<{ work_order_id: string; last_read_at: string }>;
  const noteRowsTyped = (noteRows ?? []) as Array<{ work_order_id: string; created_at: string; user_id: string }>;

  const readAtByOrder = new Map(readRowsTyped.map((row) => [row.work_order_id, row.last_read_at]));
  const unreadByOrder = new Map<string, number>();

  for (const row of noteRowsTyped) {
    const lastReadAt = readAtByOrder.get(row.work_order_id);
    if (lastReadAt && new Date(row.created_at) <= new Date(lastReadAt)) {
      continue;
    }
    unreadByOrder.set(row.work_order_id, (unreadByOrder.get(row.work_order_id) ?? 0) + 1);
  }

  const orders: WorkOrderListItem[] = orderRows.map((order) => {
    const customerName = getName(order.customer);
    const vehicle = getVehicle(order.vehicle);
    return {
      id: order.id,
      order_number: order.order_number,
      title: order.title,
      description: order.description,
      status: normalizeWorkOrderStatus(order.status),
      approval_status: order.approval_status ?? "not_required",
      customer_name: customerName,
      vehicle_plate: vehicle.plate,
      vehicle_label: [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Neznámé vozidlo",
      estimated_completion: order.estimated_completion,
      total_price: order.total_price,
      created_at: order.created_at,
      updated_at: order.updated_at,
      unread_notes_count: unreadByOrder.get(order.id) ?? 0,
    };
  });

  const { data: customersData } = await supabase
    .from("customers")
    .select("id, full_name, first_name, last_name, phone, email, vehicles(id, license_plate, make, model, year)")
    .eq("user_id", tenantId)
    .order("full_name");

  const { data: mechanicsData } = await supabase
    .from("mechanics")
    .select("id, name")
    .eq("user_id", tenantId)
    .order("name");

  const mechanicOptions = ((mechanicsData ?? []) as Array<{ id: string; name: string }>).map((m) => m.name);

  const customersRows = (customersData ?? []) as Array<{
    id: string;
    full_name: string | null;
    first_name: string;
    last_name: string;
    phone: string | null;
    email: string | null;
    vehicles:
      | Array<{
          id: string;
          license_plate: string;
          make: string | null;
          model: string | null;
          year: number | null;
        }>
      | null;
  }>;

  const initialCustomers = customersRows.map((c) => ({
    id: c.id,
    full_name: formatCustomerName(c.first_name, c.last_name, c.full_name),
    phone: c.phone,
    email: c.email,
    vehicles: (c.vehicles ?? []).map((v) => ({
      id: v.id,
      license_plate: v.license_plate,
      make: v.make,
      model: v.model,
      year: v.year,
    })),
  }));

  return (
    <WorkOrdersPageContent
      initialOrders={orders}
      initialCustomers={initialCustomers}
      mechanicOptions={mechanicOptions}
      autoOpenCustomerId={searchParams.customer_id}
      autoOpenVehicleId={searchParams.vehicle_id}
      initialSearch={searchParams.spz}
      initialStatus={searchParams.status}
    />
  );
}
