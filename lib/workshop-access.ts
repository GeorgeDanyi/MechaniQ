import "server-only";

export type WorkshopRole = "owner" | "advisor" | "mechanic";
export type WorkshopPermission =
  | "canAccessFinance"
  | "canAccessAnalytics"
  | "canManageBilling"
  | "canManageTeam";

export type SubscriptionBannerInfo =
  | {
      kind: "read_only";
      title: string;
      description: string;
    }
  | {
      kind: "past_due";
      title: string;
      description: string;
    }
  | {
      kind: "trial_ending";
      daysLeft: number;
      title: string;
      description: string;
    }
  | null;

export type WorkshopAccess = {
  userId: string;
  tenantUserId: string;
  role: WorkshopRole;
  canAccessFinance: boolean;
  canAccessAnalytics: boolean;
  canManageBilling: boolean;
  canManageTeam: boolean;
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  trialDaysLeft: number | null;
  isReadOnly: boolean;
  readOnlyMessage: string | null;
  banner: SubscriptionBannerInfo;
};

export const WORKSHOP_ROLE_LABELS: Record<WorkshopRole, string> = {
  owner: "Majitel servisu",
  advisor: "Příjmový technik",
  mechanic: "Mechanik",
};

export function getPermissionsForRole(
  role: WorkshopRole
): Pick<
  WorkshopAccess,
  "role" | "canAccessFinance" | "canAccessAnalytics" | "canManageBilling" | "canManageTeam"
> {
  if (role === "mechanic") {
    return {
      role,
      canAccessFinance: false,
      canAccessAnalytics: false,
      canManageBilling: false,
      canManageTeam: false,
    };
  }
  if (role === "advisor") {
    return {
      role,
      canAccessFinance: true,
      canAccessAnalytics: false,
      canManageBilling: false,
      canManageTeam: false,
    };
  }
  return {
    role: "owner",
    canAccessFinance: true,
    canAccessAnalytics: true,
    canManageBilling: true,
    canManageTeam: true,
  };
}

function evaluateSubscription(profile: {
  plan?: string | null;
  subscription_status?: string | null;
  trial_ends_at?: string | null;
} | null): Pick<
  WorkshopAccess,
  "plan" | "subscriptionStatus" | "trialEndsAt" | "trialDaysLeft" | "isReadOnly" | "readOnlyMessage" | "banner"
> {
  const plan = (profile?.plan ?? "free").trim().toLowerCase();
  const status = (profile?.subscription_status ?? "free").trim().toLowerCase();
  const trialEndsAt = profile?.trial_ends_at ?? null;

  let trialDaysLeft: number | null = null;
  let trialExpired = false;
  if (trialEndsAt) {
    const msLeft = new Date(trialEndsAt).getTime() - Date.now();
    if (Number.isFinite(msLeft)) {
      if (msLeft <= 0) {
        trialDaysLeft = 0;
        trialExpired = true;
      } else {
        trialDaysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
      }
    }
  }

  if (status === "active") {
    return {
      plan,
      subscriptionStatus: status,
      trialEndsAt,
      trialDaysLeft,
      isReadOnly: false,
      readOnlyMessage: null,
      banner: null,
    };
  }

  if (status === "past_due") {
    return {
      plan,
      subscriptionStatus: status,
      trialEndsAt,
      trialDaysLeft,
      isReadOnly: false,
      readOnlyMessage: null,
      banner: {
        kind: "past_due",
        title: "Platba předplatného je po splatnosti",
        description:
          "Aktualizujte prosím platební kartu v Nastavení -> Předplatné, aby nedošlo k přepnutí účtu do režimu jen pro čtení.",
      },
    };
  }

  if (status === "canceled" || status === "unpaid") {
    const readOnlyMessage =
      "Předplatné je zrušené. Aplikace běží v režimu jen pro čtení — data si můžete kdykoliv prohlížet či exportovat, pro nové úpravy aktivujte tarif v Nastavení -> Předplatné.";
    return {
      plan,
      subscriptionStatus: status,
      trialEndsAt,
      trialDaysLeft,
      isReadOnly: true,
      readOnlyMessage,
      banner: {
        kind: "read_only",
        title: "Režim jen pro čtení (předplatné není aktivní)",
        description:
          "Všechna vaše data jsou bezpečně uložena a přístupná ke čtení i exportu. Pro zakládání a úpravy záznamů aktivujte tarif.",
      },
    };
  }

  if (status === "trialing" && trialExpired) {
    const readOnlyMessage =
      "14denní zkušební období vypršelo. Aplikace je nyní v režimu jen pro čtení — vyberte si tarif v Nastavení -> Předplatné.";
    return {
      plan,
      subscriptionStatus: status,
      trialEndsAt,
      trialDaysLeft: 0,
      isReadOnly: true,
      readOnlyMessage,
      banner: {
        kind: "read_only",
        title: "Zkušební období skončilo — režim jen pro čtení",
        description:
          "Vaše zakázky, zákazníci i faktury zůstávají přístupné pro prohlížení a export. Pro pokračování v úpravách aktivujte tarif.",
      },
    };
  }

  if (status === "trialing" && trialDaysLeft !== null && trialDaysLeft <= 5) {
    return {
      plan,
      subscriptionStatus: status,
      trialEndsAt,
      trialDaysLeft,
      isReadOnly: false,
      readOnlyMessage: null,
      banner: {
        kind: "trial_ending",
        daysLeft: trialDaysLeft,
        title:
          trialDaysLeft === 1
            ? "Zbývá poslední den zkušebního období"
            : `Zbývá ${trialDaysLeft} dní zkušebního období`,
        description:
          "Po skončení se účet bez ztráty dat přepne do režimu jen pro čtení. Tarif můžete aktivovat kdykoliv v Nastavení.",
      },
    };
  }

  return {
    plan,
    subscriptionStatus: status,
    trialEndsAt,
    trialDaysLeft,
    isReadOnly: false,
    readOnlyMessage: null,
    banner: null,
  };
}

