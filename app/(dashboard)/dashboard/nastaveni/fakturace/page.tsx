import Link from "next/link";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { ArrowLeft } from "lucide-react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BillingSettingsForm } from "@/components/invoices/billing-settings-form";
import { Button } from "@/components/ui/button";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export default async function NastaveniFakturacePage() {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canManageTeam) {
    redirect("/dashboard/zakazky");
  }

  const { data } = await supabase
    .from("business_settings")
    .select("company_name, address, ico, dic, is_vat_payer, default_due_days, bank_account, registry_note, invoice_footer, logo_data_url")
    .eq("user_id", access.tenantUserId)
    .maybeSingle();
  const settings = data as
    | {
        company_name?: string | null;
        address?: string | null;
        ico?: string | null;
        dic?: string | null;
        is_vat_payer?: boolean | null;
        default_due_days?: number | null;
        bank_account?: string | null;
        registry_note?: string | null;
        invoice_footer?: string | null;
        logo_data_url?: string | null;
      }
    | null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Nastavení fakturace</h1>
          <p className="text-sm text-ink-secondary">Údaje firmy, výchozí splatnost, logo a patička faktury.</p>
        </div>
        <Button asChild variant="outline" className="gap-2">
          <Link href="/dashboard/nastaveni">
            <ArrowLeft className="h-4 w-4" />
            Zpět na nastavení
          </Link>
        </Button>
      </div>

      <BillingSettingsForm
        initialValues={{
          company_name: settings?.company_name ?? "",
          address: settings?.address ?? "",
          ico: settings?.ico ?? "",
          dic: settings?.dic ?? "",
          is_vat_payer: settings?.is_vat_payer ?? false,
          default_due_days: settings?.default_due_days ?? 14,
          bank_account: settings?.bank_account ?? "",
          registry_note: settings?.registry_note ?? "",
          invoice_footer: settings?.invoice_footer ?? "",
          logo_data_url: settings?.logo_data_url ?? "",
        }}
      />
    </section>
  );
}
