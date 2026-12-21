import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import type { Database } from "@/lib/database.types";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import {
  getPlanById,
  getSmsPackById,
  getStripePriceIdForPlan,
  getStripePriceIdForSmsPack,
  TRIAL_DAYS,
  type BillingInterval,
  type PlanId,
  type SmsPackId,
} from "@/lib/pricing";
import { assertSameOrigin } from "@/lib/rate-limit";
import { getAppBaseUrl, getStripeClient, isStripeConfigured } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

type CheckoutRequestBody =
  | {
      type?: "subscription";
      planId?: PlanId;
      interval?: BillingInterval;
    }
  | {
      type: "sms_pack";
      packId?: SmsPackId;
    };

export async function POST(request: Request) {
  const originCheck = assertSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.error }, { status: 403 });
  }

  if (!isStripeConfigured()) {
    return NextResponse.json(
      {
        error:
          "Platební brána Stripe zatím není aktivní (chybí STRIPE_SECRET_KEY v konfiguraci serveru).",
      },
      { status: 503 }
    );
  }

  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canManageBilling) {
    return NextResponse.json(
      { error: "Předplatné může spravovat pouze majitel servisu." },
      { status: 403 }
    );
  }

  let body: CheckoutRequestBody;
  try {
    body = (await request.json()) as CheckoutRequestBody;
  } catch {
    return NextResponse.json({ error: "Neplatný požadavek." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: profileData, error: profileError } = await admin
    .from("profiles")
    .select("id, full_name, business_name, stripe_customer_id, stripe_subscription_id, subscription_status, trial_ends_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profileData) {
    return NextResponse.json({ error: "Profil servisu nebyl nalezen." }, { status: 404 });
  }

  const profile = profileData as {
    id: string;
    full_name: string | null;
    business_name: string | null;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    subscription_status: string | null;
    trial_ends_at: string | null;
  };

  try {
    const stripe = getStripeClient();
    const baseUrl = getAppBaseUrl(request.headers.get("origin"));

    let customerId = profile.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email ?? undefined,
        name: profile.business_name || profile.full_name || user.email || undefined,
        metadata: {
          supabase_user_id: user.id,
        },
      });
      customerId = customer.id;
      await admin
        .from("profiles")
        .update({ stripe_customer_id: customerId } as never)
        .eq("id", user.id);
    }

    if (body.type === "sms_pack") {
      if (!SMS_FEATURE_ENABLED) {
        return NextResponse.json(
          { error: "Nákup SMS kreditů je dočasně pozastaven. Aplikace nyní používá E-mail a WhatsApp." },
          { status: 503 }
        );
      }
      const pack = getSmsPackById(body.packId);
      if (!pack) {
        return NextResponse.json({ error: "Neplatný balíček SMS kreditů." }, { status: 400 });
      }

      const configuredPriceId = getStripePriceIdForSmsPack(pack.id);
      const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
        ? { price: configuredPriceId, quantity: 1 }
        : {
            price_data: {
              currency: "czk",
              unit_amount: pack.priceCzk * 100,
              product_data: {
                name: `MechaniQ — ${pack.label}`,
                description: `Jednorázové dobití ${pack.credits} SMS kreditů (${pack.pricePerSmsLabel})`,
              },
            },
            quantity: 1,
          };

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer: customerId,
        client_reference_id: user.id,
        line_items: [lineItem],
        invoice_creation: { enabled: true },
        tax_id_collection: { enabled: true },
        customer_update: { name: "auto", address: "auto" },
        locale: "cs",
        metadata: {
          purchase_type: "sms_pack",
          supabase_user_id: user.id,
          sms_pack_id: pack.id,
          sms_credits: String(pack.credits),
        },
        success_url: `${baseUrl}/dashboard/nastaveni?billing=sms_success#predplatne`,
        cancel_url: `${baseUrl}/dashboard/nastaveni?billing=canceled#predplatne`,
      });

      return NextResponse.json({ url: session.url });
    }

    const plan = getPlanById(body.planId);
    const interval: BillingInterval = body.interval === "yearly" ? "yearly" : "monthly";
    if (!plan) {
      return NextResponse.json({ error: "Neplatný tarif předplatného." }, { status: 400 });
    }

    // Prevent creating a second concurrent Stripe subscription — route existing subscribers to Stripe Billing Portal
    const hasActiveStripeSub =
      Boolean(profile.stripe_subscription_id) &&
      ["active", "trialing", "past_due"].includes((profile.subscription_status ?? "").toLowerCase());
    if (hasActiveStripeSub) {
      const portalSession = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${baseUrl}/dashboard/nastaveni#predplatne`,
        locale: "cs",
      });
      return NextResponse.json({ url: portalSession.url });
    }

    const configuredPriceId = getStripePriceIdForPlan(plan.id, interval);
    const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
      ? { price: configuredPriceId, quantity: 1 }
      : {
          price_data: {
            currency: "czk",
            unit_amount:
              (interval === "yearly" ? plan.yearlyTotalCzk : plan.monthlyPriceCzk) * 100,
            recurring: {
              interval: interval === "yearly" ? "year" : "month",
            },
            product_data: {
              name: `MechaniQ ${plan.name} (${interval === "yearly" ? "roční" : "měsíční"})`,
              description: plan.tagline,
            },
          },
          quantity: 1,
        };

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [lineItem],
      allow_promotion_codes: true,
      tax_id_collection: { enabled: true },
      customer_update: { name: "auto", address: "auto" },
      locale: "cs",
      subscription_data: {
        ...(profile.stripe_subscription_id || profile.trial_ends_at
          ? {}
          : { trial_period_days: TRIAL_DAYS }),
        metadata: {
          supabase_user_id: user.id,
          plan_id: plan.id,
          billing_interval: interval,
        },
      },
      metadata: {
        purchase_type: "subscription",
        supabase_user_id: user.id,
        plan_id: plan.id,
        billing_interval: interval,
      },
      success_url: `${baseUrl}/dashboard/nastaveni?billing=success#predplatne`,
      cancel_url: `${baseUrl}/dashboard/nastaveni?billing=canceled#predplatne`,
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Nepodařilo se vytvořit platební relaci Stripe.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
