"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  Clock,
  Copy,
  ExternalLink,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  inviteWorkshopMember,
  removeWorkshopMember,
  saveWorkshopOperationsSettings,
  updateWorkshopMemberRole,
  type WorkshopMemberItem,
} from "@/app/actions/team";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";
import type { WorkshopRole } from "@/lib/workshop-access";

type TeamAndBookingSectionProps = {
  initialMembers: WorkshopMemberItem[];
  defaultHourlyRate: number;
  bookingEnabled: boolean;
  bookingSlug: string;
  bookingIntro: string;
  canManageTeam: boolean;
};

const ROLE_OPTIONS: Array<{ value: WorkshopRole; label: string; desc: string }> = [
  {
    value: "advisor",
    label: "Příjmový technik",
    desc: "Zakázky, kalendář, zákazníci, sklad i faktury (bez analytiky a předplatného).",
  },
  {
    value: "mechanic",
    label: "Mechanik",
    desc: "Dílna, zakázky, DVI, fotky a stopky (bez faktur, statistik a předplatného).",
  },
];

export function TeamAndBookingSection({
  initialMembers,
  defaultHourlyRate: initialRate,
  bookingEnabled: initialBookingEnabled,
  bookingSlug: initialSlug,
  bookingIntro: initialIntro,
  canManageTeam,
}: TeamAndBookingSectionProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [members, setMembers] = useState<WorkshopMemberItem[]>(initialMembers);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<WorkshopRole>("mechanic");
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);

  const [hourlyRate, setHourlyRate] = useState(String(initialRate || 950));
  const [bookingEnabled, setBookingEnabled] = useState(initialBookingEnabled);
  const [bookingSlug, setBookingSlug] = useState(initialSlug);
  const [bookingIntro, setBookingIntro] = useState(initialIntro);

  const normalizedSlugPreview = bookingSlug
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const handleInvite = () => {
    if (!inviteEmail.trim()) {
      toastError("Zadejte e-mail člena týmu.");
      return;
    }
    startTransition(async () => {
      const result = await inviteWorkshopMember({
        email: inviteEmail,
        fullName: inviteName,
        role: inviteRole,
      });
      if (!result.success || !result.data) {
        toastError(result.error ?? "Pozvánku se nepodařilo vytvořit.");
        return;
      }
      setMembers((prev) => [result.data!, ...prev]);
      setInviteEmail("");
      setInviteName("");
      if (result.inviteUrl) {
        setLastInviteUrl(result.inviteUrl);
      }
      toastSuccess(
        result.emailSent
          ? "Pozvánka byla odeslána e-mailem."
          : "Pozvánka byla vytvořena. Zkopírujte odkaz níže a pošlete jej kolegovi."
      );
      router.refresh();
    });
  };

  const handleRoleChange = (memberId: string, role: WorkshopRole) => {
    startTransition(async () => {
      const result = await updateWorkshopMemberRole(memberId, role);
      if (!result.success) {
        toastError(result.error ?? "Roli se nepodařilo změnit.");
        return;
      }
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role } : m)));
      toastSuccess("Role člena týmu byla aktualizována.");
    });
  };

  const handleRemove = (memberId: string) => {
    startTransition(async () => {
      const result = await removeWorkshopMember(memberId);
      if (!result.success) {
        toastError(result.error ?? "Člena týmu se nepodařilo odebrat.");
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      toastSuccess("Člen týmu byl odebrán.");
    });
  };

  const handleSaveOperations = () => {
    startTransition(async () => {
      const result = await saveWorkshopOperationsSettings({
        defaultHourlyRate: Number(hourlyRate),
        bookingEnabled,
        bookingSlug,
        bookingIntro,
      });
      if (!result.success) {
        toastError(result.error ?? "Nastavení se nepodařilo uložit.");
        return;
      }
      setBookingSlug(normalizedSlugPreview);
      toastSuccess("Provozní nastavení a online rezervace byly uloženy.");
      router.refresh();
    });
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toastSuccess(`${label} zkopírován do schránky.`);
    } catch {
      toastError("Kopírování do schránky se nezdařilo.");
    }
  };

  const publicBookingUrl =
    typeof window !== "undefined" && normalizedSlugPreview
      ? `${window.location.origin}/objednat/${normalizedSlugPreview}`
      : normalizedSlugPreview
        ? `/objednat/${normalizedSlugPreview}`
        : "";

  return (
    <>
      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-brand-600" />
              <h2 className="text-lg font-semibold text-slate-900">
                Online rezervace a hodinová sazba dílny
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Veřejný rezervační odkaz pro váš web nebo Google profil a výchozí sazba pro stopky mechanika.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="default-hourly-rate" className="mb-1 flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <Clock className="h-4 w-4 text-slate-400" />
              <span>Výchozí hodinová sazba práce (Kč/h)</span>
            </label>
            <input
              id="default-hourly-rate"
              type="number"
              min="0"
              step="50"
              value={hourlyRate}
              onChange={(event) => setHourlyRate(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-600"
            />
            <p className="mt-1 text-xs text-slate-500">
              Používá se při převodu naměřeného času ze stopek do položky práce na zakázce.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Veřejná online rezervace
            </label>
            <label className="flex h-9 items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm">
              <input
                type="checkbox"
                checked={bookingEnabled}
                onChange={(event) => setBookingEnabled(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600"
              />
              <span className="font-medium text-slate-800">
                Povolit zákazníkům online objednání termínu
              </span>
            </label>
          </div>

          <div>
            <label htmlFor="booking-slug" className="mb-1 block text-sm font-medium text-slate-700">
              Adresa rezervační stránky (slug)
            </label>
            <div className="flex items-center">
              <span className="inline-flex h-9 items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-2.5 text-xs text-slate-500">
                /objednat/
              </span>
              <input
                id="booking-slug"
                value={bookingSlug}
                onChange={(event) => setBookingSlug(event.target.value)}
                placeholder="autoservis-novak"
                className="h-9 w-full rounded-r-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="booking-intro" className="mb-1 block text-sm font-medium text-slate-700">
              Krátká zpráva na rezervační stránce (volitelné)
            </label>
            <input
              id="booking-intro"
              value={bookingIntro}
              onChange={(event) => setBookingIntro(event.target.value)}
              placeholder="např. Objednejte se online — potvrzení zašleme do 2 hodin."
              className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-600"
            />
          </div>
        </div>

        {bookingEnabled && normalizedSlugPreview ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50/50 px-3.5 py-2.5 text-xs">
            <span className="truncate font-medium text-brand-800">
              Veřejný odkaz: <code className="font-mono">{publicBookingUrl}</code>
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => copyText(publicBookingUrl, "Rezervační odkaz")}
                className="h-7 gap-1 px-2.5 text-xs"
              >
                <Copy className="h-3.5 w-3.5" />
                Kopírovat
              </Button>
              <Button asChild size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs">
                <a href={`/objednat/${normalizedSlugPreview}`} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Náhled
                </a>
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-4 flex justify-end">
          <Button
            type="button"
            disabled={isPending}
            onClick={handleSaveOperations}
            className="bg-brand-600 text-white hover:bg-brand-700"
          >
            {isPending ? "Ukládám..." : "Uložit provozní nastavení"}
          </Button>
        </div>
      </article>

      {canManageTeam ? (
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-brand-600" />
                <h2 className="text-lg font-semibold text-slate-900">Tým a přístupová práva (RBAC)</h2>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Přizvěte příjmového technika nebo mechaniky s omezeným přístupem podle role.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
              Členů týmu: {members.length}
            </span>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {ROLE_OPTIONS.map((opt) => (
              <div key={opt.value} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-900">{opt.label}</p>
                <p className="mt-0.5 text-slate-600">{opt.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 md:grid-cols-4">
            <input
              type="email"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              placeholder="E-mail kolegy *"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            />
            <input
              type="text"
              value={inviteName}
              onChange={(event) => setInviteName(event.target.value)}
              placeholder="Jméno (volitelné)"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            />
            <select
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value as WorkshopRole)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="mechanic">Mechanik</option>
              <option value="advisor">Příjmový technik</option>
            </select>
            <Button
              type="button"
              disabled={isPending}
              onClick={handleInvite}
              className="h-9 gap-1.5 bg-brand-600 text-white hover:bg-brand-700"
            >
              <UserPlus className="h-4 w-4" />
              <span>Pozvat do týmu</span>
            </Button>
          </div>

          {lastInviteUrl ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
              <span className="truncate text-emerald-900">
                Odkaz pozvánky: <code className="font-mono">{lastInviteUrl}</code>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => copyText(lastInviteUrl, "Odkaz pozvánky")}
                className="h-7 gap-1 px-2.5 text-xs"
              >
                <Copy className="h-3.5 w-3.5" />
                Kopírovat odkaz
              </Button>
            </div>
          ) : null}

          {members.length > 0 ? (
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Člen</th>
                    <th className="px-3 py-2">Stav</th>
                    <th className="px-3 py-2">Role</th>
                    <th className="px-3 py-2 text-right">Akce</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <p className="font-medium text-slate-900">{member.full_name || member.email}</p>
                        {member.full_name ? (
                          <p className="text-xs text-slate-500">{member.email}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            member.status === "active"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {member.status === "active" ? "Aktivní" : "Pozváno"}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={member.role}
                          disabled={isPending}
                          onChange={(event) =>
                            handleRoleChange(member.id, event.target.value as WorkshopRole)
                          }
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-xs"
                        >
                          <option value="mechanic">Mechanik</option>
                          <option value="advisor">Příjmový technik</option>
                        </select>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {member.status === "invited" && member.invite_token ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                copyText(
                                  `${window.location.origin}/pozvanka/${member.invite_token}`,
                                  "Odkaz pozvánky"
                                )
                              }
                              className="h-7 gap-1 px-2 text-xs"
                            >
                              <Copy className="h-3 w-3" />
                              Odkaz
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={isPending}
                            onClick={() => handleRemove(member.id)}
                            className="h-7 px-2"
                            aria-label="Odebrat člena"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </article>
      ) : null}
    </>
  );
}
