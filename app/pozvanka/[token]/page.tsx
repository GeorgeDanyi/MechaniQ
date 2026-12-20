import Link from "next/link";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { Wrench } from "lucide-react";
import { AcceptInviteCard } from "@/components/team/accept-invite-card";
import type { Database } from "@/lib/database.types";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { WORKSHOP_ROLE_LABELS, type WorkshopRole } from "@/lib/workshop-access";

export default async function AcceptInvitePage({ params }: { params: { token: string } }) {
  const token = (params.token ?? "").trim();
  const admin = createSupabaseAdminClient();

  const { data: inviteData } = await (admin as unknown as {
    from: (table: string) => {
      select: (q: string) => {
        eq: (c: string, v: string) => {
          maybeSingle: () => Promise<{
            data: {
              id: string;
              email: string;
              role: WorkshopRole;
              status: string;
              workshop: { name: string } | Array<{ name: string }> | null;
            } | null;
          }>;
        };
      };
    };
  })
    .from("workshop_members")
    .select("id, email, role, status, workshop:workshops(name)")
    .eq("invite_token", token)
    .maybeSingle();

  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const workshopObj = Array.isArray(inviteData?.workshop)
    ? inviteData?.workshop[0]
    : inviteData?.workshop;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <Link href="/" className="mb-6 inline-flex items-center gap-2 font-bold text-slate-900">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
          <Wrench className="h-4 w-4" />
        </span>
        <span>MechaniQ</span>
      </Link>

      {!inviteData || inviteData.status !== "invited" ? (
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Pozvánka není platná</h1>
          <p className="mt-2 text-sm text-slate-600">
            Odkaz vypršel, již byl použit nebo byl zrušen majitelem dílny.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Přejít na přihlášení
          </Link>
        </div>
      ) : (
        <AcceptInviteCard
          token={token}
          workshopName={workshopObj?.name || "Autoservis"}
          roleLabel={WORKSHOP_ROLE_LABELS[inviteData.role] ?? inviteData.role}
          invitedEmail={inviteData.email}
          isLoggedIn={Boolean(user)}
          loggedInEmail={user?.email ?? null}
        />
      )}
    </div>
  );
}
