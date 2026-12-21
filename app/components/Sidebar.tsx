"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart2,
  BellRing,
  Calendar,
  Car,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Package,
  Settings,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navSections = [
  {
    label: null,
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "PROVOZ",
    items: [
      { href: "/dashboard/zakazky", label: "Zakázky", icon: ClipboardList },
      { href: "/dashboard/zakaznici", label: "Zákazníci", icon: Users },
      { href: "/dashboard/vozidla", label: "Vozidla", icon: Car },
      { href: "/dashboard/kalendar", label: "Kalendář", icon: Calendar },
      { href: "/dashboard/pripominky", label: "Připomínky", icon: BellRing },
    ],
  },
  {
    label: "FINANCE",
    items: [
      { href: "/dashboard/faktury", label: "Faktury", icon: FileText },
      { href: "/dashboard/sklad", label: "Sklad", icon: Package },
    ],
  },
  {
    label: "PŘEHLEDY",
    items: [
      { href: "/dashboard/statistiky", label: "Statistiky", icon: BarChart2 },
    ],
  },
  {
    label: null,
    items: [
      { href: "/dashboard/nastaveni", label: "Nastavení", icon: Settings },
    ],
  },
];

function isActivePath(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === href;
  return pathname.startsWith(href);
}

type SidebarProps = {
  workshopRole?: "owner" | "advisor" | "mechanic";
  onNavigate?: () => void;
  showCloseButton?: boolean;
  onClose?: () => void;
};

const ROLE_BADGE_LABELS: Record<"owner" | "advisor" | "mechanic", string> = {
  owner: "Majitel servisu",
  advisor: "Příjmový technik",
  mechanic: "Mechanik",
};

export function Sidebar({
  workshopRole = "owner",
  onNavigate,
  showCloseButton = false,
  onClose,
}: SidebarProps) {
  const pathname = usePathname();
  const visibleSections = navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (workshopRole === "mechanic") {
          return (
            item.href !== "/dashboard/faktury" &&
            item.href !== "/dashboard/statistiky" &&
            item.href !== "/dashboard/nastaveni"
          );
        }
        if (workshopRole === "advisor") {
          return item.href !== "/dashboard/statistiky" && item.href !== "/dashboard/nastaveni";
        }
        return true;
      }),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <aside className="flex h-full w-full lg:w-[240px] flex-shrink-0 flex-col overflow-y-auto border-r border-gray-100 bg-white">
      <div className="flex items-center justify-between border-b border-gray-100 px-6 py-5 pb-4">
        <Link href="/dashboard" onClick={onNavigate} className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-brand-600" />
          <p className="text-base font-bold text-brand-600">MechaniQ</p>
        </Link>
        {showCloseButton ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít menu"
            className="rounded-lg p-1.5 text-ink-secondary hover:bg-gray-100 hover:text-gray-800"
          >
            <X className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <nav className="flex flex-1 flex-col px-3 py-4">
        {visibleSections.map((section, sectionIndex) => (
          <div key={section.label ?? `section-${sectionIndex}`} className={cn(sectionIndex > 0 && "mt-2")}>
            {section.label ? (
              <p className="mb-1 mt-4 px-3 text-[10px] font-semibold uppercase tracking-widest text-ink-tertiary">
                {section.label}
              </p>
            ) : null}
            <div className="flex flex-col gap-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isActivePath(pathname, item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "flex min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-ink-secondary transition-all duration-150 hover:bg-gray-100 hover:text-gray-800",
                      active && "bg-brand-50/70 font-semibold text-brand-600"
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon className={cn("h-5 w-5 shrink-0", active ? "text-brand-600" : "text-ink-tertiary")} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      {workshopRole !== "owner" ? (
        <div className="border-t border-gray-100 px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-tertiary">Role v týmu</p>
          <p className="mt-0.5 text-xs font-semibold text-brand-700">{ROLE_BADGE_LABELS[workshopRole]}</p>
        </div>
      ) : null}
    </aside>
  );
}
