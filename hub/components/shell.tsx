"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { channelSuggestions } from "~/lib/vocab";
import { Icon, type IconName } from "./icons";
import { NewApplicationDialog } from "./new-application";
import { cn } from "./ui";

const nav: {
  href: string;
  label: string;
  icon: IconName;
  count?: "today" | "open";
}[] = [
  { href: "/", label: "Aujourd'hui", icon: "today", count: "today" },
  {
    href: "/candidatures",
    label: "Candidatures",
    icon: "applications",
    count: "open",
  },
  { href: "/demarches", label: "Démarches", icon: "activities" },
  { href: "/documents", label: "Documents", icon: "documents" },
  { href: "/profil", label: "Profil", icon: "profile" },
  { href: "/forem", label: "Relevé Forem", icon: "report" },
];

function NavLink({
  href,
  label,
  icon,
  count,
  active,
}: {
  href: string;
  label: string;
  icon: IconName;
  count?: number;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-9 items-center gap-3 rounded-md px-2.5 text-base transition-colors duration-150",
        active
          ? "bg-surface font-medium text-ink shadow-sm"
          : "text-ink-2 hover:bg-hover hover:text-ink",
      )}
    >
      <Icon
        name={icon}
        size={18}
        className={cn(
          "shrink-0",
          active ? "text-accent" : "text-ink-3 group-hover:text-ink-2",
        )}
      />
      <span className="hidden flex-1 truncate lg:inline">{label}</span>
      {count ? (
        <span
          className={cn(
            "hidden min-w-5 rounded-full px-1.5 text-center text-xs font-medium tabular lg:inline",
            active ? "bg-accent-soft text-accent" : "bg-sunken text-ink-3",
          )}
        >
          {count}
        </span>
      ) : null}
    </Link>
  );
}

type Theme = "light" | "dark" | "system";

function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    try {
      setTheme((localStorage.getItem("carnet-theme") as Theme) || "system");
    } catch {
      // private mode: keep the system theme
    }
  }, []);
  const apply = (next: Theme) => {
    setTheme(next);
    try {
      localStorage.setItem("carnet-theme", next);
    } catch {
      // ignore
    }
    const dark =
      next === "dark" ||
      (next === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  };
  const options: { value: Theme; icon: IconName; label: string }[] = [
    { value: "light", icon: "sun", label: "Clair" },
    { value: "dark", icon: "moon", label: "Sombre" },
    { value: "system", icon: "monitor", label: "Comme le système" },
  ];
  return (
    <div className="hidden items-center gap-0.5 rounded-md bg-sunken p-0.5 lg:flex">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          title={option.label}
          aria-label={option.label}
          aria-pressed={theme === option.value}
          onClick={() => apply(option.value)}
          className={cn(
            "flex size-7 items-center justify-center rounded-[5px] transition-colors",
            theme === option.value
              ? "bg-surface text-ink shadow-sm"
              : "text-ink-3 hover:text-ink",
          )}
        >
          <Icon name={option.icon} size={14} />
        </button>
      ))}
    </div>
  );
}

export function Shell({
  children,
  counts,
  companies,
}: {
  children: ReactNode;
  counts: { today: number; open: number };
  companies: string[];
}) {
  const pathname = usePathname();
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const open = () => setCreating(true);
    window.addEventListener("carnet:new-application", open);
    return () => window.removeEventListener("carnet:new-application", open);
  }, []);
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 flex h-dvh w-16 shrink-0 flex-col border-r border-line bg-sunken px-2.5 py-4 lg:w-60 lg:px-3">
        <Link href="/" className="mb-5 flex items-center gap-2.5 px-1.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-ink shadow-sm">
            <Icon name="notebook" size={17} />
          </span>
          <span className="hidden font-display text-lg font-semibold tracking-tight lg:inline">
            Carnet
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setCreating(true)}
          title="Nouvelle candidature"
          className="mb-5 flex h-9 items-center justify-center gap-2 rounded-md bg-accent px-3 font-medium text-accent-ink shadow-sm transition-colors duration-150 hover:bg-accent-hover"
        >
          <Icon name="plus" size={17} />
          <span className="hidden lg:inline">Nouvelle candidature</span>
        </button>
        <nav className="flex flex-col gap-0.5">
          {nav.map((item) => (
            <NavLink
              key={item.href}
              {...item}
              count={item.count ? counts[item.count] : undefined}
              active={isActive(item.href)}
            />
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2">
          <NavLink
            href="/reglages"
            label="Réglages"
            icon="settings"
            active={isActive("/reglages")}
          />
          <ThemeSwitch />
        </div>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
      <datalist id="channel-suggestions">
        {channelSuggestions.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <NewApplicationDialog
        open={creating}
        onClose={() => setCreating(false)}
        companies={companies}
      />
    </div>
  );
}

/** The reading width of every page. */
export function Page({
  children,
  wide,
}: {
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-6 pt-10 pb-16 lg:px-10",
        wide ? "max-w-[1200px]" : "max-w-[1040px]",
      )}
    >
      {children}
    </div>
  );
}
