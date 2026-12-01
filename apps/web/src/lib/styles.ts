/** Shared Tailwind utility compositions for the public portfolio. */
export const containerPage =
  "mx-auto w-full max-w-[64rem] px-[clamp(1.25rem,5vw,3.5rem)]";

export const readingColumn = "max-w-[42rem]";

export const metaText = "text-[0.9375rem] text-muted-foreground";

export const subheadText =
  "font-display text-[1.25rem] font-bold tracking-[-0.02em]";

export const linkText =
  "underline decoration-2 underline-offset-[0.2em] decoration-[color-mix(in_oklch,var(--accent)_40%,transparent)] transition-[text-decoration-color] duration-120 ease-linear hover:decoration-accent [&_svg]:ml-[0.2em] [&_svg]:inline-block [&_svg]:size-[1em] [&_svg]:align-[-0.12em] [&_svg]:text-accent";

export const bulletList =
  "grid gap-[0.55rem] [&_li]:relative [&_li]:pl-5 [&_li]:before:absolute [&_li]:before:top-[0.62em] [&_li]:before:left-[0.125rem] [&_li]:before:size-[0.4375rem] [&_li]:before:rounded-full [&_li]:before:bg-accent [&_li]:before:content-['']";

export const inlineList =
  "[&_li]:inline [&_li:not(:last-child)]:after:content-[',_']";

export const brandLink =
  "inline-flex min-h-11 items-center px-3 font-display text-[1.25rem] font-bold tracking-[-0.025em]";

export const definitionRows =
  "[&>div]:grid [&>div]:gap-0.5 [&>div]:border-t-2 [&>div]:border-border [&>div]:py-4 [&>div:first-child]:border-t-0 [&>div:first-child]:pt-0 sm:[&>div]:grid-cols-[13rem_minmax(0,1fr)] sm:[&>div]:gap-6 [&_dt]:font-[650] [&_dd]:text-muted-foreground";
