import Link from "next/link";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  Package,
  ShieldCheck,
  Smartphone,
  Wrench,
} from "lucide-react";
import { PricingSection } from "@/components/landing/pricing-section";
import type { Database } from "@/lib/database.types";
import { LEGAL_OPERATOR } from "@/lib/legal-config";
import { TRIAL_DAYS } from "@/lib/pricing";

const FEATURES = [
  {
    icon: ClipboardCheck,
    title: "Digitální příjem a DVI kontrola",
    description:
      "Zaznamenejte stav karoserie, kilometry, fotky závad a elektronický podpis zákazníka přímo na tabletu. Protokol vytisknete na jedno kliknutí.",
  },
  {
    icon: Smartphone,
    title: "Zákaznický portál a schválení opravy",
    description:
      "Pošlete zákazníkovi odkaz s fotkami závad a rozpočtem. Schválí opravu online z mobilu — bez zdlouhavého obvolávání.",
  },
  {
    icon: FileSpreadsheet,
    title: "Česká fakturace s QR platbou a ISDOC",
    description:
      "Doplnění firmy z ARES, profesionální PDF faktura s QR kódem (SPAYD), podpora plátců i neplátců DPH a export ISDOC 6.0.1 pro účetní.",
  },
  {
    icon: BellRing,
    title: "Autopilot STK, oleje a pneuhotelu",
    description:
      "Systém sám hlídá blížící se STK, výměnu oleje i sezónní přezutí a automaticky zve zákazníky zpět do vašeho servisu.",
  },
  {
    icon: CalendarDays,
    title: "Přehledný týdenní kalendář dílny",
    description:
      "Plánování příjmů, diagnostiky i výdeje vozidel podle mechaniků. Vždy víte, co stojí na zvedáku a co čeká na díly.",
  },
  {
    icon: Package,
    title: "Sklad dílů, marže a Pneuhotel",
    description:
      "Automatický odpis dílů ze skladu při přidání do zakázky, hlídání minima, sklad pneumatik po regálech a tisk štítků.",
  },
];

const HIGHLIGHTS = [
  "Navrženo speciálně pro české autoservisy a pneuservisy",
  "Napojení na ARES, registr vozidel RSV, QR platby a ISDOC",
  "Funguje na počítači, tabletu i mobilu bez instalace",
  "Data oddělená a zabezpečená v EU cloudu s exportem kdykoliv",
];

export default async function HomePage() {
  let isAuthenticated = false;
  try {
    const supabase = createServerComponentClient<Database>({ cookies });
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user);
  } catch {
    isAuthenticated = false;
  }

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="inline-flex items-center gap-2.5 font-bold text-slate-900">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Wrench className="h-4 w-4" />
            </span>
            <span className="text-lg tracking-tight">{LEGAL_OPERATOR.brandName}</span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#funkce" className="transition hover:text-brand-600">
              Funkce
            </a>
            <a href="#proc-mechaniq" className="transition hover:text-brand-600">
              Proč MechaniQ
            </a>
            <a href="#cenik" className="transition hover:text-brand-600">
              Ceník
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700"
              >
                <span>Přejít do aplikace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center rounded-lg px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  Přihlásit se
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700"
                >
                  <span>Vyzkoušet zdarma</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 via-white to-white py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-3xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-xs font-semibold text-brand-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Moderní operační systém pro české autoservisy</span>
              </div>
              <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl sm:leading-tight">
                Méně papírování na příjmu, více aut odbavených bez chaosu
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-slate-600">
                Zakázky, kalendář dílny, digitální příjem, sklad dílů, pneuhotel, faktury s QR kódem
                a automatické připomínky STK na jednom místě. Přehledně na počítači i tabletu.
              </p>

              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href={isAuthenticated ? "/dashboard" : "/register"}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 text-base font-semibold text-white shadow-sm transition hover:bg-brand-700 sm:w-auto"
                >
                  <span>
                    {isAuthenticated ? "Otevřít můj servis" : `Vyzkoušet ${TRIAL_DAYS} dní zdarma`}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#cenik"
                  className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-6 text-base font-semibold text-slate-800 transition hover:bg-slate-50 sm:w-auto"
                >
                  Zobrazit ceník
                </a>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Bez závazků a bez zadávání platební karty. Nastavení zabere 3 minuty.
              </p>
            </div>

            <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Příjem vozu</p>
                <p className="mt-2 text-2xl font-bold text-slate-900">do 60 s</p>
                <p className="mt-1 text-xs text-slate-600">
                  Načtení dat z ARES a registru vozidel RSV bez ručního přepisování.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fakturace</p>
                <p className="mt-2 text-2xl font-bold text-brand-700">PDF + QR + ISDOC</p>
                <p className="mt-1 text-xs text-slate-600">
                  Vystavení daňového dokladu z hotové zakázky jedním kliknutím.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Návratnost klientů</p>
                <p className="mt-2 text-2xl font-bold text-slate-900">Autopilot</p>
                <p className="mt-1 text-xs text-slate-600">
                  Automatické pozvánky na STK, výměnu oleje a sezónní přezutí.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Schvalování oprav</p>
                <p className="mt-2 text-2xl font-bold text-slate-900">Online portál</p>
                <p className="mt-1 text-xs text-slate-600">
                  Zákazník vidí fotky závad a schválí rozpočet přímo z telefonu.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="funkce" className="border-t border-slate-200 py-20">
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
                Vše pro každodenní provoz
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                Od prvního zavolání až po zaplacenou fakturu
              </h2>
              <p className="mt-3 text-base text-slate-600">
                MechaniQ nahradí papírový sešit, nepřehledné Excel tabulky i samostatný fakturační program.
              </p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article
                    key={feature.title}
                    className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-brand-200"
                  >
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-lg font-semibold text-slate-900">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{feature.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="proc-mechaniq" className="border-t border-slate-200 bg-slate-900 py-16 text-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-10 px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-300">
                Postaveno pro reálnou dílnu
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">
                Software, se kterým zvládne pracovat každý mechanik během prvního dne
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Žádné složité účetní obrazovky z devadesátek. Čisté ovládání navržené tak, aby příjmový technik
                i majitel dílny ušetřili alespoň hodinu administrativy každý den.
              </p>
            </div>
            <ul className="grid gap-3.5 text-sm sm:grid-cols-2 lg:max-w-xl">
              {HIGHLIGHTS.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/5 p-4"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="text-slate-100">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <PricingSection isAuthenticated={isAuthenticated} />
      </main>

      <footer className="border-t border-slate-200 bg-white py-12">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 font-bold text-slate-900">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white">
                <Wrench className="h-3.5 w-3.5" />
              </span>
              <span>{LEGAL_OPERATOR.brandName}</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {LEGAL_OPERATOR.companyName} · IČO: {LEGAL_OPERATOR.ico} · {LEGAL_OPERATOR.registeredAddress} ·{" "}
              {LEGAL_OPERATOR.registryNote} · {LEGAL_OPERATOR.supportEmail}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-sm text-slate-600">
            <Link href="/vop" className="hover:text-brand-600 hover:underline">
              Obchodní podmínky (VOP)
            </Link>
            <Link href="/dpa" className="hover:text-brand-600 hover:underline">
              Zpracovatelská smlouva (DPA)
            </Link>
            <Link href="/ochrana-udaju" className="hover:text-brand-600 hover:underline">
              Ochrana osobních údajů (GDPR)
            </Link>
            <Link href="/login" className="hover:text-brand-600 hover:underline">
              Přihlášení
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
