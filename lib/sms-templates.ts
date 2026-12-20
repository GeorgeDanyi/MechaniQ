export type SmsTemplateTrigger =
  | "order_received"
  | "order_diagnosis"
  | "order_waiting_parts"
  | "order_in_progress"
  | "order_done"
  | "order_delivered"
  | "appointment_reminder"
  | "feedback_request"
  | "custom";

export type SmsTemplateDefinition = {
  name: string;
  trigger: SmsTemplateTrigger;
  message: string;
  is_active: boolean;
};

export const defaultSmsTemplates: SmsTemplateDefinition[] = [
  {
    trigger: "order_received",
    name: "Přijato",
    message:
      "Vaše vozidlo {spz} jsme přijali do servisu. Zakázka č. {cislo_zakazky}. O průběhu opravy Vás budeme informovat. {nazev_servisu}",
    is_active: true,
  },
  {
    trigger: "order_diagnosis",
    name: "Diagnostika",
    message:
      "Vaše vozidlo {spz} právě diagnostikujeme. O výsledku Vás budeme neprodleně informovat. {nazev_servisu}",
    is_active: true,
  },
  {
    trigger: "order_waiting_parts",
    name: "Čekající na díly",
    message:
      "Na opravu vozidla {spz} čekáme na dodání dílů. Jakmile dorazí, ihned začínáme. {nazev_servisu}",
    is_active: true,
  },
  {
    trigger: "order_in_progress",
    name: "Opravuje se",
    message:
      "Oprava vozidla {spz} právě probíhá. O dokončení Vás budeme informovat. {nazev_servisu}",
    is_active: true,
  },
  {
    trigger: "order_done",
    name: "Hotovo",
    message:
      "Vozidlo {spz} je opraveno a připraveno k vyzvednutí. Cena opravy: {cena} Kč. Těšíme se na Vás! {nazev_servisu}",
    is_active: true,
  },
  {
    trigger: "order_delivered",
    name: "Vydáno",
    message:
      "Děkujeme za návštěvu. Přejeme příjemné jízdy s vozidlem {spz}. Na shledanou! {nazev_servisu}",
    is_active: true,
  },
];
export const DEFAULT_SMS_TEMPLATES = defaultSmsTemplates;

export const SMS_TEMPLATE_TRIGGER_LABEL: Record<SmsTemplateTrigger, string> = {
  order_received: "Přijato",
  order_diagnosis: "Diagnostika",
  order_waiting_parts: "Čekající na díly",
  order_in_progress: "Opravuje se",
  order_done: "Hotovo",
  order_delivered: "Vydáno",
  appointment_reminder: "Připomenutí termínu",
  feedback_request: "Zpětná vazba",
  custom: "Vlastní",
};

export const SMS_TEMPLATE_VARIABLE_HINT =
  "{jmeno}, {spz}, {cislo_zakazky}, {nazev_servisu}, {datum}, {cas}, {cena}";

export const SMS_TEMPLATE_PREVIEW_VALUES: Record<string, string> = {
  jmeno: "Jan Novák",
  spz: "1AB2345",
  cislo_zakazky: "ZAK-202606-0042",
  nazev_servisu: "MechaniQ",
  datum: "12. 6. 2026",
  cas: "08:30",
  cena: "2500",
};

export function formatSmsPrice(totalPrice: number | null | undefined) {
  if (!totalPrice || totalPrice <= 0) return "dle dohody";
  return String(Math.round(totalPrice));
}

export function renderSmsTemplatePreview(message: string, variables: Record<string, string>) {
  return message.replace(/\{([^}]+)\}/g, (full, key) => {
    const normalizedKey = String(key).trim();
    const replacement = variables[normalizedKey];
    if (normalizedKey === "cena" && (!replacement || replacement === "0")) {
      return "dle dohody";
    }
    return replacement ?? full;
  });
}
