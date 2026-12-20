"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ClipboardList, Database as DatabaseIcon, Loader2, Mail, Phone } from "lucide-react";
import { syncVehicleWithRsv, updateServiceInterval } from "@/app/actions/vehicles";
import { PneuhotelPanel } from "@/components/inventory/pneuhotel-panel";
import { VehicleDetailActions } from "@/components/vehicles/vehicle-detail-actions";
import type { TyreSetRow } from "@/lib/inventory-types";
import { CopyButton } from "@/components/ui/copy-button";
import { FormModal } from "@/components/ui/form-modal";
import { toastError, toastSuccess } from "@/lib/toast";
import { formatPhone } from "@/lib/utils";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { getWorkOrderStatusMeta } from "@/lib/work-order-statuses";
import type { TableRow } from "@/lib/database.types";
import type { VehicleCustomerOption } from "@/components/vehicles/vehicle-form";

type Vehicle = TableRow<"vehicles">;
type Customer = Pick<TableRow<"customers">, "id" | "full_name" | "phone" | "email">;
type WorkOrder = Pick<
  TableRow<"work_orders">,
  "id" | "order_number" | "status" | "updated_at" | "total_price" | "title"
>;

type VehicleDetailContentProps = {
  vehicle: Vehicle;
  owner: Customer;
  customers: VehicleCustomerOption[];
  workOrders: WorkOrder[];
  tyreSets?: TyreSetRow[];
};

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

const monthLabels = [
  "Leden",
  "Únor",
  "Březen",
  "Duben",
  "Květen",
  "Červen",
  "Červenec",
  "Srpen",
  "Září",
  "Říjen",
  "Listopad",
  "Prosinec",
];

