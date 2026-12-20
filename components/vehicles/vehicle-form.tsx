"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Database as DatabaseIcon, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { createCustomer } from "@/app/actions/customers";
import { createVehicle, updateVehicle } from "@/app/actions/vehicles";
import { Button } from "@/components/ui/button";
import { FormModal } from "@/components/ui/form-modal";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn, decodeVinLocally, formatCustomerName } from "@/lib/utils";
import { toastError, toastLoading, toastSuccess } from "@/lib/toast";
import { formatLicensePlate } from "@/lib/vehicle-format";

export type VehicleCustomerOption = {
  id: string;
  full_name: string;
};

export type VehicleFormValues = {
  id: string;
  customer_id: string;
  license_plate: string;
  make: string;
  model: string;
  year: string;
  vin: string;
  mileage: string;
  stk_due_date: string;
  oil_change_km: string;
  oil_change_date: string;
  tyre_change_month: string;
  current_tyre_type: string;
  fuel_type?: string;
  engine_volume?: string;
  engine_power_kw?: string;
  color?: string;
  orv_number?: string;
  notes: string;
};

function addYearsToDate(years: number): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() + years);
  return date.toISOString().split("T")[0];
}

type VehicleFormProps = {
  isOpen: boolean;
  onClose: () => void;
  customers: VehicleCustomerOption[];
  vehicle?: Partial<VehicleFormValues> | null;
  initialCustomerId?: string;
};

