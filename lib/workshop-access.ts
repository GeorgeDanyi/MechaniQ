import "server-only";

export type WorkshopRole = "owner" | "advisor" | "mechanic";

export type WorkshopAccess = {
  userId: string;
  role: WorkshopRole;
  canAccessFinance: boolean;
  canAccessAnalytics: boolean;
  canManageBilling: boolean;
  canManageTeam: boolean;
};

export const WORKSHOP_ROLE_LABELS: Record<WorkshopRole, string> = {
  owner: "Majitel servisu",
  advisor: "Příjmový technik",
  mechanic: "Mechanik",
};

export function getPermissionsForRole(role: WorkshopRole): Omit<WorkshopAccess, "userId"> {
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

export async function getWorkshopAccessForUser(
  supabase: unknown,
  userId: string
): Promise<WorkshopAccess> {
  try {
    const { data } = await (supabase as unknown as {
      from: (table: string) => {
        select: (q: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: string) => {
              limit: (n: number) => Promise<{ data: Array<{ role: string }> | null }>;
            };
          };
        };
      };
    })
      .from("workshop_members")
      .select("role")
      .eq("user_id", userId)
      .eq("status", "active")
      .limit(1);

    const rawRole = data?.[0]?.role;
    const role: WorkshopRole =
      rawRole === "mechanic" || rawRole === "advisor" || rawRole === "owner"
        ? rawRole
        : "owner";

    return {
      userId,
      ...getPermissionsForRole(role),
    };
  } catch {
    return {
      userId,
      ...getPermissionsForRole("owner"),
    };
  }
}
