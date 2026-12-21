import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { assertSameOrigin } from "@/lib/rate-limit";
import { getAppBaseUrl, getStripeClient, isStripeConfigured } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export async function POST(request: Request) {
  const originCheck = assertSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.error }, { status: 403 });
  }

  if (!isStripeConfigured()) {
    return NextResponse.json(
      {
        error:
          "Zákaznický portál Stripe zatím není aktivní (chybí STRIPE_SECRET_KEY v konfiguraci serveru).",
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
      { error: "Platební portál může otevřít pouze majitel servisu." },
      { status: 403 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: profileData } = await admin
    .from("profiles")
    .select("stripe_customer_id")
    .eq("id", user.id)
    .maybeSingle();

  const stripeCustomerId = (profileData as { stripe_customer_id?: string | null } | null)
    ?.stripe_customer_id;

  if (!stripeCustomerId) {
    return NextResponse.json(
      { error: "Zatím nemáte aktivní platební profil ve Stripe. Nejprve si vyberte tarif." },
      { status: 400 }
    );
  }

  try {
    const stripe = getStripeClient();
    const baseUrl = getAppBaseUrl(request.headers.get("origin"));
    const session = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${baseUrl}/dashboard/nastaveni#predplatne`,
      locale: "cs",
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Nepodařilo se otevřít Stripe zákaznický portál.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
