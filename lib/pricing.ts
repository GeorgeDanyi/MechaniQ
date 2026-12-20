export type PlanId = "solo" | "dilna" | "pro";
export type BillingInterval = "monthly" | "yearly";
export type SmsPackId = "sms_100" | "sms_300" | "sms_1000";

export type PricingPlan = {
  id: PlanId;
  name: string;
  tagline: string;
  badge?: string;
  highlighted?: boolean;
  monthlyPriceCzk: number;
  yearlyMonthlyEquivalentCzk: number;
  yearlyTotalCzk: number;
  includedMonthlySms: number;
  maxMechanicsLabel: string;
  features: string[];
};

export type SmsTopUpPack = {
  id: SmsPackId;
  credits: number;
  priceCzk: number;
  pricePerSmsLabel: string;
  label: string;
  badge?: string;
};

export const TRIAL_DAYS = 14;
export const TRIAL_SMS_BONUS = 20;

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: "solo",
    name: "Solo",
    tagline: "Pro samostatné mechaniky a malé jednomístné dílny.",
    monthlyPriceCzk: 790,
    yearlyMonthlyEquivalentCzk: 630,
    yearlyTotalCzk: 630 * 12,
    includedMonthlySms: 0,
    maxMechanicsLabel: "1 mechanik / 1 účet",
    features: [
      "Neomezený počet zákazníků, vozidel a zakázek",
      "Digitální příjem s nákresem poškození a podpisem na tabletu",
      "Fakturace v PDF s QR platbou, ISDOC 6.0.2 a ARES",
      "Kalendář týdenního plánování a sklad dílů",
      "Zákaznický portál pro online schválení opravy",
      "Možnost dokupovat SMS kredity dle potřeby",
    ],
  },
  {
    id: "dilna",
    name: "Dílna",
    tagline: "Nejčastější volba pro zavedené nezávislé autoservisy.",
    badge: "Nejoblíbenější",
    highlighted: true,
    monthlyPriceCzk: 1690,
    yearlyMonthlyEquivalentCzk: 1350,
    yearlyTotalCzk: 1350 * 12,
    includedMonthlySms: 150,
    maxMechanicsLabel: "Až 5 mechaniků",
    features: [
      "Vše z tarifu Solo",
      "150 SMS kreditů měsíčně v ceně + automatické SMS notifikace",
      "Autopilot připomínek STK, výměny oleje, přezutí a recenzí",
      "Pneuhotel s evidencí regálů, dezénu a tiskem štítků",
      "DVI digitální kontrola vozidla s fotodokumentací",
      "Analytika marží, vytížení a přehled pohledávek",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Pro větší provozy, pneuservisy a správu firemních flotil.",
    monthlyPriceCzk: 2990,
    yearlyMonthlyEquivalentCzk: 2390,
    yearlyTotalCzk: 2390 * 12,
    includedMonthlySms: 400,
    maxMechanicsLabel: "Neomezený tým",
    features: [
      "Vše z tarifu Dílna",
      "400 SMS kreditů měsíčně v ceně",
      "Prioritní podpora a pomoc s migrací dat z původního systému",
      "Hromadný CSV import a pokročilé účetní exporty",
      "Připraveno pro týmové role, online rezervace a B2B flotily",
    ],
  },
];

export const SMS_TOPUP_PACKS: SmsTopUpPack[] = [
  {
    id: "sms_100",
    credits: 100,
    priceCzk: 190,
    pricePerSmsLabel: "1,90 Kč / SMS",
    label: "100 SMS kreditů",
  },
  {
    id: "sms_300",
    credits: 300,
    priceCzk: 490,
    pricePerSmsLabel: "1,63 Kč / SMS",
    label: "300 SMS kreditů",
    badge: "Výhodné",
  },
  {
    id: "sms_1000",
    credits: 1000,
    priceCzk: 1490,
    pricePerSmsLabel: "1,49 Kč / SMS",
    label: "1 000 SMS kreditů",
  },
];

