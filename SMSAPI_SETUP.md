# SMSAPI Setup (MechaniQ)

## 1) Založení účtu

1. Otevři [smsapi.cz](https://www.smsapi.cz/) a vytvoř účet.
2. Dokonči ověření e-mailu a telefonu.

## 2) Vytvoření API tokenu

1. Přihlas se do SMSAPI panelu.
2. Otevři sekci **Nastavení** -> **API tokeny** (nebo **API access**).
3. Klikni na **Vytvořit token**.
4. Nastav oprávnění minimálně pro odesílání SMS.
5. Ulož token (po vytvoření už nemusí být znovu viditelný).

## 3) Nastavení odesílatele (sender name)

1. V sekci odesílatele vytvoř nebo ověř název odesílatele.
2. Použij max 11 znaků, např. `MechaniQ`.
3. Pokud není schválený sender, SMSAPI může zprávy odmítnout.

## 4) Vyplnění `.env.local`

Do souboru `.env.local` v projektu doplň:

```env
SMSAPI_TOKEN=your_smsapi_token
SMSAPI_SENDER=MechaniQ
```

## 5) Restart aplikace

Po změně `.env.local` restartuj vývojový server:

```bash
npm run dev
```

## 6) Test endpointu

V MechaniQ je endpoint:

`POST /api/sms/send`

Příklad JSON payloadu:

```json
{
  "phone": "+420777123456",
  "message": "Test SMS z MechaniQ",
  "workOrderId": null,
  "customerId": null
}
```

Poznámka: endpoint vyžaduje přihlášeného uživatele a plán s SMS modulem (`pro`, `business`, `enterprise`).
