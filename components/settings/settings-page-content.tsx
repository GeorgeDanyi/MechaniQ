"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, useEffect, useMemo, useState, useTransition } from "react";
import {
  addMechanic,
  deleteMechanic,
  deletePriceListItem,
  saveProfileAndServiceSettings,
  saveWorkingHours,
  setMechanicAsMe,
  upsertPriceListItem,
} from "@/app/actions/settings";
import type { WorkshopMemberItem } from "@/app/actions/team";
import { Button } from "@/components/ui/button";
import {
  BillingAndGdprSection,
  type SmsCreditTransactionItem,
} from "@/components/settings/billing-and-gdpr-section";
import { TeamAndBookingSection } from "@/components/settings/team-and-booking-section";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { toastError, toastSuccess } from "@/lib/toast";

type MechanicItem = { id: string; name: string; is_me: boolean };
type WorkingHourItem = {
  weekday: number;
  is_closed: boolean;
  opens_at: string | null;
  closes_at: string | null;
};
type PriceListItem = {
  id: string;
  item_type: "labor" | "part";
  name: string;
  default_price: number;
};

type SettingsPageContentProps = {
  ownerName: string;
  ownerEmail: string;
  serviceName: string;
  serviceAddress: string;
  servicePhone: string;
  serviceWebsite: string;
  serviceLogoDataUrl: string;
  plan: string;
  planRenewalDate: string | null;
  subscriptionStatus: string;
  billingInterval: string;
  trialEndsAt: string | null;
  hasStripeCustomer: boolean;
  stripeConfigured: boolean;
  smsCredits: number;
  smsTransactions: SmsCreditTransactionItem[];
  defaultHourlyRate: number;
  bookingEnabled: boolean;
  bookingSlug: string;
  bookingIntro: string;
  teamMembers: WorkshopMemberItem[];
  canManageTeam: boolean;
  canManageBilling: boolean;
  mechanics: MechanicItem[];
  workingHours: WorkingHourItem[];
  priceListItems: PriceListItem[];
};

const weekdayLabels = [
  { weekday: 1, label: "Pondělí" },
  { weekday: 2, label: "Úterý" },
  { weekday: 3, label: "Středa" },
  { weekday: 4, label: "Čtvrtek" },
  { weekday: 5, label: "Pátek" },
  { weekday: 6, label: "Sobota" },
  { weekday: 7, label: "Neděle" },
];

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

