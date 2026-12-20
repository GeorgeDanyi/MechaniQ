# Autoservisní aplikace (MechaniQ) — Project Rules & Context

Migrated from the Claude Desktop space **Autoservisní aplikace**.

## Custom Instructions (from Claude Space)
Nejdříve vše dopodrobna zkonzultujeme, až poté chci prompty (nebo implementaci). Prompty budou jednoduché, krok po kroku a uzavřené, abych je mohl zkopírovat.

## Communication & Style Rules
- **Žádné emoji** v celé aplikaci MechaniQ, v odpovědích ani v promptech. Všude místo emoji používat ikony z `lucide-react` nebo čistý text.
- **Konverzace česky.**
- **Když píšeme prompty pro Cursor** (pokud se uživatel rozhodne pokračovat přes Cursor místo přímých úprav):
  - Jeden prompt = jeden malý, uzavřený krok (nikdy 5–7 bodů v jednom promptu).
  - Psát **anglicky**, čistě textovým popisem CO a KDE změnit (názvy souborů, funkcí, požadované chování), nikoliv hotovým vyskládaným kódem.
  - Obalit do **jednoho** code-fence bloku (nikdy nevnořovat další ```-blok dovnitř — rozbije kopírování).
  - Nezahrnovat kroky `npm run lint` / `npm run build` do promptu; Jiřík si build ověřuje ručně podle potřeby.
  - Při odstraňování wrapper `div` prvků ve vnořeném JSX rovnou zkontrolovat soubor přes `npx tsc --noEmit --jsx react-jsx --esModuleInterop --skipLibCheck --target es2020 --module esnext <soubor>`, aby nezůstaly přebytečné uzavírací tagy.

## Project Structure & Technical Stack
- **Aplikace:** MechaniQ — autoservisní SaaS (Next.js, TypeScript, Tailwind CSS, Radix UI, Supabase).
- **Složky projektu:**
  - Kód aplikace: `/Users/george/Desktop/Autoservisak/mechaniq`
  - Dokumentace: `/Users/george/Desktop/Autoservisak/Autoservisní aplikace/`
    - `MechaniQ_Vize.md`
    - `MechaniQ_Plan_a_Prompty.md` (34 promptů)
    - `MechaniQ_Testovaci_Checklist.md`
    - `claude-memory/` (kompletní archiv migrovaných Claude pamětí)
  - Supabase: `/Users/george/Desktop/Autoservisak/supabase`
- **Brand barva:** Modrá/indigo `#3451D1` (`brand-600`) / `#2940B5` (`brand-700`) v `tailwind.config.ts` (ne fialová, ne hardcoded `#1e3a5f`).
- **Rendering:** `app/layout.tsx` používá `export const dynamic = "force-dynamic"` (zabraňuje pádu buildu na chybějících Supabase env proměnných při prerenderu).
- **Tablet-friendly velikosti:** Při požadavku na tablet-friendly UI volit střední velikosti (`h-7`/`h-9`, `text-sm`), ne hned plné `44px` (`h-11`) dotykové cíle.

## Current State & Completed Decisions (from Claude Memory)

### Základní build (Prompty 1–22)
- Fáze 1–4 hotové: základ, zákazníci, vozidla, zakázky, kalendář.
- Další plánovaný milník z původního plánu: Prompt 23 (fakturační systém — tabulky `invoices` + `invoice_items`), následně byly záložky průběžně redesignovány a dostavovány níže.

### Záložka Kalendář — Redesign (Fáze 2–6 hotovo)
- Ponechány jen pohledy **Týden** a **Seznam** (7 dní Po–Ne, sdílený `currentWeekStart`); Měsíc/Den smazány.
- Stavy v kalendáři jsou záměrně nezávislé na Dashboardu/Zakázkách (budoucí sjednocení neřešeno).
- Aktivní zakázky = vícedenní pruh; `delivered` = 2 markery "Přijato" + "Vydáno"; `zruseno` zmizí; `odlozeno` v `noShowByDay`; `pickup_scheduled_at` je sjednocený zdroj pravdy pro plánovaný výdej/vyzvednutí a marker nikdy nemizí.
- Postranní panel detailu dne zrušen — klik na zakázku vede na `/dashboard/zakazky/[id]`.
- "+ Nová zakázka" je `<Link href="/dashboard/zakazky/new">`; pop-up modal (`openCreateModal`) je jen pro "Přidat termín" (appointment) přes quick-add `+` (`h-20`, ikona `h-5 w-5`) na všech dnech v Týdnu.
- Fixní výška celého shellu (`app/layout.tsx`: `h-screen overflow-hidden`, `Sidebar.tsx`: `h-full overflow-y-auto`), v Týdnu zrušen limit 4 záznamů/den a všech 7 sloupců scrolluje společně.
- **Čeká na potvrzení:** vizuální kontrola quick-add a scrollování přeteklého dne v praxi.

### Záložka Vozidla — Redesign na tabulku (HOTOVO)
- Přestavěno z karet na tabulku podle vzoru `components/work-orders/work-orders-page-content.tsx` (nepoužívat mrtvou komponentu `components/ui/data-table.tsx`).
- Sloupce: SPZ, Vozidlo (značka+model), Majitel, Rok výroby, STK (zelená Platná / žlutá Brzy vyprší <= 30 dní / červená Propadlá i pro chybějící), Zakázky (`repairs_count`), Akce (kebab menu: Otevřít detail, Upravit v `VehicleForm`, Smazat s `AlertDialog`). VIN zůstává jen v detailu.
- Klik na celý řádek otevírá `/dashboard/vozidla/[id]`.

### Záložka Faktury — Dostavba a redesign (Fáze A–D, F, G hotovo)
- Fáze A–D hotové: `createInvoice`, `/dashboard/faktury/new`, seznam faktur jako tabulka, sjednocení brand barev.
- Fáze F (redesign PDF + náhledu): minimalistický vzhled `components/invoices/invoice-pdf.tsx` bez ohraničených karet, tenké linky, opravená česká diakritika, brand modrá `#3451D1`; jednosloupcový formulář s modalem "Náhled faktury" (snapshot, ne live).
- Fáze G (zjednodušení `/dashboard/faktury/new`): plochá obrazovka bez karet; Dodavatel jen read-only souhrn z Nastavení -> Fakturace; Odběratel inline + přepínač "Firemní zákazník" pro IČO/DIČ; tlačítko "Uložit jako draft" zrušeno (zůstává jen "Náhled" + "Vystavit fakturu" rovnou do stavu `sent`).

### Otevřené položky
- **Fáze E (volitelné):** vizuální upozornění "Nefakturováno" na dokončených/vydaných zakázkách bez faktury — čeká na rozhodnutí uživatele ano/ne.
- **Fáze B (e-mail/SMS):** technicky implementováno, ale testování reálného odesílání (`RESEND_API_KEY`) je záměrně odloženo až před vydáním aplikace.
- **Další záložky k redesignu:** procházet postupně stejným workflow (nejdřív konzultace a reference, pak kroky).

## Detailed Memory Archive
For full phase-by-phase notes migrated from Claude Desktop, read the files in:
`/Users/george/Desktop/Autoservisak/Autoservisní aplikace/claude-memory/`
