"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { createCustomer } from "@/app/actions/customers";
import { createVehicle } from "@/app/actions/vehicles";
import { addWorkOrderItem, createWorkOrder } from "@/app/actions/work-orders";
import { WorkOrderTemplates } from "@/components/work-orders/WorkOrderTemplates";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn, formatCustomerName } from "@/lib/utils";
import { toastError, toastSuccess } from "@/lib/toast";
import { isValidEmail, normalizePhone } from "@/lib/validation";
import { formatLicensePlate } from "@/lib/vehicle-format";

type WizardStep = 1 | 2 | 3;

type VehicleOption = {
  id: string;
  license_plate: string;
  make: string | null;
  model: string | null;
  year: number | null;
};

export type CustomerOption = {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  vehicles: VehicleOption[];
};

type WorkOrderFormProps = {
  isOpen?: boolean;
  onClose?: () => void;
  initialCustomers: CustomerOption[];
  initialCustomerId?: string;
  initialVehicleId?: string;
  mechanicOptions: string[];
};

type WorkOrderState = {
  customer_id: string;
  vehicle_id: string;
  title: string;
  description: string;
  assigned_to: string;
  total_price: string;
};

type TemplateApplyItem = {
  name: string;
  quantity: number;
  unit_price: number;
  item_type: string;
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

function getPhoneError(phone: string) {
  if (!phone.trim()) return null;
  return normalizePhone(phone) ? null : "Telefon není ve správném formátu.";
}

function getEmailError(email: string) {
  return isValidEmail(email) ? null : "E-mail není ve správném formátu.";
}

export function WorkOrderForm({
  isOpen,
  onClose,
  initialCustomers,
  initialCustomerId,
  initialVehicleId,
  mechanicOptions,
}: WorkOrderFormProps) {
  const router = useRouter();
  const [step, setStep] = useState<WizardStep>(
    initialCustomerId && initialVehicleId ? 3 : initialCustomerId ? 2 : 1
  );
  const [customers, setCustomers] = useState<CustomerOption[]>(initialCustomers);
  const [search, setSearch] = useState("");
  const [isSuggestionsOpen, setSuggestionsOpen] = useState(false);
  const suggestionRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<WorkOrderState>({
    customer_id: initialCustomerId ?? "",
    vehicle_id: initialVehicleId ?? "",
    title: "",
    description: "",
    assigned_to: "",
    total_price: "",
  });

  const [isCustomerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [showNewVehicle, setShowNewVehicle] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ full_name: "", phone: "", email: "" });
  const [newCustomerPhoneError, setNewCustomerPhoneError] = useState<string | null>(null);
  const [newCustomerEmailError, setNewCustomerEmailError] = useState<string | null>(null);
  const [newVehicle, setNewVehicle] = useState({ license_plate: "", make: "", model: "" });
  const [titleSuggestions, setTitleSuggestions] = useState(false);
  const [templateItems, setTemplateItems] = useState<TemplateApplyItem[]>([]);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!suggestionRef.current?.contains(event.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setCustomers(initialCustomers);
  }, [initialCustomers]);

  useEffect(() => {
    if (isOpen !== true) return;
    setStep(initialCustomerId && initialVehicleId ? 3 : initialCustomerId ? 2 : 1);
    setState((prev) => ({
      ...prev,
      customer_id: initialCustomerId ?? "",
      vehicle_id: initialVehicleId ?? "",
      title: "",
      description: "",
      assigned_to: "",
      total_price: "",
    }));
    setSearch("");
    setSuggestionsOpen(false);
    setShowNewVehicle(false);
    setTitleSuggestions(false);
    setTemplateItems([]);
  }, [initialCustomerId, initialVehicleId, isOpen]);

  const selectedCustomer = useMemo(
    () => customers.find((item) => item.id === state.customer_id) ?? null,
    [customers, state.customer_id]
  );
  const selectedVehicle = useMemo(
    () => selectedCustomer?.vehicles.find((item) => item.id === state.vehicle_id) ?? null,
    [selectedCustomer, state.vehicle_id]
  );

  const suggestions = useMemo<Array<{ key: string; label: string; description: string; customerId: string; vehicleId?: string }>>(() => {
    const term = search.trim().toLowerCase();
    if (!term) {
      return customers.slice(0, 8).map((customer) => ({
        key: `c-${customer.id}`,
        label: customer.full_name,
        description: customer.phone ?? "Bez telefonu",
        customerId: customer.id,
        vehicleId: undefined,
      }));
    }

    const rows: Array<{ key: string; label: string; description: string; customerId: string; vehicleId?: string }> = [];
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
          vehicleId: undefined,
        });
      }
      for (const vehicle of customer.vehicles) {
        const plate = formatLicensePlate(vehicle.license_plate);
        const vehicleMatch = plate.toLowerCase().includes(term) || `${vehicle.make ?? ""} ${vehicle.model ?? ""}`.toLowerCase().includes(term);
        if (vehicleMatch) {
          rows.push({
            key: `v-${vehicle.id}`,
            label: `${plate} · ${vehicle.make ?? ""} ${vehicle.model ?? ""}`.trim(),
            description: customer.full_name,
            customerId: customer.id,
            vehicleId: vehicle.id,
          });
        }
      }
    }
    return rows.slice(0, 8);
  }, [customers, search]);
  const filteredTasks = useMemo(
    () =>
      COMMON_TASKS.filter((task) =>
        task.toLowerCase().includes(state.title.toLowerCase())
      ).slice(0, 5),
    [state.title]
  );

  const createInlineCustomer = () => {
    if (!newCustomer.full_name.trim() || !newCustomer.phone.trim()) {
      toastError("Vyplňte jméno a telefon nového zákazníka.");
      return;
    }

    const phoneError = getPhoneError(newCustomer.phone);
    const emailError = getEmailError(newCustomer.email);
    setNewCustomerPhoneError(phoneError);
    setNewCustomerEmailError(emailError);
    if (phoneError || emailError) return;

    startTransition(async () => {
      const nameParts = newCustomer.full_name.trim().split(" ").filter(Boolean);
      const firstName = nameParts.slice(0, -1).join(" ") || newCustomer.full_name.trim();
      const lastName = nameParts.slice(-1)[0] || "";
      const fd = new FormData();
      fd.set("first_name", firstName);
      fd.set("last_name", lastName);
      fd.set("phone", newCustomer.phone);
      fd.set("email", newCustomer.email);
      const result = await createCustomer(fd);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Zákazníka se nepodařilo vytvořit.");
        return;
      }

      const created: CustomerOption = {
        id: result.data.id,
        full_name: formatCustomerName(result.data.first_name, result.data.last_name),
        phone: result.data.phone,
        email: result.data.email,
        vehicles: [],
      };

      setCustomers((prev) => [created, ...prev]);
      setState((prev) => ({ ...prev, customer_id: created.id, vehicle_id: "" }));
      setSearch(created.full_name);
      setSuggestionsOpen(false);
      setCustomerSheetOpen(false);
      setNewCustomer({ full_name: "", phone: "", email: "" });
      toastSuccess("Zákazník byl přidán");
    });
  };

  const createInlineVehicle = () => {
    if (!state.customer_id) {
      toastError("Nejdříve vyberte zákazníka.");
      return;
    }
    if (!newVehicle.license_plate.trim() || !newVehicle.make.trim() || !newVehicle.model.trim()) {
      toastError("Vyplňte SPZ, značku a model.");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("customer_id", state.customer_id);
      fd.set("license_plate", newVehicle.license_plate);
      fd.set("make", newVehicle.make);
      fd.set("model", newVehicle.model);
      const result = await createVehicle(fd);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Vozidlo se nepodařilo vytvořit.");
        return;
      }

      const createdVehicle: VehicleOption = {
        id: result.data.id,
        license_plate: result.data.license_plate,
        make: result.data.make,
        model: result.data.model,
        year: result.data.year,
      };

      setCustomers((prev) =>
        prev.map((customer) =>
          customer.id === state.customer_id
            ? { ...customer, vehicles: [createdVehicle, ...customer.vehicles] }
            : customer
        )
      );
      setState((prev) => ({ ...prev, vehicle_id: createdVehicle.id }));
      setShowNewVehicle(false);
      setNewVehicle({ license_plate: "", make: "", model: "" });
      toastSuccess("Nové vozidlo bylo vytvořeno.");
    });
  };

  const submitWorkOrder = () => {
    if (!state.customer_id || !state.vehicle_id || !state.title.trim()) {
      toastError("Vyplňte zákazníka, vozidlo a název zakázky.");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("customer_id", state.customer_id);
      fd.set("vehicle_id", state.vehicle_id);
      fd.set("title", state.title);
      fd.set("description", state.description);
      fd.set("assigned_to", state.assigned_to);
      fd.set("total_price", state.total_price);

      const result = await createWorkOrder(fd);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Zakázku se nepodařilo vytvořit.");
        return;
      }

      for (const templateItem of templateItems) {
        const itemType = templateItem.item_type === "part" ? "part" : "labor";
        const itemFd = new FormData();
        itemFd.set("work_order_id", result.data.id);
        itemFd.set("item_type", itemType);
        itemFd.set("name", templateItem.name ?? "");
        itemFd.set("quantity", String(templateItem.quantity ?? 1));
        itemFd.set("unit_price", String(templateItem.unit_price ?? 0));
        await addWorkOrderItem(itemFd);
      }

      toastSuccess(`Zakázka ${result.data.order_number} byla vytvořena`);
      router.push(`/dashboard/zakazky/${result.data.id}`);
      router.refresh();
    });
  };

  if (isOpen === false) return null;

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-gray-900">Nová zakázka</h1>
        <p className="text-sm text-ink-secondary">Krok {step} ze 3</p>
      </div>
      {onClose ? (
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onClose} className="min-h-[52px]">
            Zavřít
          </Button>
        </div>
      ) : null}

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {step === 1 ? (
          <div className="space-y-4">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <div ref={suggestionRef}>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Vyhledat zákazníka nebo SPZ
                  </label>
                  <input
                    value={search}
                    onFocus={() => setSuggestionsOpen(true)}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setSuggestionsOpen(true);
                    }}
                    placeholder="Zadejte jméno zákazníka nebo SPZ..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  {isSuggestionsOpen ? (
                    <div className="mt-2 rounded-lg border border-slate-200">
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-brand-600 hover:bg-slate-50"
                        onClick={() => {
                          setSuggestionsOpen(false);
                          setCustomerSheetOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4" />
                        Přidat nového zákazníka
                      </button>
                      <div className="border-t border-slate-100" />
                      {suggestions.length === 0 ? (
                        <p className="px-3 py-2 text-sm text-ink-secondary">Žádné návrhy.</p>
                      ) : (
                        suggestions.map((item) => (
                          <button
                            type="button"
                            key={item.key}
                            onClick={() => {
                              setState((prev) => ({
                                ...prev,
                                customer_id: item.customerId,
                                vehicle_id: item.vehicleId ?? "",
                              }));
                              setSearch(item.label);
                              setSuggestionsOpen(false);
                            }}
                            className="block w-full border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-slate-50 last:border-b-0"
                          >
                            <p className="font-medium text-slate-800">{item.label}</p>
                            <p className="text-xs text-ink-secondary">{item.description}</p>
                          </button>
                        ))
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => setCustomerSheetOpen(true)} className="min-h-[52px]">
                    Přidat nového zákazníka
                  </Button>
                  {selectedCustomer ? (
                    <Button type="button" variant="outline" onClick={() => setShowNewVehicle((v) => !v)} className="min-h-[52px]">
                      Přidat nové vozidlo
                    </Button>
                  ) : null}
                </div>
              </div>

              <div>
                {selectedCustomer ? (
                  <div className="space-y-5">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                      <p className="font-medium text-slate-800">{selectedCustomer.full_name}</p>
                      <p className="text-slate-600">{selectedCustomer.phone ?? "-"}</p>
                      <p className="text-slate-600">{selectedCustomer.email ?? "-"}</p>
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-medium text-slate-700">Vozidlo zákazníka</label>
                      <select
                        value={state.vehicle_id}
                        onChange={(event) => setState((prev) => ({ ...prev, vehicle_id: event.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">Vyberte vozidlo</option>
                        {selectedCustomer.vehicles.map((vehicle) => (
                          <option key={vehicle.id} value={vehicle.id}>
                            {formatLicensePlate(vehicle.license_plate)} · {vehicle.make ?? ""} {vehicle.model ?? ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    {showNewVehicle ? (
                      <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-3">
                        <input
                          placeholder="SPZ*"
                          value={newVehicle.license_plate}
                          onChange={(event) =>
                            setNewVehicle((prev) => ({ ...prev, license_plate: event.target.value.toUpperCase() }))
                          }
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          placeholder="Značka*"
                          value={newVehicle.make}
                          onChange={(event) => setNewVehicle((prev) => ({ ...prev, make: event.target.value }))}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          placeholder="Model*"
                          value={newVehicle.model}
                          onChange={(event) => setNewVehicle((prev) => ({ ...prev, model: event.target.value }))}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <div className="md:col-span-3">
                          <Button type="button" onClick={createInlineVehicle} disabled={isPending} className="min-h-[52px]">
                            {isPending ? (
                              <span className="inline-flex items-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Ukládám vozidlo...
                              </span>
                            ) : (
                              "Uložit vozidlo"
                            )}
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {selectedVehicle ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                        <p className="font-medium text-slate-800">
                          {formatLicensePlate(selectedVehicle.license_plate)} · {selectedVehicle.make ?? ""}{" "}
                          {selectedVehicle.model ?? ""}
                        </p>
                        <p className="text-slate-600">Rok: {selectedVehicle.year ?? "-"}</p>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-sm text-ink-secondary">
                    Vyberte zákazníka pro zobrazení detailů a výběr vozidla.
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => setStep(2)}
                disabled={!state.customer_id || !state.vehicle_id}
                className="min-h-[52px] bg-brand-600 text-white hover:bg-brand-700"
              >
                Pokračovat
              </Button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Název zakázky*</label>
              <div className="relative">
                <input
                  value={state.title}
                  onFocus={() => setTitleSuggestions(true)}
                  onBlur={() => {
                    setTimeout(() => setTitleSuggestions(false), 150);
                  }}
                  onChange={(event) => {
                    setState((prev) => ({ ...prev, title: event.target.value }));
                    setTitleSuggestions(true);
                  }}
                  placeholder="Např. Výměna brzd přední"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {titleSuggestions && state.title.length >= 1 && filteredTasks.length > 0 ? (
                  <div className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-md">
                    {filteredTasks.map((task) => (
                      <button
                        key={task}
                        type="button"
                        className="w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-slate-50"
                        onClick={() => {
                          setState((prev) => ({ ...prev, title: task }));
                          setTitleSuggestions(false);
                        }}
                      >
                        {task}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Podrobný popis problému</label>
              <WorkOrderTemplates
                showSaveButton={false}
                onApply={(template) => {
                  setState((prev) => ({ ...prev, description: template.description ?? prev.description }));
                  setTemplateItems(template.items ?? []);
                }}
                currentDescription={state.description}
                currentItems={templateItems}
              />
              <textarea
                rows={4}
                value={state.description}
                onChange={(event) => setState((prev) => ({ ...prev, description: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Mechanik</label>
                <select
                  value={state.assigned_to}
                  onChange={(event) => setState((prev) => ({ ...prev, assigned_to: event.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Nevybrán</option>
                  {mechanicOptions.map((mechanic) => (
                    <option key={mechanic} value={mechanic}>
                      {mechanic}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Odhadovaná cena</label>
                <input
                  type="number"
                  value={state.total_price}
                  onChange={(event) => setState((prev) => ({ ...prev, total_price: event.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-between">
              <Button type="button" variant="outline" onClick={() => setStep(1)} className="min-h-[52px]">
                Zpět
              </Button>
              <Button
                type="button"
                onClick={() => setStep(3)}
                disabled={!state.title.trim()}
                className="min-h-[52px] bg-brand-600 text-white hover:bg-brand-700"
              >
                Pokračovat
              </Button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Shrnutí</h3>
            <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <p>
                <span className="font-medium">Zákazník:</span> {selectedCustomer?.full_name ?? "-"}
              </p>
              <p>
                <span className="font-medium">Vozidlo:</span>{" "}
                {selectedVehicle
                  ? `${formatLicensePlate(selectedVehicle.license_plate)} · ${selectedVehicle.make ?? ""} ${selectedVehicle.model ?? ""}`
                  : "-"}
              </p>
              <p>
                <span className="font-medium">Název:</span> {state.title}
              </p>
              <p>
                <span className="font-medium">Popis:</span> {state.description || "-"}
              </p>
              <p>
                <span className="font-medium">Mechanik:</span> {state.assigned_to || "-"}
              </p>
              <p>
                <span className="font-medium">Odhad ceny:</span> {state.total_price || "-"}
              </p>
            </div>

            <div className="flex justify-between">
              <Button type="button" variant="outline" onClick={() => setStep(2)} className="min-h-[52px]">
                Zpět
              </Button>
              <Button
                type="button"
                onClick={submitWorkOrder}
                disabled={isPending}
                className="min-h-[52px] bg-brand-600 text-white hover:bg-brand-700"
              >
                {isPending ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Vytvářím...
                  </span>
                ) : (
                  "Vytvořit zakázku"
                )}
              </Button>
            </div>
          </div>
        ) : null}
      </article>

      <Sheet
        open={isCustomerSheetOpen}
        onOpenChange={(open) => {
          setCustomerSheetOpen(open);
          if (!open) {
            setNewCustomer({ full_name: "", phone: "", email: "" });
            setNewCustomerPhoneError(null);
            setNewCustomerEmailError(null);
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
              <label className="mb-1 block text-sm font-medium text-slate-700">Celé jméno*</label>
              <input
                value={newCustomer.full_name}
                onChange={(event) =>
                  setNewCustomer((prev) => ({ ...prev, full_name: event.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Telefon*</label>
              <input
                value={newCustomer.phone}
                onChange={(event) => {
                  const nextPhone = event.target.value;
                  setNewCustomer((prev) => ({ ...prev, phone: nextPhone }));
                  if (newCustomerPhoneError) setNewCustomerPhoneError(getPhoneError(nextPhone));
                }}
                onBlur={() => setNewCustomerPhoneError(getPhoneError(newCustomer.phone))}
                aria-invalid={Boolean(newCustomerPhoneError)}
                aria-describedby={newCustomerPhoneError ? "new-customer-phone-error" : undefined}
                className={cn(
                  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm",
                  newCustomerPhoneError && "border-red-500 focus:border-red-500"
                )}
              />
              {newCustomerPhoneError ? (
                <p id="new-customer-phone-error" className="mt-1 text-sm text-red-600">
                  {newCustomerPhoneError}
                </p>
              ) : null}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                value={newCustomer.email}
                onChange={(event) => {
                  const nextEmail = event.target.value;
                  setNewCustomer((prev) => ({ ...prev, email: nextEmail }));
                  if (newCustomerEmailError) setNewCustomerEmailError(getEmailError(nextEmail));
                }}
                onBlur={() => setNewCustomerEmailError(getEmailError(newCustomer.email))}
                aria-invalid={Boolean(newCustomerEmailError)}
                aria-describedby={newCustomerEmailError ? "new-customer-email-error" : undefined}
                className={cn(
                  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm",
                  newCustomerEmailError && "border-red-500 focus:border-red-500"
                )}
              />
              {newCustomerEmailError ? (
                <p id="new-customer-email-error" className="mt-1 text-sm text-red-600">
                  {newCustomerEmailError}
                </p>
              ) : null}
            </div>
          </div>

          <SheetFooter className="mt-6">
            <SheetClose asChild>
              <Button type="button" variant="outline" disabled={isPending} className="min-h-[52px]">
                Zrušit
              </Button>
            </SheetClose>
            <Button type="button" onClick={createInlineCustomer} disabled={isPending} className="min-h-[52px]">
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
    </section>
  );
}
