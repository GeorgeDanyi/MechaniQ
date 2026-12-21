import type { Metadata } from "next";
import { unstable_noStore as noStore } from "next/cache";
import { AlertCircle } from "lucide-react";
import { UnsubscribeConfirmCard } from "@/components/portal/unsubscribe-confirm-card";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Správa servisních připomínek",
  robots: { index: false, follow: false },
};

export default async function UnsubscribeRemindersPage({
  params,
}: {
  params: { token: string };
}) {
  noStore();
  const token = String(params.token ?? "").trim();
  if (!/^[a-f0-9]{16,64}$/i.test(token)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 text-lg font-semibold text-slate-900">Neplatný odhlašovací odkaz</h1>
          <p className="mt-2 text-sm text-slate-600">
            Tento odkaz není platný. Pokud nechcete dostávat servisní připomínky, informujte prosím přímo svůj
            autoservis.
          </p>
        </div>
      </main>
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: customer } = await admin
    .from("customers")
    .select("id, user_id, marketing_opt_out")
    .eq("opt_out_token", token)
    .maybeSingle();

  if (!customer) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 text-lg font-semibold text-slate-900">Odkaz nebyl nalezen</h1>
          <p className="mt-2 text-sm text-slate-600">
            Zákaznický profil pro tento odhlašovací odkaz nebyl nalezen.
          </p>
        </div>
      </main>
    );
  }

  const customerRow = customer as { id: string; user_id: string; marketing_opt_out?: boolean | null };
  const [{ data: settings }, { data: profile }] = await Promise.all([
    admin.from("business_settings").select("company_name").eq("user_id", customerRow.user_id).maybeSingle(),
    admin.from("profiles").select("business_name").eq("id", customerRow.user_id).maybeSingle(),
  ]);
  const serviceName =
    (settings as { company_name?: string | null } | null)?.company_name ||
    (profile as { business_name?: string | null } | null)?.business_name ||
    "Autoservis";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <UnsubscribeConfirmCard
        token={token}
        initialOptOut={Boolean(customerRow.marketing_opt_out)}
        serviceName={serviceName}
      />
    </main>
  );
}
