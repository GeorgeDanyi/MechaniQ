"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Banknote, Calendar, Car, Check, Database as DatabaseIcon, FileText, Loader2, Phone, Search, Trash2, X } from "lucide-react";
import { createCustomer } from "@/app/actions/customers";
import { createVehicle } from "@/app/actions/vehicles";
import { addWorkOrderItem, createWorkOrder } from "@/app/actions/work-orders";
import { PriceListPicker, type PriceListItemOption } from "@/components/ui/price-list-picker";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { WorkOrderTemplates } from "./WorkOrderTemplates";
import type { CustomerOption } from "./work-order-form";
import { cn, formatCustomerName } from "@/lib/utils";
import { toastError, toastSuccess } from "@/lib/toast";
import { isValidEmail, normalizePhone } from "@/lib/validation";
import { formatLicensePlate } from "@/lib/vehicle-format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type TemplateApplyItem = {
  name: string;
  quantity: number;
  unit_price: number;
  item_type: string;
};

type SuggestionItem = {
  key: string;
  label: string;
  description: string;
  customerId: string;
  vehicleId?: string;
  isVehicle: boolean;
};

const COMMON_TASKS = [
  "Výměna oleje a filtru",
  "Výměna brzdových destiček přední",
  "Výměna brzdových destiček zadní",
  "Výměna brzdových kotoučů",
  "Geometrie náprav",
  "Diagnostika závady",
  "Výměna vzduchového filtru",
  "Výměna kabinového filtru",
  "Výměna rozvodového řemene",
  "Výměna chladicí kapaliny",
  "Výměna svíček",
  "Přezutí pneumatik",
  "Vyvážení kol",
  "Kontrola a doplnění kapalin",
  "Oprava elektrické závady",
];

type NewWorkOrderContentProps = {
  initialCustomers: CustomerOption[];
  priceListItems?: PriceListItemOption[];
};

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase() || "?";
}

function getPhoneError(phone: string) {
  if (!phone.trim()) return null;
  return normalizePhone(phone) ? null : "Telefon není ve správném formátu.";
}

function getEmailError(email: string) {
  return isValidEmail(email) ? null : "E-mail není ve správném formátu.";
}

