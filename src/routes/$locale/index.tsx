import { createFileRoute } from "@tanstack/react-router";

import {
  Education,
  Experience,
  Skills,
} from "../../components/home/background.tsx";
import { Contact } from "../../components/home/contact.tsx";
import { Hero } from "../../components/home/hero.tsx";
import { Work } from "../../components/home/work.tsx";
import { headline, profile, site } from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import { pageHead, personJsonLd } from "../../lib/seo.ts";

export const Route = createFileRoute("/$locale/")({
  head: ({ params }) => {
    const locale = params.locale as Locale;
    return {
      ...pageHead({
        locale,
        title: `${profile.name} | ${headline(locale).role}`,
        description: site.pitch[locale],
      }),
      scripts: [personJsonLd(locale)],
    };
  },
  component: Home,
});

function Home() {
  const locale = Route.useParams().locale as Locale;
  return (
    <>
      <Hero locale={locale} />
      <Work locale={locale} />
      <Experience locale={locale} />
      <Skills locale={locale} />
      <Education locale={locale} />
      <Contact locale={locale} />
    </>
  );
}