export function VehicleForm({
  isOpen,
  onClose,
  customers,
  vehicle,
  initialCustomerId,
}: VehicleFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [isComboboxOpen, setComboboxOpen] = useState(false);
  const [isCustomerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [newCustomerDraft, setNewCustomerDraft] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    email: "",
  });
  const [customerOptions, setCustomerOptions] = useState<VehicleCustomerOption[]>(customers);
  const comboboxRef = useRef<HTMLDivElement>(null);
  const [vinDecodeError, setVinDecodeError] = useState<string | null>(null);
  const [rsvLoading, setRsvLoading] = useState(false);
  const [rsvSyncedAt, setRsvSyncedAt] = useState<string>("");

  const initialValues = useMemo<VehicleFormValues>(
    () => ({
      id: vehicle?.id ?? "",
      customer_id: vehicle?.customer_id ?? initialCustomerId ?? "",
      license_plate: vehicle?.license_plate ?? "",
      make: vehicle?.make ?? "",
      model: vehicle?.model ?? "",
      year: vehicle?.year ?? "",
      vin: vehicle?.vin ?? "",
      mileage: vehicle?.mileage ?? "",
      stk_due_date: vehicle?.stk_due_date ?? "",
      oil_change_km: vehicle?.oil_change_km ?? "",
      oil_change_date: vehicle?.oil_change_date ?? "",
      tyre_change_month: vehicle?.tyre_change_month ?? "",
      current_tyre_type: vehicle?.current_tyre_type ?? "",
      fuel_type: vehicle?.fuel_type ?? "",
      engine_volume: vehicle?.engine_volume ?? "",
      engine_power_kw: vehicle?.engine_power_kw ?? "",
      color: vehicle?.color ?? "",
      orv_number: vehicle?.orv_number ?? "",
      notes: vehicle?.notes ?? "",
    }),
    [initialCustomerId, vehicle]
  );

  const [values, setValues] = useState(initialValues);
  const [customerQuery, setCustomerQuery] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setValues(initialValues);
    setError(null);
    setCustomerOptions(customers);
    setVinDecodeError(null);
    setRsvSyncedAt("");
    setCustomerSheetOpen(false);
    setNewCustomerDraft({ first_name: "", last_name: "", phone: "", email: "" });
    const selectedCustomer = customers.find((customerOption) => customerOption.id === initialValues.customer_id);
    setCustomerQuery(selectedCustomer?.full_name ?? "");
  }, [customers, initialValues, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (!comboboxRef.current?.contains(event.target as Node)) {
        setComboboxOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  const filteredCustomers = useMemo(() => {
    const query = customerQuery.toLowerCase().trim();
    if (!query) return customerOptions;
    return customerOptions.filter((item) => item.full_name.toLowerCase().includes(query));
  }, [customerQuery, customerOptions]);

  const selectedCustomer = customerOptions.find((item) => item.id === values.customer_id);
  const isEdit = Boolean(values.id);

  const createCustomerFromSheet = () => {
    if (!newCustomerDraft.first_name.trim() || !newCustomerDraft.last_name.trim() || !newCustomerDraft.phone.trim()) {
      toastError("Vyplňte jméno, příjmení a telefon nového zákazníka.");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("first_name", newCustomerDraft.first_name.trim());
      fd.set("last_name", newCustomerDraft.last_name.trim());
      fd.set("phone", newCustomerDraft.phone.trim());
      fd.set("email", newCustomerDraft.email.trim());
      const result = await createCustomer(fd);

      if (!result.success || !result.data) {
        toastError(result.error ?? "Zákazníka se nepodařilo vytvořit.");
        return;
      }

      const createdCustomer: VehicleCustomerOption = {
        id: result.data.id,
        full_name: formatCustomerName(result.data.first_name, result.data.last_name),
      };

      setCustomerOptions((prev) => [createdCustomer, ...prev]);
      setValues((prev) => ({ ...prev, customer_id: createdCustomer.id }));
      setCustomerQuery(createdCustomer.full_name);
      setCustomerSheetOpen(false);
      setNewCustomerDraft({ first_name: "", last_name: "", phone: "", email: "" });
      toastSuccess("Zákazník byl přidán");
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!values.license_plate.trim() || !values.customer_id || !values.make.trim() || !values.model.trim()) {
      setError("Vyplňte povinná pole označená hvězdičkou.");
      return;
    }

    const formData = new FormData();
    formData.set("license_plate", formatLicensePlate(values.license_plate));
    formData.set("customer_id", values.customer_id);
    formData.set("make", values.make.trim());
    formData.set("model", values.model.trim());
    formData.set("year", values.year.trim());
    formData.set("vin", values.vin.trim());
    formData.set("mileage", values.mileage.trim());
    formData.set("stk_due_date", values.stk_due_date.trim());
    formData.set("oil_change_km", values.oil_change_km.trim());
    formData.set("oil_change_date", values.oil_change_date.trim());
    formData.set("tyre_change_month", values.tyre_change_month.trim());
    formData.set("current_tyre_type", values.current_tyre_type);
    formData.set("fuel_type", (values.fuel_type ?? "").trim());
    formData.set("engine_volume", (values.engine_volume ?? "").trim());
    formData.set("engine_power_kw", (values.engine_power_kw ?? "").trim());
    formData.set("color", (values.color ?? "").trim());
    formData.set("orv_number", (values.orv_number ?? "").trim());
    if (rsvSyncedAt) {
      formData.set("rsv_synced_at", rsvSyncedAt);
    }
    formData.set("notes", values.notes.trim());

    startTransition(async () => {
      const loadingId = toastLoading(isEdit ? "Ukládám změny vozidla..." : "Vytvářím vozidlo...");
      const result = isEdit ? await updateVehicle(values.id, formData) : await createVehicle(formData);
      toast.dismiss(loadingId);

      if (!result.success) {
        toastError(result.error ?? "Akci se nepodařilo dokončit.");
        setError(result.error ?? "Akci se nepodařilo dokončit.");
        return;
      }

      toastSuccess(isEdit ? "Vozidlo bylo upraveno." : "Vozidlo bylo vytvořeno.");
      onClose();
      router.refresh();
    });
  };

  const handleRsvLookup = async () => {
    const vin = values.vin.trim();
    const orv = (values.orv_number ?? "").trim();
    if (!vin && !orv) {
      toastError("Zadejte nejprve VIN (17 znaků) nebo číslo ORV.");
      return;
    }

    setRsvLoading(true);
    setVinDecodeError(null);
    try {
      const response = await fetch("/api/vehicles/rsv-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vin: vin || undefined, orv: orv || undefined }),
      });
      const payload = (await response.json()) as {
        success: boolean;
        error?: string;
        data?: {
          vin?: string | null;
          orv_number?: string | null;
          make?: string | null;
          model?: string | null;
          year?: number | null;
          fuel_type?: string | null;
          engine_volume?: number | null;
          engine_power_kw?: number | null;
          color?: string | null;
          stk_due_date?: string | null;
        };
        fallback?: {
          make?: string | null;
          year?: number | null;
        };
      };

      if (payload.success && payload.data) {
        const d = payload.data;
        setValues((prev) => ({
          ...prev,
          vin: d.vin ?? prev.vin,
          orv_number: d.orv_number ?? prev.orv_number,
          make: d.make ?? prev.make,
          model: d.model ?? prev.model,
          year: d.year ? String(d.year) : prev.year,
          fuel_type: d.fuel_type ?? prev.fuel_type,
          engine_volume: d.engine_volume ? String(d.engine_volume) : prev.engine_volume,
          engine_power_kw: d.engine_power_kw ? String(d.engine_power_kw) : prev.engine_power_kw,
          color: d.color ?? prev.color,
          stk_due_date: d.stk_due_date ?? prev.stk_due_date,
        }));
        setRsvSyncedAt(new Date().toISOString());
        toastSuccess("Technická data a platnost STK načteny z Registru vozidel.");
        return;
      }

      if (payload.fallback) {
        setValues((prev) => ({
          ...prev,
          make: payload.fallback?.make ?? prev.make,
          year: payload.fallback?.year ? String(payload.fallback.year) : prev.year,
        }));
      }
      toastError(payload.error ?? "Nepodařilo se načíst data z registru.");
    } catch {
      toastError("Nepodařilo se spojit s Registrem vozidel.");
    } finally {
      setRsvLoading(false);
    }
  };

  return (
    <FormModal title={isEdit ? "Upravit vozidlo" : "Přidat vozidlo"} isOpen={isOpen} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="license_plate" className="mb-1 block text-sm font-medium text-slate-700">
              SPZ<span className="text-red-500">*</span>
            </label>
            <input
              id="license_plate"
              value={values.license_plate}
              onChange={(event) =>
                setValues((prev) => ({
                  ...prev,
                  license_plate: formatLicensePlate(event.target.value),
                }))
              }
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base uppercase outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="vin" className="mb-1 block text-sm font-medium text-slate-700">
              VIN
            </label>
            <input
              id="vin"
              value={values.vin}
              onChange={(e) => {
                const cleaned = e.target.value
                  .toUpperCase()
                  .replace(/[^A-HJ-NPR-Z0-9]/g, "")
                  .slice(0, 17);

                setVinDecodeError(null);

                if (cleaned.length === 17) {
                  const result = decodeVinLocally(cleaned);
                  setValues((p) => ({
                    ...p,
                    vin: cleaned,
                    make: result.make || p.make,
                    year: result.year || p.year,
                  }));
                  if (result.error) setVinDecodeError(result.error);
                } else {
                  setValues((p) => ({ ...p, vin: cleaned }));
                }
              }}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base font-mono uppercase outline-none transition focus:border-brand-600"
            />
            {vinDecodeError && <p className="mt-0.5 text-xs text-amber-600">{vinDecodeError}</p>}
          </div>

          <div>
            <label htmlFor="orv_number" className="mb-1 block text-sm font-medium text-slate-700">
              Číslo ORV (malý techničák)
            </label>
            <input
              id="orv_number"
              value={values.orv_number ?? ""}
              onChange={(event) =>
                setValues((prev) => ({
                  ...prev,
                  orv_number: event.target.value.toUpperCase().replace(/\s+/g, ""),
                }))
              }
              placeholder="např. UAI123456"
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base font-mono uppercase outline-none transition focus:border-brand-600"
            />
          </div>

          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              disabled={rsvLoading || (!values.vin.trim() && !(values.orv_number ?? "").trim())}
              onClick={handleRsvLookup}
              className="min-h-[48px] w-full gap-2 border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-100/70"
            >
              {rsvLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseIcon className="h-4 w-4" />}
              {rsvLoading ? "Načítám z registru..." : "Načíst z registru (RSV)"}
            </Button>
          </div>

          <div className="relative sm:col-span-2" ref={comboboxRef}>
            <label htmlFor="customer-search" className="mb-1 block text-sm font-medium text-slate-700">
              Zákazník<span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
              <input
                id="customer-search"
                value={customerQuery}
                onFocus={() => setComboboxOpen(true)}
                onChange={(event) => {
                  setCustomerQuery(event.target.value);
                  setComboboxOpen(true);
                  setValues((prev) => ({ ...prev, customer_id: "" }));
                }}
                placeholder="Vyhledejte zákazníka..."
                className="min-h-[48px] w-full rounded-lg border border-slate-300 py-3 pl-9 pr-8 text-base outline-none transition focus:border-brand-600"
              />
              <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
            </div>
            {isComboboxOpen ? (
              <div className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-brand-600 hover:bg-slate-50"
                  onClick={() => {
                    setComboboxOpen(false);
                    setCustomerSheetOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Přidat nového zákazníka
                </button>
                <div className="border-t border-slate-100" />
                {filteredCustomers.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-ink-secondary">Žádný zákazník nenalezen.</p>
                ) : (
                  filteredCustomers.map((customerOption) => (
                    <button
                      key={customerOption.id}
                      type="button"
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                      onClick={() => {
                        setValues((prev) => ({ ...prev, customer_id: customerOption.id }));
                        setCustomerQuery(customerOption.full_name);
                        setComboboxOpen(false);
                      }}
                    >
                      <span>{customerOption.full_name}</span>
                      <Check
                        className={cn(
                          "h-4 w-4 text-brand-600",
                          values.customer_id === customerOption.id ? "opacity-100" : "opacity-0"
                        )}
                      />
                    </button>
                  ))
                )}
              </div>
            ) : null}
            <p className="mt-1 text-xs text-ink-secondary">
              {selectedCustomer ? `Vybraný: ${selectedCustomer.full_name}` : "Není vybrán žádný zákazník"}
            </p>
          </div>

          <div>
            <label htmlFor="make" className="mb-1 block text-sm font-medium text-slate-700">
              Značka<span className="text-red-500">*</span>
            </label>
            <input
              id="make"
              value={values.make}
              onChange={(event) => setValues((prev) => ({ ...prev, make: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="model" className="mb-1 block text-sm font-medium text-slate-700">
              Model<span className="text-red-500">*</span>
            </label>
            <input
              id="model"
              value={values.model}
              onChange={(event) => setValues((prev) => ({ ...prev, model: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="year" className="mb-1 block text-sm font-medium text-slate-700">
              Rok výroby
            </label>
            <input
              id="year"
              type="number"
              value={values.year}
              onChange={(event) => setValues((prev) => ({ ...prev, year: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="mileage" className="mb-1 block text-sm font-medium text-slate-700">
              Aktuální km
            </label>
            <input
              id="mileage"
              type="number"
              value={values.mileage}
              onChange={(event) => setValues((prev) => ({ ...prev, mileage: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="fuel_type" className="mb-1 block text-sm font-medium text-slate-700">
              Typ paliva
            </label>
            <input
              id="fuel_type"
              value={values.fuel_type ?? ""}
              onChange={(event) => setValues((prev) => ({ ...prev, fuel_type: event.target.value }))}
              placeholder="např. Nafta, Benzín, Hybrid"
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="color" className="mb-1 block text-sm font-medium text-slate-700">
              Barva
            </label>
            <input
              id="color"
              value={values.color ?? ""}
              onChange={(event) => setValues((prev) => ({ ...prev, color: event.target.value }))}
              placeholder="např. Stříbrná metalíza"
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="engine_volume" className="mb-1 block text-sm font-medium text-slate-700">
              Objem motoru (ccm)
            </label>
            <input
              id="engine_volume"
              type="number"
              value={values.engine_volume ?? ""}
              onChange={(event) => setValues((prev) => ({ ...prev, engine_volume: event.target.value }))}
              placeholder="např. 1968"
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="engine_power_kw" className="mb-1 block text-sm font-medium text-slate-700">
              Výkon motoru (kW)
            </label>
            <input
              id="engine_power_kw"
              type="number"
              value={values.engine_power_kw ?? ""}
              onChange={(event) => setValues((prev) => ({ ...prev, engine_power_kw: event.target.value }))}
              placeholder="např. 110"
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-5">
            <h3 className="text-sm font-semibold text-slate-800">Servisní intervaly</h3>

            <div>
              <label htmlFor="stk_due_date" className="mb-1 block text-sm font-medium text-slate-700">
                Platnost STK
              </label>
              <input
                id="stk_due_date"
                type="date"
                value={values.stk_due_date}
                onChange={(e) => setValues((p) => ({ ...p, stk_due_date: e.target.value }))}
                className="min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base outline-none transition focus:border-brand-600 sm:max-w-xs"
              />
              <button
                type="button"
                onClick={() => setValues((p) => ({ ...p, stk_due_date: addYearsToDate(2) }))}
                className="mt-1 text-xs text-brand-600 hover:underline"
              >
                + 2 roky od dnes
              </button>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Výměna oleje</p>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="oil_change_km" className="mb-1 block text-xs text-ink-secondary">
                    Při km
                  </label>
                  <input
                    id="oil_change_km"
                    type="number"
                    value={values.oil_change_km}
                    onChange={(e) => setValues((p) => ({ ...p, oil_change_km: e.target.value }))}
                    placeholder="např. 150 000"
                    className="min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base outline-none transition focus:border-brand-600"
                  />
                </div>
                <div>
                  <label htmlFor="oil_change_date" className="mb-1 block text-xs text-ink-secondary">
                    Do data
                  </label>
                  <input
                    id="oil_change_date"
                    type="date"
                    value={values.oil_change_date}
                    onChange={(e) => setValues((p) => ({ ...p, oil_change_date: e.target.value }))}
                    className="min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base outline-none transition focus:border-brand-600"
                  />
                  <button
                    type="button"
                    onClick={() => setValues((p) => ({ ...p, oil_change_date: addYearsToDate(1) }))}
                    className="mt-1 text-xs text-brand-600 hover:underline"
                  >
                    + 1 rok od dnes
                  </button>
                </div>
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Přezutí</p>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs text-ink-secondary">Aktuální pneu</p>
                  <div className="flex rounded-lg border border-slate-200 bg-white">
                    {([
                      { value: "letni", label: "Letní" },
                      { value: "zimni", label: "Zimní" },
                      { value: "celorocni", label: "Celoroční" },
                    ] as const).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() =>
                          setValues((p) => ({
                            ...p,
                            current_tyre_type: p.current_tyre_type === option.value ? "" : option.value,
                          }))
                        }
                        className={cn(
                          "flex-1 py-2 text-xs font-medium transition first:rounded-l-lg last:rounded-r-lg",
                          values.current_tyre_type === option.value
                            ? "bg-brand-600 text-white"
                            : "text-slate-600 hover:bg-slate-50"
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-xs text-ink-secondary">Měsíc přezutí</p>
                  <div className="grid grid-cols-4 gap-1">
                    {["Led", "Úno", "Bře", "Dub", "Kvě", "Čvn", "Čvc", "Srp", "Zář", "Říj", "Lis", "Pro"].map(
                      (label, index) => {
                        const monthValue = String(index + 1);
                        const isSelected = values.tyre_change_month === monthValue;
                        return (
                          <button
                            key={monthValue}
                            type="button"
                            onClick={() =>
                              setValues((p) => ({
                                ...p,
                                tyre_change_month: p.tyre_change_month === monthValue ? "" : monthValue,
                              }))
                            }
                            className={cn(
                              "rounded-md py-1.5 text-xs font-medium transition",
                              isSelected
                                ? "bg-brand-600 text-white"
                                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                            )}
                          >
                            {label}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="notes" className="mb-1 block text-sm font-medium text-slate-700">
              Poznámky
            </label>
            <textarea
              id="notes"
              rows={4}
              value={values.notes}
              onChange={(event) => setValues((prev) => ({ ...prev, notes: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>
        </div>

        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending} className="min-h-[52px]">
            Zrušit
          </Button>
          <Button type="submit" disabled={isPending} className="min-h-[52px] bg-brand-600 text-white hover:bg-brand-700">
            {isPending ? "Ukládám..." : isEdit ? "Uložit změny" : "Vytvořit vozidlo"}
          </Button>
        </div>
      </form>

      <Sheet
        open={isCustomerSheetOpen}
        onOpenChange={(open) => {
          setCustomerSheetOpen(open);
          if (!open) {
            setNewCustomerDraft({ first_name: "", last_name: "", phone: "", email: "" });
          }
        }}
      >
        <SheetContent side="right" className="w-[420px] sm:max-w-[420px]">
          <SheetHeader>
            <SheetTitle>Nový zákazník</SheetTitle>
            <SheetDescription>Vyplňte základní údaje</SheetDescription>
          </SheetHeader>

          <div className="mt-5 space-y-5">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Jméno*</label>
              <input
                value={newCustomerDraft.first_name}
                onChange={(event) =>
                  setNewCustomerDraft((prev) => ({ ...prev, first_name: event.target.value }))
                }
                className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Příjmení*</label>
              <input
                value={newCustomerDraft.last_name}
                onChange={(event) =>
                  setNewCustomerDraft((prev) => ({ ...prev, last_name: event.target.value }))
                }
                className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Telefon*</label>
              <input
                value={newCustomerDraft.phone}
                onChange={(event) =>
                  setNewCustomerDraft((prev) => ({ ...prev, phone: event.target.value }))
                }
                className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                value={newCustomerDraft.email}
                onChange={(event) =>
                  setNewCustomerDraft((prev) => ({ ...prev, email: event.target.value }))
                }
                className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base"
              />
            </div>
          </div>

          <SheetFooter className="mt-6">
            <SheetClose asChild>
              <Button type="button" variant="outline" disabled={isPending} className="min-h-[52px]">
                Zrušit
              </Button>
            </SheetClose>
            <Button type="button" onClick={createCustomerFromSheet} disabled={isPending} className="min-h-[52px]">
              {isPending ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Ukládám zákazníka...
                </span>
              ) : (
                "Uložit zákazníka"
              )}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </FormModal>
  );
}
