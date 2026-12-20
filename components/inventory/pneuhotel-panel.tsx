"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Car,
  CircleDot,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Search,
  Snowflake,
  Sun,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  createTireChangeWorkOrderFromPneuhotel,
  createTyreSet,
  deleteTyreSet,
  updateTyreSet,
  updateTyreSetStatus,
} from "@/app/actions/pneuhotel";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormModal } from "@/components/ui/form-modal";
import {
  getMinTreadMm,
  TYRE_RIM_LABELS,
  TYRE_SEASON_LABELS,
  TYRE_STATUS_LABELS,
  type TyreRimType,
  type TyreSeason,
  type TyreSetRow,
  type TyreSetStatus,
} from "@/lib/inventory-types";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type PneuhotelCustomerOption = {
  id: string;
  full_name: string;
};

export type PneuhotelVehicleOption = {
  id: string;
  customer_id: string;
  license_plate: string;
  label: string;
};

type PneuhotelPanelProps = {
  initialSets: TyreSetRow[];
  customers: PneuhotelCustomerOption[];
  vehicles: PneuhotelVehicleOption[];
  lockedCustomerId?: string;
  lockedVehicleId?: string;
  compact?: boolean;
};

type FormState = {
  customer_id: string;
  vehicle_id: string;
  season: TyreSeason;
  storage_location: string;
  tyre_size: string;
  brand_model: string;
  dot_code: string;
  tread_fl_mm: string;
  tread_fr_mm: string;
  tread_rl_mm: string;
  tread_rr_mm: string;
  rim_type: TyreRimType;
  condition_notes: string;
  status: TyreSetStatus;
};

function makeEmptyForm(lockedCustomerId?: string, lockedVehicleId?: string): FormState {
  return {
    customer_id: lockedCustomerId ?? "",
    vehicle_id: lockedVehicleId ?? "",
    season: "winter",
    storage_location: "",
    tyre_size: "",
    brand_model: "",
    dot_code: "",
    tread_fl_mm: "",
    tread_fr_mm: "",
    tread_rl_mm: "",
    tread_rr_mm: "",
    rim_type: "alu",
    condition_notes: "",
    status: "stored",
  };
}

function isLowTread(season: TyreSeason, mm: number | null): boolean {
  if (mm === null) return false;
  return season === "winter" ? mm < 4 : mm < 1.6;
}