/**
 * Resolves the effective workshop tenant (`tenantUserId`), RBAC role (`owner`/`advisor`/`mechanic`),
 * and subscription read-only state.
 * Fails CLOSED to lowest-privilege `mechanic` permissions if membership lookup fails unexpectedly.
 */
export async function getWorkshopAccessForUser(
  supabase: unknown,
  userId: string
): Promise<WorkshopAccess> {
  const client = supabase as {
    from: (table: string) => {
      select: (q: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            order: (c: string, opts: { ascending: boolean }) => {
              limit: (n: number) => Promise<{
                data: Array<{ role: string; owner_id: string }> | null;
                error: { message?: string } | null;
              }>;
            };
          };
          maybeSingle: () => Promise<{
            data: {
              plan?: string | null;
              subscription_status?: string | null;
              trial_ends_at?: string | null;
            } | null;
            error: { message?: string } | null;
          }>;
        };
      };
    };
  };

  try {
    const { data: memberships, error: memberError } = await client
      .from("workshop_members")
      .select("role, owner_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(5);

    if (memberError) {
      // Fail closed to mechanic privileges on unexpected membership lookup failure
      return {
        userId,
        tenantUserId: userId,
        ...getPermissionsForRole("mechanic"),
        ...evaluateSubscription(null),
      };
    }

    const sorted = [...(memberships ?? [])].sort((a, b) => {
      const rank = (r: string) => (r === "owner" ? 1 : r === "advisor" ? 2 : 3);
      return rank(a.role) - rank(b.role);
    });

    const activeMembership = sorted[0] ?? null;
    const tenantUserId = activeMembership?.owner_id || userId;
    const rawRole = activeMembership?.role;
    const role: WorkshopRole =
      rawRole === "mechanic" || rawRole === "advisor" || rawRole === "owner"
        ? rawRole
        : "owner";

    const { data: tenantProfile } = await client
      .from("profiles")
      .select("plan, subscription_status, trial_ends_at")
      .eq("id", tenantUserId)
      .maybeSingle();

    return {
      userId,
      tenantUserId,
      ...getPermissionsForRole(role),
      ...evaluateSubscription(tenantProfile ?? null),
    };
  } catch {
    // Fail closed to mechanic permissions on unexpected errors
    return {
      userId,
      tenantUserId: userId,
      ...getPermissionsForRole("mechanic"),
      ...evaluateSubscription(null),
    };
  }
}

export async function assertWorkshopWriteAccess(
  supabase: unknown,
  userId: string,
  requiredPermission?: WorkshopPermission
): Promise<
  | { allowed: true; access: WorkshopAccess }
  | { allowed: false; error: string; access: WorkshopAccess }
> {
  const access = await getWorkshopAccessForUser(supabase, userId);

  if (requiredPermission && !access[requiredPermission]) {
    return {
      allowed: false,
      error: "Pro tuto akci nemáte v týmu dostatečná oprávnění.",
      access,
    };
  }

  if (access.isReadOnly) {
    return {
      allowed: false,
      error:
        access.readOnlyMessage ??
        "Účet je v režimu jen pro čtení. Aktivujte prosím tarif v Nastavení -> Předplatné.",
      access,
    };
  }

  return { allowed: true, access };
}
