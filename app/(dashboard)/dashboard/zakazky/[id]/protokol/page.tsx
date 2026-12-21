import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { ArrowLeft } from "lucide-react";
import { ProtocolActions } from "@/components/work-orders/protocol-actions";
import type { Database } from "@/lib/database.types";
import { DVI_SEVERITY_META, type DviInspectionItem } from "@/lib/dvi-types";
import {
  DAMAGE_TYPE_COLORS,
  DAMAGE_TYPE_LABELS,
  formatFuelLevel,
  parseDamageMarkers,
} from "@/lib/intake-types";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  dateStyle: "medium",
  timeStyle: "short",
});
const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

export default async function WorkOrderProtocolPage({ params }: { params: { id: string } }) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  const tenantId = access.tenantUserId;

  const [{ data: profile }, { data: billing }, { data: order }, { data: orderItems }, { data: inspections }] = await Promise.all([
    supabase
      .from("profiles")
      .select("business_name, phone, full_name, service_address")
      .eq("id", tenantId)
      .maybeSingle(),
    supabase
      .from("business_settings")
      .select("company_name, address, ico, dic, registry_note")
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase
      .from("work_orders")
      .select(
        "id, order_number, title, description, estimated_completion, total_price, created_at, assigned_to, intake_damage_markers, intake_fuel_level, intake_mileage, customer_signature_data_url, customer_signed_at, customer_signature_hash, customer:customers(id, full_name, phone, email, address), vehicle:vehicles(license_plate, make, model, year, vin, mileage)"
      )
      .eq("id", params.id)
      .eq("user_id", tenantId)
      .maybeSingle(),
    supabase
      .from("work_order_items")
      .select("id, item_type, name, quantity, unit_price, total_price")
      .eq("work_order_id", params.id),
    (supabase as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: string) => {
              order: (c: string, o: { ascending: boolean }) => Promise<{ data: DviInspectionItem[] | null }>;
            };
          };
        };
      };
    })
      .from("work_order_inspections")
      .select("id, category, item_name, severity, note, estimated_price, sort_order")
      .eq("work_order_id", params.id)
      .eq("user_id", tenantId)
      .order("sort_order", { ascending: true }),
  ]);

  if (!order) notFound();
  const orderRow = order as unknown as {
    id: string;
    order_number: string | null;
    title: string;
    description: string | null;
    estimated_completion: string | null;
    total_price: number | null;
    created_at: string;
    assigned_to: string | null;
    intake_damage_markers?: unknown;
    intake_fuel_level?: number | null;
    intake_mileage?: number | null;
    customer_signature_data_url?: string | null;
    customer_signed_at?: string | null;
    customer_signature_hash?: string | null;
    customer: unknown;
    vehicle: unknown;
  };
  const profileRow =
    (profile as {
      business_name?: string | null;
      phone?: string | null;
      service_address?: string | null;
    } | null) ?? null;
  const billingRow =
    (billing as {
      company_name?: string | null;
      address?: string | null;
      ico?: string | null;
      dic?: string | null;
      registry_note?: string | null;
    } | null) ?? null;

  const customer = Array.isArray(orderRow.customer) ? orderRow.customer[0] : orderRow.customer;
  const vehicle = Array.isArray(orderRow.vehicle) ? orderRow.vehicle[0] : orderRow.vehicle;
  if (!customer || !vehicle) notFound();
  const customerRow = customer as { full_name?: string; phone?: string | null; email?: string | null; address?: string | null };
  const vehicleRow = vehicle as { license_plate: string; make?: string | null; model?: string | null; year?: number | null; vin?: string | null; mileage?: number | null };

  const serviceName = billingRow?.company_name || profileRow?.business_name || "MechaniQ";
  const servicePhone = profileRow?.phone || "-";
  const serviceAddress = billingRow?.address || profileRow?.service_address || "-";
  const damageMarkers = parseDamageMarkers(orderRow.intake_damage_markers);
  const intakeMileage = orderRow.intake_mileage ?? vehicleRow.mileage ?? null;
  const intakeFuelLabel = formatFuelLevel(orderRow.intake_fuel_level);
  const dviFindings = ((inspections ?? []) as DviInspectionItem[]).filter(
    (item) => item.severity === "urgent" || item.severity === "recommended"
  );
  const itemsList = (orderItems ?? []) as Array<{
    id: string;
    item_type: string;
    name: string;
    quantity: number;
    unit_price: number | null;
    total_price: number | null;
  }>;

  return (
    <div className="protocol-page-wrapper mx-auto max-w-[900px] px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/dashboard/zakazky/${orderRow.id}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Zpět na zakázku
        </Link>
        <ProtocolActions
          filename={`${orderRow.order_number ?? "protokol"}.pdf`}
          targetId="protocol-print-content"
        />
      </div>

      <article id="protocol-print-content" className="protocol-page rounded-lg border border-slate-200 bg-white p-8 text-black shadow-sm">
        <header className="mb-6 flex items-start justify-between border-b border-slate-300 pb-4">
          <div>
            <p className="text-2xl font-bold tracking-wide">{serviceName}</p>
            <p className="mt-1 text-sm">{serviceAddress}</p>
            {billingRow?.ico || billingRow?.dic ? (
              <p className="text-xs text-slate-700">
                {[billingRow?.ico ? `IČO: ${billingRow.ico}` : null, billingRow?.dic ? `DIČ: ${billingRow.dic}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            {billingRow?.registry_note ? (
              <p className="text-xs text-slate-600">{billingRow.registry_note}</p>
            ) : null}
            <p className="text-sm">Tel: {servicePhone}</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold">PŘEJÍMACÍ PROTOKOL</p>
            <p className="text-sm">Číslo zakázky: {orderRow.order_number ?? "-"}</p>
            <p className="text-sm">Datum přijetí: {dateFormatter.format(new Date(orderRow.created_at))}</p>
          </div>
        </header>

        <section className="mb-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide">Zákazník</h2>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <p>
              <span className="font-medium">Jméno:</span> {customerRow.full_name ?? "-"}
            </p>
            <p>
              <span className="font-medium">Telefon:</span> {customerRow.phone ?? "-"}
            </p>
            <p>
              <span className="font-medium">Email:</span> {customerRow.email ?? "-"}
            </p>
            <p>
              <span className="font-medium">Adresa:</span> {customerRow.address ?? "-"}
            </p>
          </div>
        </section>

        <section className="mb-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide">Vozidlo</h2>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <p>
              <span className="font-medium">SPZ:</span> {formatLicensePlate(vehicleRow.license_plate)}
            </p>
            <p>
              <span className="font-medium">Značka:</span> {vehicleRow.make ?? "-"}
            </p>
            <p>
              <span className="font-medium">Model:</span> {vehicleRow.model ?? "-"}
            </p>
            <p>
              <span className="font-medium">Rok:</span> {vehicleRow.year ?? "-"}
            </p>
            <p>
              <span className="font-medium">VIN:</span> {vehicleRow.vin ?? "-"}
            </p>
            <p>
              <span className="font-medium">KM při přijetí:</span>{" "}
              {intakeMileage !== null ? `${intakeMileage.toLocaleString("cs-CZ")} km` : "-"}
            </p>
            <p>
              <span className="font-medium">Stav paliva:</span> {intakeFuelLabel}
            </p>
          </div>
        </section>

        <section className="mb-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide">Stav karoserie při přijetí</h2>
          <div className="rounded border border-slate-300 p-3">
            <svg viewBox="0 0 560 220" className="mx-auto w-full max-w-[460px]">
              <text x="16" y="114" fontSize="11" fill="#64748b" fontWeight="600">PŘEDEK</text>
              <text x="500" y="114" fontSize="11" fill="#64748b" fontWeight="600">ZADEK</text>
              <rect x="130" y="34" width="66" height="16" rx="5" fill="#334155" />
              <rect x="364" y="34" width="66" height="16" rx="5" fill="#334155" />
              <rect x="130" y="170" width="66" height="16" rx="5" fill="#334155" />
              <rect x="364" y="170" width="66" height="16" rx="5" fill="#334155" />
              <path
                d="M 88 70 Q 82 110 88 150 Q 98 172 135 174 L 425 174 Q 465 172 476 150 Q 482 110 476 70 Q 465 48 425 46 L 135 46 Q 98 48 88 70 Z"
                fill="#ffffff"
                stroke="#475569"
                strokeWidth="2.2"
              />
              <path
                d="M 186 60 Q 214 54 240 62 L 240 158 Q 214 166 186 160 Z"
                fill="#e2e8f0"
                stroke="#64748b"
                strokeWidth="1.5"
              />
              <rect x="244" y="62" width="124" height="96" rx="10" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
              <path d="M 372 64 L 418 70 L 418 150 L 372 156 Z" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.5" />
              {damageMarkers.map((marker, index) => {
                const cx = (marker.x / 100) * 560;
                const cy = (marker.y / 100) * 220;
                return (
                  <g key={marker.id}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r="11"
                      fill={DAMAGE_TYPE_COLORS[marker.type]}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">
                      {index + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
            {damageMarkers.length > 0 ? (
              <ul className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-xs">
                {damageMarkers.map((marker, index) => (
                  <li key={marker.id}>
                    <span className="font-semibold">#{index + 1} ({DAMAGE_TYPE_LABELS[marker.type]}):</span>{" "}
                    {marker.note || "bez doplňující poznámky"}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-center text-xs text-slate-500">Bez zapsaného vnějšího poškození při příjmu.</p>
            )}
          </div>
        </section>

        <section className="mb-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide">Popis závady</h2>
          <div className="min-h-[80px] rounded border border-slate-300 p-3 text-sm">
            <p className="font-medium">{orderRow.title}</p>
            <p className="mt-1">{orderRow.description || "-"}</p>
          </div>
        </section>

        <section className="mb-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide">Zjištěné závady</h2>
          {dviFindings.length > 0 ? (
            <div className="rounded border border-slate-300 p-3 text-sm">
              <ul className="space-y-1.5">
                {dviFindings.map((finding) => {
                  const meta = DVI_SEVERITY_META[finding.severity];
                  return (
                    <li key={finding.id} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0">
                      <div>
                        <span className="font-semibold">{finding.category}: {finding.item_name}</span>
                        <span className="ml-2 text-xs font-medium text-slate-600">({meta.label})</span>
                        {finding.note ? <p className="text-xs text-slate-700">{finding.note}</p> : null}
                      </div>
                      {finding.estimated_price ? (
                        <span className="shrink-0 text-xs font-semibold">
                          odhad {currencyFormatter.format(finding.estimated_price)}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className="min-h-[90px] rounded border border-slate-300 p-3 text-sm text-ink-secondary">
              Prostor pro zápis mechanika...
            </div>
          )}
        </section>

        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide">Rozsah opravy a odhadovaná cena</h2>
          <div className="rounded border border-slate-300 p-3 text-sm">
            <div className="grid grid-cols-3 gap-2">
              <p>
                <span className="font-medium">Přiřazený mechanik:</span> {orderRow.assigned_to || "-"}
              </p>
              <p>
                <span className="font-medium">Odhadovaný termín:</span>{" "}
                {orderRow.estimated_completion
                  ? dateFormatter.format(new Date(orderRow.estimated_completion))
                  : "-"}
              </p>
              <p className="text-right">
                <span className="font-medium">Odhadovaná cena:</span>{" "}
                {orderRow.total_price !== null ? currencyFormatter.format(orderRow.total_price) : "-"}
              </p>
            </div>
            {itemsList.length > 0 ? (
              <table className="mt-3 w-full border-collapse border-t border-slate-200 text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-600">
                    <th className="py-1.5 pr-2 font-semibold">Položka</th>
                    <th className="py-1.5 pr-2 font-semibold">Typ</th>
                    <th className="py-1.5 pr-2 text-right font-semibold">Množství</th>
                    <th className="py-1.5 pr-2 text-right font-semibold">Cena/ks</th>
                    <th className="py-1.5 text-right font-semibold">Celkem</th>
                  </tr>
                </thead>
                <tbody>
                  {itemsList.map((item) => (
                    <tr key={item.id} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-1.5 pr-2">{item.name}</td>
                      <td className="py-1.5 pr-2 text-slate-600">{item.item_type === "part" ? "Díl" : "Práce"}</td>
                      <td className="py-1.5 pr-2 text-right">{item.quantity}</td>
                      <td className="py-1.5 pr-2 text-right">{currencyFormatter.format(Number(item.unit_price ?? 0))}</td>
                      <td className="py-1.5 text-right font-medium">{currencyFormatter.format(Number(item.total_price ?? 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        </section>

        <section className="mb-4 rounded border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
          Svým podpisem zákazník potvrzuje předání vozidla do opravy, souhlasí se zapsaným stavem tachometru,
          paliva, karoserie a předpokládaným rozsahem prací. Zákazník bere na vědomí, že servis jako správce
          zpracovává jeho osobní údaje za účelem plnění smlouvy o opravě a zákonných povinností dle čl. 6 odst.
          1 písm. b) a c) GDPR.
        </section>

        <section className="grid grid-cols-2 gap-10 text-sm">
          <div>
            {orderRow.customer_signature_data_url ? (
              <div className="mb-2 flex h-20 items-center justify-center border-b border-slate-400 pb-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={orderRow.customer_signature_data_url}
                  alt="Podpis zákazníka"
                  className="max-h-16 w-auto object-contain"
                />
              </div>
            ) : (
              <div className="mb-2 h-20 border-b border-slate-400" />
            )}
            <p className="text-center">Podpis zákazníka</p>
            {orderRow.customer_signed_at ? (
              <p className="text-center text-xs text-slate-500">
                Podepsáno: {dateTimeFormatter.format(new Date(orderRow.customer_signed_at))}
              </p>
            ) : null}
            {orderRow.customer_signature_hash ? (
              <p className="text-center font-mono text-[10px] text-slate-400">
                SHA-256: {orderRow.customer_signature_hash.slice(0, 16)}
              </p>
            ) : null}
          </div>
          <div>
            <div className="mb-2 h-20 border-b border-slate-400" />
            <p className="text-center">Podpis mechanika</p>
          </div>
        </section>

        <footer className="mt-8 border-t border-slate-300 pt-3 text-xs text-slate-600">
          Datum a čas: {dateTimeFormatter.format(new Date())} | Číslo zakázky: {orderRow.order_number ?? "-"}
        </footer>
      </article>
    </div>
  );
}
