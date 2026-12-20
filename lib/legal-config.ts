// Centralizované údaje provozovatele pro /vop, /ochrana-udaju a patičku webu.
// Před ostrým spuštěním nahraďte placeholdery skutečnými údaji vaší firmy / OSVČ.

export const LEGAL_OPERATOR = {
  brandName: "MechaniQ",
  companyName: "[NÁZEV SPOLEČNOSTI / PODNIKATELE]",
  ico: "[IČO]",
  dic: "[DIČ / Neplátce DPH]",
  registeredAddress: "[ULICE A ČÍSLO, PSČ MĚSTO, ČESKÁ REPUBLIKA]",
  registryNote: "[ZÁPIS V OBCHODNÍM / ŽIVNOSTENSKÉM REJSTŘÍKU]",
  supportEmail: "[podpora@domena.cz]",
  privacyEmail: "[gdpr@domena.cz]",
  salesEmail: "[obchod@domena.cz]",
  phone: "[+420 XXX XXX XXX]",
  website: "https://mechaniq.cz",
  effectiveDate: "1. 1. 2026",
} as const;