export function SettingsPageContent({
  ownerName,
  ownerEmail,
  serviceName,
  serviceAddress,
  servicePhone,
  serviceWebsite,
  serviceLogoDataUrl,
  plan,
  planRenewalDate,
  subscriptionStatus,
  billingInterval,
  trialEndsAt,
  hasStripeCustomer,
  stripeConfigured,
  smsCredits,
  smsTransactions,
  defaultHourlyRate,
  bookingEnabled,
  bookingSlug,
  bookingIntro,
  teamMembers,
  canManageTeam,
  canManageBilling,
  mechanics: initialMechanics,
  workingHours: initialWorkingHours,
  priceListItems: initialPriceListItems,
}: SettingsPageContentProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [logoDataUrl, setLogoDataUrl] = useState(serviceLogoDataUrl);
  const [mechanics, setMechanics] = useState(initialMechanics);
  const [newMechanicName, setNewMechanicName] = useState("");
  const [workingHours, setWorkingHours] = useState(initialWorkingHours);
  const [priceListItems, setPriceListItems] = useState(initialPriceListItems);
  const [newPriceItem, setNewPriceItem] = useState({ item_type: "labor" as "labor" | "part", name: "", default_price: "" });

  useEffect(() => {
    setMechanics(initialMechanics);
  }, [initialMechanics]);

  useEffect(() => {
    setPriceListItems(initialPriceListItems);
  }, [initialPriceListItems]);

  const logoPreview = useMemo(() => (logoDataUrl ? logoDataUrl : null), [logoDataUrl]);

  const onLogoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toastError("Nahrajte obrázek loga.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) return;
      setLogoDataUrl(result);
      toastSuccess("Logo připraveno k uložení.");
    };
    reader.readAsDataURL(file);
  };

  const saveProfileSection = (formData: FormData) => {
    formData.set("service_logo_data_url", logoDataUrl || "");
    startTransition(async () => {
      const result = await saveProfileAndServiceSettings(formData);
      if (!result.success) {
        toastError(result.error ?? "Profil a servis se nepodařilo uložit.");
        return;
      }
      toastSuccess("Profil a servis byl uložen.");
      router.refresh();
    });
  };

  const addMechanicItem = () => {
    if (!newMechanicName.trim()) {
      toastError("Zadejte jméno mechanika.");
      return;
    }
    startTransition(async () => {
      const result = await addMechanic(newMechanicName);
      if (!result.success) {
        toastError(result.error ?? "Mechanika se nepodařilo přidat.");
        return;
      }
      const syntheticId = `tmp-${Date.now()}`;
      setMechanics((prev) => [...prev, { id: syntheticId, name: newMechanicName.trim(), is_me: false }]);
      setNewMechanicName("");
      toastSuccess("Mechanik byl přidán.");
      router.refresh();
    });
  };

  const removeMechanicItem = (id: string) => {
    startTransition(async () => {
      if (id.startsWith("tmp-")) {
        setMechanics((prev) => prev.filter((item) => item.id !== id));
        return;
      }
      const result = await deleteMechanic(id);
      if (!result.success) {
        toastError(result.error ?? "Mechanika se nepodařilo smazat.");
        return;
      }
      setMechanics((prev) => prev.filter((item) => item.id !== id));
      toastSuccess("Mechanik byl smazán.");
      router.refresh();
    });
  };

  const markMechanicAsMe = (id: string) => {
    startTransition(async () => {
      const result = await setMechanicAsMe(id);
      if (!result.success) {
        toastError(result.error ?? "Nepodařilo se nastavit mechanika.");
        return;
      }
      setMechanics((prev) => prev.map((item) => ({ ...item, is_me: item.id === id })));
      toastSuccess("Nastaveno jako \"To jsem já\".");
      router.refresh();
    });
  };

  const saveWorkingHoursSection = () => {
    startTransition(async () => {
      const result = await saveWorkingHours(workingHours);
      if (!result.success) {
        toastError(result.error ?? "Pracovní dobu se nepodařilo uložit.");
        return;
      }
      toastSuccess("Pracovní doba byla uložena.");
    });
  };

  const savePriceListItem = (item: PriceListItem) => {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", item.id);
      fd.set("item_type", item.item_type);
      fd.set("name", item.name);
      fd.set("default_price", String(item.default_price));
      const result = await upsertPriceListItem(fd);
      if (!result.success) {
        toastError(result.error ?? "Položku ceníku se nepodařilo uložit.");
        return;
      }
      if (result.item) {
        setPriceListItems((prev) =>
          prev
            .map((row) => (row.id === result.item!.id ? result.item! : row))
            .sort((a, b) => a.name.localeCompare(b.name, "cs"))
        );
      }
      toastSuccess("Položka ceníku byla uložena.");
      router.refresh();
    });
  };

  const addPriceListItem = () => {
    if (!newPriceItem.name.trim()) {
      toastError("Zadejte název položky.");
      return;
    }
    const price = Number(newPriceItem.default_price || "0");
    if (!Number.isFinite(price) || price < 0) {
      toastError("Cena musí být nezáporné číslo.");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("item_type", newPriceItem.item_type);
      fd.set("name", newPriceItem.name.trim());
      fd.set("default_price", String(price));
      const result = await upsertPriceListItem(fd);
      if (!result.success) {
        toastError(result.error ?? "Položku ceníku se nepodařilo přidat.");
        return;
      }
      if (result.item) {
        setPriceListItems((prev) =>
          [...prev, result.item!].sort((a, b) => a.name.localeCompare(b.name, "cs"))
        );
      }
      setNewPriceItem({ item_type: "labor", name: "", default_price: "" });
      toastSuccess("Položka ceníku byla přidána.");
      router.refresh();
    });
  };

  const removePriceListItem = (id: string) => {
    startTransition(async () => {
      const result = await deletePriceListItem(id);
      if (!result.success) {
        toastError(result.error ?? "Položku ceníku se nepodařilo smazat.");
        return;
      }
      setPriceListItems((prev) => prev.filter((item) => item.id !== id));
      toastSuccess("Položka ceníku byla smazána.");
      router.refresh();
    });
  };

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm text-ink-secondary">Kompletní nastavení servisu, týmu, ceníku a předplatného.</p>
      </div>

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Profil a servis</h2>
        <form action={saveProfileSection} className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Jméno majitele</label>
              <input name="full_name" defaultValue={ownerName} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input name="email" type="email" defaultValue={ownerEmail} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Název servisu</label>
              <input name="business_name" defaultValue={serviceName} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Telefon</label>
              <input name="phone" defaultValue={servicePhone} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Adresa</label>
              <input name="service_address" defaultValue={serviceAddress} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Webová stránka</label>
              <input name="service_website" defaultValue={serviceWebsite} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Logo servisu</label>
              <input type="file" accept="image/*" onChange={onLogoChange} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-ink-secondary">Náhled loga</p>
              {logoPreview ? (
                <Image src={logoPreview} alt="Logo servisu" width={240} height={70} className="mt-2 h-14 w-auto object-contain" unoptimized />
              ) : (
                <p className="mt-2 text-sm text-ink-secondary">Logo není nahrané.</p>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isPending} className="bg-brand-600 text-white hover:bg-brand-700">
              {isPending ? "Ukládám..." : "Uložit profil a servis"}
            </Button>
          </div>
        </form>
      </article>

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Mechanici</h2>
        <p className="mt-1 text-sm text-slate-600">Jednoduchý seznam mechaniků pro přiřazení v zakázkách.</p>
        <div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
          <input
            value={newMechanicName}
            onChange={(event) => setNewMechanicName(event.target.value)}
            placeholder="Jméno mechanika"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <Button onClick={addMechanicItem} disabled={isPending}>{isPending ? "Přidávám..." : "Přidat mechanika"}</Button>
        </div>
        <div className="mt-3 space-y-2">
          {mechanics.length === 0 ? (
            <p className="text-sm text-ink-secondary">Zatím nejsou přidáni žádní mechanici.</p>
          ) : (
            mechanics.map((mechanic) => (
              <div key={mechanic.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-slate-800">{mechanic.name}</span>
                  {mechanic.is_me && (
                    <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-700">To jsem já</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {!mechanic.is_me && (
                    <Button variant="outline" size="sm" onClick={() => markMechanicAsMe(mechanic.id)} disabled={isPending}>
                      To jsem já
                    </Button>
                  )}
                  <Button variant="destructive" size="sm" onClick={() => removeMechanicItem(mechanic.id)} disabled={isPending}>
                    {isPending ? "Mažu..." : "Smazat"}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </article>

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Pracovní doba</h2>
        <div className="mt-3 space-y-2">
          {weekdayLabels.map((day) => {
            const row = workingHours.find((item) => item.weekday === day.weekday);
            if (!row) return null;
            return (
              <div key={day.weekday} className="grid items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 md:grid-cols-[140px_120px_1fr_1fr]">
                <span className="text-sm font-medium text-slate-800">{day.label}</span>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={row.is_closed}
                    onChange={(event) =>
                      setWorkingHours((prev) =>
                        prev.map((item) =>
                          item.weekday === day.weekday
                            ? { ...item, is_closed: event.target.checked, opens_at: event.target.checked ? null : item.opens_at ?? "07:00", closes_at: event.target.checked ? null : item.closes_at ?? "18:00" }
                            : item
                        )
                      )
                    }
                  />
                  Zavřeno
                </label>
                <input
                  type="time"
                  disabled={row.is_closed}
                  value={row.opens_at ?? "07:00"}
                  onChange={(event) =>
                    setWorkingHours((prev) =>
                      prev.map((item) => (item.weekday === day.weekday ? { ...item, opens_at: event.target.value } : item))
                    )
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                />
                <input
                  type="time"
                  disabled={row.is_closed}
                  value={row.closes_at ?? "18:00"}
                  onChange={(event) =>
                    setWorkingHours((prev) =>
                      prev.map((item) => (item.weekday === day.weekday ? { ...item, closes_at: event.target.value } : item))
                    )
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex justify-end">
          <Button onClick={saveWorkingHoursSection} disabled={isPending} className="bg-brand-600 text-white hover:bg-brand-700">
            {isPending ? "Ukládám..." : "Uložit pracovní dobu"}
          </Button>
        </div>
      </article>

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Ceník</h2>
            <p className="mt-1 text-sm text-slate-600">
              Předdefinované položky pro rychlé přidání do zakázky a faktury.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            Uloženo položek: {priceListItems.length}
          </span>
        </div>

        {priceListItems.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-ink-secondary">
            V ceníku zatím nemáte uložené žádné položky. Přidejte první níže.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-3 py-2">Typ</th>
                  <th className="px-3 py-2">Název</th>
                  <th className="px-3 py-2">Uložená cena (Kč)</th>
                  <th className="px-3 py-2 text-right">Akce</th>
                </tr>
              </thead>
              <tbody>
                {priceListItems.map((item) => (
                  <tr key={item.id} className="border-t border-slate-100">
                    <td className="px-3 py-2">
                      <select
                        value={item.item_type}
                        onChange={(event) =>
                          setPriceListItems((prev) =>
                            prev.map((row) => (row.id === item.id ? { ...row, item_type: event.target.value as "labor" | "part" } : row))
                          )
                        }
                        className="rounded border border-slate-300 px-2 py-1"
                      >
                        <option value="labor">Práce</option>
                        <option value="part">Díl</option>
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        value={item.name}
                        onChange={(event) =>
                          setPriceListItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, name: event.target.value } : row)))
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          value={item.default_price}
                          onChange={(event) =>
                            setPriceListItems((prev) =>
                              prev.map((row) => (row.id === item.id ? { ...row, default_price: Number(event.target.value || "0") } : row))
                            )
                          }
                          className="w-32 rounded border border-slate-300 px-2 py-1 text-right"
                        />
                        <span className="text-xs font-medium text-ink-secondary">
                          ({currencyFormatter.format(item.default_price)})
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => savePriceListItem(item)} disabled={isPending}>
                          Uložit
                        </Button>
                        <Button size="sm" variant="destructive" onClick={() => removePriceListItem(item.id)} disabled={isPending}>
                          Smazat
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="mb-2 text-sm font-semibold text-slate-800">Přidat položku ceníku</p>
          <div className="grid gap-2 md:grid-cols-4">
            <select
              value={newPriceItem.item_type}
              onChange={(event) => setNewPriceItem((prev) => ({ ...prev, item_type: event.target.value as "labor" | "part" }))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="labor">Práce</option>
              <option value="part">Díl</option>
            </select>
            <input
              value={newPriceItem.name}
              onChange={(event) => setNewPriceItem((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="Název položky"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm md:col-span-2"
            />
            <input
              type="number"
              value={newPriceItem.default_price}
              onChange={(event) => setNewPriceItem((prev) => ({ ...prev, default_price: event.target.value }))}
              placeholder="Cena"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="mt-3 flex justify-end">
            <Button onClick={addPriceListItem} disabled={isPending}>{isPending ? "Přidávám..." : "Přidat do ceníku"}</Button>
          </div>
        </div>
      </article>

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Fakturace</h2>
        <p className="mt-1 text-sm text-slate-600">Detailní nastavení fakturace je na samostatné stránce.</p>
        <div className="mt-3">
          <Button asChild variant="outline">
            <Link href="/dashboard/nastaveni/fakturace">Otevřít nastavení fakturace</Link>
          </Button>
        </div>
      </article>

      {SMS_FEATURE_ENABLED ? (
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">SMS</h2>
          <p className="mt-1 text-sm text-slate-600">Šablony a automatizace SMS jsou na samostatné stránce.</p>
          <div className="mt-3">
            <Button asChild variant="outline">
              <Link href="/dashboard/nastaveni/sms">Otevřít SMS nastavení</Link>
            </Button>
          </div>
        </article>
      ) : null}

      <TeamAndBookingSection
        initialMembers={teamMembers}
        defaultHourlyRate={defaultHourlyRate}
        bookingEnabled={bookingEnabled}
        bookingSlug={bookingSlug}
        bookingIntro={bookingIntro}
        canManageTeam={canManageTeam}
      />

      {canManageBilling ? (
        <BillingAndGdprSection
          plan={plan}
          subscriptionStatus={subscriptionStatus}
          billingInterval={billingInterval}
          planRenewalDate={planRenewalDate}
          trialEndsAt={trialEndsAt}
          hasStripeCustomer={hasStripeCustomer}
          stripeConfigured={stripeConfigured}
          smsCredits={smsCredits}
          smsTransactions={smsTransactions}
        />
      ) : null}
    </section>
  );
}
