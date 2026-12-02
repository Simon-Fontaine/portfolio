"use client";
/**
 * The page on its desk. The A4 sheet is laid out at real size and scaled
 * with a transform, so line breaks are exactly those Chrome prints. After
 * each change the content is measured against the bottom margin: the space
 * left is shown under the page; an overflow is marked on the page itself.
 */
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";
import { Icon } from "~/components/icons";

const MM = 96 / 25.4;
const A4_W = 210 * MM;
const A4_H = 297 * MM;

export interface Fit {
  /** Positive: px of content beyond the bottom margin. Negative: px left. */
  overflow: number;
  /** Blocks (data-block) that end below the bottom margin. */
  blocks: string[];
}

const cm = (px: number) =>
  (Math.abs(px) / MM / 10).toFixed(1).replace(".", ",");

export function Canvas({
  children,
  version,
  onFit,
  containerRef,
  overlay,
}: {
  children: ReactNode;
  /** Changes whenever the content may have changed size. */
  version: string;
  onFit: (fit: Fit) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  overlay?: ReactNode;
}) {
  const page = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [fit, setFit] = useState<Fit & { limit: number; height: number }>({
    overflow: 0,
    blocks: [],
    limit: A4_H,
    height: A4_H,
  });

  // Fit the page to the width of the desk.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const resize = () => {
      const available = container.clientWidth - 96;
      setScale(Math.min(1.2, Math.max(0.5, available / A4_W)));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);

  // Measure the content against the bottom margin.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` tells when to measure
  useLayoutEffect(() => {
    const measure = () => {
      const paper = page.current?.querySelector<HTMLElement>(".paper");
      const body = paper?.querySelector<HTMLElement>(".paper-body");
      if (!paper || !body) return;
      const padding = Number.parseFloat(getComputedStyle(paper).paddingBottom);
      const limit = A4_H - padding;
      const bottom = body.offsetTop + body.offsetHeight;
      const paperTop = paper.getBoundingClientRect().top;
      const ratio = paper.getBoundingClientRect().height / paper.offsetHeight;
      const blocks = [...paper.querySelectorAll<HTMLElement>("[data-block]")]
        .filter(
          (el) =>
            (el.getBoundingClientRect().bottom - paperTop) / ratio >
            limit + 0.5,
        )
        .map((el) => el.dataset.block as string);
      const next = {
        overflow: bottom - limit,
        blocks,
        limit,
        height: Math.max(A4_H, bottom + padding),
      };
      setFit(next);
      onFit(next);
    };
    measure();
    document.fonts.ready.then(measure);
  }, [version, scale]);

  const over = fit.overflow > 0.5;
  return (
    <div
      ref={containerRef}
      className="scrollbar-thin scrollbar-thumb-line-strong relative min-w-0 flex-1 overflow-auto bg-desk"
    >
      <div
        className="mx-auto px-12 pt-10 pb-16"
        style={{ width: A4_W * scale + 96 }}
      >
        <div
          className="relative"
          style={{ width: A4_W * scale, height: fit.height * scale }}
        >
          <div
            ref={page}
            className="absolute top-0 left-0 bg-paper shadow-paper"
            style={{
              width: A4_W,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            {children}
            {over && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-red bg-red/6"
                style={{ top: fit.limit, height: fit.height - fit.limit }}
              >
                <span className="absolute -top-3 right-3 rounded-full bg-red px-2 py-0.5 text-xs font-semibold text-accent-ink">
                  Fin de la page
                </span>
              </div>
            )}
          </div>
        </div>
        <div
          className={cn(
            "mt-4 flex items-center justify-center gap-2 text-sm",
            over ? "font-medium text-red" : "text-ink-3",
          )}
        >
          <Icon name={over ? "warning" : "done"} size="sm" />
          {over
            ? `Dépasse d'une page de ${cm(fit.overflow)} cm : raccourcissez ou retirez ce qui est en rouge.`
            : `Tient sur une page · il reste ${cm(fit.overflow)} cm`}
        </div>
      </div>
      {overlay}
    </div>
  );
}
