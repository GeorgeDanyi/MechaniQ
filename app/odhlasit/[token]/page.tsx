import { unstable_noStore as noStore } from "next/cache";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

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
            Tento odkaz není platný. Pokud nechcete dostávat servisní připomínky, informujte prosím přímo svůj autoservis.
          </p>
        </div>
      </main>
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: customer } = await admin
    .from("customers")
    .select("id, full_name")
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

  await admin
    .from("customers")
    .update({ marketing_opt_out: true } as never)
    .eq("id", (customer as { id: string }).id);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Připomínky byly odhlášeny</h1>
        <p className="mt-2 text-sm text-slate-600">
          Váš souhlas se zasíláním automatických servisních připomínek a žádostí o hodnocení byl odvolán. Transakční zprávy k aktivním zakázkám a fakturám zůstávají zachovány.
        </p>
      </div>
    </main>
  );
}
