import Link from "next/link";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { ArrowLeft } from "lucide-react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ensureDefaultSmsTemplates } from "@/app/actions/sms-templates";
import { SmsTemplatesSettings } from "@/components/sms/sms-templates-settings";
import { Button } from "@/components/ui/button";
import type { Database } from "@/lib/database.types";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export default async function SmsNastaveniPage() {
  if (!SMS_FEATURE_ENABLED) {
    redirect("/dashboard/nastaveni");
  }

  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canManageTeam) {
    redirect("/dashboard/zakazky");
  }

  await ensureDefaultSmsTemplates();

  const { data } = await supabase
    .from("sms_templates")
    .select("id, name, trigger, message, is_active")
    .eq("user_id", access.tenantUserId);
  const templates = (data ?? []) as Array<{
    id: string;
    name: string;
    trigger: Database["public"]["Enums"]["sms_template_trigger"];
    message: string;
    is_active: boolean;
  }>;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">SMS šablony</h1>
          <p className="text-sm text-ink-secondary">Správa textů automatických SMS zpráv a jejich aktivace.</p>
        </div>
        <Button asChild variant="outline" className="gap-2">
          <Link href="/dashboard/nastaveni">
            <ArrowLeft className="h-4 w-4" />
            Zpět na nastavení
          </Link>
        </Button>
      </div>

      <SmsTemplatesSettings initialTemplates={templates} />
    </section>
  );
}
