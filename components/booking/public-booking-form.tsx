"use client";

import { FormEvent, useState } from "react";
import { CalendarDays, CheckCircle2, Clock } from "lucide-react";

const SERVICE_TYPES = [
  "Výměna oleje a filtrů",
  "Sezónní přezutí pneumatik",
  "Příprava a zajištění STK + emisí",
  "Diagnostika závady",
  "Servis brzd / podvozku",
  "Servis klimatizace",
  "Pravidelná servisní prohlídka",
  "Jiná oprava",
];

const TIME_SLOTS = ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"];

function getTomorrowIso(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function PublicBookingForm({
  slug,
  serviceName,
  serviceIco,
}: {
  slug: string;
  serviceName: string;
  serviceIco?: string | null;
}) {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [licensePlate, setLicensePlate] = useState("");
  const [vehicleInfo, setVehicleInfo] = useState("");
  const [serviceType, setServiceType] = useState(SERVICE_TYPES[0]);
  const [preferredDate, setPreferredDate] = useState(getTomorrowIso());
  const [preferredTime, setPreferredTime] = useState("09:00");
  const [note, setNote] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/public/booking/${encodeURIComponent(slug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: customerName,
          customer_phone: customerPhone,
          customer_email: customerEmail,
          license_plate: licensePlate,
          vehicle_info: vehicleInfo,
          service_type: serviceType,
          preferred_date: preferredDate,
          preferred_time: preferredTime,
          note,
          website: honeypot,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.success) {
        setError(payload?.error ?? "Rezervaci se nepodařilo odeslat.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Nepodařilo se odeslat rezervaci. Zkontrolujte prosím připojení.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Termín byl odeslán</h2>
        <p className="mt-2 text-sm text-slate-700">
          Děkujeme, <strong>{customerName}</strong>. Vaši rezervaci do servisu{" "}
          <strong>{serviceName}</strong> na <strong>{preferredDate}</strong> v{" "}
          <strong>{preferredTime}</strong> jsme zapsali. V případě potřeby upřesnění vás servis
          kontaktuje na čísle <strong>{customerPhone}</strong>.
        </p>
      </div>
    );
  }

  const inputClass =
    "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20";

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Honeypot */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={honeypot}
        onChange={(event) => setHoneypot(event.target.value)}
        className="hidden"
        aria-hidden="true"
      />

      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-800">
          1. Jaký úkon potřebujete? *
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          {SERVICE_TYPES.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setServiceType(option)}
              className={`rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition ${
                serviceType === option
                  ? "border-brand-600 bg-brand-50 text-brand-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="booking-date" className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <CalendarDays className="h-4 w-4 text-brand-600" />
            <span>2. Preferovaný den *</span>
          </label>
          <input
            id="booking-date"
            type="date"
            required
            min={new Date().toISOString().slice(0, 10)}
            value={preferredDate}
            onChange={(event) => setPreferredDate(event.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <Clock className="h-4 w-4 text-brand-600" />
            <span>Preferovaný čas *</span>
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {TIME_SLOTS.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => setPreferredTime(slot)}
                className={`h-9 rounded-lg border text-xs font-semibold transition ${
                  preferredTime === slot
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {slot}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="booking-plate" className="mb-1.5 block text-sm font-medium text-slate-700">
            SPZ vozidla *
          </label>
          <input
            id="booking-plate"
            required
            value={licensePlate}
            onChange={(event) => setLicensePlate(event.target.value.toUpperCase())}
            placeholder="např. 4A2 8910"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="booking-vehicle" className="mb-1.5 block text-sm font-medium text-slate-700">
            Značka a model vozidla
          </label>
          <input
            id="booking-vehicle"
            value={vehicleInfo}
            onChange={(event) => setVehicleInfo(event.target.value)}
            placeholder="např. Škoda Octavia III 2.0 TDI"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="booking-name" className="mb-1.5 block text-sm font-medium text-slate-700">
            Jméno a příjmení *
          </label>
          <input
            id="booking-name"
            required
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            placeholder="Jan Novák"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="booking-phone" className="mb-1.5 block text-sm font-medium text-slate-700">
            Telefon *
          </label>
          <input
            id="booking-phone"
            type="tel"
            required
            value={customerPhone}
            onChange={(event) => setCustomerPhone(event.target.value)}
            placeholder="+420 777 123 456"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="booking-email" className="mb-1.5 block text-sm font-medium text-slate-700">
            E-mail
          </label>
          <input
            id="booking-email"
            type="email"
            value={customerEmail}
            onChange={(event) => setCustomerEmail(event.target.value)}
            placeholder="jan@email.cz"
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="booking-note" className="mb-1.5 block text-sm font-medium text-slate-700">
          Poznámka k závadě nebo požadavku
        </label>
        <textarea
          id="booking-note"
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Popište krátce problém, požadovaný rozměr pneumatik nebo jinou poznámku..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
        />
      </div>

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
        Odesláním rezervace berete na vědomí, že{" "}
        <strong>
          {serviceName}
          {serviceIco ? ` (IČO: ${serviceIco})` : ""}
        </strong>{" "}
        jako správce zpracovává vaše kontaktní údaje a údaje o vozidle za účelem vyřízení objednávky a
        kontaktování ohledně termínu opravy (čl. 6 odst. 1 písm. b) GDPR). K marketingovým připomínkám nebudete
        automaticky přihlášeni.
      </p>

      <button
        type="submit"
        disabled={submitting}
        className="h-11 w-full rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
      >
        {submitting ? "Odesílám rezervaci..." : "Odeslat rezervaci termínu"}
      </button>
    </form>
  );
}
