import { createFileRoute } from "@tanstack/react-router";

import { container } from "../../components/home/section.tsx";
import { textLink } from "../../components/ui/links.tsx";
import { ui } from "../../content/ui.ts";
import { profile } from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import { pageHead } from "../../lib/seo.ts";

export const Route = createFileRoute("/$locale/privacy")({
  head: ({ params }) => {
    const locale = params.locale as Locale;
    return pageHead({
      locale,
      path: "/privacy",
      title: `${ui[locale].privacy.title} | ${profile.name}`,
      description: ui[locale].privacy.description,
    });
  },
  component: Privacy,
});

function Privacy() {
  const locale = Route.useParams().locale as Locale;
  const t = ui[locale].privacy;
  const { email } = profile.contact;
  const more = [
    { href: t.authorityUrl, label: t.authority },
    { href: "https://www.cloudflare.com/privacypolicy/", label: t.host },
    { href: `mailto:${email}`, label: email },
  ];

  return (
    <article className={`${container} py-12 sm:py-20`}>
      <div className="max-w-2xl">
        <h1 className="text-4xl font-bold sm:text-5xl">{t.title}</h1>
        <p className="mt-5 text-lg text-ink-2">{t.intro}</p>
        {[t.owner, t.preferences, t.hosting, t.links, t.rights].map((block) => (
          <section key={block.title} className="mt-10">
            <h2 className="text-2xl font-bold">{block.title}</h2>
            <p className="mt-3 text-ink-2">{block.text}</p>
          </section>
        ))}
        <section className="mt-10">
          <h2 className="text-2xl font-bold">{t.more}</h2>
          <ul className="mt-3">
            {more.map((link) => (
              <li key={link.href}>
                <a href={link.href} className={`inline-block py-1 ${textLink}`}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </article>
  );
}