export function getPlanById(planId: string | null | undefined): PricingPlan | null {
  const normalized = (planId ?? "").trim().toLowerCase();
  return PRICING_PLANS.find((plan) => plan.id === normalized) ?? null;
}

export function getPlanDisplayName(plan: string | null | undefined): string {
  const normalized = (plan ?? "free").trim().toLowerCase();
  if (normalized === "solo") return "Solo";
  if (normalized === "dilna") return "Dílna";
  if (normalized === "pro") return "Pro";
  if (normalized === "business") return "Dílna";
  if (normalized === "enterprise") return "Enterprise";
  if (normalized === "trial") return "Zkušební verze (14 dní)";
  return "Zkušební / Free";
}

export function getSubscriptionStatusLabel(status: string | null | undefined): {
  label: string;
  badgeClass: string;
} {
  const normalized = (status ?? "free").trim().toLowerCase();
  if (normalized === "active") {
    return { label: "Aktivní", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  if (normalized === "trialing") {
    return { label: "Zkušební období", badgeClass: "bg-brand-50 text-brand-700 border-brand-200" };
  }
  if (normalized === "past_due") {
    return { label: "Platba po splatnosti", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" };
  }
  if (normalized === "canceled") {
    return { label: "Zrušeno", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" };
  }
  return { label: "Bez předplatného", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" };
}

export function getStripePriceIdForPlan(planId: PlanId, interval: BillingInterval): string | null {
  const envMap: Record<`${PlanId}_${BillingInterval}`, string | undefined> = {
    solo_monthly: process.env.STRIPE_PRICE_SOLO_MONTHLY,
    solo_yearly: process.env.STRIPE_PRICE_SOLO_YEARLY,
    dilna_monthly: process.env.STRIPE_PRICE_DILNA_MONTHLY,
    dilna_yearly: process.env.STRIPE_PRICE_DILNA_YEARLY,
    pro_monthly: process.env.STRIPE_PRICE_PRO_MONTHLY,
    pro_yearly: process.env.STRIPE_PRICE_PRO_YEARLY,
  };
  const value = envMap[`${planId}_${interval}`]?.trim();
  return value || null;
}

export function resolvePlanFromStripePriceId(
  priceId: string | null | undefined
): { plan: PlanId; interval: BillingInterval } | null {
  if (!priceId) return null;
  const trimmed = priceId.trim();
  const candidates: Array<{ plan: PlanId; interval: BillingInterval }> = [
    { plan: "solo", interval: "monthly" },
    { plan: "solo", interval: "yearly" },
    { plan: "dilna", interval: "monthly" },
    { plan: "dilna", interval: "yearly" },
    { plan: "pro", interval: "monthly" },
    { plan: "pro", interval: "yearly" },
  ];
  for (const candidate of candidates) {
    if (getStripePriceIdForPlan(candidate.plan, candidate.interval) === trimmed) {
      return candidate;
    }
  }
  return null;
}

export function getStripePriceIdForSmsPack(packId: SmsPackId): string | null {
  const envMap: Record<SmsPackId, string | undefined> = {
    sms_100: process.env.STRIPE_PRICE_SMS_100,
    sms_300: process.env.STRIPE_PRICE_SMS_300,
    sms_1000: process.env.STRIPE_PRICE_SMS_1000,
  };
  return envMap[packId]?.trim() || null;
}

export function getSmsPackById(packId: string | null | undefined): SmsTopUpPack | null {
  return SMS_TOPUP_PACKS.find((pack) => pack.id === packId) ?? null;
}

export function getMonthlySmsGrantForPlan(plan: string | null | undefined): number {
  const normalized = (plan ?? "").trim().toLowerCase();
  if (normalized === "pro" || normalized === "enterprise") return 400;
  if (normalized === "dilna" || normalized === "business") return 150;
  return 0;
}
