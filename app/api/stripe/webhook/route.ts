import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import {
  getMonthlySmsGrantForPlan,
  resolvePlanFromStripePriceId,
  type BillingInterval,
  type PlanId,
} from "@/lib/pricing";
import { getStripeClient } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

async function resolveUserId(
  admin: AdminClient,
  metadataUserId?: string | null,
  stripeCustomerId?: string | null
): Promise<string | null> {
  if (metadataUserId) return metadataUserId;
  if (!stripeCustomerId) return null;

  const { data } = await admin
    .from("profiles")
    .select("id")
    .eq("stripe_customer_id", stripeCustomerId)
    .maybeSingle();
  return (data as { id?: string } | null)?.id ?? null;
}

function resolvePlanAndInterval(subscription: Stripe.Subscription): {
  plan: PlanId | null;
  interval: BillingInterval;
  priceId: string | null;
} {
  const firstItem = subscription.items?.data?.[0];
  const priceId = firstItem?.price?.id ?? null;
  const fromEnv = resolvePlanFromStripePriceId(priceId);
  if (fromEnv) {
    return { ...fromEnv, priceId };
  }

  const metaPlan = subscription.metadata?.plan_id;
  const plan: PlanId | null =
    metaPlan === "solo" || metaPlan === "dilna" || metaPlan === "pro" ? metaPlan : null;
  const recurringInterval = firstItem?.price?.recurring?.interval;
  const interval: BillingInterval =
    subscription.metadata?.billing_interval === "yearly" || recurringInterval === "year"
      ? "yearly"
      : "monthly";

  return { plan, interval, priceId };
}

function getSubscriptionPeriodEndIso(subscription: Stripe.Subscription): string | null {
  const rawPeriodEnd =
    (subscription as unknown as { current_period_end?: number }).current_period_end ??
    subscription.items?.data?.[0]?.current_period_end ??
    null;
  if (!rawPeriodEnd || !Number.isFinite(rawPeriodEnd)) return null;
  return new Date(rawPeriodEnd * 1000).toISOString();
}

async function syncSubscriptionToProfile(admin: AdminClient, subscription: Stripe.Subscription) {
  const customerId =
    typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
  const userId = await resolveUserId(admin, subscription.metadata?.supabase_user_id, customerId);
  if (!userId) return;

  const { plan, interval, priceId } = resolvePlanAndInterval(subscription);
  const renewalIso = getSubscriptionPeriodEndIso(subscription);
  const trialEndIso = subscription.trial_end
    ? new Date(subscription.trial_end * 1000).toISOString()
    : null;

  const isCanceled = subscription.status === "canceled" || subscription.status === "unpaid";

  const updatePayload: Record<string, unknown> = {
    stripe_customer_id: customerId ?? null,
    stripe_subscription_id: subscription.id,
    stripe_price_id: priceId,
    subscription_status: subscription.status,
    billing_interval: interval,
    plan_renewal_date: renewalIso ? renewalIso.slice(0, 10) : null,
    trial_ends_at: trialEndIso,
  };

  if (isCanceled) {
    updatePayload.plan = "free";
  } else if (plan) {
    updatePayload.plan = plan;
  }

  await admin.from("profiles").update(updatePayload as never).eq("id", userId);
}

async function grantSmsCredits(
  admin: AdminClient,
  userId: string,
  credits: number,
  reason: string,
  referenceId: string,
  note: string
) {
  if (credits <= 0) return;
  const rpcClient = admin as unknown as {
    rpc: (
      fn: string,
      params: Record<string, unknown>
    ) => Promise<{ data: number | null; error: { message?: string } | null }>;
  };

  await rpcClient.rpc("adjust_sms_credits_atomic", {
    p_user_id: userId,
    p_delta: credits,
    p_reason: reason,
    p_reference_id: referenceId,
    p_note: note,
  });
}

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "Chybí STRIPE_WEBHOOK_SECRET v konfiguraci serveru." },
      { status: 503 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Chybí podpis Stripe webhooku." }, { status: 400 });
  }

  const rawBody = await request.text();
  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Neplatný podpis webhooku.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  // Idempotency guard against duplicate Stripe deliveries
  const { error: idempotencyError } = await (admin as unknown as {
    from: (table: string) => {
      insert: (row: Record<string, unknown>) => Promise<{ error: { code?: string; message?: string } | null }>;
    };
  })
    .from("stripe_webhook_events")
    .insert({
      event_id: event.id,
      event_type: event.type,
    });

  if (idempotencyError) {
    if (idempotencyError.code === "23505") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    return NextResponse.json({ error: "Chyba uložení idempotence webhooku." }, { status: 500 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const customerId =
          typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
        const userId = await resolveUserId(
          admin,
          session.metadata?.supabase_user_id || session.client_reference_id,
          customerId
        );

        if (userId && customerId) {
          await admin
            .from("profiles")
            .update({ stripe_customer_id: customerId } as never)
            .eq("id", userId);
        }

        if (
          SMS_FEATURE_ENABLED &&
          userId &&
          session.metadata?.purchase_type === "sms_pack" &&
          session.payment_status === "paid"
        ) {
          const credits = Number(session.metadata.sms_credits ?? 0);
          if (Number.isFinite(credits) && credits > 0) {
            await grantSmsCredits(
              admin,
              userId,
              credits,
              "stripe_topup",
              session.id,
              `Dobití ${credits} SMS kreditů přes Stripe`
            );
          }
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        await syncSubscriptionToProfile(admin, subscription);
        break;
      }

      case "invoice.paid": {
        if (!SMS_FEATURE_ENABLED) break;
        const invoice = event.data.object as Stripe.Invoice;
        const isPaidSubscriptionInvoice =
          (invoice.amount_paid ?? 0) > 0 &&
          (invoice.billing_reason === "subscription_create" ||
            invoice.billing_reason === "subscription_cycle");
        if (!isPaidSubscriptionInvoice) break;

        const customerId =
          typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id ?? null;
        const userId = await resolveUserId(admin, null, customerId);
        if (!userId) break;

        const { data: profileData } = await admin
          .from("profiles")
          .select("plan, billing_interval")
          .eq("id", userId)
          .maybeSingle();

        const typedProfile = profileData as { plan?: string | null; billing_interval?: string | null } | null;
        const baseGrant = getMonthlySmsGrantForPlan(typedProfile?.plan);
        const grantCredits = typedProfile?.billing_interval === "yearly" ? baseGrant * 12 : baseGrant;
        if (grantCredits > 0 && invoice.id) {
          await grantSmsCredits(
            admin,
            userId,
            grantCredits,
            "plan_grant",
            invoice.id,
            `Příděl ${grantCredits} SMS kreditů v rámci tarifu`
          );
        }
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId =
          typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id ?? null;
        const userId = await resolveUserId(admin, null, customerId);
        if (userId) {
          await admin
            .from("profiles")
            .update({ subscription_status: "past_due" } as never)
            .eq("id", userId);
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    // Remove idempotency lock on failure so Stripe can safely retry
    await (admin as unknown as {
      from: (table: string) => {
        delete: () => { eq: (c: string, v: string) => Promise<unknown> };
      };
    })
      .from("stripe_webhook_events")
      .delete()
      .eq("event_id", event.id);

    const message = error instanceof Error ? error.message : "Zpracování webhooku selhalo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
