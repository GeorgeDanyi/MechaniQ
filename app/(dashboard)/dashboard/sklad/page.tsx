import { Suspense } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { InventoryPageContent } from "@/components/inventory/inventory-page-content";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import type { Database } from "@/lib/database.types";
import type {
  InventoryCategory,
  InventoryItemRow,
  TyreRimType,
  TyreSeason,
  TyreSetRow,
  TyreSetStatus,
} from "@/lib/inventory-types";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const dynamic = "force-dynamic";

function getSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default function SkladPage({
  searchParams,
}: {
  searchParams?: { tab?: string };
}) {
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám sklad a Pneuhotel..." cards={4} />}>
      <SkladPageData initialTab={searchParams?.tab} />
    </Suspense>
  );
}

async function SkladPageData({ initialTab }: { initialTab?: string }) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const [
    { data: itemsData },
    { data: tyreSetsData },
    { data: customersData },
    { data: vehiclesData },
  ] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("*")
      .eq("user_id", tenantId)
      .order("name", { ascending: true }),
    supabase
      .from("tyre_sets")
      .select(
        "*, customer:customers(id, full_name, phone), vehicle:vehicles(id, license_plate, make, model)"
      )
      .eq("user_id", tenantId)
      .order("stored_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id, full_name")
      .eq("user_id", tenantId)
      .order("full_name", { ascending: true }),
    supabase
      .from("vehicles")
      .select("id, customer_id, license_plate, make, model")
      .eq("user_id", tenantId)
      .order("license_plate", { ascending: true }),
  ]);

  const items: InventoryItemRow[] = ((itemsData ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ""),
    sku: typeof row.sku === "string" ? row.sku : null,
    name: String(row.name ?? ""),
    category: (String(row.category ?? "other") as InventoryCategory),
    unit: String(row.unit ?? "ks"),
    quantity: Number(row.quantity ?? 0),
    min_quantity: Number(row.min_quantity ?? 0),
    purchase_price: Number(row.purchase_price ?? 0),
    sale_price: Number(row.sale_price ?? 0),
    supplier: typeof row.supplier === "string" ? row.supplier : null,
    location: typeof row.location === "string" ? row.location : null,
    notes: typeof row.notes === "string" ? row.notes : null,
    updated_at: String(row.updated_at ?? ""),
  }));

  const tyreSets: TyreSetRow[] = ((tyreSetsData ?? []) as Array<Record<string, unknown>>).map((row) => {
    const customer = getSingle(
      row.customer as { full_name?: string | null; phone?: string | null } | Array<{ full_name?: string | null; phone?: string | null }> | null
    );
    const vehicle = getSingle(
      row.vehicle as { license_plate?: string | null; make?: string | null; model?: string | null } | Array<{ license_plate?: string | null; make?: string | null; model?: string | null }> | null
    );

    return {
      id: String(row.id ?? ""),
      customer_id: String(row.customer_id ?? ""),
      vehicle_id: typeof row.vehicle_id === "string" ? row.vehicle_id : null,
      season: (String(row.season ?? "winter") as TyreSeason),
      storage_location: String(row.storage_location ?? ""),
      tyre_size: typeof row.tyre_size === "string" ? row.tyre_size : null,
      brand_model: typeof row.brand_model === "string" ? row.brand_model : null,
      dot_code: typeof row.dot_code === "string" ? row.dot_code : null,
      tread_fl_mm: row.tread_fl_mm !== null && row.tread_fl_mm !== undefined ? Number(row.tread_fl_mm) : null,
      tread_fr_mm: row.tread_fr_mm !== null && row.tread_fr_mm !== undefined ? Number(row.tread_fr_mm) : null,
      tread_rl_mm: row.tread_rl_mm !== null && row.tread_rl_mm !== undefined ? Number(row.tread_rl_mm) : null,
      tread_rr_mm: row.tread_rr_mm !== null && row.tread_rr_mm !== undefined ? Number(row.tread_rr_mm) : null,
      has_rims: Boolean(row.has_rims),
      rim_type: (String(row.rim_type ?? "alu") as TyreRimType),
      condition_notes: typeof row.condition_notes === "string" ? row.condition_notes : null,
      status: (String(row.status ?? "stored") as TyreSetStatus),
      stored_at: String(row.stored_at ?? ""),
      returned_at: typeof row.returned_at === "string" ? row.returned_at : null,
      customer_name: customer?.full_name ?? "Neznámý zákazník",
      customer_phone: customer?.phone ?? null,
      vehicle_plate: vehicle?.license_plate ? formatLicensePlate(vehicle.license_plate) : null,
      vehicle_label: vehicle ? [vehicle.make, vehicle.model].filter(Boolean).join(" ") || null : null,
    };
  });

  const customers = ((customersData ?? []) as Array<{ id: string; full_name: string | null }>).map((c) => ({
    id: c.id,
    full_name: c.full_name ?? "Neznámý zákazník",
  }));

  const vehicles = (
    (vehiclesData ?? []) as Array<{
      id: string;
      customer_id: string;
      license_plate: string;
      make: string | null;
      model: string | null;
    }>
  ).map((v) => ({
    id: v.id,
    customer_id: v.customer_id,
    license_plate: formatLicensePlate(v.license_plate),
    label: [v.make, v.model].filter(Boolean).join(" ") || "Vozidlo",
  }));

  return (
    <InventoryPageContent
      initialItems={items}
      initialTyreSets={tyreSets}
      customers={customers}
      vehicles={vehicles}
      initialTab={initialTab}
    />
  );
}
