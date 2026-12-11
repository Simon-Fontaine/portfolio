import { createRouter } from "@tanstack/react-router";

import { ErrorState, NotFound } from "./components/site/status.tsx";
import { quietSkippedTransitions } from "./lib/view-transitions.ts";
import { routeTree } from "./routeTree.gen";

quietSkippedTransitions();

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    scrollRestorationBehavior: "instant",
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: ErrorState,
    // Cross-fade between pages, not on a jump within one.
    defaultViewTransition: {
      types: ({ pathChanged }) => (pathChanged ? ["page"] : false),
    },
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
