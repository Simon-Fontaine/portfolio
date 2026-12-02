import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/bricolage-grotesque/wght.css";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/400-italic.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/source-sans-3/700.css";
import "./globals.css";
import type { Metadata } from "next";
import { Toaster } from "~/components/overlays";

export const metadata: Metadata = {
  title: { default: "Carnet", template: "%s · Carnet" },
  robots: { index: false, follow: false },
};

// Every page reads the data at request time.
export const dynamic = "force-dynamic";

/** Applies the chosen theme before the first paint (no flash). */
const themeScript = `(function(){try{var t=localStorage.getItem("carnet-theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className="print:bg-paper" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own static script */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-bg font-sans text-base text-ink antialiased print:bg-paper">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
