import type { ReactNode } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/app/components/DashboardShell";
import type { Database } from "@/lib/database.types";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);

  return (
    <DashboardShell
      workshopRole={access.role}
      tenantUserId={access.tenantUserId}
      subscriptionBanner={access.banner}
    >
      {children}
    </DashboardShell>
  );
}
