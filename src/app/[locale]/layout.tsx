import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Consent } from "@/components/consent";
import { Journey } from "@/components/journey";
import { SiteFooter } from "@/components/site-footer";
import { buttonClass } from "@/components/ui";
import { isLocale, locales } from "@/i18n/config";
import { cn } from "@/lib/cn";
import { getContent } from "@/lib/content";
import { cvHref } from "@/lib/cv";
import { splitHeadline } from "@/lib/format";
import { alternates, openGraphLocales, sectionIds, siteUrl } from "@/lib/site";
import { themeScript } from "@/lib/theme";
import { fontVariables } from "../fonts";
import "../globals.css";

// Only /fr and /en exist: any other first segment is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf8" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1917" },
  ],
};

export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { profile: p, t } = getContent(locale);
  const title = `${p.name} | ${splitHeadline(p.headline).role}`;
  return {
    metadataBase: siteUrl,
    title: { default: title, template: `%s | ${p.name}` },
    description: p.summary,
    applicationName: `${p.name} – ${t.meta.siteName}`,
    authors: [{ name: p.name, url: siteUrl.href }],
    creator: p.name,
    alternates: alternates(locale),
    openGraph: {
      type: "profile",
      firstName: p.name.split(" ")[0],
      lastName: p.name.split(" ").slice(1).join(" "),
      siteName: `${p.name} – ${t.meta.siteName}`,
      title,
      description: p.summary,
      url: `/${locale}`,
      ...openGraphLocales(locale),
    },
    twitter: { card: "summary_large_image", title, description: p.summary },
    formatDetection: { telephone: false },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = getContent(locale);
  const { profile: p, t } = content;

  return (
    <html
      lang={locale}
      className={cn(
        fontVariables,
        // Anchors land below the top bar, and above the analytics card while it shows.
        "scroll-smooth scroll-pt-[calc(var(--spacing-topbar)+1.25rem)] scroll-pb-[var(--consent-space,0px)] motion-reduce:scroll-auto xl:scroll-pt-6",
        // The page does not scroll behind the open menu.
        "has-[dialog[open]]:overflow-hidden",
      )}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static theme bootstrap (no user input), must run before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-svh flex-col bg-background pb-[var(--consent-space,0px)] font-sans text-body text-foreground antialiased">
        <a
          href="#main"
          className={buttonClass("primary", {
            className:
              "fixed top-2 left-2 z-50 -translate-y-24 focus:translate-y-0",
          })}
        >
          {t.nav.skip}
        </a>
        <Consent
          privacyHref={`/${locale}/privacy#analytics`}
          labels={t.consent}
        />
        <Journey
          locale={locale}
          name={p.name}
          steps={(["top", ...sectionIds] as const).map((id) => ({
            id,
            label: t.navItems[id],
          }))}
          cv={{ href: cvHref(locale), label: t.actions.downloadCv }}
          labels={{
            nav: t.nav.label,
            open: t.nav.open,
            close: t.nav.close,
            menu: t.nav.menu,
            theme: t.theme.toggle,
            language: t.nav.language,
          }}
        />
        <div className="flex flex-1 flex-col xl:pl-rail print:pl-0">
          <main id="main" tabIndex={-1} className="flex-1">
            {children}
          </main>
          <SiteFooter content={content} />
        </div>
      </body>
    </html>
  );
}
