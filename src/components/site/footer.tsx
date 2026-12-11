import { Link } from "@tanstack/react-router";

import { ui } from "../../content/ui.ts";
import { profile } from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import { ExternalLink, textLink } from "../ui/links.tsx";

export function Footer({ locale }: { locale: Locale }) {
  const t = ui[locale];
  return (
    <footer data-chrome className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-8 text-meta text-ink-2 sm:px-8">
        {/* The year of the last change, so the page never differs by a clock. */}
        <p>
          © {new Date(profile.updated).getUTCFullYear()} {profile.name}
        </p>
        <nav aria-label={t.footer.links}>
          <ul className="flex flex-wrap gap-x-6">
            {profile.contact.links.map((link) => (
              <li key={link.url}>
                <ExternalLink
                  href={link.url}
                  newTab={t.labels.newTab}
                  className="inline-block py-2"
                >
                  {/linkedin/.test(link.url) ? "LinkedIn" : "GitHub"}
                </ExternalLink>
              </li>
            ))}
            <li>
              <Link
                to="/$locale/privacy"
                params={{ locale }}
                className={`inline-block py-2 ${textLink}`}
              >
                {t.footer.privacy}
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
