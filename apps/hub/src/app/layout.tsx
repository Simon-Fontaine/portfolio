import { listApplications } from "@portfolio/core";
import { ToastProvider } from "@portfolio/ui";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HubProvider } from "@/components/hub-context";
import { HubShell } from "@/components/hub-shell";
import { getDictionary } from "@/i18n";
import { getHub, getHubLanguage } from "@/lib/db";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Recherche d'emploi — Hub local",
  robots: { index: false, follow: false },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('hub-theme');var isDark=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',isDark);document.documentElement.setAttribute('data-theme',isDark?'dark':'light');}catch(e){}})();`;

export default function HubLayout({ children }: { children: ReactNode }) {
  const ctx = getHub();
  const lang = getHubLanguage();
  const dict = getDictionary(lang);
  const appsSummary = listApplications(ctx, { includeArchived: true }).map(
    (app) => ({
      id: app.id,
      companyName: app.companyName,
      position: app.position,
      date: app.date,
    }),
  );

  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static inline script prevents dark-mode FOUC */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ToastProvider>
          <HubProvider lang={lang} dict={dict} appsSummary={appsSummary}>
            <HubShell>{children}</HubShell>
          </HubProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
