"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { createCustomerWithVehicle, type CreateCustomerWithVehicleInput } from "@/app/actions/customers";
import { addVehicleToCustomer } from "@/app/actions/vehicles";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { normalizePhone } from "@/lib/validation";
import { formatLicensePlate } from "@/lib/vehicle-format";

export type AppointmentType = "intake" | "diagnosis" | "pickup" | "blocked" | "other";

export type AppointmentFormCustomer = {
  id: string;
  full_name: string;
};

export type AppointmentFormVehicle = {
  id: string;
  customer_id: string;
  license_plate: string;
  make: string | null;
  model: string | null;
};

export type AppointmentFormWorkOrder = {
  id: string;
  customer_id: string;
  order_number: string | null;
  title: string;
};

export type AppointmentConflictItem = {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  customer_name: string | null;
};

export type AppointmentFormValues = {
  appointment_type: AppointmentType;
  assigned_to: string;
  title: string;
  start_time: string;
  end_time: string;
  customer_id: string;
  vehicle_id: string;
  work_order_id: string;
  notes: string;
  send_sms_confirmation: boolean;
  _newCustomerName?: string;
};

type AppointmentFormProps = {
  mode: "create" | "edit";
  businessName: string;
  customers: AppointmentFormCustomer[];
  vehicles: AppointmentFormVehicle[];
  workOrders: AppointmentFormWorkOrder[];
  mechanicNames: string[];
  existingAppointments: AppointmentConflictItem[];
  editingAppointmentId?: string | null;
  isSubmitting: boolean;
  initialValues: AppointmentFormValues;
  onSubmit: (values: AppointmentFormValues) => void;
  onCancel: () => void;
  onDelete?: () => void;
};

const appointmentTypeOptions: Array<{ value: AppointmentType; label: string }> = [
  { value: "intake", label: "Příjem vozu" },
  { value: "diagnosis", label: "Diagnostika" },
  { value: "pickup", label: "Vyzvednutí" },
  { value: "blocked", label: "Blokovaný čas" },
  { value: "other", label: "Jiné" },
];

const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium", timeStyle: "short" });

function addHour(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  parsed.setHours(parsed.getHours() + 1);
  return toDateTimeLocalValue(parsed);
}

function toDateTimeLocalValue(input: string | Date) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";

  const pad = (value: number) => String(value).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function getPhoneError(phone: string) {
  if (!phone.trim()) return null;
  return normalizePhone(phone) ? null : "Telefon není ve správném formátu.";
}