function getDiffDays(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(dateStr).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getRelativeLabel(days: number): string {
  if (days < 0) return `před ${Math.abs(days)} dny`;
  if (days === 0) return "dnes";
  if (days === 1) return "zítra";
  if (days < 7) return `za ${days} dní`;
  if (days < 30) return `za ${Math.round(days / 7)} týdnů`;
  if (days < 365) return `za ${Math.round(days / 30)} měs.`;
  return `za ${Math.round(days / 365)} rok${Math.round(days / 365) > 4 ? "ů" : "y"}`;
}

type CardStatus = "expired" | "warning" | "ok" | "empty";

function getCardStyle(status: CardStatus): string {
  if (status === "expired") return "border-red-200 bg-red-50";
  if (status === "warning") return "border-yellow-200 bg-yellow-50";
  if (status === "ok") return "border-emerald-200 bg-emerald-50";
  return "border-slate-100 bg-slate-50";
}

function getBadgeStyle(status: CardStatus): string {
  if (status === "expired") return "bg-red-100 text-red-700";
  if (status === "warning") return "bg-yellow-100 text-yellow-700";
  if (status === "ok") return "bg-emerald-100 text-emerald-700";
  return "bg-slate-100 text-slate-500";
}

export function VehicleDetailContent({ vehicle, owner, customers, workOrders, tyreSets = [] }: VehicleDetailContentProps) {
  const router = useRouter();
  const [isOilModalOpen, setOilModalOpen] = useState(false);
  const [oilForm, setOilForm] = useState({ mileage: "", oil_change_km: "", oil_change_date: "" });
  const [isPending, startTransition] = useTransition();
  const [isSyncingRsv, setSyncingRsv] = useState(false);

  const openOilModal = () => {
    setOilForm({
      mileage: vehicle.mileage != null ? String(vehicle.mileage) : "",
      oil_change_km: vehicle.oil_change_km != null ? String(vehicle.oil_change_km) : "",
      oil_change_date: vehicle.oil_change_date ? String(vehicle.oil_change_date).slice(0, 10) : "",
    });
    setOilModalOpen(true);
  };

  const handleSyncRsv = async () => {
    setSyncingRsv(true);
    try {
      const result = await syncVehicleWithRsv(vehicle.id);
      if (!result.success) {
        toastError(result.error ?? "Synchronizace s registrem selhala.");
        return;
      }
      const updated = result.updatedFields?.length ? ` (${result.updatedFields.join(", ")})` : "";
      toastSuccess(`Data vozidla ověřena v registru RSV${updated}.`);
      router.refresh();
    } finally {
      setSyncingRsv(false);
    }
  };
  const plate = formatLicensePlate(vehicle.license_plate);
  const ownerName = owner.full_name ?? "Neznámý zákazník";
  const ownerInitials = ownerName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/vozidla" className="btn-secondary inline-flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span>Zpět</span>
          </Link>
          <h1 className="text-3xl font-bold text-brand-700">{plate}</h1>
          <span className="rounded-full bg-brand-50 px-2 py-1 text-xs text-brand-600">{vehicle.make ?? "Vozidlo"}</span>
        </div>
        <VehicleDetailActions vehicle={vehicle} customers={customers} />
      </div>

      <article className="card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Technické informace</h2>
            {vehicle.rsv_synced_at ? (
              <p className="text-xs text-ink-tertiary">
                Ověřeno v RSV: {dateFormatter.format(new Date(vehicle.rsv_synced_at))}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            disabled={isSyncingRsv}
            onClick={handleSyncRsv}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-brand-200 bg-brand-50/70 px-3 text-sm font-medium text-brand-700 transition hover:bg-brand-100/70 disabled:opacity-60"
          >
            {isSyncingRsv ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseIcon className="h-4 w-4" />}
            {isSyncingRsv ? "Ověřuji..." : "Ověřit v registru (STK)"}
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Značka</p>
            <p className="text-base font-medium text-gray-900">{vehicle.make ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Model</p>
            <p className="text-base font-medium text-gray-900">{vehicle.model ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Rok</p>
            <p className="text-base font-medium text-gray-900">{vehicle.year ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">VIN</p>
            <p className="inline-flex items-center gap-2 text-base font-medium text-gray-900">
              {vehicle.vin ?? "-"}
              {vehicle.vin && <CopyButton text={vehicle.vin} />}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Typ paliva</p>
            <p className="text-base font-medium text-gray-900">{vehicle.fuel_type ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Objem / výkon motoru</p>
            <p className="text-base font-medium text-gray-900">
              {vehicle.engine_volume || vehicle.engine_power_kw
                ? [
                    vehicle.engine_volume ? `${vehicle.engine_volume} ccm` : null,
                    vehicle.engine_power_kw ? `${vehicle.engine_power_kw} kW` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "-"}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Barva</p>
            <p className="text-base font-medium text-gray-900">{vehicle.color ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Číslo ORV</p>
            <p className="text-base font-medium font-mono text-gray-900">{vehicle.orv_number ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Najeté km</p>
            <p className="text-base font-medium text-gray-900">
              {vehicle.mileage !== null ? `${vehicle.mileage.toLocaleString("cs-CZ")} km` : "-"}
            </p>
          </div>
        </div>
      </article>

      <article className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Majitel</h2>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700">
            {ownerInitials}
          </div>
          <div className="flex-1">
            <p className="font-semibold text-gray-900">{ownerName}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-secondary">
              <Mail className="h-4 w-4 text-ink-tertiary" />
              {owner.email ?? "-"}
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-secondary">
              <Phone className="h-4 w-4 text-ink-tertiary" />
              {owner.phone ? formatPhone(owner.phone) : "-"}
            </p>
          </div>
        </div>
        <Link href={`/dashboard/zakaznici/${owner.id}`} className="btn-secondary mt-4 inline-flex w-full justify-center">
          Zobrazit zákazníka
        </Link>
      </article>

      {/* --- Servisní upomínky --- */}
      {(() => {
        // STK
        const stkDays = getDiffDays(vehicle.stk_due_date);
        const stkStatus: CardStatus =
          stkDays === null ? "empty"
          : stkDays < 0    ? "expired"
          : stkDays <= 30  ? "warning"
          : "ok";

        // Olej
        const oilDateDays = getDiffDays(vehicle.oil_change_date);
        const kmOver = vehicle.oil_change_km !== null && vehicle.mileage !== null
          ? vehicle.mileage >= vehicle.oil_change_km
          : false;
        const oilStatus: CardStatus =
          kmOver || (oilDateDays !== null && oilDateDays < 0) ? "expired"
          : (oilDateDays !== null && oilDateDays <= 60)       ? "warning"
          : (vehicle.oil_change_date || vehicle.oil_change_km !== null) ? "ok"
          : "empty";

        // Přezutí
        const currentMonth = new Date().getMonth() + 1;
        const isWinter = currentMonth >= 10 || currentMonth <= 3;
        const expectedTyreMonth = isWinter ? 10 : 4;
        const tyreStatus: CardStatus =
          !vehicle.tyre_change_month ? "empty"
          : vehicle.tyre_change_month === expectedTyreMonth ? "ok"
          : "warning";

        return (
          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Servisní upomínky</h2>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {/* STK karta */}
              <div className={`rounded-lg border p-4 ${getCardStyle(stkStatus)}`}>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">STK</p>
                {vehicle.stk_due_date ? (
                  <>
                    <p className="mt-2 text-lg font-bold text-slate-900">
                      {dateFormatter.format(new Date(vehicle.stk_due_date))}
                    </p>
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${getBadgeStyle(stkStatus)}`}>
                      {stkDays !== null ? getRelativeLabel(stkDays) : ""}
                    </span>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-ink-tertiary">Nenastaveno</p>
                )}
              </div>

              {/* Olej karta */}
              <div className={`rounded-lg border p-4 ${getCardStyle(oilStatus)}`}>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Výměna oleje</p>
                {vehicle.oil_change_km || vehicle.oil_change_date ? (
                  <>
                    {vehicle.oil_change_km && (
                      <p className="mt-2 text-lg font-bold text-slate-900">
                        {vehicle.oil_change_km.toLocaleString("cs-CZ")} km
                      </p>
                    )}
                    {vehicle.oil_change_date && (
                      <p className={`text-sm ${vehicle.oil_change_km ? "text-ink-secondary" : "mt-2 text-lg font-bold text-slate-900"}`}>
                        {vehicle.oil_change_km ? "nebo do " : ""}
                        {dateFormatter.format(new Date(vehicle.oil_change_date))}
                      </p>
                    )}
                    {oilDateDays !== null && (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${getBadgeStyle(oilStatus)}`}>
                        {getRelativeLabel(oilDateDays)}
                      </span>
                    )}
                    {kmOver && (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${getBadgeStyle("expired")}`}>
                        km limit překročen
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={openOilModal}
                      className="mt-3 block text-xs text-ink-tertiary hover:text-brand-600 hover:underline"
                    >
                      Aktualizovat interval
                    </button>
                  </>
                ) : (
                  <>
                    <p className="mt-2 text-sm text-ink-tertiary">Nenastaveno</p>
                    <button
                      type="button"
                      onClick={openOilModal}
                      className="mt-3 block text-xs text-ink-tertiary hover:text-brand-600 hover:underline"
                    >
                      Aktualizovat interval
                    </button>
                  </>
                )}
              </div>

              {/* Přezutí karta */}
              <div className={`rounded-lg border p-4 ${getCardStyle(tyreStatus)}`}>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Přezutí</p>
                {vehicle.tyre_change_month ? (
                  <>
                    <p className="mt-2 text-lg font-bold text-slate-900">
                      {monthLabels[vehicle.tyre_change_month - 1]}
                    </p>
                    {vehicle.current_tyre_type && (
                      <p className="text-sm text-ink-secondary capitalize">
                        Aktuálně: {vehicle.current_tyre_type === "letni" ? "Letní" : vehicle.current_tyre_type === "zimni" ? "Zimní" : "Celoroční"}
                      </p>
                    )}
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${getBadgeStyle(tyreStatus)}`}>
                      {tyreStatus === "ok" ? "Sezona odpovídá" : "Zkontrolovat"}
                    </span>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-ink-tertiary">Nenastaveno</p>
                )}
              </div>
            </div>
          </article>
        );
      })()}

      <FormModal title="Aktualizovat výměnu oleje" isOpen={isOilModalOpen} onClose={() => setOilModalOpen(false)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Aktuální stav km</label>
            <input
              type="number"
              value={oilForm.mileage}
              onChange={(e) => setOilForm((p) => ({ ...p, mileage: e.target.value }))}
              placeholder="např. 148500"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Příští výměna — km</label>
            <input
              type="number"
              value={oilForm.oil_change_km}
              onChange={(e) => setOilForm((p) => ({ ...p, oil_change_km: e.target.value }))}
              placeholder="např. 158500"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Příští výměna — datum</label>
            <input
              type="date"
              value={oilForm.oil_change_date}
              onChange={(e) => setOilForm((p) => ({ ...p, oil_change_date: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOilModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              Zrušit
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  const result = await updateServiceInterval(vehicle.id, oilForm);
                  if (result.success) {
                    toastSuccess("Interval aktualizován.");
                    setOilModalOpen(false);
                    router.refresh();
                  } else {
                    toastError(result.error ?? "Chyba při ukládání.");
                  }
                })
              }
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {isPending ? "Ukládám..." : "Uložit"}
            </button>
          </div>
        </div>
      </FormModal>

      <article className="card p-6">
        <PneuhotelPanel
          initialSets={tyreSets}
          customers={[{ id: owner.id, full_name: ownerName }]}
          vehicles={[
            {
              id: vehicle.id,
              customer_id: owner.id,
              license_plate: plate,
              label: [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Vozidlo",
            },
          ]}
          lockedCustomerId={owner.id}
          lockedVehicleId={vehicle.id}
          compact
        />
      </article>

      <article className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Historie servisu</h2>
        {workOrders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-ink-secondary">
            Pro toto vozidlo zatím nejsou evidované žádné servisní zásahy.
          </p>
        ) : (
          <div className="space-y-3">
            {workOrders.map((order) => {
              const style = getWorkOrderStatusMeta(order.status);
              return (
                <Link
                  key={order.id}
                  href={`/dashboard/zakazky/${order.id}`}
                  className="card flex min-h-[72px] overflow-hidden transition-shadow hover:shadow-md"
                >
                  <span className={`w-1 shrink-0 ${style.stripClass}`} aria-hidden="true" />
                  <div className="flex w-full items-center justify-between gap-4 px-5 py-4">
                    <div>
                      <p className="font-bold text-brand-700">{plate}</p>
                      <p className="text-sm text-gray-700">{order.title}</p>
                      <p className="text-sm text-ink-secondary">{dateFormatter.format(new Date(order.updated_at))}</p>
                    </div>
                    <div className="text-right">
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${style.badgeClass}`}>{style.label}</span>
                      <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-gray-600">
                        <ClipboardList className="h-4 w-4 text-ink-tertiary" />
                        {order.total_price ? currencyFormatter.format(order.total_price) : "-"}
                      </p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </article>
    </section>
  );
}
