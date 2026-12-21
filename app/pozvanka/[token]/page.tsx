import Link from "next/link";
import type { Metadata } from "next";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { Wrench } from "lucide-react";
import { AcceptInviteCard } from "@/components/team/accept-invite-card";
import type { Database } from "@/lib/database.types";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { WORKSHOP_ROLE_LABELS, type WorkshopRole } from "@/lib/workshop-access";

export const metadata: Metadata = {
  title: "Pozvánka do týmu",
  robots: { index: false, follow: false, nocache: true },
};

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export default async function AcceptInvitePage({ params }: { params: { token: string } }) {
  const token = (params.token ?? "").trim();
  const isValidFormat = /^[a-f0-9]{48}$/i.test(token);

  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let inviteData: {
    id: string;
    email: string;
    role: WorkshopRole;
    status: string;
    invite_expires_at: string | null;
    workshop: { name: string } | Array<{ name: string }> | null;
  } | null = null;

  if (isValidFormat) {
    const admin = createSupabaseAdminClient();
    const { data } = await (admin as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => {
            maybeSingle: () => Promise<{ data: typeof inviteData }>;
          };
        };
      };
    })
      .from("workshop_members")
      .select("id, email, role, status, invite_expires_at, workshop:workshops(name)")
      .eq("invite_token", token)
      .maybeSingle();
    inviteData = data;
  }

  const isExpired = Boolean(
    inviteData?.invite_expires_at &&
      new Date(inviteData.invite_expires_at).getTime() < Date.now()
  );

  const workshopObj = Array.isArray(inviteData?.workshop)
    ? inviteData?.workshop[0]
    : inviteData?.workshop;

  const isEmailMatch = Boolean(
    user?.email && inviteData?.email && user.email.toLowerCase() === inviteData.email.toLowerCase()
  );

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <Link href="/" className="mb-6 inline-flex items-center gap-2 font-bold text-slate-900">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
          <Wrench className="h-4 w-4" />
        </span>
        <span>MechaniQ</span>
      </Link>

      {!inviteData || inviteData.status !== "invited" || isExpired ? (
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            {isExpired ? "Platnost pozvánky vypršela" : "Pozvánka není platná"}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Odkaz vypršel, již byl použit nebo byl zrušen majitelem dílny. Požádejte o vystavení nové pozvánky.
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
          displayEmail={isEmailMatch ? inviteData.email : maskEmail(inviteData.email)}
          isEmailMatch={isEmailMatch}
          isLoggedIn={Boolean(user)}
          loggedInEmail={user?.email ?? null}
        />
      )}
    </div>
  );
}
