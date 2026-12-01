"use client";

import type { HubLanguage } from "@portfolio/core";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { HubDictionary } from "@/i18n/types";

export interface AppSummaryOption {
  id: number;
  companyName: string;
  position: string;
  date: string;
}

export interface EmailInboxSeed {
  applicationId?: number;
  file?: File;
}

interface HubContextValue {
  lang: HubLanguage;
  dict: HubDictionary;
  theme: "light" | "dark";
  toggleTheme: () => void;
  appsSummary: AppSummaryOption[];
  createAppOpen: boolean;
  openCreateApplication: () => void;
  closeCreateApplication: () => void;
  createActivityOpen: boolean;
  openCreateActivity: () => void;
  closeCreateActivity: () => void;
  commandPaletteOpen: boolean;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  shortcutsOpen: boolean;
  openShortcuts: () => void;
  closeShortcuts: () => void;
  emailInboxOpen: boolean;
  emailInboxSeed: EmailInboxSeed | null;
  openEmailInbox: (seed?: EmailInboxSeed) => void;
  closeEmailInbox: () => void;
}

const HubUIContext = createContext<HubContextValue | null>(null);

export function HubProvider({
  lang,
  dict,
  appsSummary,
  children,
}: {
  lang: HubLanguage;
  dict: HubDictionary;
  appsSummary: AppSummaryOption[];
  children: ReactNode;
}) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [createAppOpen, setCreateAppOpen] = useState(false);
  const [createActivityOpen, setCreateActivityOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [emailInboxOpen, setEmailInboxOpen] = useState(false);
  const [emailInboxSeed, setEmailInboxSeed] = useState<EmailInboxSeed | null>(
    null,
  );

  useEffect(() => {
    const isDark = document.documentElement.classList.contains("dark");
    setTheme(isDark ? "dark" : "light");
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("hub-theme", next);
      } catch {
        // Ignore storage errors in restricted environments.
      }
      return next;
    });
  }, []);

  const openEmailInbox = useCallback((seed?: EmailInboxSeed) => {
    setEmailInboxSeed(seed ?? null);
    setEmailInboxOpen(true);
  }, []);

  const closeEmailInbox = useCallback(() => {
    setEmailInboxOpen(false);
    setEmailInboxSeed(null);
  }, []);

  const value = useMemo<HubContextValue>(
    () => ({
      lang,
      dict,
      theme,
      toggleTheme,
      appsSummary,
      createAppOpen,
      openCreateApplication: () => setCreateAppOpen(true),
      closeCreateApplication: () => setCreateAppOpen(false),
      createActivityOpen,
      openCreateActivity: () => setCreateActivityOpen(true),
      closeCreateActivity: () => setCreateActivityOpen(false),
      commandPaletteOpen,
      openCommandPalette: () => setCommandPaletteOpen(true),
      closeCommandPalette: () => setCommandPaletteOpen(false),
      shortcutsOpen,
      openShortcuts: () => setShortcutsOpen(true),
      closeShortcuts: () => setShortcutsOpen(false),
      emailInboxOpen,
      emailInboxSeed,
      openEmailInbox,
      closeEmailInbox,
    }),
    [
      lang,
      dict,
      theme,
      toggleTheme,
      appsSummary,
      createAppOpen,
      createActivityOpen,
      commandPaletteOpen,
      shortcutsOpen,
      emailInboxOpen,
      emailInboxSeed,
      openEmailInbox,
      closeEmailInbox,
    ],
  );

  return (
    <HubUIContext.Provider value={value}>{children}</HubUIContext.Provider>
  );
}

export function useHubUI() {
  const ctx = useContext(HubUIContext);
  if (!ctx) throw new Error("useHubUI must be used inside HubProvider");
  return ctx;
}
