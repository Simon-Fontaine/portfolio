/** A document's first page, scaled down: the real page, not an icon. */
import type { Profile } from "@/content/types";
import { resolveCv } from "~/lib/cv";
import { resolveLetter } from "~/lib/letter";
import type { Doc } from "~/lib/types";
import { CvPaper, LetterPaper } from "./paper";

const A4_WIDTH_PX = (210 / 25.4) * 96;

export function DocThumb({
  doc,
  profile,
  phone,
  width = 84,
}: {
  doc: Doc;
  profile: Profile;
  phone: string;
  width?: number;
}) {
  const scale = width / A4_WIDTH_PX;
  const source = doc.frozenProfile ?? profile;
  return (
    <div
      aria-hidden="true"
      className="relative shrink-0 overflow-hidden rounded-[3px] bg-paper shadow-[0_0_0_1px_var(--line),0_2px_6px_-2px_rgb(var(--shadow-rgb)/0.15)]"
      style={{ width, height: (width * 297) / 210 }}
    >
      <div
        className="pointer-events-none select-none"
        style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}
      >
        {doc.kind === "cv" ? (
          <CvPaper
            view={resolveCv(doc, source, doc.lang, phone)}
            links={false}
          />
        ) : (
          <LetterPaper view={resolveLetter(doc, source, phone)} links={false} />
        )}
      </div>
    </div>
  );
}
