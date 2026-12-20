# MechaniQ Deployment (Vercel)

## 1) Vytvoření účtu na Vercelu

1. Otevři [vercel.com](https://vercel.com/).
2. Klikni na **Sign Up**.
3. Přihlas se přes GitHub (doporučeno).

## 2) Propojení GitHub repozitáře

1. Ve Vercelu klikni **Add New...** -> **Project**.
2. Vyber GitHub repozitář `Autoservisak` (nebo příslušný repo).
3. Jako Root Directory zvol `mechaniq/`.
4. Framework detekce by měla najít Next.js automaticky.

## 3) Environment proměnné ve Vercelu

V Project Settings -> **Environment Variables** nastav:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SMSAPI_TOKEN`
- `SMSAPI_SENDER`

Doporučení:
- nastav zvlášť pro `Production`, `Preview`, případně `Development`,
- nikdy nesdílej `SUPABASE_SERVICE_ROLE_KEY` veřejně.

## 4) Build a deploy

1. Klikni **Deploy**.
2. Po prvním deployi zkontroluj build log.
3. Otevři URL aplikace a otestuj login, dashboard, zakázky, faktury a SMS.

## 5) Custom doména

1. V projektu na Vercelu otevři **Settings** -> **Domains**.
2. Přidej vlastní doménu (např. `app.mechaniq.cz`).
3. V DNS poskytovateli nastav záznamy podle instrukcí Vercelu:
   - obvykle `CNAME` nebo `A` záznam dle typu domény.
4. Po propagaci DNS ověř HTTPS certifikát (Vercel zajistí automaticky).

## 6) Po deployi nezapomeň

- Spustit aktuální `supabase/schema.sql` v Supabase SQL editoru.
- Ověřit, že všechny nové tabulky/funkce existují (sms, analytics, settings).
- Ověřit, že v produkci fungují SMS API tokeny a sender.
