import { Suspense } from "react";
import { createServerComponentClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { WorkshopMemberItem } from "@/app/actions/team";
import { SettingsPageContent } from "@/components/settings/settings-page-content";
import { DataLoadError } from "@/components/ui/data-load-error";
import { PageLoadingFallback } from "@/components/ui/page-loading-fallback";
import type { SmsCreditTransactionItem } from "@/components/settings/billing-and-gdpr-section";
import type { Database } from "@/lib/database.types";
import { isStripeConfigured } from "@/lib/stripe";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export default function NastaveniPage() {
  return (
    <Suspense fallback={<PageLoadingFallback title="Načítám nastavení..." cards={3} />}>
      <NastaveniPageData />
    </Suspense>
  );
}

async function NastaveniPageData() {
  const supabase = createServerComponentClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canManageTeam) {
    redirect("/dashboard");
  }
  const tenantId = access.tenantUserId;

  const [
    { data: profile, error: profileError },
    { data: mechanics, error: mechanicsError },
    { data: workingHours, error: workingHoursError },
    { data: priceListItems, error: priceListError },
    { data: smsTxData },
    { data: teamMembersData },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "full_name, business_name, phone, service_address, service_website, service_logo_data_url, plan, plan_renewal_date, subscription_status, billing_interval, trial_ends_at, stripe_customer_id, sms_credits, default_hourly_rate, booking_enabled, booking_slug, booking_intro"
      )
      .eq("id", tenantId)
      .maybeSingle(),
    supabase.from("mechanics").select("id, name, is_me").eq("user_id", tenantId).order("name"),
    supabase.from("working_hours").select("weekday, is_closed, opens_at, closes_at").eq("user_id", tenantId).order("weekday"),
    supabase.from("price_list_items").select("id, item_type, name, default_price").eq("user_id", tenantId).order("name"),
    (supabase as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => {
            order: (c: string, opts: { ascending: boolean }) => {
              limit: (n: number) => Promise<{ data: SmsCreditTransactionItem[] | null }>;
            };
          };
        };
      };
    })
      .from("sms_credit_transactions")
      .select("id, delta, balance_after, reason, note, created_at")
      .eq("user_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(10),
    (supabase as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => {
            order: (c: string, opts: { ascending: boolean }) => Promise<{ data: WorkshopMemberItem[] | null }>;
          };
        };
      };
    })
      .from("workshop_members")
      .select("id, email, full_name, role, status, invite_token, created_at, accepted_at")
      .eq("owner_id", tenantId)
      .order("created_at", { ascending: false }),
  ]);

  if (profileError || mechanicsError || workingHoursError || priceListError) {
    return (
      <DataLoadError
        title="Nepodařilo se načíst nastavení"
        message={profileError?.message || mechanicsError?.message || workingHoursError?.message || priceListError?.message}
      />
    );
  }

  const fallbackWorkingHours = [
    { weekday: 1, is_closed: false, opens_at: "07:00", closes_at: "18:00" },
    { weekday: 2, is_closed: false, opens_at: "07:00", closes_at: "18:00" },
    { weekday: 3, is_closed: false, opens_at: "07:00", closes_at: "18:00" },
    { weekday: 4, is_closed: false, opens_at: "07:00", closes_at: "18:00" },
    { weekday: 5, is_closed: false, opens_at: "07:00", closes_at: "18:00" },
    { weekday: 6, is_closed: false, opens_at: "08:00", closes_at: "12:00" },
    { weekday: 7, is_closed: true, opens_at: null, closes_at: null },
  ];
  const profileRow = profile as
    | {
        full_name?: string | null;
        business_name?: string | null;
        phone?: string | null;
        service_address?: string | null;
        service_website?: string | null;
        service_logo_data_url?: string | null;
        plan?: string | null;
        plan_renewal_date?: string | null;
        subscription_status?: string | null;
        billing_interval?: string | null;
        trial_ends_at?: string | null;
        stripe_customer_id?: string | null;
        sms_credits?: number | null;
        default_hourly_rate?: number | null;
        booking_enabled?: boolean | null;
        booking_slug?: string | null;
        booking_intro?: string | null;
      }
    | null;
  const mechanicsRows = (mechanics ?? []) as Array<{ id: string; name: string; is_me: boolean }>;
  const workingHoursRows = (workingHours ?? []) as Array<{
    weekday: number;
    is_closed: boolean;
    opens_at: string | null;
    closes_at: string | null;
  }>;
  const priceListRows = (priceListItems ?? []) as Array<{
    id: string;
    item_type: "labor" | "part";
    name: string;
    default_price: number | null;
  }>;

  return (
    <SettingsPageContent
      ownerName={profileRow?.full_name ?? user.email ?? "Majitel"}
      ownerEmail={user.email ?? ""}
      serviceName={profileRow?.business_name ?? ""}
      serviceAddress={profileRow?.service_address ?? ""}
      servicePhone={profileRow?.phone ?? ""}
      serviceWebsite={profileRow?.service_website ?? ""}
      serviceLogoDataUrl={profileRow?.service_logo_data_url ?? ""}
      plan={profileRow?.plan ?? "free"}
      planRenewalDate={profileRow?.plan_renewal_date ?? null}
      subscriptionStatus={profileRow?.subscription_status ?? "free"}
      billingInterval={profileRow?.billing_interval ?? "monthly"}
      trialEndsAt={profileRow?.trial_ends_at ?? null}
      hasStripeCustomer={Boolean(profileRow?.stripe_customer_id)}
      stripeConfigured={isStripeConfigured()}
      smsCredits={Number(profileRow?.sms_credits ?? 0)}
      smsTransactions={(smsTxData ?? []) as SmsCreditTransactionItem[]}
      defaultHourlyRate={Number(profileRow?.default_hourly_rate ?? 950)}
      bookingEnabled={Boolean(profileRow?.booking_enabled)}
      bookingSlug={profileRow?.booking_slug ?? ""}
      bookingIntro={profileRow?.booking_intro ?? ""}
      teamMembers={(teamMembersData ?? []) as WorkshopMemberItem[]}
      canManageTeam={access.canManageTeam}
      canManageBilling={access.canManageBilling}
      mechanics={mechanicsRows.map((item) => ({ id: item.id, name: item.name, is_me: item.is_me }))}
      workingHours={(workingHoursRows.length > 0
        ? workingHoursRows
        : fallbackWorkingHours
      ).map((item) => ({
        weekday: Number(item.weekday),
        is_closed: Boolean(item.is_closed),
        opens_at: item.opens_at,
        closes_at: item.closes_at,
      }))}
      priceListItems={priceListRows.map((item) => ({
        id: item.id,
        item_type: item.item_type,
        name: item.name,
        default_price: Number(item.default_price ?? 0),
      }))}
    />
  );
}
