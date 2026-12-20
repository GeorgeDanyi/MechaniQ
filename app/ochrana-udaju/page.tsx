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
              Účinnost od {LEGAL_OPERATOR.effectiveDate} | Správce / Zpracovatel: {LEGAL_OPERATOR.companyName}
            </p>
          </div>

          <div className="space-y-6 text-sm leading-relaxed text-slate-700">
            <section>
              <h2 className="text-lg font-semibold text-slate-900">1. Role správce a zpracovatele</h2>
              <p className="mt-2">
                Provozovatel aplikace <strong>{LEGAL_OPERATOR.companyName}</strong> (IČO: {LEGAL_OPERATOR.ico},
                sídlo: {LEGAL_OPERATOR.registeredAddress}, kontakt: {LEGAL_OPERATOR.privacyEmail}) vystupuje:
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  jako <strong>správce</strong> osobních údajů u údajů o uživatelském účtu autoservisu (jméno,
                  e-mail, telefon, fakturační údaje pro předplatné),
                </li>
                <li>
                  jako <strong>zpracovatel</strong> podle čl. 28 GDPR u údajů o koncových zákaznících a vozidlech,
                  které do aplikace vkládá samotný autoservis (správce).
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">2. Rozsah a účel zpracování</h2>
              <p className="mt-2">
                Zpracováváme pouze údaje nezbytné pro poskytování služby: přihlašovací a kontaktní údaje, evidenci
                zákazníků, vozidel, zakázek, fotodokumentace, faktur a historii odeslaných servisních SMS a e-mailů.
                Právním základem je plnění smlouvy (čl. 6 odst. 1 písm. b) GDPR), plnění právních povinností v
                oblasti účetnictví a daní (písm. c)) a oprávněný zájem na zabezpečení provozu aplikace (písm. f)).
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">3. Subdodavatelé (dílčí zpracovatelé)</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Supabase (AWS EU)</strong> — provoz databáze, autentizace a soukromého úložiště fotografií.
                </li>
                <li>
                  <strong>Stripe</strong> — zpracování plateb za předplatné a dobíjení SMS kreditů.
                </li>
                <li>
                  <strong>SMSAPI</strong> — doručování transakčních a připomínkových SMS zpráv.
                </li>
                <li>
                  <strong>Resend</strong> — doručování transakčních e-mailů (faktury, připomínky, odkazy na portál).
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">4. Zabezpečení dat</h2>
              <p className="mt-2">
                Data jednotlivých autoservisů jsou přísně oddělena pomocí databázové izolace Row Level Security (RLS).
                Fotodokumentace zakázek je uložena v soukromém úložišti a zpřístupňována výhradně přes časově omezené
                podepsané odkazy. Veškerá komunikace probíhá šifrovaně přes HTTPS (TLS).
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">5. Vaše práva, export a výmaz dat</h2>
              <p className="mt-2">
                Uživatel má právo na přístup ke svým údajům, jejich opravu, přenositelnost i výmaz. Export dat ve
                strojově čitelném formátu JSON i okamžité trvalé smazání účtu jsou dostupné samoobslužně v sekci{" "}
                <strong>Nastavení -&gt; Soukromí a data (GDPR)</strong>. Koncoví zákazníci autoservisu se mohou z
                automatických připomínek odhlásit jediným kliknutím přes odkaz v každém e-mailu.
              </p>
              <p className="mt-2">
                Dotazy k ochraně osobních údajů zasílejte na {LEGAL_OPERATOR.privacyEmail}. Dozorovým úřadem je Úřad
                pro ochranu osobních údajů (uoou.cz).
              </p>
            </section>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500">
            <span>{LEGAL_OPERATOR.brandName} — {LEGAL_OPERATOR.companyName}</span>
            <Link href="/vop" className="font-medium text-brand-600 hover:underline">
              Všeobecné obchodní podmínky (VOP)
            </Link>
          </div>
        </article>
      </main>
    </div>
  );
}
