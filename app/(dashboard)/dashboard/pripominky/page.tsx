import { Suspense } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { RemindersPageContent } from "@/components/reminders/reminders-page-content";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import type { Database } from "@/lib/database.types";
import { buildRemindersForUser } from "@/lib/reminders-engine";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const dynamic = "force-dynamic";

export default function PripominkyPage({
  searchParams,
}: {
  searchParams?: { tab?: string };
}) {
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám servisní radar a připomínky..." cards={4} />}>
      <PripominkyPageData initialTab={searchParams?.tab} />
    </Suspense>
  );
}

async function PripominkyPageData({ initialTab }: { initialTab?: string }) {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);

  const overview = await buildRemindersForUser(
    supabase as unknown as Parameters<typeof buildRemindersForUser>[0],
    access.tenantUserId
  );

  return <RemindersPageContent overview={overview} initialTab={initialTab} />;
}
