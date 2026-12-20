import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { PneuhotelLabelPrint, type PneuhotelLabelData } from "@/components/inventory/pneuhotel-label-print";
import type { Database } from "@/lib/database.types";
import type { TyreRimType, TyreSeason } from "@/lib/inventory-types";
import { formatLicensePlate } from "@/lib/vehicle-format";

export const dynamic = "force-dynamic";

function getSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function PneuhotelLabelPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [{ data: tyreSetData }, { data: settingsData }, { data: profileData }] = await Promise.all([
    supabase
      .from("tyre_sets")
      .select(
        "*, customer:customers(id, full_name, phone, email), vehicle:vehicles(id, license_plate, make, model)"
      )
      .eq("id", params.id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("business_settings")
      .select("company_name, address, ico")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("business_name, full_name, phone")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (!tyreSetData) {
    notFound();
  }

  const row = tyreSetData as unknown as Record<string, unknown>;
  const customer = getSingle(
    row.customer as { full_name?: string | null; phone?: string | null; email?: string | null } | null
  );
  const vehicle = getSingle(
    row.vehicle as { id?: string; license_plate?: string | null; make?: string | null; model?: string | null } | null
  );
  const settings = settingsData as { company_name?: string | null; address?: string | null; ico?: string | null } | null;
  const profile = profileData as { business_name?: string | null; full_name?: string | null; phone?: string | null } | null;

  const vehicleId = typeof row.vehicle_id === "string" ? row.vehicle_id : null;
  const targetPath = vehicleId
    ? `/dashboard/vozidla/${vehicleId}?pneuhotel=${params.id}`
    : `/dashboard/sklad?tab=pneuhotel`;

  const reqHeaders = headers();
  const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host") || "localhost:3000";
  const proto = reqHeaders.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || `${proto}://${host}`;
  const qrUrl = `${baseUrl}${targetPath}`;

  const qrSvg = await QRCode.toString(qrUrl, {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  const labelData: PneuhotelLabelData = {
    id: String(row.id ?? params.id),
    storage_location: String(row.storage_location ?? ""),
    season: String(row.season ?? "winter") as TyreSeason,
    tyre_size: typeof row.tyre_size === "string" ? row.tyre_size : null,
    brand_model: typeof row.brand_model === "string" ? row.brand_model : null,
    dot_code: typeof row.dot_code === "string" ? row.dot_code : null,
    tread_fl_mm: row.tread_fl_mm !== null && row.tread_fl_mm !== undefined ? Number(row.tread_fl_mm) : null,
    tread_fr_mm: row.tread_fr_mm !== null && row.tread_fr_mm !== undefined ? Number(row.tread_fr_mm) : null,
    tread_rl_mm: row.tread_rl_mm !== null && row.tread_rl_mm !== undefined ? Number(row.tread_rl_mm) : null,
    tread_rr_mm: row.tread_rr_mm !== null && row.tread_rr_mm !== undefined ? Number(row.tread_rr_mm) : null,
    rim_type: String(row.rim_type ?? "alu") as TyreRimType,
    condition_notes: typeof row.condition_notes === "string" ? row.condition_notes : null,
    stored_at: String(row.stored_at ?? new Date().toISOString()),
    customer_name: customer?.full_name ?? "Neznámý zákazník",
    customer_phone: customer?.phone ?? null,
    customer_email: customer?.email ?? null,
    vehicle_id: vehicleId,
    vehicle_plate: vehicle?.license_plate ? formatLicensePlate(vehicle.license_plate) : null,
    vehicle_label: vehicle ? [vehicle.make, vehicle.model].filter(Boolean).join(" ") || null : null,
    service_name: settings?.company_name || profile?.business_name || profile?.full_name || "MechaniQ autoservis",
    service_address: settings?.address ?? null,
    service_phone: profile?.phone ?? null,
    service_ico: settings?.ico ?? null,
    qr_svg: qrSvg,
    qr_url: qrUrl,
  };

  return <PneuhotelLabelPrint data={labelData} />;
}
