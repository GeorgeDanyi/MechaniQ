import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Wrench } from "lucide-react";
import { LEGAL_OPERATOR } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Smlouva o zpracování osobních údajů (DPA)",
  description:
    "Zpracovatelská smlouva dle čl. 28 nařízení (EU) 2016/679 (GDPR) pro uživatele aplikace MechaniQ.",
};

export default function DpaPage() {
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
              Článek 28 GDPR
            </p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">
              Smlouva o zpracování osobních údajů (DPA)
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Verze {LEGAL_OPERATOR.dpaVersion} | Účinnost od {LEGAL_OPERATOR.effectiveDate} | Zpracovatel:{" "}
              {LEGAL_OPERATOR.companyName}
            </p>
          </div>

          <div className="space-y-6 text-sm leading-relaxed text-slate-700">
            <section>
              <h2 className="text-lg font-semibold text-slate-900">1. Smluvní strany a předmět smlouvy</h2>
              <p className="mt-2">
                Tato smlouva o zpracování osobních údajů (dále jen „DPA“) tvoří nedílnou součást{" "}
                <Link href="/vop" className="font-medium text-brand-600 underline">
                  Všeobecných obchodních podmínek
                </Link>{" "}
                a uzavírá se elektronickým odsouhlasením při registraci do aplikace{" "}
                <strong>{LEGAL_OPERATOR.brandName}</strong> v souladu s čl. 28 nařízení Evropského parlamentu a
                Rady (EU) 2016/679 (GDPR).
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Správce:</strong> Zákazník (provozovatel autoservisu / podnikatel registrovaný v
                  aplikaci).
                </li>
                <li>
                  <strong>Zpracovatel:</strong> {LEGAL_OPERATOR.companyName}, IČO: {LEGAL_OPERATOR.ico}, se
                  sídlem {LEGAL_OPERATOR.registeredAddress}, {LEGAL_OPERATOR.registryNote}, kontakt pro GDPR:{" "}
                  {LEGAL_OPERATOR.privacyEmail}.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">
                2. Povaha, účel, kategorie subjektů a osobních údajů
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Účel a povaha zpracování:</strong> Poskytování cloudového softwaru pro správu
                  autoservisu (evidence zákazníků, vozidel, zakázek, přejímacích protokolů, fotodokumentace,
                  fakturovaných služeb, kalendáře, pneuhotelu a servisních připomínek) výhradně na základě
                  doložených pokynů Správce zadaných prostřednictvím rozhraní aplikace.
                </li>
                <li>
                  <strong>Kategorie subjektů údajů:</strong> Koncoví zákazníci Správce (fyzické osoby i zástupci
                  firemních flotil), kontaktní osoby a zaměstnanci/mechanici pozvaní do týmu Správce.
                </li>
                <li>
                  <strong>Kategorie osobních údajů:</strong> Identifikační a kontaktní údaje (jméno, příjmení,
                  adresa, telefon, e-mail, IČO/DIČ), údaje o vozidlech (SPZ, VIN, stav tachometru, servisní
                  historie), fotodokumentace oprav, digitální podpis na přejímacím protokolu, fakturační údaje a
                  historie servisní komunikace. Aplikace není určena pro zvláštní kategorie údajů dle čl. 9 GDPR.
                </li>
                <li>
                  <strong>Doba trvání zpracování:</strong> Po dobu trvání smluvního vztahu (uživatelského účtu)
                  až do jeho smazání nebo splnění žádosti o výmaz.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">3. Povinnosti zpracovatele a zabezpečení</h2>
              <p className="mt-2">Zpracovatel se zavazuje:</p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  zpracovávat osobní údaje výhradně na pokyn Správce a nepoužívat je k vlastním účelům ani k
                  trénování veřejných AI modelů,
                </li>
                <li>
                  zajistit mlčenlivost všech osob oprávněných zpracovávat osobní údaje,
                </li>
                <li>
                  přijmout odpovídající technická a organizační opatření dle čl. 32 GDPR: logickou izolaci
                  tenantů pomocí Row Level Security (RLS), oddělení rolí v týmu (RBAC), šifrování přenosů (TLS
                  1.2+) i úložiště (encryption at rest), privátní úložiště fotodokumentace s časově omezenými
                  podepsanými odkazy, bezpečnostní hlavičky (HSTS, CSP) a pravidelné zálohování,
                </li>
                <li>
                  oznámit Správci bez zbytečného odkladu, nejpozději do <strong>48 hodin</strong> od zjištění,
                  jakékoliv porušení zabezpečení osobních údajů dotýkající se dat Správce,
                </li>
                <li>
                  poskytnout Správci součinnost při vyřizování žádostí subjektů údajů (aplikace obsahuje přímé
                  nástroje pro export dat zákazníka ve formátu JSON a anonymizaci při zachování zákonné archivace
                  faktur) a při případných kontrolách dozorového úřadu (ÚOOÚ).
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">4. Zapojení dílčích zpracovatelů</h2>
              <p className="mt-2">
                Správce tímto uděluje obecné povolení k zapojení následujících dílčích zpracovatelů, kteří
                poskytují obdobné záruky ochrany dat (včetně EU-U.S. Data Privacy Framework a/nebo standardních
                smluvních doložek SCC dle čl. 46 GDPR u přenosů mimo EHP):
              </p>
              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Dílčí zpracovatel</th>
                      <th className="px-3 py-2 font-semibold">Účel zpracování</th>
                      <th className="px-3 py-2 font-semibold">Lokalita / záruka</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-900">Supabase Inc. (AWS EU)</td>
                      <td className="px-3 py-2">Databáze PostgreSQL, autentizace, soukromé úložiště fotek</td>
                      <td className="px-3 py-2">EU (AWS) / SCC</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-900">Vercel Inc.</td>
                      <td className="px-3 py-2">Aplikační hosting a doručování webové aplikace</td>
                      <td className="px-3 py-2">EU edge / USA (DPF + SCC)</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-900">Stripe Payments Europe / Inc.</td>
                      <td className="px-3 py-2">Fakturace a platby za předplatné SaaS</td>
                      <td className="px-3 py-2">EU (Irsko) / USA (DPF + SCC)</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-900">Resend Inc.</td>
                      <td className="px-3 py-2">Odesílání transakčních e-mailů (faktury, připomínky, portál)</td>
                      <td className="px-3 py-2">EU/USA (SCC)</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-900">Google Ireland / Google LLC (Gemini API)</td>
                      <td className="px-3 py-2">
                        Volitelné vytěžení položek z nahraného dodacího listu (placený API režim bez trénování
                        modelů na datech zákazníků)
                      </td>
                      <td className="px-3 py-2">EU/USA (DPF + SCC)</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Poznámka: Veřejné státní registry ARES (MF ČR) a RSV (MD ČR) jsou dotazovány výhradně podle IČO
                nebo VIN za účelem doplnění technických či firemních údajů. Modul SMS (SMSAPI) je aktuálně
                neaktivní. O případné změně nebo přidání dílčího zpracovatele informuje Zpracovatel Správce
                nejméně 14 dní předem s možností vznést námitku.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">5. Ukončení zpracování, vrácení a výmaz dat</h2>
              <p className="mt-2">
                Po skončení předplatného přechází účet do režimu pouze pro čtení (Read-Only), aby si Správce mohl
                kdykoliv stáhnout kompletní export všech svých dat ve formátu JSON a PDF/ISDOC. Po smazání účtu
                v sekci <strong>Nastavení -&gt; Soukromí a data (GDPR)</strong> jsou veškerá data Správce
                okamžitě odstraněna z produkční databáze i úložiště fotek; ze šifrovaných systémových záloh jsou
                odstraněna automaticky nejpozději do 30 dnů.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-slate-900">6. Právo na audit a odpovědnost Správce</h2>
              <p className="mt-2">
                Správce odpovídá za zákonný právní titul zpracování údajů svých koncových zákazníků (včetně
                plnění informační povinnosti dle čl. 13 GDPR a oprávnění k zasílání servisních připomínek dle
                § 7 zákona č. 480/2004 Sb.). Zpracovatel zpřístupní Správci na vyžádání na adrese{" "}
                {LEGAL_OPERATOR.privacyEmail} informace potřebné k doložení plnění povinností dle čl. 28 GDPR.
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
              <Link href="/ochrana-udaju" className="font-medium text-brand-600 hover:underline">
                Ochrana osobních údajů (GDPR)
              </Link>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
