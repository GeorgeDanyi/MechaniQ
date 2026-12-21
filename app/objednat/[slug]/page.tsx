import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Phone, Wrench } from "lucide-react";
import { PublicBookingForm } from "@/components/booking/public-booking-form";
import { sanitizeRasterLogoDataUrl } from "@/lib/media-validation";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

const WEEKDAY_NAMES: Record<number, string> = {
  1: "Po",
  2: "Út",
  3: "St",
  4: "Čt",
  5: "Pá",
  6: "So",
  7: "Ne",
};

export default async function PublicBookingPage({ params }: { params: { slug: string } }) {
  const slug = (params.slug ?? "").trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) notFound();

  const admin = createSupabaseAdminClient();
  const { data: profileData } = await admin
    .from("profiles")
    .select(
      "id, business_name, full_name, phone, service_address, service_logo_data_url, booking_enabled, booking_intro, booking_slug"
    )
    .eq("booking_slug", slug)
    .maybeSingle();

  const profile = profileData as {
    id: string;
    business_name?: string | null;
    full_name?: string | null;
    phone?: string | null;
    service_address?: string | null;
    service_logo_data_url?: string | null;
    booking_enabled?: boolean | null;
    booking_intro?: string | null;
    booking_slug?: string | null;
  } | null;

  if (!profile || !profile.booking_enabled) {
    notFound();
  }

  const [{ data: hoursData }, { data: billingData }] = await Promise.all([
    admin
      .from("working_hours")
      .select("weekday, is_closed, opens_at, closes_at")
      .eq("user_id", profile.id)
      .order("weekday", { ascending: true }),
    admin
      .from("business_settings")
      .select("company_name, address, ico, dic, registry_note")
      .eq("user_id", profile.id)
      .maybeSingle(),
  ]);

  const billing = billingData as {
    company_name?: string | null;
    address?: string | null;
    ico?: string | null;
    dic?: string | null;
    registry_note?: string | null;
  } | null;

  const workingHours = (hoursData ?? []) as Array<{
    weekday: number;
    is_closed: boolean;
    opens_at: string | null;
    closes_at: string | null;
  }>;

  const serviceName = billing?.company_name || profile.business_name || profile.full_name || "Autoservis";
  const serviceAddress = billing?.address || profile.service_address || null;
  const safeLogoUrl = sanitizeRasterLogoDataUrl(profile.service_logo_data_url);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {safeLogoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={safeLogoUrl}
                  alt={serviceName}
                  className="h-12 w-12 rounded-xl border border-slate-200 object-contain p-1"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-600 text-white">
                  <Wrench className="h-6 w-6" />
                </div>
              )}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
                  Online objednání do servisu
                </p>
                <h1 className="text-2xl font-bold text-slate-900">{serviceName}</h1>
              </div>
            </div>

            <div className="space-y-1 text-right text-xs text-slate-600">
              {serviceAddress ? (
                <p className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  <span>{serviceAddress}</span>
                </p>
              ) : null}
              {profile.phone ? (
                <p className="flex items-center justify-end gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  <a href={`tel:${profile.phone}`} className="font-medium text-brand-600 hover:underline">
                    {profile.phone}
                  </a>
                </p>
              ) : null}
            </div>
          </div>

          {profile.booking_intro ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-3.5 text-sm text-slate-700">
              {profile.booking_intro}
            </p>
          ) : null}

          {workingHours.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              {workingHours.map((h) => (
                <span
                  key={h.weekday}
                  className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700"
                >
                  {WEEKDAY_NAMES[h.weekday] ?? h.weekday}:{" "}
                  {h.is_closed ? "Zavřeno" : `${h.opens_at ?? ""}-${h.closes_at ?? ""}`}
                </span>
              ))}
            </div>
          ) : null}
        </header>

        <main className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <PublicBookingForm
            slug={profile.booking_slug || slug}
            serviceName={serviceName}
            serviceIco={billing?.ico ?? null}
          />
        </main>

        <footer className="space-y-1 text-center text-xs text-slate-500">
          {billing?.ico || billing?.registry_note ? (
            <p>
              {[
                serviceName,
                billing?.ico ? `IČO: ${billing.ico}` : null,
                billing?.dic ? `DIČ: ${billing.dic}` : null,
                billing?.registry_note || null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
          <p>
            Online rezervace pohání{" "}
            <Link href="/" className="font-semibold text-brand-600 hover:underline">
              MechaniQ
            </Link>
          </p>
        </footer>
      </div>
    </div>
  );
}
