"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCircle2, Users } from "lucide-react";
import { acceptWorkshopInvite } from "@/app/actions/team";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";

type AcceptInviteCardProps = {
  token: string;
  workshopName: string;
  roleLabel: string;
  displayEmail: string;
  isEmailMatch: boolean;
  isLoggedIn: boolean;
  loggedInEmail: string | null;
};

export function AcceptInviteCard({
  token,
  workshopName,
  roleLabel,
  displayEmail,
  isEmailMatch,
  isLoggedIn,
  loggedInEmail,
}: AcceptInviteCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [accepted, setAccepted] = useState(false);

  const nextUrl = encodeURIComponent(`/pozvanka/${token}`);

  const handleAccept = () => {
    startTransition(async () => {
      const result = await acceptWorkshopInvite(token);
      if (!result.success) {
        toastError(result.error ?? "Pozvánku se nepodařilo přijmout.");
        return;
      }
      setAccepted(true);
      toastSuccess(`Byl jste přidán do dílny ${workshopName}.`);
      setTimeout(() => {
        router.push("/dashboard");
        router.refresh();
      }, 900);
    });
  };

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
        {accepted ? <CheckCircle2 className="h-6 w-6 text-emerald-600" /> : <Users className="h-6 w-6" />}
      </div>
      <h1 className="text-center text-xl font-bold text-slate-900">
        {accepted ? "Pozvánka přijata" : `Pozvánka do dílny ${workshopName}`}
      </h1>
      <p className="mt-2 text-center text-sm text-slate-600">
        Role: <span className="font-semibold text-slate-900">{roleLabel}</span> · E-mail:{" "}
        <span className="font-medium text-slate-800">{displayEmail}</span>
      </p>

      {accepted ? (
        <p className="mt-6 text-center text-sm text-emerald-700">Přesměrovávám do aplikace...</p>
      ) : isLoggedIn ? (
        <div className="mt-6 space-y-3">
          {!isEmailMatch ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Jste přihlášen jako <strong>{loggedInEmail ?? "jiný účet"}</strong>, ale pozvánka je
              určena pro <strong>{displayEmail}</strong>. Odhlaste se a přihlaste se správným účtem.
            </p>
          ) : null}
          <Button
            type="button"
            disabled={isPending || !isEmailMatch}
            onClick={handleAccept}
            className="h-10 w-full bg-brand-600 text-white hover:bg-brand-700"
          >
            {isPending ? "Přijímám pozvánku..." : "Přijmout pozvánku a vstoupit"}
          </Button>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          <p className="text-center text-xs text-slate-500">
            Pro přijetí pozvánky se přihlaste nebo si vytvořte účet na e-mail{" "}
            <strong>{displayEmail}</strong>. Po přihlášení se automaticky vrátíte sem.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline">
              <Link href={`/login?next=${nextUrl}`}>Přihlásit se</Link>
            </Button>
            <Button asChild className="bg-brand-600 text-white hover:bg-brand-700">
              <Link href={`/register?next=${nextUrl}`}>Vytvořit účet</Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
