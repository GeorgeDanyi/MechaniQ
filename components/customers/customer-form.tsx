"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { createCustomer, fetchAresData, updateCustomer } from "@/app/actions/customers";
import { Button } from "@/components/ui/button";
import { FormModal } from "@/components/ui/form-modal";
import { toastError, toastLoading, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { isValidEmail, normalizePhone } from "@/lib/validation";

export type CustomerFormValues = {
  id: string;
  customer_type: "fyzicka" | "firma";
  ico: string;
  dic: string;
  company_name: string;
  first_name: string;
  last_name: string;
  phone_prefix: string;
  phone_number: string;
  email: string;
  address: string;
  street: string;
  city: string;
  zip: string;
  notes: string;
  marketing_opt_out?: boolean;
};

type CustomerFormProps = {
  isOpen: boolean;
  onClose: () => void;
  onAddVehicle: (customerId: string) => void;
  customer?: (Partial<CustomerFormValues> & { phone?: string | null }) | null;
};

const OTHER_PHONE_PREFIX = "other";

function getPhonePrefix(phone: string) {
  if (!phone || phone.startsWith("+420")) return "+420";
  if (phone.startsWith("+421")) return "+421";
  return OTHER_PHONE_PREFIX;
}

const PHONE_ERROR = "Telefon není ve správném formátu.";
const EMAIL_ERROR = "E-mail není ve správném formátu.";

function buildFullPhone(prefix: string, number: string) {
  return prefix === OTHER_PHONE_PREFIX ? number.trim() : `${prefix} ${number}`.trim();
}

function getPhoneError(prefix: string, number: string) {
  if (!number.trim()) return null;
  return normalizePhone(buildFullPhone(prefix, number)) ? null : PHONE_ERROR;
}

function getEmailError(email: string) {
  return isValidEmail(email) ? null : EMAIL_ERROR;
}

function splitAddress(address: string | undefined | null) {
  const parts = (address ?? "").split(",").map((part) => part.trim());
  return {
    street: parts[0] ?? "",
    city: parts[1] ?? "",
    zip: parts[2] ?? "",
  };
}

export function CustomerForm({ isOpen, onClose, onAddVehicle, customer }: CustomerFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aresLoading, setAresLoading] = useState(false);
  const [aresError, setAresError] = useState<string | null>(null);
  const [createdCustomer, setCreatedCustomer] = useState<{ id: string; name: string } | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const initialValues = useMemo(() => {
    const parsedAddress = splitAddress(customer?.address || undefined);
    const storedPhone = customer?.phone?.trim() ?? "";
    const phonePrefix = getPhonePrefix(storedPhone);
    return {
      id: customer?.id ?? "",
      customer_type: customer?.customer_type ?? "fyzicka",
      ico: customer?.ico ?? "",
      dic: customer?.dic ?? "",
      company_name:
        customer?.company_name ??
        (customer?.customer_type === "firma" ? customer?.first_name ?? "" : ""),
      first_name: customer?.first_name ?? "",
      last_name: customer?.last_name ?? "",
      phone_prefix: phonePrefix,
      phone_number:
        phonePrefix === OTHER_PHONE_PREFIX ? storedPhone : storedPhone.replace(/^\+\d{3}\s?/, "").trim(),
      email: customer?.email ?? "",
      street: customer?.street ?? parsedAddress.street,
      city: customer?.city ?? parsedAddress.city,
      zip: customer?.zip ?? parsedAddress.zip,
      notes: customer?.notes ?? "",
      address: customer?.address ?? "",
      marketing_opt_out: Boolean(customer?.marketing_opt_out),
    };
  }, [customer]);

  const [values, setValues] = useState(initialValues);

  useEffect(() => {
    if (!isOpen) return;
    setValues(initialValues);
    setError(null);
    setAresError(null);
    setCreatedCustomer(null);
    setPhoneError(null);
    setEmailError(null);
  }, [initialValues, isOpen]);

  const isEdit = Boolean(values.id);

  const handleAresFetch = async (ico: string) => {
    setAresLoading(true);
    setAresError(null);
    const result = await fetchAresData(ico);
    setAresLoading(false);
    if (result.success && result.data) {
      setValues((p) => ({
        ...p,
        company_name: result.data!.name,
        dic: result.data!.dic ?? p.dic,
        street: result.data!.street,
        city: result.data!.city,
        zip: result.data!.zip,
      }));
    } else {
      setAresError(result.error ?? "Chyba ARES");
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const isFirma = values.customer_type === "firma";
    const firstName = isFirma ? values.company_name : values.first_name;
    const lastName = isFirma ? "" : values.last_name;

    if (!firstName.trim() || !values.phone_number.trim() || (!isFirma && !lastName.trim())) {
      setError("Vyplňte povinná pole označená hvězdičkou.");
      return;
    }
    if (isFirma && !/^\d{8}$/.test(values.ico.trim())) {
      setError("Vyplňte platné IČO (8 číslic).");
      return;
    }

    const nextPhoneError = getPhoneError(values.phone_prefix, values.phone_number);
    const nextEmailError = getEmailError(values.email);
    setPhoneError(nextPhoneError);
    setEmailError(nextEmailError);
    if (nextPhoneError || nextEmailError) return;

    const formData = new FormData();
    formData.set("first_name", firstName);
    formData.set("last_name", lastName);
    formData.set("full_name", isFirma ? values.company_name : `${firstName} ${lastName}`.trim());
    formData.set("customer_type", values.customer_type);
    if (isFirma) {
      formData.set("ico", values.ico);
      formData.set("dic", values.dic.trim());
    } else {
      formData.set("ico", "");
      formData.set("dic", "");
    }
    formData.set("phone", buildFullPhone(values.phone_prefix, values.phone_number));
    formData.set("email", values.email);
    formData.set("street", values.street);
    formData.set("city", values.city);
    formData.set("zip", values.zip);
    formData.set("notes", values.notes);
    formData.set("marketing_opt_out", values.marketing_opt_out ? "true" : "false");

    startTransition(async () => {
      const loadingId = toastLoading(isEdit ? "Ukládám změny zákazníka..." : "Vytvářím zákazníka...");
      const result = isEdit ? await updateCustomer(values.id, formData) : await createCustomer(formData);
      toast.dismiss(loadingId);

      if (!result.success) {
        toastError(result.error ?? "Akci se nepodařilo dokončit.");
        setError(result.error ?? "Akci se nepodařilo dokončit.");
        return;
      }

      toastSuccess(isEdit ? "Zákazník byl upraven." : "Zákazník byl vytvořen.");
      if (isEdit) {
        onClose();
      } else {
        const name = isFirma
          ? values.company_name.trim()
          : `${values.first_name} ${values.last_name}`.trim();
        setCreatedCustomer({ id: result.data!.id, name });
      }
      router.refresh();
    });
  };

  return (
    <FormModal title={isEdit ? "Upravit zákazníka" : "Přidat zákazníka"} isOpen={isOpen} onClose={onClose}>
      {createdCustomer ? (
        <div className="flex flex-col items-center gap-6 py-8 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
            <Check className="h-7 w-7 text-green-600" />
          </div>
          <div>
            <p className="text-base font-semibold text-slate-800">Zákazník {createdCustomer.name} byl vytvořen</p>
            <p className="mt-1 text-sm text-ink-secondary">Co chcete udělat dál?</p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="min-h-[52px] flex-1 bg-brand-600 text-white hover:bg-brand-700"
              onClick={() => {
                setCreatedCustomer(null);
                onAddVehicle(createdCustomer.id);
                onClose();
              }}
            >
              Přidat vozidlo
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[52px] flex-1"
              onClick={() => {
                setCreatedCustomer(null);
                onClose();
              }}
            >
              Hotovo
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex rounded-lg border border-slate-200 p-1 sm:col-span-2">
            {(["fyzicka", "firma"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setValues((p) => ({ ...p, customer_type: type }))}
                className={cn(
                  "flex-1 rounded-md py-1.5 text-sm font-medium transition",
                  values.customer_type === type
                    ? "bg-brand-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                )}
              >
                {type === "fyzicka" ? "Fyzická osoba" : "Firma"}
              </button>
            ))}
          </div>

          {values.customer_type === "firma" ? (
            <>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  IČO<span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={values.ico}
                    onChange={(e) => {
                      const ico = e.target.value.replace(/\D/g, "").slice(0, 8);
                      setValues((p) => ({ ...p, ico }));
                      if (ico.length === 8) handleAresFetch(ico);
                    }}
                    placeholder="12345678"
                    className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
                  />
                  {aresLoading && <span className="text-xs text-ink-tertiary">Načítám z ARES...</span>}
                  {aresError && <span className="text-xs text-red-500">{aresError}</span>}
                </div>
              </div>
              <div>
                <label htmlFor="customer_dic" className="mb-1 block text-sm font-medium text-slate-700">
                  DIČ
                </label>
                <input
                  id="customer_dic"
                  value={values.dic}
                  onChange={(e) => setValues((p) => ({ ...p, dic: e.target.value.toUpperCase() }))}
                  placeholder="CZ12345678"
                  className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Název firmy<span className="text-red-500">*</span>
                </label>
                <input
                  value={values.company_name}
                  onChange={(e) => setValues((p) => ({ ...p, company_name: e.target.value }))}
                  className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="first_name" className="mb-1 block text-sm font-medium text-slate-700">
                  Jméno<span className="text-red-500">*</span>
                </label>
                <input
                  id="first_name"
                  value={values.first_name}
                  onChange={(e) => setValues((p) => ({ ...p, first_name: e.target.value }))}
                  className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
                />
              </div>
              <div>
                <label htmlFor="last_name" className="mb-1 block text-sm font-medium text-slate-700">
                  Příjmení<span className="text-red-500">*</span>
                </label>
                <input
                  id="last_name"
                  value={values.last_name}
                  onChange={(e) => setValues((p) => ({ ...p, last_name: e.target.value }))}
                  className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="phone" className="mb-1 block text-sm font-medium text-slate-700">
              Telefon<span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              <select
                value={values.phone_prefix}
                onChange={(e) => {
                  const nextPrefix = e.target.value;
                  const switchesMode =
                    (values.phone_prefix === OTHER_PHONE_PREFIX) !== (nextPrefix === OTHER_PHONE_PREFIX);
                  const nextNumber = switchesMode ? "" : values.phone_number;
                  setValues((p) => ({ ...p, phone_prefix: nextPrefix, phone_number: nextNumber }));
                  if (phoneError) setPhoneError(getPhoneError(nextPrefix, nextNumber));
                }}
                className="min-h-[48px] rounded-lg border border-slate-300 bg-white px-2 text-base text-slate-700 outline-none transition focus:border-brand-600"
              >
                <option value="+420">+420</option>
                <option value="+421">+421</option>
                <option value={OTHER_PHONE_PREFIX}>Jiné</option>
              </select>
              <input
                id="phone"
                value={values.phone_number}
                onChange={(e) => {
                  let nextNumber: string;
                  if (values.phone_prefix === OTHER_PHONE_PREFIX) {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 15);
                    const hasPlus = e.target.value.trim().startsWith("+");
                    nextNumber = hasPlus ? `+${digits}` : digits;
                  } else {
                    const raw = e.target.value.replace(/\D/g, "").slice(0, 9);
                    nextNumber = raw
                      .replace(/(\d{3})(\d{1,3})/, "$1 $2")
                      .replace(/(\d{3} \d{3})(\d{1,3})/, "$1 $2");
                  }
                  setValues((p) => ({ ...p, phone_number: nextNumber }));
                  if (phoneError) setPhoneError(getPhoneError(values.phone_prefix, nextNumber));
                }}
                onBlur={() => setPhoneError(getPhoneError(values.phone_prefix, values.phone_number))}
                aria-invalid={Boolean(phoneError)}
                aria-describedby={phoneError ? "phone-error" : undefined}
                placeholder={values.phone_prefix === OTHER_PHONE_PREFIX ? "+491701234567" : "777 123 456"}
                className={cn(
                  "min-h-[48px] flex-1 rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600",
                  phoneError && "border-red-500 focus:border-red-500"
                )}
              />
            </div>
            {phoneError ? (
              <p id="phone-error" className="mt-1 text-sm text-red-600">
                {phoneError}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={values.email}
              onChange={(event) => {
                const nextEmail = event.target.value;
                setValues((prev) => ({ ...prev, email: nextEmail }));
                if (emailError) setEmailError(getEmailError(nextEmail));
              }}
              onBlur={() => setEmailError(getEmailError(values.email))}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "email-error" : undefined}
              className={cn(
                "min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600",
                emailError && "border-red-500 focus:border-red-500"
              )}
            />
            {emailError ? (
              <p id="email-error" className="mt-1 text-sm text-red-600">
                {emailError}
              </p>
            ) : null}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="street" className="mb-1 block text-sm font-medium text-slate-700">
              Ulice a č.p.
            </label>
            <input
              id="street"
              value={values.street}
              onChange={(event) => setValues((prev) => ({ ...prev, street: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="city" className="mb-1 block text-sm font-medium text-slate-700">
              Město
            </label>
            <input
              id="city"
              value={values.city}
              onChange={(event) => setValues((prev) => ({ ...prev, city: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
          </div>

          <div>
            <label htmlFor="zip" className="mb-1 block text-sm font-medium text-slate-700">
              PSČ
            </label>
            <input
              id="zip"
              value={values.zip}
              onChange={(event) => setValues((prev) => ({ ...prev, zip: event.target.value }))}
              className="min-h-[48px] w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none transition focus:border-brand-600"
            />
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

          <div className="sm:col-span-2">
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(values.marketing_opt_out)}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, marketing_opt_out: event.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600"
              />
              <span>
                <span className="font-medium text-slate-900">Neposílat servisní připomínky a hodnocení (opt-out)</span>
                <span className="block text-xs text-ink-secondary">
                  Respektuje odhlášení zákazníka dle § 7 zák. 480/2004 Sb. Transakční zprávy k aktivním zakázkám zůstávají.
                </span>
              </span>
            </label>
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
              {isPending ? "Ukládám..." : isEdit ? "Uložit změny" : "Vytvořit zákazníka"}
            </Button>
          </div>
        </form>
      )}
    </FormModal>
  );
}
