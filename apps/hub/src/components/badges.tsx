"use client";

import type { ApplicationStatus, DocumentProvenance } from "@portfolio/core";
import { Badge, type BadgeTone } from "@portfolio/ui";
import type { HubDictionary } from "@/i18n/types";

const STATUS_TONES: Record<ApplicationStatus, BadgeTone> = {
  draft: "outline",
  sent: "accent",
  in_progress: "warning",
  on_hold: "neutral",
  offer: "success",
  accepted: "success",
  rejected: "danger",
  declined: "neutral",
  withdrawn: "neutral",
  no_response: "neutral",
  undelivered: "danger",
};

const PROVENANCE_TONES: Record<DocumentProvenance, BadgeTone> = {
  original: "success",
  reconstructed: "warning",
  missing: "danger",
};

export function StatusBadge({
  status,
  dict,
  className,
}: {
  status: ApplicationStatus;
  dict: HubDictionary;
  className?: string;
}) {
  return (
    <Badge tone={STATUS_TONES[status]} className={className}>
      {dict.statuses[status]}
    </Badge>
  );
}

export function ProvenanceBadge({
  provenance,
  dict,
  title,
  className,
}: {
  provenance: DocumentProvenance;
  dict: HubDictionary;
  title?: string;
  className?: string;
}) {
  return (
    <Badge
      tone={PROVENANCE_TONES[provenance]}
      title={title}
      className={className}
    >
      {dict.provenance[provenance]}
    </Badge>
  );
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatShortDate(
  date: string,
  precision: string = "day",
  uncertain = false,
): string {
  const suffix = uncertain ? " ?" : "";
  if (precision === "day" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, m, d] = date.split("-");
    return `${d}/${m}/${y}${suffix}`;
  }
  if (precision === "month" && /^\d{4}-\d{2}$/.test(date)) {
    const [y, m] = date.split("-");
    return `${m}/${y}${suffix}`;
  }
  return `${date}${suffix}`;
}
