/**
 * A second navigation or theme switch during a cross-fade skips the first one.
 * That is fine, but nobody handles its `ready` promise (the router does not),
 * so browsers report an error. Handle it for every transition.
 */
export function quietSkippedTransitions() {
  if (typeof document === "undefined" || !document.startViewTransition) return;
  const start = document.startViewTransition.bind(document);
  document.startViewTransition = (update) => {
    const transition = start(update);
    transition.ready.catch(() => {});
    return transition;
  };
}
