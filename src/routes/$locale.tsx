import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";

import { isLocale } from "../lib/i18n.ts";

export const Route = createFileRoute("/$locale")({
  // Only /fr and /en exist.
  beforeLoad: ({ params }) => {
    if (!isLocale(params.locale)) throw notFound();
  },
  component: Outlet,
});