export function AppointmentForm({
  mode,
  customers,
  vehicles,
  workOrders,
  mechanicNames,
  existingAppointments,
  editingAppointmentId,
  isSubmitting,
  initialValues,
  onSubmit,
  onCancel,
  onDelete,
}: AppointmentFormProps) {
  const [values, setValues] = useState(initialValues);
  const [customerQuery, setCustomerQuery] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const customerInputRef = useRef<HTMLDivElement>(null);
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [newVehicleForm, setNewVehicleForm] = useState({ license_plate: "", make: "", model: "" });
  const [addingVehicle, setAddingVehicle] = useState(false);
  const [addVehicleError, setAddVehicleError] = useState<string | null>(null);
  const [localVehicles, setLocalVehicles] = useState<AppointmentFormVehicle[]>([]);
  const [newCustomerForm, setNewCustomerForm] = useState({
    phone: "",
    license_plate: "",
    make: "",
    model: "",
  });
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [createCustomerError, setCreateCustomerError] = useState<string | null>(null);
  const [newCustomerPhoneError, setNewCustomerPhoneError] = useState<string | null>(null);

  const selectedCustomer = customers.find((item) => item.id === values.customer_id) ?? null;
  const isBlockedType = values.appointment_type === "blocked";

  const matchedCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers.filter((c) => c.full_name.toLowerCase().includes(q)).slice(0, 8);
  }, [customerQuery, customers]);

  const filteredVehicles = useMemo(
    () => vehicles.filter((vehicle) => vehicle.customer_id === values.customer_id),
    [values.customer_id, vehicles]
  );
  const allCustomerVehicles = useMemo(
    () => [...filteredVehicles, ...localVehicles.filter((vehicle) => vehicle.customer_id === values.customer_id)].slice(0, 6),
    [filteredVehicles, localVehicles, values.customer_id]
  );

  const filteredWorkOrders = useMemo(
    () => workOrders.filter((order) => order.customer_id === values.customer_id),
    [values.customer_id, workOrders]
  );

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (!customerInputRef.current?.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const overlapWarnings = useMemo(() => {
    const start = new Date(values.start_time);
    const end = new Date(values.end_time);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      return [];
    }

    return existingAppointments.filter((appointment) => {
      if (editingAppointmentId && appointment.id === editingAppointmentId) return false;
      const otherStart = new Date(appointment.start_time);
      const otherEnd = new Date(appointment.end_time);
      return start < otherEnd && end > otherStart;
    });
  }, [editingAppointmentId, existingAppointments, values.end_time, values.start_time]);

  const submit = () => {
    onSubmit(values);
  };

  const handleAddVehicle = async () => {
    setAddVehicleError(null);
    if (!values.customer_id) {
      setAddVehicleError("Nejdříve vyberte zákazníka.");
      return;
    }
    if (!newVehicleForm.license_plate.trim() || !newVehicleForm.make.trim() || !newVehicleForm.model.trim()) {
      setAddVehicleError("Vyplňte SPZ, značku i model.");
      return;
    }

    setAddingVehicle(true);
    const result = await addVehicleToCustomer({
      customer_id: values.customer_id,
      license_plate: newVehicleForm.license_plate,
      make: newVehicleForm.make,
      model: newVehicleForm.model,
    });
    setAddingVehicle(false);

    if (!result.success || !result.vehicleId) {
      setAddVehicleError(result.error ?? "Vozidlo se nepodařilo přidat.");
      return;
    }

    const createdVehicleId = result.vehicleId;
    const normalizedPlate = result.licensePlate ?? formatLicensePlate(newVehicleForm.license_plate);
    setLocalVehicles((prev) => [
      ...prev,
      {
        id: createdVehicleId,
        customer_id: values.customer_id,
        license_plate: normalizedPlate,
        make: newVehicleForm.make,
        model: newVehicleForm.model,
      },
    ]);
    setValues((prev) => ({ ...prev, vehicle_id: createdVehicleId }));
    setNewVehicleForm({ license_plate: "", make: "", model: "" });
    setShowAddVehicle(false);
  };

  const handleCreateCustomerWithVehicle = async () => {
    setCreateCustomerError(null);
    const customerName = values._newCustomerName?.trim() ?? "";
    if (!customerName) {
      setCreateCustomerError("Chybí jméno zákazníka.");
      return;
    }
    if (
      !newCustomerForm.phone.trim() ||
      !newCustomerForm.license_plate.trim() ||
      !newCustomerForm.make.trim() ||
      !newCustomerForm.model.trim()
    ) {
      setCreateCustomerError("Vyplňte telefon, SPZ, značku i model.");
      return;
    }
    const phoneError = getPhoneError(newCustomerForm.phone);
    setNewCustomerPhoneError(phoneError);
    if (phoneError) return;

    setCreatingCustomer(true);
    const nameParts = customerName.split(" ").filter(Boolean);
    const firstName = nameParts.slice(0, -1).join(" ") || customerName;
    const lastName = nameParts.slice(-1)[0] || "";
    const payload: CreateCustomerWithVehicleInput = {
      first_name: firstName,
      last_name: lastName,
      phone: newCustomerForm.phone,
      license_plate: newCustomerForm.license_plate,
      make: newCustomerForm.make,
      model: newCustomerForm.model,
    };
    const result = await createCustomerWithVehicle(payload);
    setCreatingCustomer(false);

    if (!result.success || !result.customerId || !result.vehicleId) {
      setCreateCustomerError(result.error ?? "Zákazníka se nepodařilo vytvořit.");
      return;
    }

    const createdCustomerId = result.customerId;
    const createdVehicleId = result.vehicleId;
    setLocalVehicles((prev) => [
      ...prev,
      {
        id: createdVehicleId,
        customer_id: createdCustomerId,
        license_plate: result.licensePlate ?? formatLicensePlate(newCustomerForm.license_plate),
        make: newCustomerForm.make,
        model: newCustomerForm.model,
      },
    ]);
    setValues((prev) => ({
      ...prev,
      customer_id: createdCustomerId,
      vehicle_id: createdVehicleId,
      work_order_id: "",
      _newCustomerName: "",
    }));
    setCustomerQuery("");
    setShowDropdown(false);
    setNewCustomerForm({ phone: "", license_plate: "", make: "", model: "" });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Datum a čas začátku</label>
          <input
            type="datetime-local"
            value={values.start_time}
            onChange={(event) =>
              setValues((prev) => {
                const nextStart = event.target.value;
                const prevEnd = new Date(prev.end_time);
                const parsedNext = new Date(nextStart);
                const shouldShiftEnd = Number.isNaN(prevEnd.getTime()) || prevEnd <= parsedNext;
                return {
                  ...prev,
                  start_time: nextStart,
                  end_time: shouldShiftEnd ? addHour(nextStart) : prev.end_time,
                };
              })
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Datum a čas konce</label>
          <input
            type="datetime-local"
            value={values.end_time}
            onChange={(event) => setValues((prev) => ({ ...prev, end_time: event.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Typ termínu</label>
        <select
          value={values.appointment_type}
          onChange={(event) =>
            setValues((prev) => ({
              ...prev,
              appointment_type: event.target.value as AppointmentType,
              ...(event.target.value === "blocked"
                ? { customer_id: "", vehicle_id: "", work_order_id: "", _newCustomerName: "" }
                : {}),
            }))
          }
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {appointmentTypeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Mechanik</label>
        <select
          value={values.assigned_to}
          onChange={(event) => setValues((prev) => ({ ...prev, assigned_to: event.target.value }))}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Bez přiřazení</option>
          {mechanicNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Zákazník</label>
        {values.customer_id ? (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-sm font-semibold text-slate-900">{selectedCustomer?.full_name ?? "Vybraný zákazník"}</p>
            <button
              type="button"
              onClick={() => {
                setCustomerQuery("");
                setShowDropdown(false);
                setValues((prev) => ({
                  ...prev,
                  customer_id: "",
                  vehicle_id: "",
                  work_order_id: "",
                  _newCustomerName: "",
                }));
              }}
              className="text-sm text-ink-secondary hover:underline"
            >
              Změnit
            </button>
          </div>
        ) : (
          <div className="relative" ref={customerInputRef}>
            <input
              value={customerQuery}
              onChange={(event) => {
                setCustomerQuery(event.target.value);
                setShowDropdown(true);
              }}
              onFocus={() => setShowDropdown(true)}
              placeholder="Vyhledat zákazníka..."
              disabled={isBlockedType}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {showDropdown && !isBlockedType ? (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {matchedCustomers.map((customer) => (
                  <div
                    key={customer.id}
                    onClick={() => {
                      setCustomerQuery("");
                      setShowDropdown(false);
                      setValues((prev) => ({
                        ...prev,
                        customer_id: customer.id,
                        vehicle_id: "",
                        work_order_id: "",
                        _newCustomerName: "",
                      }));
                    }}
                    className="cursor-pointer px-4 py-2.5 text-sm text-slate-900 hover:bg-slate-50"
                  >
                    {customer.full_name}
                  </div>
                ))}
                {customerQuery.trim() !== "" ? (
                  <div
                    onClick={() => {
                      setValues((prev) => ({ ...prev, _newCustomerName: customerQuery.trim() }));
                      setShowDropdown(false);
                      setCreateCustomerError(null);
                      setNewCustomerPhoneError(null);
                      setNewCustomerForm({ phone: "", license_plate: "", make: "", model: "" });
                    }}
                    className="cursor-pointer border-t border-slate-100 px-4 py-2.5 text-sm font-medium text-brand-600 hover:bg-slate-50"
                  >
                    Vytvořit nového zákazníka &quot;{customerQuery.trim()}&quot;
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {values._newCustomerName && !isBlockedType ? (
        <article className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <h3 className="text-sm font-semibold text-slate-900">Nový zákazník</h3>
          <div className="mt-2 space-y-3">
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <p className="text-xs text-ink-secondary">Celé jméno</p>
              <p className="font-medium text-slate-900">{values._newCustomerName}</p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Telefon*</label>
              <input
                value={newCustomerForm.phone}
                onChange={(event) => {
                  const nextPhone = event.target.value;
                  setNewCustomerForm((prev) => ({ ...prev, phone: nextPhone }));
                  if (newCustomerPhoneError) setNewCustomerPhoneError(getPhoneError(nextPhone));
                }}
                onBlur={() => setNewCustomerPhoneError(getPhoneError(newCustomerForm.phone))}
                aria-invalid={Boolean(newCustomerPhoneError)}
                aria-describedby={newCustomerPhoneError ? "appointment-new-customer-phone-error" : undefined}
                className={cn(
                  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm",
                  newCustomerPhoneError && "border-red-500 focus:border-red-500"
                )}
              />
              {newCustomerPhoneError ? (
                <p id="appointment-new-customer-phone-error" className="mt-1 text-sm text-red-600">
                  {newCustomerPhoneError}
                </p>
              ) : null}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">SPZ*</label>
              <input
                value={newCustomerForm.license_plate}
                onChange={(event) =>
                  setNewCustomerForm((prev) => ({
                    ...prev,
                    license_plate: formatLicensePlate(event.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Značka*</label>
                <input
                  value={newCustomerForm.make}
                  onChange={(event) =>
                    setNewCustomerForm((prev) => ({ ...prev, make: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Model*</label>
                <input
                  value={newCustomerForm.model}
                  onChange={(event) =>
                    setNewCustomerForm((prev) => ({ ...prev, model: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            {createCustomerError ? (
              <p className="text-sm text-red-600">{createCustomerError}</p>
            ) : null}
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setValues((prev) => ({ ...prev, _newCustomerName: "" }));
                  setCustomerQuery("");
                  setCreateCustomerError(null);
                  setNewCustomerPhoneError(null);
                  setNewCustomerForm({ phone: "", license_plate: "", make: "", model: "" });
                }}
                disabled={creatingCustomer}
              >
                Zrušit
              </Button>
              <Button
                type="button"
                className="bg-brand-600 text-white hover:bg-brand-700"
                onClick={handleCreateCustomerWithVehicle}
                disabled={creatingCustomer}
              >
                {creatingCustomer ? "Ukládám..." : "Uložit a pokračovat"}
              </Button>
            </div>
          </div>
        </article>
      ) : null}

      {values.customer_id && !isBlockedType ? (
        <>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Vozidlo zákazníka</label>
            <div className="flex flex-wrap gap-2">
              {allCustomerVehicles.map((vehicle) => (
                <button
                  key={vehicle.id}
                  type="button"
                  onClick={() => setValues((prev) => ({ ...prev, vehicle_id: vehicle.id }))}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-sm transition",
                    values.vehicle_id === vehicle.id
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                  )}
                >
                  <span className="font-medium">{vehicle.license_plate}</span>
                  {vehicle.make ? (
                    <span className="ml-1 opacity-75">
                      · {vehicle.make} {vehicle.model}
                    </span>
                  ) : null}
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setShowAddVehicle(true);
                  setAddVehicleError(null);
                }}
                className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-ink-secondary hover:border-slate-400"
              >
                + Jiné vozidlo
              </button>
            </div>

            {showAddVehicle ? (
              <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="grid gap-2 md:grid-cols-3">
                  <input
                    placeholder="SPZ"
                    value={newVehicleForm.license_plate}
                    onChange={(event) =>
                      setNewVehicleForm((prev) => ({
                        ...prev,
                        license_plate: formatLicensePlate(event.target.value),
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    placeholder="Značka"
                    value={newVehicleForm.make}
                    onChange={(event) =>
                      setNewVehicleForm((prev) => ({ ...prev, make: event.target.value }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    placeholder="Model"
                    value={newVehicleForm.model}
                    onChange={(event) =>
                      setNewVehicleForm((prev) => ({ ...prev, model: event.target.value }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {addVehicleError ? <p className="text-sm text-red-600">{addVehicleError}</p> : null}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowAddVehicle(false);
                      setAddVehicleError(null);
                    }}
                    disabled={addingVehicle}
                  >
                    Zrušit
                  </Button>
                  <Button
                    type="button"
                    className="bg-brand-600 text-white hover:bg-brand-700"
                    onClick={handleAddVehicle}
                    disabled={addingVehicle}
                  >
                    {addingVehicle ? "Přidávám..." : "Přidat"}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Propojit se zakázkou</label>
            <select
              value={values.work_order_id}
              onChange={(event) => setValues((prev) => ({ ...prev, work_order_id: event.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Bez propojení</option>
              {filteredWorkOrders.map((order) => (
                <option key={order.id} value={order.id}>
                  {order.order_number ?? "Zakázka"} · {order.title}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Typ práce</label>
        <input
          value={values.title}
          onChange={(event) => setValues((prev) => ({ ...prev, title: event.target.value }))}
          placeholder="Např. Výměna oleje, diagnostika závady..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Popis / poznámka</label>
        <textarea
          rows={3}
          value={values.notes}
          onChange={(event) => setValues((prev) => ({ ...prev, notes: event.target.value }))}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      {overlapWarnings.length > 0 ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4" />
            V tomto čase už existuje jiný termín (varování)
          </p>
          <ul className="mt-2 space-y-1 text-xs">
            {overlapWarnings.slice(0, 3).map((item) => (
              <li key={item.id}>
                {dateTimeFormatter.format(new Date(item.start_time))} - {dateTimeFormatter.format(new Date(item.end_time))}
                {" · "}
                {item.customer_name ?? "Bez zákazníka"} · {item.title}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
        {mode === "edit" ? (
          <Button variant="destructive" className="gap-2" onClick={onDelete} disabled={isSubmitting}>
            <Trash2 className="h-4 w-4" />
            Smazat termín
          </Button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={onCancel}>
            Zrušit
          </Button>
          <Button className="bg-brand-600 text-white hover:bg-brand-700" onClick={submit} disabled={isSubmitting}>
            {mode === "edit" ? "Uložit změny" : "Vytvořit termín"}
          </Button>
        </div>
      </div>
    </div>
  );
}
