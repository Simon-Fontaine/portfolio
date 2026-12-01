"use client";

import type {
  BackupHealth,
  BackupImportPreview,
  HubLanguage,
} from "@portfolio/core";
import {
  Badge,
  Button,
  Input,
  Panel,
  Select,
  Table,
  TableContainer,
  Td,
  Textarea,
  Th,
  useToast,
} from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  runDailyBackupAction,
  runWeeklyBackupAction,
  updateSettingsAction,
} from "@/actions/hub-actions";
import { formatBytes } from "./badges";
import { useHubUI } from "./hub-context";

export interface HubSettingsData {
  ownerName: string;
  ownerIntro: string;
  ownerSince: string | null;
  staleAfterDays: number;
  defaultLanguage: HubLanguage;
  backupMirrorDir: string | null;
}

export interface SnapshotItem {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
}

export function SettingsView({
  settings,
  backupHealth,
  snapshots,
}: {
  settings: HubSettingsData;
  backupHealth: BackupHealth;
  snapshots: SnapshotItem[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { dict } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [ownerIntro, setOwnerIntro] = useState(settings.ownerIntro);
  const [ownerSince, setOwnerSince] = useState(settings.ownerSince ?? "");
  const [staleAfterDays, setStaleAfterDays] = useState(
    String(settings.staleAfterDays),
  );
  const [defaultLanguage, setDefaultLanguage] = useState<HubLanguage>(
    settings.defaultLanguage,
  );
  const [backupMirrorDir, setBackupMirrorDir] = useState(
    settings.backupMirrorDir ?? "",
  );

  // Import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] =
    useState<BackupImportPreview | null>(null);
  const [importing, setImporting] = useState(false);

  function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const days = Number.parseInt(staleAfterDays, 10);
      const res = await updateSettingsAction({
        ownerName: ownerName.trim(),
        ownerIntro: ownerIntro.trim(),
        ownerSince: ownerSince.trim() || null,
        staleAfterDays: Number.isFinite(days) ? days : 21,
        defaultLanguage,
        backupMirrorDir: backupMirrorDir.trim() || null,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  function handleDailyBackup() {
    startTransition(async () => {
      const res = await runDailyBackupAction();
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      if (res.data.mirrorError) {
        toast.push({
          message: `${dict.common.saved} (mirror: ${res.data.mirrorError})`,
          tone: "warning",
        });
      } else {
        toast.push({ message: dict.common.saved, tone: "success" });
      }
      router.refresh();
    });
  }

  function handleWeeklyBackup() {
    startTransition(async () => {
      const res = await runWeeklyBackupAction();
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  async function handlePreviewImport() {
    if (!importFile) return;
    setImporting(true);
    try {
      const form = new FormData();
      form.append("file", importFile);
      const res = await fetch("/api/backup/preview", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${json.error || res.statusText}`,
          tone: "danger",
        });
        return;
      }
      setImportPreview(json.preview as BackupImportPreview);
    } finally {
      setImporting(false);
    }
  }

  async function handleConfirmImport() {
    if (!importFile) return;
    setImporting(true);
    try {
      const form = new FormData();
      form.append("file", importFile);
      const res = await fetch("/api/backup/import", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${json.error || res.statusText}`,
          tone: "danger",
        });
        return;
      }
      setImportPreview(null);
      setImportFile(null);
      toast.push({ message: dict.settings.importDone, tone: "success" });
      router.refresh();
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">
          {dict.settings.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {dict.settings.subtitle}
        </p>
      </div>

      {/* Backup Health Banner */}
      <Panel className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-bold">
              {dict.settings.backupHealthTitle}
            </h2>
            <Badge tone={backupHealth.isStale ? "warning" : "success"}>
              {backupHealth.isStale
                ? dict.settings.backupStaleWarning
                : dict.settings.backupHealthy}
            </Badge>
          </div>
        </div>

        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-tile border border-border bg-surface/50 p-3">
            <div className="font-semi text-muted-foreground">
              {dict.settings.lastBackup}
            </div>
            <div className="mt-0.5 font-mono text-sm">
              {backupHealth.lastBackupAt ?? dict.settings.backupNever}
            </div>
          </div>
          <div className="rounded-tile border border-border bg-surface/50 p-3">
            <div className="font-semi text-muted-foreground">
              {dict.settings.lastMirrorBackup}
            </div>
            <div className="mt-0.5 font-mono text-sm">
              {backupHealth.lastMirrorBackupAt ?? dict.settings.backupNever}
            </div>
            {backupHealth.mirrorDir && (
              <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                {backupHealth.mirrorDir}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={handleDailyBackup}
          >
            {dict.settings.runDailyBackup}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={isPending}
            onClick={handleWeeklyBackup}
          >
            {dict.settings.runWeeklyBackup}
          </Button>
          <a href="/api/backup/json">
            <Button type="button" size="sm" variant="secondary">
              {dict.settings.downloadJson}
            </Button>
          </a>
          <a href="/api/backup/zip">
            <Button type="button" size="sm" variant="secondary">
              {dict.settings.downloadZip}
            </Button>
          </a>
        </div>
      </Panel>

      {/* Profile & Preferences Form */}
      <Panel className="p-5">
        <h2 className="mb-4 font-display text-lg font-bold">
          {dict.settings.profileSection}
        </h2>
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-owner"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.settings.ownerName}
              </label>
              <Input
                id="set-owner"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="set-since"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.settings.ownerSince}
              </label>
              <Input
                id="set-since"
                value={ownerSince}
                onChange={(e) => setOwnerSince(e.target.value)}
                placeholder="YYYY-MM-DD"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="set-intro"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.settings.ownerIntro}
            </label>
            <Textarea
              id="set-intro"
              value={ownerIntro}
              onChange={(e) => setOwnerIntro(e.target.value)}
              className="min-h-16"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-stale"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.settings.staleAfterDays}
              </label>
              <Input
                id="set-stale"
                type="number"
                min={1}
                max={365}
                value={staleAfterDays}
                onChange={(e) => setStaleAfterDays(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="set-lang"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.settings.defaultLanguage}
              </label>
              <Select
                id="set-lang"
                value={defaultLanguage}
                onChange={(e) =>
                  setDefaultLanguage(e.target.value as HubLanguage)
                }
              >
                <option value="fr">Français (FR)</option>
                <option value="en">English (EN)</option>
              </Select>
            </div>
          </div>

          <div>
            <label
              htmlFor="set-mirror"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.settings.backupMirrorDir}
            </label>
            <Input
              id="set-mirror"
              value={backupMirrorDir}
              onChange={(e) => setBackupMirrorDir(e.target.value)}
              placeholder="C:\Users\...\OneDrive\Backups\JobHub"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {dict.settings.backupMirrorHint}
            </p>
          </div>

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={isPending}>
              {dict.common.save}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Validated Import with Diff Preview */}
      <Panel className="space-y-4 p-5">
        <div>
          <h2 className="font-display text-lg font-bold">
            {dict.settings.importTitle}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {dict.settings.importDesc}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".json,.zip,application/json,application/zip"
            onChange={(e) => {
              setImportFile(e.target.files?.[0] ?? null);
              setImportPreview(null);
            }}
            className="text-sm"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!importFile || importing}
            onClick={handlePreviewImport}
          >
            {dict.settings.importPreviewBtn}
          </Button>
        </div>

        {importPreview && (
          <div className="space-y-3 rounded-tile border border-border bg-surface/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semi">
                Export: {importPreview.exportedAt}
              </span>
              <Badge tone="neutral">
                Files: {importPreview.binaryFilesIncoming} ( +
                {importPreview.binaryFilesNew} new)
              </Badge>
            </div>

            <TableContainer>
              <Table>
                <thead>
                  <tr>
                    <Th>Table</Th>
                    <Th>Before</Th>
                    <Th>Incoming</Th>
                    <Th>+Added</Th>
                    <Th>~Updated</Th>
                    <Th>-Removed</Th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(importPreview.tables).map(([table, diff]) => (
                    <tr key={table} className="group/row">
                      <Td className="font-mono text-xs">{table}</Td>
                      <Td>{diff.before}</Td>
                      <Td>{diff.incoming}</Td>
                      <Td className="text-success font-semi">+{diff.added}</Td>
                      <Td className="font-semi">~{diff.updated}</Td>
                      <Td className="text-danger font-semi">-{diff.removed}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableContainer>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setImportPreview(null)}
              >
                {dict.common.cancel}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={importing}
                onClick={handleConfirmImport}
              >
                {dict.settings.importConfirmBtn}
              </Button>
            </div>
          </div>
        )}
      </Panel>

      {/* Snapshots History */}
      {snapshots.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">
            {dict.settings.snapshotsTitle} ({snapshots.length})
          </h2>
          <TableContainer>
            <Table>
              <thead>
                <tr>
                  <Th>Snapshot</Th>
                  <Th>Size</Th>
                  <Th>Modified</Th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((snap) => (
                  <tr key={snap.name} className="group/row">
                    <Td className="font-mono text-xs">{snap.name}</Td>
                    <Td className="font-mono text-xs">
                      {formatBytes(snap.sizeBytes)}
                    </Td>
                    <Td className="font-mono text-xs text-muted-foreground">
                      {snap.modifiedAt}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        </section>
      )}
    </div>
  );
}
