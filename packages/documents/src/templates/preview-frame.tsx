"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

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
 * WYSIWYG A4 paper preview frame for the Document Studio.
 * Renders the exact same Tailwind template used by Playwright PDF export and
 * reports live 1-page fit measurements as the user edits.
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

  const pad = PRESET_PADDING[preset];

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => {
      const next = computePageFit(el.scrollHeight, preset);
      setFit(next);
      onFitChange?.(next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    void document.fonts?.ready.then(measure);
    measure();
    return () => observer.disconnect();
  }, [preset, onFitChange]);

  return (
    <div className="relative overflow-auto">
      <div
        style={{
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: "top left",
          width: "210mm",
          minHeight: "297mm",
        }}
        className={`relative bg-white shadow-md ring-1 ring-border print:w-full print:min-h-0 print:p-0 print:shadow-none print:ring-0 ${pad.className}`}
      >
        <div ref={contentRef}>{children}</div>
        {!fit.fitsOnePage && (
          <div
            aria-hidden="true"
            style={{ top: "297mm" }}
            className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-danger print:hidden"
          />
        )}
      </div>
    </div>
  );
}
