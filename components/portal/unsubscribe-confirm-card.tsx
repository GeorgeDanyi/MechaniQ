"use client";

import { useState } from "react";
import { BellOff, BellRing, CheckCircle2, Loader2 } from "lucide-react";

type UnsubscribeConfirmCardProps = {
  token: string;
  initialOptOut: boolean;
  serviceName: string;
};

export function UnsubscribeConfirmCard({
  token,
  initialOptOut,
  serviceName,
}: UnsubscribeConfirmCardProps) {
  const [optedOut, setOptedOut] = useState(initialOptOut);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async (action: "unsubscribe" | "resubscribe") => {
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/public/unsubscribe/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        marketing_opt_out?: boolean;
        error?: string;
      };
      if (!res.ok || !json.success) {
        setError(json.error ?? "Požadavek se nepodařilo zpracovat.");
        return;
      }
      const next = Boolean(json.marketing_opt_out);
      setOptedOut(next);
      setStatusMessage(
        next
          ? "Automatické servisní připomínky byly úspěšně odhlášeny."
          : "Automatické servisní připomínky byly znovu zapnuty."
      );
    } catch {
      setError("Nepodařilo se spojit se serverem. Zkuste to prosím znovu.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      {optedOut ? (
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
      ) : (
        <BellOff className="mx-auto h-10 w-10 text-brand-600" />
      )}

      <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{serviceName}</p>
      <h1 className="mt-1.5 text-lg font-semibold text-slate-900">
        {optedOut ? "Servisní připomínky jsou odhlášeny" : "Odhlášení servisních připomínek"}
      </h1>

      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        {optedOut
          ? "Automatické připomínky STK, výměny oleje, přezutí a žádosti o hodnocení vám nebudeme posílat. Transakční zprávy k probíhajícím zakázkám a fakturám zůstávají zachovány."
          : "Kliknutím na tlačítko níže zrušíte zasílání automatických servisních připomínek (STK, olej, sezónní přezutí) a žádostí o hodnocení."}
      </p>

      {statusMessage ? (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {statusMessage}
        </p>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      ) : null}

      <div className="mt-6">
        {optedOut ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleToggle("resubscribe")}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
            Znovu přihlásit servisní připomínky
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleToggle("unsubscribe")}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellOff className="h-4 w-4" />}
            Potvrdit odhlášení připomínek
          </button>
        )}
      </div>
    </div>
  );
}
