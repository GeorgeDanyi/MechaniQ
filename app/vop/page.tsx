import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Wrench } from "lucide-react";
import { LEGAL_OPERATOR } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Všeobecné obchodní podmínky",
  description: "Všeobecné obchodní podmínky cloudové aplikace MechaniQ pro autoservisy.",
};

export default function VopPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/" className="inline-flex items-center gap-2 font-bold text-slate-900">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Wrench className="h-4 w-4" />
            </span>
            <span>{LEGAL_OPERATOR.brandName}</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-600"
          >
            <ArrowLeft className="h-4 w-4" />
            Zpět na hlavní stránku
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        <article className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
          <div className="mb-8 border-b border-slate-200 pb-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
              Právní dokumenty
            </p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">
              Všeobecné obchodní podmínky (VOP)
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Verze {LEGAL_OPERATOR.vopVersion} | Účinnost od {LEGAL_OPERATOR.effectiveDate} | Poskytovatel:{" "}
              {LEGAL_OPERATOR.companyName}
            </p>
          </div>

          <div className="space-y-6 text-sm leading-relaxed text-slate-700">
            <section>
              <h2 className="text-lg font-semibold text-slate-900">
                1. Úvodní ustanovení a identifikace poskytovatele
              </h2>
              <p className="mt-2">
                Tyto všeobecné obchodní podmínky (dále jen „VOP“) upravují práva a povinnosti při poskytování
                webové aplikace <strong>{LEGAL_OPERATOR.brandName}</strong> formou služby (SaaS) provozovatelem{" "}
                <strong>{LEGAL_OPERATOR.companyName}</strong>, IČO: {LEGAL_OPERATOR.ico}, DIČ: {LEGAL_OPERATOR.dic}
                , se sídlem {LEGAL_OPERATOR.registeredAddress}, {LEGAL_OPERATOR.registryNote} (dále jen
                „Poskytovatel“).
              </p>
              <p className="mt-2">
                Aplikace je určena výhradně podnikatelům (provozovatelům autoservisů, pneuservisů a autoopraven)
                ve smyslu § 420 zákona č. 89/2012 Sb., občanského zákoníku (dále jen „Zákazník“). Ustanovení o
                ochraně spotřebitele se na tento smluvní vztah nepoužijí.
              </p>
              <p className="mt-2">
                Nedílnou součástí smlouvy je{" "}
                <Link href="/dpa" className="font-medium text-brand-600 underline">
                  Smlouva o zpracování osobních údajů (DPA dle čl. 28 GDPR)
                </Link>
                , kterou Zákazník uzavírá elektronickým potvrzením při registraci.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">
                2. Registrace, zkušební období, předplatné a režim Read-Only
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  Registrací účtu Zákazník získává nezávazné zkušební období v délce 14 dnů bez nutnosti zadávat
                  platební kartu.
                </li>
                <li>
                  Po skončení zkušebního období si Zákazník může aktivovat měsíční nebo roční předplatné podle
                  aktuálního ceníku (tarify Solo, Dílna, Pro) prostřednictvím platební brány Stripe.
                </li>
                <li>
                  Ceny uvedené v ceníku jsou bez DPH (pokud je Poskytovatel plátcem DPH, bude DPH připočtena dle
                  platných právních předpisů).
                </li>
                <li>
                  Předplatné se automaticky prodlužuje na další zvolené období, pokud jej Zákazník nezruší v
                  sekci Nastavení -&gt; Předplatné (Stripe Billing Portal) před koncem aktuálního zúčtovacího
                  období. Zaplacené zúčtovací období je nevratné, služba však zůstává plně aktivní až do jeho
                  vypršení; v případě prokazatelné chyby na straně Poskytovatele může Zákazník požádat o
                  přiměřenou slevu nebo vrácení poměrné částky.
                </li>
                <li>
                  <strong>Režim pouze pro čtení (Read-Only):</strong> Pokud po skončení 14denního zkušebního
                  období nebo po ukončení placeného předplatného není aktivován tarif, přepne se účet automaticky
                  do režimu pouze pro čtení. Zákazník si může kdykoliv prohlížet a exportovat veškerá svá data či
                  aktivovat předplatné, ale nemůže vytvářet ani upravovat nové záznamy.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">
                3. Komunikace se zákazníky servisu a přípustné užívání (AUP)
              </h2>
              <p className="mt-2">
                Aplikace umožňuje komunikaci se zákazníky servisu prostřednictvím e-mailu a aplikace WhatsApp
                (modul hromadných SMS je v současné verzi neaktivní). Za právní titul pro rozesílání servisních a
                marketingových připomínek koncovým zákazníkům — včetně splnění podmínek § 7 zákona č. 480/2004
                Sb., o některých službách informační společnosti, a respektování odhlášení odběru — odpovídá
                výhradně Zákazník jako správce osobních údajů.
              </p>
              <p className="mt-2">
                Zákazník se zavazuje aplikaci nezneužívat k rozesílání nevyžádaných obchodních sdělení (spamu),
                nahrávání škodlivého kódu, obcházení přístupových omezení ani ke sdílení přihlašovacích údajů
                mezi nepovoleným počtem uživatelů. Při závažném porušení těchto pravidel je Poskytovatel oprávněn
                přístup k účtu bezodkladně pozastavit.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">
                4. Dostupnost služby, zálohování a omezení odpovědnosti
              </h2>
              <p className="mt-2">
                Poskytovatel usiluje o nepřetržitou dostupnost aplikace a provádí pravidelné zálohy databáze.
                Poskytovatel nenese odpovědnost za výpadky nebo změny rozhraní třetích stran (e-mailová brána,
                ARES, registr vozidel RSV, platební brána Stripe, AI vytěžování dodacích listů) ani za věcnou,
                účetní a daňovou správnost údajů zadaných Zákazníkem na vystavených fakturách a protokolech.
              </p>
              <p className="mt-2">
                V maximálním rozsahu dovoleném § 2898 občanského zákoníku je celková souhrnná odpovědnost
                Poskytovatele za škodu vzniklou v souvislosti s poskytováním služby omezena částkou odpovídající
                ceně předplatného skutečně uhrazeného Zákazníkem za posledních 12 měsíců před vznikem škodné
                události (s výjimkou škody způsobené úmyslně nebo z hrubé nedbalosti).
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">5. Ukončení smlouvy a export dat</h2>
              <p className="mt-2">
                Zákazník může kdykoliv zrušit předplatné, stáhnout si kompletní export svých dat ve formátu JSON
                (včetně exportu jednotlivých zákazníků a faktur v PDF/ISDOC/CSV) nebo trvale smazat svůj účet
                přímo v sekci Nastavení. Po smazání účtu jsou veškerá data Zákazníka nevratně odstraněna z
                produkční databáze a úložiště fotografií. Za zákonnou 10letou archivaci účetních a daňových
                dokladů si Zákazník odpovídá sám před smazáním účtu.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">
                6. Změny VOP, rozhodné právo a řešení sporů
              </h2>
              <p className="mt-2">
                Poskytovatel je oprávněn tyto VOP v přiměřeném rozsahu měnit dle § 1752 občanského zákoníku
                (zejména v důsledku legislativních změn, vývoje funkcí či úpravy cen). O podstatné změně
                informuje Zákazníka e-mailem nejméně <strong>30 dnů</strong> před nabytím účinnosti. Zákazník má
                právo změnu odmítnout a smlouvu ke dni účinnosti změny bez sankce vypovědět (zrušením předplatného
                v Nastavení).
              </p>
              <p className="mt-2">
                Smluvní vztah se řídí právním řádem České republiky. Veškeré spory vzniklé z této smlouvy budou
                řešeny před obecnými soudy České republiky, přičemž strany si dle § 89a občanského soudního řádu
                ujednávají místní příslušnost soudu dle sídla Poskytovatele ({LEGAL_OPERATOR.competentCourt}).
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">7. Kontaktní údaje</h2>
              <p className="mt-2">
                Podpora: {LEGAL_OPERATOR.supportEmail} | Obchod: {LEGAL_OPERATOR.salesEmail} | GDPR:{" "}
                {LEGAL_OPERATOR.privacyEmail} | Telefon: {LEGAL_OPERATOR.phone}
              </p>
            </section>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500">
            <span>
              {LEGAL_OPERATOR.brandName} — {LEGAL_OPERATOR.companyName}
            </span>
            <div className="flex flex-wrap gap-4">
              <Link href="/dpa" className="font-medium text-brand-600 hover:underline">
                Zpracovatelská smlouva (DPA)
              </Link>
              <Link href="/ochrana-udaju" className="font-medium text-brand-600 hover:underline">
                Zásady ochrany osobních údajů (GDPR)
              </Link>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
