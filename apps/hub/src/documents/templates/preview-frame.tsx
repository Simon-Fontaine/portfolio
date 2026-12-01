"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

export type A4Preset = "cv" | "letter";

/**
 * Printable content area height on A4 (297mm ≈ 841.89pt) minus `@page` top & bottom margins.
 * 1pt = 96/72 px = 4/3 px.
 */
export const A4_HEIGHT_PT = 841.89;
export const PRESET_PADDING: Record<
  A4Preset,
  { topPt: number; bottomPt: number; xPt: number; className: string }
> = {
  cv: {
    topPt: 28,
    bottomPt: 18,
    xPt: 36,
    className: "px-[36pt] pt-[28pt] pb-[18pt]",
  },
  letter: {
    topPt: 36,
    bottomPt: 36,
    xPt: 56,
    className: "px-[56pt] py-[36pt]",
  },
};

export interface PageFitState {
  fitsOnePage: boolean;
  usedRatio: number;
  overflowPx: number;
  maxContentPx: number;
  contentHeightPx: number;
  /** Labels (`data-entry`) of the elements that do not end on page 1. */
  overflowing?: string[];
}

export function maxPrintableHeightPx(preset: A4Preset): number {
  const pad = PRESET_PADDING[preset];
  return ((A4_HEIGHT_PT - pad.topPt - pad.bottomPt) * 96) / 72;
}

export function computePageFit(
  contentHeightPx: number,
  preset: A4Preset,
): PageFitState {
  const maxContentPx = maxPrintableHeightPx(preset);
  const overflowPx = Math.max(0, Math.ceil(contentHeightPx - maxContentPx));
  return {
    fitsOnePage: overflowPx <= 1,
    usedRatio: contentHeightPx / maxContentPx,
    overflowPx,
    maxContentPx,
    contentHeightPx,
  };
}

/**
 * A4 paper preview: renders the same Tailwind template as the PDF and reports,
 * after every render, whether it fits on one page and which entries do not.
 * `scale` shrinks the paper; the frame takes the scaled size in the layout.
 */
export function A4PreviewFrame({
  preset,
  scale = 1,
  onFitChange,
  children,
}: {
  preset: A4Preset;
  scale?: number;
  onFitChange?: (fit: PageFitState) => void;
  children: ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<PageFitState>(() => computePageFit(0, preset));
  const lastKey = useRef("");
  const onFit = useRef(onFitChange);
  onFit.current = onFitChange;
  const pad = PRESET_PADDING[preset];

  const measure = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    const next = computePageFit(el.scrollHeight, preset);
    if (!next.fitsOnePage) {
      const top = el.getBoundingClientRect().top;
      const ratio = el.getBoundingClientRect().height / el.offsetHeight || 1;
      next.overflowing = Array.from(
        el.querySelectorAll<HTMLElement>("[data-entry]"),
      )
        .filter(
          (node) =>
            (node.getBoundingClientRect().bottom - top) / ratio >
            next.maxContentPx + 1,
        )
        .map((node) => node.dataset.entry ?? "");
    }
    const key = JSON.stringify([
      next.overflowPx,
      next.contentHeightPx,
      next.overflowing,
    ]);
    if (key === lastKey.current) return;
    lastKey.current = key;
    setFit(next);
    onFit.current?.(next);
  }, [preset]);

  // After every render (content changes) and when fonts or size settle.
  useEffect(() => {
    measure();
  });
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div
      className="relative"
      style={{
        width: `calc(210mm * ${scale})`,
        height: `calc(max(297mm, ${Math.ceil(fit.contentHeightPx + ((pad.topPt + pad.bottomPt) * 4) / 3)}px) * ${scale})`,
      }}
    >
      <div
        style={{
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: "top left",
          width: "210mm",
          minHeight: "297mm",
        }}
        className={`print-document absolute top-0 left-0 bg-white text-left shadow-md ring-1 ring-border ${pad.className}`}
      >
        <div ref={contentRef}>{children}</div>
        {!fit.fitsOnePage && (
          <div
            aria-hidden="true"
            style={{ top: "297mm" }}
            className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-danger"
          >
            <span className="absolute right-2 -top-6 rounded bg-danger px-1.5 text-xs text-white">
              fin de la page 1
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
