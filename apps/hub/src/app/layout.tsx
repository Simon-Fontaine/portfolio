import { ToastProvider } from "@portfolio/ui";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { getHub } from "@/lib/hub";
import { companyNames, listApplications } from "@/server";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Recherche d'emploi", template: "%s · Recherche d'emploi" },
  robots: { index: false, follow: false },
};

const THEME_INIT = `(function(){try{var t=localStorage.getItem('hub-theme');var d=t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  const ctx = getHub();
  const apps = listApplications(ctx).map(
    ({ id, company, position, status }) => ({
      id,
      company,
      position,
      status,
    }),
  );
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static script, avoids a flash of the wrong theme */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body>
        <ToastProvider>
          <Shell apps={apps} companies={companyNames(ctx)}>
            {children}
          </Shell>
        </ToastProvider>
      </body>
    </html>
  );
}
