# MechaniQ + Supabase setup

## 1) Vytvoření projektu na Supabase

1. Otevři [supabase.com](https://supabase.com/) a přihlas se.
2. Klikni na **New project**.
3. Vyber organizaci.
4. Zadej:
   - **Name**: např. `mechaniq`
   - **Database Password**: silné heslo (ulož si ho)
   - **Region**: nejblíže uživatelům (např. Frankfurt)
5. Klikni **Create new project** a počkej na dokončení provisioningu.

## 2) Kde najít `SUPABASE_URL` a `ANON_KEY`

1. V Supabase projektu jdi do **Project Settings** -> **API**.
2. Najdeš tam:
   - **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
   - **Project API keys** -> **anon public** -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **Project API keys** -> **service_role secret** -> `SUPABASE_SERVICE_ROLE_KEY`

## 3) Spuštění `schema.sql` v SQL editoru

1. V Supabase dashboardu otevři **SQL Editor**.
2. Klikni **New query**.
3. Otevři lokální soubor `supabase/schema.sql` a zkopíruj celý obsah.
4. Vlož SQL do editoru a klikni **Run**.
5. Po úspěchu ověř v **Table Editor**, že existují tabulky:
   - `profiles`
   - `customers`
   - `vehicles`
   - `work_orders`
   - `work_order_items`
   - `appointments`

## 4) Vyplnění `.env.local`

V kořeni projektu vyplň soubor `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

Potom restartuj dev server:

```bash
npm run dev
```

## 5) Zapnutí Email auth

1. V Supabase dashboardu otevři **Authentication** -> **Providers**.
2. U providera **Email** zapni **Enable sign in with email**.
3. Doporučeno:
   - povolit **Confirm email**, pokud chceš ověřování emailu
   - nastavit vlastní šablony emailů v **Authentication** -> **Email Templates**

## 6) Nastavení Storage bucketu pro fotky zakázek

1. Otevři **SQL Editor** a vytvoř nový query.
2. Zkopíruj obsah souboru `supabase/storage.sql`.
3. Spusť query přes **Run**.
4. Ověř v **Storage**, že existuje bucket:
   - `work-order-photos`
5. Buckety používají tuto strukturu cesty:
   - `{user_id}/{work_order_id}/{filename}`
6. Pokud používáš produkci a staging, spusť tento SQL skript v obou prostředích.

## 7) Aktualizace SMS trigger constraint

Po nasazení nové verze SMS šablon spusť v Supabase SQL editoru:

```sql
ALTER TABLE sms_templates DROP CONSTRAINT IF EXISTS sms_templates_trigger_check;
ALTER TABLE sms_templates ADD CONSTRAINT sms_templates_trigger_check
CHECK (trigger IN ('order_received','order_diagnosis','order_waiting_parts','order_in_progress','order_done','order_delivered','appointment_reminder','feedback_request','custom'));
```

## Poznámky k bezpečnosti

- `SUPABASE_SERVICE_ROLE_KEY` je tajný klíč pouze pro server.
- Nikdy ho nevkládej do klientského kódu ani do veřejných repozitářů.
- V produkci používej odlišné klíče/prostředí pro staging a production.