export function NewWorkOrderContent({ initialCustomers, priceListItems = [] }: NewWorkOrderContentProps) {
  const router = useRouter();

  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const [selectedVehicleId, setSelectedVehicleId] = useState("");
  const [spz, setSpz] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [vin, setVin] = useState("");
  const [rsvMeta, setRsvMeta] = useState<{
    fuel_type?: string | null;
    engine_volume?: number | null;
    engine_power_kw?: number | null;
    color?: string | null;
    stk_due_date?: string | null;
    rsv_synced_at?: string | null;
  }>({});
  const [rsvLoading, setRsvLoading] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().split("T")[0] ?? "");
  const [estimatedCompletion, setEstimatedCompletion] = useState("");
  const [estimatedPrice, setEstimatedPrice] = useState("");

  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showTitleSuggestions, setShowTitleSuggestions] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [templateItems, setTemplateItems] = useState<TemplateApplyItem[]>([]);
  const searchRef = useRef<HTMLDivElement>(null);
  const templateHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCustomers(initialCustomers);
  }, [initialCustomers]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) {
        setSuggestionsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const [templateOpenCount, setTemplateOpenCount] = useState(0);

  useEffect(() => {
    if (templateOpenCount === 0) return;
    const timeout = window.setTimeout(() => {
      const trigger = templateHostRef.current?.querySelector("button");
      if (trigger instanceof HTMLButtonElement) trigger.click();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [templateOpenCount]);

  const selectedCustomer = useMemo(
    () => customers.find((customer) => customer.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const suggestions = useMemo<SuggestionItem[]>(() => {
    const term = search.trim().toLowerCase();

    if (!term) {
      return customers.slice(0, 8).map((customer) => ({
        key: `c-${customer.id}`,
        label: customer.full_name,
        description: customer.phone ?? "Bez telefonu",
        customerId: customer.id,
        isVehicle: false,
      }));
    }

    const rows: SuggestionItem[] = [];
    for (const customer of customers) {
      const customerMatch =
        customer.full_name.toLowerCase().includes(term) ||
        (customer.phone ?? "").toLowerCase().includes(term);

      if (customerMatch) {
        rows.push({
          key: `c-${customer.id}`,
          label: customer.full_name,
          description: customer.phone ?? "Bez telefonu",
          customerId: customer.id,
          isVehicle: false,
        });
      }

      for (const vehicle of customer.vehicles) {
        const plate = formatLicensePlate(vehicle.license_plate);
        const vehicleMatch = plate.toLowerCase().includes(term);

        if (vehicleMatch) {
          rows.push({
            key: `v-${vehicle.id}`,
            label: `${plate} · ${vehicle.make ?? ""} ${vehicle.model ?? ""}`.trim(),
            description: customer.full_name,
            customerId: customer.id,
            vehicleId: vehicle.id,
            isVehicle: true,
          });
        }
      }
    }

    return rows.slice(0, 8);
  }, [customers, search]);

  const filteredTasks = useMemo(
    () => COMMON_TASKS.filter((task) => task.toLowerCase().includes(title.toLowerCase())).slice(0, 6),
    [title]
  );

  const selectExistingCustomer = (customerId: string, vehicleId?: string) => {
    const customer = customers.find((item) => item.id === customerId);
    if (!customer) return;

    const fullNameParts = customer.full_name.trim().split(/\s+/).filter(Boolean);
    setSelectedCustomerId(customer.id);
    setFirstName(fullNameParts[0] ?? "");
    setLastName(fullNameParts.slice(1).join(" "));
    setPhone(customer.phone ?? "");
    setEmail(customer.email ?? "");
    setPhoneError(null);
    setEmailError(null);

    if (vehicleId) {
      const vehicle = customer.vehicles.find((item) => item.id === vehicleId);
      if (vehicle) {
        setSelectedVehicleId(vehicle.id);
        setSpz(vehicle.license_plate ?? "");
        setMake(vehicle.make ?? "");
        setModel(vehicle.model ?? "");
        setYear(vehicle.year ? String(vehicle.year) : "");
        setVin("");
      }
    } else {
      setSelectedVehicleId("");
      setSpz("");
      setMake("");
      setModel("");
      setYear("");
      setVin("");
    }

    setSearch("");
    setSuggestionsOpen(false);
  };

  const handleVehicleDropdownChange = (vehicleId: string) => {
    setSelectedVehicleId(vehicleId);
    const vehicle = selectedCustomer?.vehicles.find((item) => item.id === vehicleId);
    if (!vehicle) {
      setSpz("");
      setMake("");
      setModel("");
      setYear("");
      setVin("");
      return;
    }

    setSpz(vehicle.license_plate ?? "");
    setMake(vehicle.make ?? "");
    setModel(vehicle.model ?? "");
    setYear(vehicle.year ? String(vehicle.year) : "");
    setVin("");
  };

  const clearCustomer = () => {
    setSelectedCustomerId("");
    setSelectedVehicleId("");
    setSearch("");
    setSuggestionsOpen(false);
    setSpz("");
    setMake("");
    setModel("");
    setYear("");
    setVin("");
  };

  const handleRsvLookup = async () => {
    const cleanedVin = vin.trim().toUpperCase();
    if (!cleanedVin || cleanedVin.length !== 17) {
      toastError("Zadejte 17místný VIN pro načtení dat z registru.");
      return;
    }

    setRsvLoading(true);
    try {
      const response = await fetch("/api/vehicles/rsv-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vin: cleanedVin }),
      });
      const payload = (await response.json()) as {
        success: boolean;
        error?: string;
        data?: {
          make?: string | null;
          model?: string | null;
          year?: number | null;
          fuel_type?: string | null;
          engine_volume?: number | null;
          engine_power_kw?: number | null;
          color?: string | null;
          stk_due_date?: string | null;
        };
        fallback?: { make?: string | null; year?: number | null };
      };

      if (payload.success && payload.data) {
        const d = payload.data;
        if (d.make) setMake(d.make);
        if (d.model) setModel(d.model);
        if (d.year) setYear(String(d.year));
        setRsvMeta({
          fuel_type: d.fuel_type ?? null,
          engine_volume: d.engine_volume ?? null,
          engine_power_kw: d.engine_power_kw ?? null,
          color: d.color ?? null,
          stk_due_date: d.stk_due_date ?? null,
          rsv_synced_at: new Date().toISOString(),
        });
        toastSuccess("Údaje vozidla a platnost STK načteny z registru RSV.");
        return;
      }

      if (payload.fallback) {
        if (payload.fallback.make && !make) setMake(payload.fallback.make);
        if (payload.fallback.year && !year) setYear(String(payload.fallback.year));
      }
      toastError(payload.error ?? "Data z registru RSV se nepodařilo načíst.");
    } catch {
      toastError("Nepodařilo se spojit s Registrem vozidel.");
    } finally {
      setRsvLoading(false);
    }
  };

  const handleAddFromPriceList = (item: PriceListItemOption) => {
    setTemplateItems((prev) => {
      const next = [
        ...prev,
        {
          name: item.name,
          quantity: 1,
          unit_price: item.default_price,
          item_type: item.item_type,
        },
      ];
      const nextSum = next.reduce((sum, row) => sum + row.quantity * row.unit_price, 0);
      if (nextSum > 0) {
        setEstimatedPrice(String(Math.round(nextSum)));
      }
      return next;
    });
    if (!title.trim()) {
      setTitle(item.name);
    }
  };

  const handleRemoveTemplateItem = (index: number) => {
    setTemplateItems((prev) => {
      const next = prev.filter((_, i) => i !== index);
      const nextSum = next.reduce((sum, row) => sum + row.quantity * row.unit_price, 0);
      setEstimatedPrice(nextSum > 0 ? String(Math.round(nextSum)) : "");
      return next;
    });
  };

  const doSubmit = (saveCustomer: boolean) => {
    if (saveCustomer && !selectedCustomerId) {
      const nextPhoneError = getPhoneError(phone);
      const nextEmailError = getEmailError(email);
      setPhoneError(nextPhoneError);
      setEmailError(nextEmailError);
      if (nextPhoneError || nextEmailError) {
        toastError("Opravte telefon nebo e-mail zákazníka.");
        return;
      }
    }

    startTransition(async () => {
      let customerId = selectedCustomerId;
      let vehicleId = selectedVehicleId;

      if (saveCustomer && !selectedCustomerId) {
        const customerFd = new FormData();
        customerFd.set("first_name", firstName.trim());
        customerFd.set("last_name", lastName.trim());
        customerFd.set("phone", phone.trim());
        customerFd.set("email", email.trim());

        const customerResult = await createCustomer(customerFd);
        if (!customerResult.success || !customerResult.data) {
          toastError(customerResult.error ?? "Zákazníka se nepodařilo vytvořit.");
          return;
        }

        customerId = customerResult.data.id;
        setSelectedCustomerId(customerId);
        const createdCustomer: CustomerOption = {
          id: customerResult.data.id,
          full_name: formatCustomerName(customerResult.data.first_name, customerResult.data.last_name),
          phone: customerResult.data.phone,
          email: customerResult.data.email,
          vehicles: [],
        };
        setCustomers((prev) => [createdCustomer, ...prev]);
      }

      if (!vehicleId && spz.trim()) {
        if (!customerId) {
          toastError("Není možné uložit vozidlo bez zákazníka.");
          return;
        }

        const vehicleFd = new FormData();
        vehicleFd.set("customer_id", customerId);
        vehicleFd.set("license_plate", spz.trim());
        vehicleFd.set("make", make.trim());
        vehicleFd.set("model", model.trim());
        vehicleFd.set("year", year.trim());
        vehicleFd.set("vin", vin.trim());
        if (rsvMeta.fuel_type) vehicleFd.set("fuel_type", rsvMeta.fuel_type);
        if (rsvMeta.engine_volume) vehicleFd.set("engine_volume", String(rsvMeta.engine_volume));
        if (rsvMeta.engine_power_kw) vehicleFd.set("engine_power_kw", String(rsvMeta.engine_power_kw));
        if (rsvMeta.color) vehicleFd.set("color", rsvMeta.color);
        if (rsvMeta.stk_due_date) vehicleFd.set("stk_due_date", rsvMeta.stk_due_date);
        if (rsvMeta.rsv_synced_at) vehicleFd.set("rsv_synced_at", rsvMeta.rsv_synced_at);

        const vehicleResult = await createVehicle(vehicleFd);
        if (!vehicleResult.success || !vehicleResult.data) {
          toastError(vehicleResult.error ?? "Vozidlo se nepodařilo vytvořit.");
          return;
        }

        vehicleId = vehicleResult.data.id;
        setSelectedVehicleId(vehicleId);
      }

      if (!customerId || !vehicleId) {
        toastError("Vyberte existujícího zákazníka a vozidlo, nebo vyplňte jméno a SPZ vozidla.");
        return;
      }

      const fd = new FormData();
      fd.set("customer_id", customerId);
      fd.set("vehicle_id", vehicleId);
      fd.set("title", title.trim());
      fd.set("description", description);
      fd.set("scheduled_date", scheduledDate);
      fd.set("pickup_scheduled_at", estimatedCompletion);
      fd.set("total_price", estimatedPrice);

      const result = await createWorkOrder(fd);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Zakázku se nepodařilo vytvořit.");
        return;
      }

      if (templateItems.length > 0) {
        for (const item of templateItems) {
          const itemFd = new FormData();
          itemFd.set("work_order_id", result.data.id);
          itemFd.set("item_type", item.item_type === "part" ? "part" : "labor");
          itemFd.set("name", item.name);
          itemFd.set("quantity", String(item.quantity));
          itemFd.set("unit_price", String(item.unit_price));
          await addWorkOrderItem(itemFd);
        }
      }

      toastSuccess(`Zakázka ${result.data.order_number} byla vytvořena`);
      router.push(`/dashboard/zakazky/${result.data.id}`);
      router.refresh();
    });
  };

  const handleSubmitClick = () => {
    if (!title.trim()) {
      toastError("Vyplňte název zakázky");
      return;
    }

    if (!firstName.trim()) {
      toastError("Vyplňte jméno zákazníka");
      return;
    }

    if (!selectedVehicleId && !spz.trim()) {
      toastError("Vyberte existující vozidlo nebo zadejte SPZ nového vozidla");
      return;
    }

    if (!selectedCustomerId) {
      setShowSaveModal(true);
      return;
    }

    doSubmit(false);
  };

  const baseInputClassName =
    "w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-100 focus:outline-none";
  const settingsInputClassName =
    "w-full border-0 bg-transparent p-0 text-sm font-medium text-slate-800 focus:ring-0";
  const customerLabel = `${firstName} ${lastName}`.trim();

  return (
    <section>
      <div className="mb-6 flex items-center justify-between">
        <Link
          href="/dashboard/zakazky"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Zpět na zakázky
        </Link>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push("/dashboard/zakazky")}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Zrušit
          </button>
          <button
            type="button"
            onClick={handleSubmitClick}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2 text-sm text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Vytvářím...
              </>
            ) : (
              "Vytvořit zakázku"
            )}
          </button>
        </div>
      </div>

      <article className="mb-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="mb-4 text-xs font-medium uppercase tracking-wide text-ink-tertiary">Zákazník</p>

        <div ref={searchRef} className="relative">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
            <input
              value={search}
              onFocus={() => setSuggestionsOpen(true)}
              onChange={(event) => {
                setSearch(event.target.value);
                setSuggestionsOpen(true);
              }}
              placeholder="Hledat existujícího zákazníka podle jména, telefonu nebo SPZ..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm focus:border-brand-400 focus:bg-white focus:outline-none"
            />
          </div>

          {suggestionsOpen ? (
            <div className="absolute z-30 mt-2 w-full rounded-xl border border-slate-200 bg-white shadow-lg">
              {suggestions.length === 0 ? (
                <p className="px-4 py-3 text-sm text-ink-secondary">Žádné návrhy.</p>
              ) : (
                suggestions.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectExistingCustomer(item.customerId, item.vehicleId)}
                    className="flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 last:border-b-0"
                  >
                    {item.isVehicle ? (
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-ink-secondary">
                        <Car className="h-4 w-4" />
                      </span>
                    ) : (
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
                        {getInitials(item.label)}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-800">{item.label}</span>
                      <span className="block truncate text-xs text-ink-secondary">{item.description}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>

        {selectedCustomerId ? (
          <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-xs text-brand-700">
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5" />
              {customerLabel}
            </span>
            <button type="button" onClick={clearCustomer}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-100" />
          <span className="text-xs text-ink-tertiary">nebo vyplňte ručně</span>
          <div className="h-px flex-1 bg-slate-100" />
        </div>

        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">Jméno</label>
            <input value={firstName} onChange={(event) => setFirstName(event.target.value)} className={baseInputClassName} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">Příjmení</label>
            <input value={lastName} onChange={(event) => setLastName(event.target.value)} className={baseInputClassName} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-ink-tertiary" />
                Telefon
              </span>
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(event) => {
                const nextPhone = event.target.value;
                setPhone(nextPhone);
                if (phoneError) setPhoneError(getPhoneError(nextPhone));
              }}
              onBlur={() => {
                if (!selectedCustomerId) setPhoneError(getPhoneError(phone));
              }}
              aria-invalid={Boolean(phoneError)}
              aria-describedby={phoneError ? "new-customer-phone-error" : undefined}
              className={cn(baseInputClassName, phoneError && "border-red-500 focus:border-red-500 focus:ring-red-100")}
            />
            {phoneError ? (
              <p id="new-customer-phone-error" className="mt-1 text-xs text-red-600">
                {phoneError}
              </p>
            ) : null}
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">E-mail</label>
            <input
              type="email"
              value={email}
              onChange={(event) => {
                const nextEmail = event.target.value;
                setEmail(nextEmail);
                if (emailError) setEmailError(getEmailError(nextEmail));
              }}
              onBlur={() => {
                if (!selectedCustomerId) setEmailError(getEmailError(email));
              }}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "new-customer-email-error" : undefined}
              className={cn(baseInputClassName, emailError && "border-red-500 focus:border-red-500 focus:ring-red-100")}
            />
            {emailError ? (
              <p id="new-customer-email-error" className="mt-1 text-xs text-red-600">
                {emailError}
              </p>
            ) : null}
          </div>
        </div>
      </article>

      <article className="mb-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="mb-4 text-xs font-medium uppercase tracking-wide text-ink-tertiary">Vozidlo</p>

        {selectedCustomerId && selectedCustomer && selectedCustomer.vehicles.length > 0 ? (
          <>
            <label className="mb-1.5 block text-xs text-ink-secondary">Vyberte vozidlo zákazníka</label>
            <select
              value={selectedVehicleId}
              onChange={(event) => handleVehicleDropdownChange(event.target.value)}
              className="mb-4 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-brand-400 focus:outline-none"
            >
              <option value="">— Vybrat existující vozidlo —</option>
              {selectedCustomer.vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {`${formatLicensePlate(vehicle.license_plate)} · ${vehicle.make ?? ""} ${vehicle.model ?? ""} ${vehicle.year ?? ""}`.trim()}
                </option>
              ))}
            </select>

            <div className="mb-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-100" />
              <span className="text-xs text-ink-tertiary">nebo přidejte nové</span>
              <div className="h-px flex-1 bg-slate-100" />
            </div>
          </>
        ) : null}

        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">SPZ</label>
            <input
              value={spz}
              onChange={(event) => setSpz(event.target.value)}
              placeholder="3ST 5688"
              className={baseInputClassName}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">Značka</label>
            <input
              value={make}
              onChange={(event) => setMake(event.target.value)}
              placeholder="Škoda"
              className={baseInputClassName}
            />
          </div>
        </div>

        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">Model</label>
            <input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="Octavia"
              className={baseInputClassName}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-ink-secondary">Rok výroby</label>
            <input
              type="number"
              value={year}
              onChange={(event) => setYear(event.target.value)}
              placeholder="2020"
              className={baseInputClassName}
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-ink-secondary">VIN</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={vin}
              onChange={(event) =>
                setVin(event.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, "").slice(0, 17))
              }
              placeholder="WVW... (17 znaků)"
              className={cn(baseInputClassName, "font-mono uppercase")}
            />
            <button
              type="button"
              disabled={rsvLoading || vin.trim().length !== 17}
              onClick={handleRsvLookup}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50/70 px-3.5 py-2.5 text-xs font-medium text-brand-700 transition hover:bg-brand-100/80 disabled:opacity-50"
            >
              {rsvLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <DatabaseIcon className="h-3.5 w-3.5" />}
              {rsvLoading ? "Načítám..." : "Načíst z registru"}
            </button>
          </div>
          {rsvMeta.stk_due_date ? (
            <p className="mt-1.5 text-xs text-emerald-700">
              Načteno z RSV: {rsvMeta.fuel_type ? `${rsvMeta.fuel_type} · ` : ""}
              {rsvMeta.engine_volume ? `${rsvMeta.engine_volume} ccm · ` : ""}
              STK do {rsvMeta.stk_due_date}
            </p>
          ) : null}
        </div>
      </article>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_280px]">
        <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <label className="mb-2 block text-sm font-medium text-slate-700">Název zakázky</label>
          <div className="relative">
            <input
              value={title}
              onFocus={() => setShowTitleSuggestions(true)}
              onBlur={() => window.setTimeout(() => setShowTitleSuggestions(false), 150)}
              onChange={(event) => {
                setTitle(event.target.value);
                setShowTitleSuggestions(true);
              }}
              className={baseInputClassName}
              placeholder="Např. Výměna brzdových destiček"
            />
            {showTitleSuggestions && title.length >= 1 && filteredTasks.length > 0 ? (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-md">
                {filteredTasks.map((task) => (
                  <button
                    key={task}
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    onClick={() => {
                      setTitle(task);
                      setShowTitleSuggestions(false);
                    }}
                  >
                    {task}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="my-4 border-t border-slate-100" />

          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs uppercase tracking-wide text-ink-tertiary">Popis závady</span>
            <div className="flex flex-wrap items-center gap-2">
              <VoiceInputButton
                onTranscript={(spoken) =>
                  setDescription((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                }
              />
              <PriceListPicker
                items={priceListItems}
                onSelect={handleAddFromPriceList}
                buttonLabel="Přidat z ceníku"
              />
              <button
                type="button"
                onClick={() => {
                  setShowTemplates(true);
                  setTemplateOpenCount((prev) => prev + 1);
                }}
                className="inline-flex items-center gap-1 text-xs text-ink-tertiary hover:text-brand-600"
              >
                <FileText className="h-3.5 w-3.5" />
                Načíst šablonu
              </button>
            </div>
          </div>

          <textarea
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Popište závadu nebo klikněte na Diktovat a namluvte ji česky..."
            className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-brand-400 focus:outline-none"
          />

          {templateItems.length > 0 ? (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Předvybrané položky ({templateItems.length})
              </p>
              <div className="space-y-1.5">
                {templateItems.map((item, idx) => (
                  <div
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-md bg-white px-3 py-2 text-xs border border-slate-100"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-800">{item.name}</span>
                      <span className="ml-2 text-ink-tertiary">
                        {item.item_type === "part" ? "Díl" : "Práce"} · {item.quantity}x
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-800">
                        {(item.quantity * item.unit_price).toLocaleString("cs-CZ")} Kč
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTemplateItem(idx)}
                        className="text-ink-tertiary hover:text-red-600"
                        aria-label="Odebrat položku"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div ref={templateHostRef} className="hidden">
            {showTemplates ? (
              <WorkOrderTemplates
                showSaveButton={false}
                currentDescription={description}
                currentItems={templateItems}
                onApply={(template) => {
                  setDescription(template.description ?? "");
                  setTemplateItems(template.items ?? []);
                  if (!title.trim() && template.items?.[0]?.name) {
                    setTitle(String(template.items[0].name));
                  }
                  setShowTemplates(false);
                }}
              />
            ) : null}
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="mb-4 text-sm font-semibold text-slate-800">Nastavení zakázky</p>
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <Calendar className="h-4 w-4 text-ink-tertiary" />
              <div className="w-full">
                <label className="mb-1 block text-xs text-ink-tertiary">Datum přijetí</label>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(event) => setScheduledDate(event.target.value)}
                  className={settingsInputClassName}
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Calendar className="h-4 w-4 text-ink-tertiary" />
              <div className="w-full">
                <label className="mb-1 block text-xs text-ink-tertiary">Plánovaný výdej</label>
                <input
                  type="date"
                  value={estimatedCompletion}
                  min={scheduledDate}
                  onChange={(event) => setEstimatedCompletion(event.target.value)}
                  className={settingsInputClassName}
                />
              </div>
            </div>

            <div className="border-t border-slate-100" />

            <div className="flex items-center gap-3">
              <Banknote className="h-4 w-4 text-ink-tertiary" />
              <div className="w-full">
                <label className="mb-1 block text-xs text-ink-tertiary">Odhadovaná cena</label>
                <input
                  type="number"
                  value={estimatedPrice}
                  onChange={(event) => setEstimatedPrice(event.target.value)}
                  placeholder="0"
                  className={settingsInputClassName}
                />
              </div>
            </div>
          </div>
        </article>
      </div>

      <AlertDialog open={showSaveModal} onOpenChange={setShowSaveModal}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Uložit nového zákazníka a založit zakázku?</AlertDialogTitle>
            <AlertDialogDescription>
              Pro založení zakázky uložíme {customerLabel || "tohoto zákazníka"} a vozidlo {spz.trim() || ""} do databáze servisu pro snadnější příští návštěvy.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowSaveModal(false)}>
              Zpět k úpravě
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setShowSaveModal(false);
                doSubmit(true);
              }}
              className="bg-brand-600 text-white hover:bg-brand-700"
            >
              Uložit a vytvořit zakázku
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
