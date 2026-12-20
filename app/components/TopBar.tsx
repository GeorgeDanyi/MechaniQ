"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";
import { ArrowLeft, ChevronDown, LogOut, Menu, Plus, Search, Settings } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { openGlobalSearch } from "@/components/ui/global-search";
import type { Database } from "@/lib/database.types";

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

const exactSectionTitles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/dashboard/vozidla": "Vozidla",
  "/dashboard/kalendar": "Kalendář",
  "/dashboard/pripominky": "Připomínky",
  "/dashboard/faktury": "Faktury",
  "/dashboard/sklad": "Sklad",
  "/dashboard/statistiky": "Statistiky",
  "/dashboard/nastaveni": "Nastavení",
};

function getSectionTitle(pathname: string) {
  if (pathname.startsWith("/dashboard/zakaznici")) return "Zákazníci";
  if (pathname.startsWith("/dashboard/vozidla/")) return "Detail vozidla";
  if (pathname.startsWith("/dashboard/faktury/new")) return "Nová faktura";
  if (pathname.startsWith("/dashboard/faktury/")) return "Detail faktury";
  if (pathname.startsWith("/dashboard/nastaveni/")) return "Nastavení";
  return exactSectionTitles[pathname] ?? null;
}

type TopBarProps = {
  onOpenMobileMenu?: () => void;
};

export function TopBar({ onOpenMobileMenu }: TopBarProps) {
  const pathname = usePathname();
  const supabase = useMemo(() => createClientComponentClient<Database>(), []);
  const [userName, setUserName] = useState("Uživatel");
  const [businessName, setBusinessName] = useState("Servis");
  const [isMenuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isMounted = true;

    const loadUser = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!isMounted || !user) return;

      const metadataName = (user.user_metadata?.full_name as string | undefined)?.trim();
      const email = user.email ?? "bez@emailu";

      let fullName = metadataName;
      let serviceTitle = "Servis";
      if (user.id) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, business_name")
          .eq("id", user.id)
          .maybeSingle();
        const profileRow = profile as { full_name: string | null; business_name: string | null } | null;

        if (profileRow?.full_name) {
          fullName = profileRow.full_name;
        }
        if (profileRow?.business_name) {
          serviceTitle = profileRow.business_name;
        }
      }

      if (!isMounted) return;
      setUserName(fullName || email);
      setBusinessName(serviceTitle);
    };

    void loadUser();

    return () => {
      isMounted = false;
    };
  }, [supabase]);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const initials = useMemo(() => getInitials(userName || "U"), [userName]);
  const isWorkOrdersList = pathname === "/dashboard/zakazky";
  const isWorkOrderDetail = pathname.startsWith("/dashboard/zakazky/") && pathname !== "/dashboard/zakazky/new";
  const isNewWorkOrder = pathname === "/dashboard/zakazky/new";
  const sectionTitle = getSectionTitle(pathname);

  return (
    <header className="flex h-[60px] lg:h-[68px] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2.5">
        {onOpenMobileMenu ? (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Otevřít navigaci"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-slate-700 hover:bg-gray-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        ) : null}

        {isWorkOrdersList ? (
          <h1 className="truncate text-lg sm:text-2xl font-bold text-slate-900">Zakázky</h1>
        ) : isWorkOrderDetail ? (
          <Link
            href="/dashboard/zakazky"
            className="inline-flex items-center gap-2 text-sm text-ink-secondary transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Zpět na zakázky</span>
          </Link>
        ) : isNewWorkOrder ? (
          <h1 className="truncate text-lg sm:text-2xl font-bold text-slate-900">Nová zakázka</h1>
        ) : sectionTitle ? (
          <h1 className="truncate text-lg sm:text-2xl font-bold text-slate-900">{sectionTitle}</h1>
        ) : (
          <div />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <Link
          href="/dashboard/zakazky/new"
          className="flex h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 sm:px-4 text-[13px] font-medium text-white transition-all duration-200 hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Nová zakázka</span>
        </Link>
        <button
          type="button"
          onClick={openGlobalSearch}
          aria-label="Hledat (Ctrl+K)"
          title="Hledat (Ctrl+K)"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-tertiary transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
        >
          <Search className="h-[18px] w-[18px]" />
        </button>

        <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            className="flex cursor-pointer items-center gap-2 sm:gap-3 rounded-lg p-1 hover:bg-slate-50"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={isMenuOpen}
            aria-label="Menu uživatele"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
              {initials}
            </div>
            <div className="hidden text-left md:block">
              <p className="max-w-[140px] truncate text-sm font-medium text-slate-700">{userName}</p>
              <p className="max-w-[140px] truncate text-xs text-ink-tertiary">{businessName}</p>
            </div>
            <ChevronDown className="hidden h-3.5 w-3.5 text-ink-tertiary md:block" />
          </button>

          {isMenuOpen ? (
            <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded-xl border border-slate-100 bg-white py-1 shadow-lg">
              <div className="border-b border-slate-100 px-3 py-2 md:hidden">
                <p className="truncate text-sm font-medium text-slate-800">{userName}</p>
                <p className="truncate text-xs text-ink-tertiary">{businessName}</p>
              </div>
              <Link
                href="/dashboard/nastaveni"
                className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
                onClick={() => setMenuOpen(false)}
              >
                <Settings className="h-4 w-4" />
                Nastavení
              </Link>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"
                >
                  <LogOut className="h-4 w-4" />
                  Odhlásit se
                </button>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