export function PneuhotelPanel({
  initialSets,
  customers,
  vehicles,
  lockedCustomerId,
  lockedVehicleId,
  compact = false,
}: PneuhotelPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TyreSetStatus>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSet, setEditingSet] = useState<TyreSetRow | null>(null);
  const [deletingSet, setDeletingSet] = useState<TyreSetRow | null>(null);
  const [form, setForm] = useState<FormState>(() => makeEmptyForm(lockedCustomerId, lockedVehicleId));

  const customerVehicles = useMemo(
    () => vehicles.filter((v) => !form.customer_id || v.customer_id === form.customer_id),
    [form.customer_id, vehicles]
  );

  const filteredSets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialSets.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.storage_location.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        (s.vehicle_plate ?? "").toLowerCase().includes(q) ||
        (s.tyre_size ?? "").toLowerCase().includes(q) ||
        (s.brand_model ?? "").toLowerCase().includes(q)
      );
    });
  }, [initialSets, search, statusFilter]);

  const openCreate = () => {
    setEditingSet(null);
    setForm(makeEmptyForm(lockedCustomerId, lockedVehicleId));
    setModalOpen(true);
  };

  const openEdit = (set: TyreSetRow) => {
    setEditingSet(set);
    setForm({
      customer_id: set.customer_id,
      vehicle_id: set.vehicle_id ?? "",
      season: set.season,
      storage_location: set.storage_location,
      tyre_size: set.tyre_size ?? "",
      brand_model: set.brand_model ?? "",
      dot_code: set.dot_code ?? "",
      tread_fl_mm: set.tread_fl_mm !== null ? String(set.tread_fl_mm) : "",
      tread_fr_mm: set.tread_fr_mm !== null ? String(set.tread_fr_mm) : "",
      tread_rl_mm: set.tread_rl_mm !== null ? String(set.tread_rl_mm) : "",
      tread_rr_mm: set.tread_rr_mm !== null ? String(set.tread_rr_mm) : "",
      rim_type: set.rim_type,
      condition_notes: set.condition_notes ?? "",
      status: set.status,
    });
    setModalOpen(true);
  };

  const saveTyreSetInternal = (openPrintAfterSave: boolean) => {
    startTransition(async () => {
      if (editingSet) {
        const result = await updateTyreSet(editingSet.id, {
          season: form.season,
          storage_location: form.storage_location,
          tyre_size: form.tyre_size,
          brand_model: form.brand_model,
          dot_code: form.dot_code,
          tread_fl_mm: form.tread_fl_mm,
          tread_fr_mm: form.tread_fr_mm,
          tread_rl_mm: form.tread_rl_mm,
          tread_rr_mm: form.tread_rr_mm,
          rim_type: form.rim_type,
          condition_notes: form.condition_notes,
          status: form.status,
          vehicle_id: form.vehicle_id || null,
        });
        if (!result.success) {
          toastError(result.error ?? "Sadu kol se nepodařilo upravit.");
          return;
        }
        toastSuccess("Sada kol byla aktualizována.");
        setModalOpen(false);
        router.refresh();
        if (openPrintAfterSave) {
          window.open(`/pneuhotel/${editingSet.id}/stitek`, "_blank", "noopener,noreferrer");
        }
      } else {
        const result = await createTyreSet({
          customer_id: form.customer_id,
          vehicle_id: form.vehicle_id || null,
          season: form.season,
          storage_location: form.storage_location,
          tyre_size: form.tyre_size,
          brand_model: form.brand_model,
          dot_code: form.dot_code,
          tread_fl_mm: form.tread_fl_mm,
          tread_fr_mm: form.tread_fr_mm,
          tread_rl_mm: form.tread_rl_mm,
          tread_rr_mm: form.tread_rr_mm,
          rim_type: form.rim_type,
          condition_notes: form.condition_notes,
          status: form.status,
        });
        if (!result.success || !result.data) {
          toastError(result.error ?? "Sadu kol se nepodařilo uložit.");
          return;
        }
        toastSuccess("Sada kol byla uložena do Pneuhotelu.");
        setModalOpen(false);
        router.refresh();
        if (openPrintAfterSave) {
          window.open(`/pneuhotel/${result.data.id}/stitek`, "_blank", "noopener,noreferrer");
        }
      }
    });
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    saveTyreSetInternal(false);
  };

  const handleQuickStatus = (set: TyreSetRow, nextStatus: TyreSetStatus) => {
    startTransition(async () => {
      const result = await updateTyreSetStatus(set.id, nextStatus, set.vehicle_id);
      if (!result.success) {
        toastError(result.error ?? "Stav se nepodařilo změnit.");
        return;
      }
      toastSuccess(`Stav změněn na: ${TYRE_STATUS_LABELS[nextStatus]}.`);
      router.refresh();
    });
  };

  const handleDelete = () => {
    if (!deletingSet) return;
    const target = deletingSet;
    setDeletingSet(null);
    startTransition(async () => {
      const result = await deleteTyreSet(target.id, target.vehicle_id);
      if (!result.success) {
        toastError(result.error ?? "Sadu se nepodařilo smazat.");
        return;
      }
      toastSuccess("Sada kol byla odstraněna.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!compact ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Hledat regál, SPZ, zákazníka, rozměr..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-600"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "stored", "mounted", "returned"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition",
                    statusFilter === status
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  )}
                >
                  {status === "all" ? "Vše" : TYRE_STATUS_LABELS[status]}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <CircleDot className="h-4 w-4 text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900">Pneuhotel — uskladněné sady kol</h3>
          </div>
        )}

        <Button
          type="button"
          size="sm"
          onClick={openCreate}
          className="h-9 gap-1.5 bg-brand-600 text-xs text-white hover:bg-brand-700"
        >
          <Plus className="h-4 w-4" />
          Uskladnit sadu kol
        </Button>
      </div>

      {filteredSets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center">
          <CircleDot className="mx-auto h-8 w-8 text-ink-tertiary" />
          <p className="mt-2 text-sm font-semibold text-slate-900">Žádné sady kol v evidenci</p>
          <p className="mt-1 text-xs text-ink-secondary">
            Evidujte sezónní kola zákazníků včetně pozice v regálu, rozměru a hloubky dezénu.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredSets.map((set) => {
            const minTread = getMinTreadMm(set);
            const lowTread = isLowTread(set.season, minTread);
            const SeasonIcon = set.season === "winter" ? Snowflake : Sun;
            return (
              <article
                key={set.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
                        <MapPin className="h-3 w-3" />
                        {set.storage_location}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
                          set.season === "winter"
                            ? "bg-sky-50 text-sky-700"
                            : set.season === "summer"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                        )}
                      >
                        <SeasonIcon className="h-3 w-3" />
                        {TYRE_SEASON_LABELS[set.season]}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-medium",
                          set.status === "stored"
                            ? "bg-emerald-50 text-emerald-700"
                            : set.status === "mounted"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-slate-100 text-slate-600"
                        )}
                      >
                        {TYRE_STATUS_LABELS[set.status]}
                      </span>
                    </div>

                    {!compact ? (
                      <p className="text-sm font-semibold text-slate-900">
                        {set.customer_name}
                        {set.vehicle_plate ? (
                          <>
                            {" · "}
                            {set.vehicle_id ? (
                              <Link
                                href={`/dashboard/vozidla/${set.vehicle_id}`}
                                className="font-mono text-brand-600 hover:underline"
                              >
                                {set.vehicle_plate}
                              </Link>
                            ) : (
                              <span className="font-mono text-slate-700">{set.vehicle_plate}</span>
                            )}
                          </>
                        ) : null}
                      </p>
                    ) : null}

                    <p className="text-xs text-ink-secondary">
                      {[set.tyre_size, set.brand_model, TYRE_RIM_LABELS[set.rim_type], set.dot_code ? `DOT ${set.dot_code}` : null]
                        .filter(Boolean)
                        .join(" · ") || "Bez bližší specifikace"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    {set.vehicle_id ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          startTransition(async () => {
                            const res = await createTireChangeWorkOrderFromPneuhotel(set.id);
                            if (!res.success || !res.data) {
                              toastError(res.error ?? "Zakázku se nepodařilo založit.");
                              return;
                            }
                            toastSuccess("Zakázka na přezutí byla založena.");
                            router.push(`/dashboard/zakazky/${res.data.workOrderId}`);
                          });
                        }}
                        title="Založit zakázku na sezónní přezutí"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Wrench className="h-3.5 w-3.5 text-brand-600" />
                        Přezout
                      </button>
                    ) : null}
                    <Link
                      href={`/pneuhotel/${set.id}/stitek`}
                      target="_blank"
                      rel="noreferrer"
                      title="Vytisknout štítky s QR kódem"
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-medium text-brand-700 hover:bg-brand-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Štítek
                    </Link>
                    <button
                      type="button"
                      onClick={() => openEdit(set)}
                      aria-label="Upravit sadu kol"
                      className="rounded-lg p-1.5 text-ink-tertiary hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingSet(set)}
                      aria-label="Smazat sadu kol"
                      className="rounded-lg p-1.5 text-ink-tertiary hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Tread depth grid */}
                <div className="mt-3 grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                  {[
                    { label: "LP", val: set.tread_fl_mm },
                    { label: "PP", val: set.tread_fr_mm },
                    { label: "LZ", val: set.tread_rl_mm },
                    { label: "PZ", val: set.tread_rr_mm },
                  ].map((pos) => {
                    const low = isLowTread(set.season, pos.val);
                    return (
                      <div key={pos.label} className="rounded-lg bg-white px-2 py-1.5 border border-slate-100">
                        <p className="text-[10px] font-medium uppercase text-ink-tertiary">{pos.label}</p>
                        <p className={cn("text-xs font-semibold", low ? "text-red-600" : "text-slate-900")}>
                          {pos.val !== null ? `${pos.val} mm` : "-"}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {lowTread ? (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Nízký dezén ({minTread} mm) — doporučte zákazníkovi nové pneumatiky
                  </p>
                ) : null}

                {set.condition_notes ? (
                  <p className="mt-2 text-xs text-ink-secondary">{set.condition_notes}</p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                  {set.status !== "stored" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => handleQuickStatus(set, "stored")}
                      className="h-7 text-xs"
                    >
                      Uskladnit zpět
                    </Button>
                  ) : null}
                  {set.status !== "mounted" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => handleQuickStatus(set, "mounted")}
                      className="h-7 gap-1 text-xs"
                    >
                      <Car className="h-3.5 w-3.5" />
                      Namontováno na vůz
                    </Button>
                  ) : null}
                  {set.status !== "returned" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => handleQuickStatus(set, "returned")}
                      className="h-7 text-xs"
                    >
                      Vráceno zákazníkovi
                    </Button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSet ? "Upravit sadu kol" : "Uskladnit novou sadu kol"}
      >
        <form onSubmit={handleSave} className="space-y-3">
          {editingSet && !lockedVehicleId ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Vozidlo</label>
              <select
                value={form.vehicle_id}
                onChange={(e) => setForm((prev) => ({ ...prev, vehicle_id: e.target.value }))}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Bez přiřazení</option>
                {customerVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.license_plate} · {v.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {!editingSet && !lockedCustomerId ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Zákazník *</label>
                <select
                  required
                  value={form.customer_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, customer_id: e.target.value, vehicle_id: "" }))}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="">Vyberte zákazníka</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Vozidlo</label>
                <select
                  value={form.vehicle_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, vehicle_id: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="">Bez přiřazení</option>
                  {customerVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.license_plate} · {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Pozice v regálu *</label>
              <input
                required
                value={form.storage_location}
                onChange={(e) => setForm((prev) => ({ ...prev, storage_location: e.target.value }))}
                placeholder="např. Regál B-04"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Sezóna</label>
              <select
                value={form.season}
                onChange={(e) => setForm((prev) => ({ ...prev, season: e.target.value as TyreSeason }))}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="winter">Zimní</option>
                <option value="summer">Letní</option>
                <option value="all_season">Celoroční</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Disky</label>
              <select
                value={form.rim_type}
                onChange={(e) => setForm((prev) => ({ ...prev, rim_type: e.target.value as TyreRimType }))}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="alu">Alu disky</option>
                <option value="steel">Plechové disky</option>
                <option value="none">Pouze pneumatiky</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Rozměr</label>
              <input
                value={form.tyre_size}
                onChange={(e) => setForm((prev) => ({ ...prev, tyre_size: e.target.value }))}
                placeholder="205/55 R16"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Značka a model</label>
              <input
                value={form.brand_model}
                onChange={(e) => setForm((prev) => ({ ...prev, brand_model: e.target.value }))}
                placeholder="Continental TS870"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">DOT</label>
              <input
                value={form.dot_code}
                onChange={(e) => setForm((prev) => ({ ...prev, dot_code: e.target.value }))}
                placeholder="3423"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Hloubka dezénu (mm)</label>
            <div className="grid grid-cols-4 gap-2">
              {[
                { key: "tread_fl_mm", label: "LP" },
                { key: "tread_fr_mm", label: "PP" },
                { key: "tread_rl_mm", label: "LZ" },
                { key: "tread_rr_mm", label: "PZ" },
              ].map((pos) => (
                <input
                  key={pos.key}
                  type="number"
                  step="0.5"
                  min="0"
                  max="15"
                  value={form[pos.key as keyof FormState]}
                  onChange={(e) => setForm((prev) => ({ ...prev, [pos.key]: e.target.value }))}
                  placeholder={`${pos.label} mm`}
                  className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm"
                />
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Poznámka ke stavu (škrábance, ventily...)</label>
            <textarea
              rows={2}
              value={form.condition_notes}
              onChange={(e) => setForm((prev) => ({ ...prev, condition_notes: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Zrušit
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => saveTyreSetInternal(true)}
              className="gap-1.5 border-brand-200 text-brand-700 hover:bg-brand-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Uložit a vytisknout štítek
            </Button>
            <Button type="submit" disabled={isPending} className="bg-brand-600 text-white hover:bg-brand-700">
              {isPending ? "Ukládám..." : editingSet ? "Uložit změny" : "Uskladnit sadu"}
            </Button>
          </div>
        </form>
      </FormModal>

      <ConfirmDialog
        isOpen={Boolean(deletingSet)}
        onClose={() => setDeletingSet(null)}
        title="Smazat sadu kol?"
        description={`Opravdu chcete odstranit sadu kol na pozici ${deletingSet?.storage_location ?? ""}?`}
        confirmLabel="Smazat"
        onConfirm={handleDelete}
      />
    </div>
  );
}
