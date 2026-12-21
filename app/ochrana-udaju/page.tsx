import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Wrench } from "lucide-react";
import { LEGAL_OPERATOR } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Ochrana osobních údajů (GDPR)",
  description: "Informace o zpracování osobních údajů v aplikaci MechaniQ v souladu s GDPR.",
};

export default function OchranaUdajuPage() {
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
              GDPR a soukromí
            </p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">
              Zásady ochrany osobních údajů
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Verze {LEGAL_OPERATOR.privacyVersion} | Účinnost od {LEGAL_OPERATOR.effectiveDate} | Správce /
              Zpracovatel: {LEGAL_OPERATOR.companyName}
            </p>
          </div>

          <div className="space-y-6 text-sm leading-relaxed text-slate-700">
            <section>
              <h2 className="text-lg font-semibold text-slate-900">1. Role správce a zpracovatele</h2>
              <p className="mt-2">
                Provozovatel aplikace <strong>{LEGAL_OPERATOR.companyName}</strong> (IČO: {LEGAL_OPERATOR.ico},
                sídlo: {LEGAL_OPERATOR.registeredAddress}, {LEGAL_OPERATOR.registryNote}, kontakt:{" "}
                {LEGAL_OPERATOR.privacyEmail}) vystupuje:
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  jako <strong>správce</strong> osobních údajů u údajů o uživatelském účtu autoservisu (jméno,
                  e-mail, telefon, fakturační údaje pro předplatné, záznamy o přijetí VOP/DPA),
                </li>
                <li>
                  jako <strong>zpracovatel</strong> podle čl. 28 GDPR u údajů o koncových zákaznících a vozidlech,
                  které do aplikace vkládá samotný autoservis (správce). Podmínky tohoto zpracování upravuje{" "}
                  <Link href="/dpa" className="font-medium text-brand-600 underline">
                    Smlouva o zpracování osobních údajů (DPA)
                  </Link>
                  .
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">2. Rozsah, účel a doba uchování</h2>
              <p className="mt-2">
                Zpracováváme pouze údaje nezbytné pro poskytování služby: přihlašovací a kontaktní údaje, evidenci
                zákazníků, vozidel, zakázek, fotodokumentace, faktur a historii odeslaných servisních e-mailů.
                Právním základem je plnění smlouvy (čl. 6 odst. 1 písm. b) GDPR), plnění právních povinností v
                oblasti účetnictví a daní (písm. c)) a oprávněný zájem na zabezpečení provozu a obraně právních
                nároků (písm. f)).
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Účetní a platební doklady k předplatnému:</strong> 10 let dle zákona o účetnictví a
                  zákona o DPH.
                </li>
                <li>
                  <strong>Data aktivního účtu servisu:</strong> po dobu trvání uživatelského účtu (včetně režimu
                  Read-Only po vypršení trialu, než si Zákazník data vyexportuje nebo účet smaže).
                </li>
                <li>
                  <strong>Po smazání účtu:</strong> okamžité nevratné odstranění z produkční databáze i úložiště
                  fotek; ze šifrovaných technických záloh nejpozději do 30 dnů.
                </li>
                <li>
                  <strong>Bezpečnostní a souhlasové logy (VOP/DPA):</strong> po dobu trvání smlouvy a následně 3
                  roky pro ochranu právních nároků.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">
                3. Subdodavatelé (dílčí zpracovatelé) a přenosy mimo EHP
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Supabase (AWS EU)</strong> — provoz databáze, autentizace a soukromého úložiště
                  fotografií.
                </li>
                <li>
                  <strong>Vercel</strong> — aplikační hosting a doručování webové aplikace.
                </li>
                <li>
                  <strong>Stripe</strong> — zpracování plateb za předplatné a fakturace SaaS.
                </li>
                <li>
                  <strong>Resend</strong> — doručování transakčních e-mailů (faktury, připomínky, odkazy na
                  portál).
                </li>
                <li>
                  <strong>Google Gemini API (placený režim)</strong> — volitelné vytěžení položek z nahraného
                  dodacího listu bez využití dat pro trénování modelů.
                </li>
                <li>
                  <strong>Veřejné registry ARES a RSV</strong> — jednorázové dotazy podle IČO/VIN pro doplnění
                  firemních a technických údajů vozidla.
                </li>
                <li>
                  <strong>SMSAPI (volitelný modul — aktuálně neaktivní)</strong> — v současné verzi aplikace není
                  odesílání SMS aktivováno.
                </li>
              </ul>
              <p className="mt-2">
                U poskytovatelů se sídlem mimo Evropský hospodářský prostor (USA) probíhá předávání výhradně na
                základě rozhodnutí Evropské komise o odpovídající ochraně (EU-U.S. Data Privacy Framework) a/nebo
                standardních smluvních doložek (SCC) dle čl. 46 GDPR.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">4. Cookies a sledování</h2>
              <p className="mt-2">
                Aplikace MechaniQ používá <strong>výhradně technicky nezbytné cookies</strong> pro udržení
                přihlášení uživatele a zabezpečení relace (Supabase Auth). Nepoužíváme žádné reklamní,
                remarketingové ani analytické cookies třetích stran. Z tohoto důvodu nevyžadujeme souhlas s
                marketingovými cookies.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">5. Zabezpečení dat</h2>
              <p className="mt-2">
                Data jednotlivých autoservisů jsou přísně oddělena pomocí databázové izolace Row Level Security
                (RLS) a kontroly rolí (RBAC). Fotodokumentace zakázek je uložena v soukromém úložišti a
                zpřístupňována výhradně přes časově omezené podepsané odkazy. Veškerá komunikace probíhá šifrovaně
                přes HTTPS (TLS).
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">6. Vaše práva, export a výmaz dat</h2>
              <p className="mt-2">
                Máte právo na přístup ke svým údajům, jejich opravu, omezení zpracování, přenositelnost, vznesení
                námitky i výmaz. Kompletní export dat ve strojově čitelném formátu JSON i okamžité trvalé smazání
                účtu jsou dostupné samoobslužně v sekci{" "}
                <strong>Nastavení -&gt; Soukromí a data (GDPR)</strong>. Pro vyřízení žádosti koncového zákazníka
                je na kartě každého zákazníka k dispozici přímý GDPR export i funkce anonymizace. Koncoví zákazníci
                se mohou z automatických připomínek kdykoliv odhlásit přes odkaz v každém e-mailu.
              </p>
              <p className="mt-2">
                Dotazy k ochraně osobních údajů zasílejte na {LEGAL_OPERATOR.privacyEmail}. Dozorovým úřadem je
                Úřad pro ochranu osobních údajů (uoou.cz), Pplk. Sochora 27, 170 00 Praha 7.
              </p>
            </section>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500">
            <span>
              {LEGAL_OPERATOR.brandName} — {LEGAL_OPERATOR.companyName}
            </span>
            <div className="flex flex-wrap gap-4">
              <Link href="/vop" className="font-medium text-brand-600 hover:underline">
                Obchodní podmínky (VOP)
              </Link>
              <Link href="/dpa" className="font-medium text-brand-600 hover:underline">
                Zpracovatelská smlouva (DPA)
              </Link>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
