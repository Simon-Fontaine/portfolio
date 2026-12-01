"use client";

import type { ForemReport } from "@portfolio/core";
import {
  Badge,
  Button,
  Input,
  Panel,
  Table,
  TableContainer,
  Td,
  Th,
} from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useHubUI } from "./hub-context";

export function ForemView({
  report,
  ownerSince,
  today,
}: {
  report: ForemReport;
  ownerSince: string | null;
  today: string;
}) {
  const router = useRouter();
  const { dict } = useHubUI();
  const [from, setFrom] = useState(report.period.from);
  const [to, setTo] = useState(report.period.to);

  function goPeriod(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    router.push(
      `/forem?from=${encodeURIComponent(nextFrom)}&to=${encodeURIComponent(nextTo)}`,
    );
  }

  function applyLast30d() {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 30);
    goPeriod(d.toISOString().slice(0, 10), today);
  }

  function applyThisMonth() {
    goPeriod(`${today.slice(0, 7)}-01`, today);
  }

  const query = `from=${encodeURIComponent(report.period.from)}&to=${encodeURIComponent(report.period.to)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            {dict.forem.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {dict.forem.subtitle}
          </p>
        </div>
        <Badge tone="accent">{dict.forem.alwaysFrenchNote}</Badge>
      </div>

      {/* Period Picker & Download Bar */}
      <Panel className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          {ownerSince && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => goPeriod(ownerSince, today)}
            >
              {dict.forem.presetSince} ({ownerSince})
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={applyLast30d}
          >
            {dict.forem.preset30d}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={applyThisMonth}
          >
            {dict.forem.presetMonth}
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            goPeriod(from, to);
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <div>
            <label
              htmlFor="forem-from"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.forem.from}
            </label>
            <Input
              id="forem-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-40"
            />
          </div>
          <div>
            <label
              htmlFor="forem-to"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.forem.to}
            </label>
            <Input
              id="forem-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-40"
            />
          </div>
          <Button type="submit" size="sm" variant="secondary">
            {dict.forem.applyPeriod}
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <a href={`/api/export/forem.pdf?${query}`}>
            <Button type="button" size="sm">
              {dict.forem.downloadPdf}
            </Button>
          </a>
          <a href={`/api/export/forem.xlsx?${query}`}>
            <Button type="button" size="sm" variant="secondary">
              {dict.forem.downloadXlsx}
            </Button>
          </a>
          <a href={`/api/export/proof-bundle.zip?${query}`}>
            <Button type="button" size="sm" variant="secondary">
              {dict.forem.downloadBundle}
            </Button>
          </a>
        </div>
        <p className="text-xs text-muted-foreground">
          {dict.forem.provenanceBundleNote}
        </p>
      </Panel>

      {/* French Summary */}
      <Panel className="space-y-2 p-5">
        <div className="font-display text-base font-bold">
          {report.owner.name} — {report.periodText}
        </div>
        <ul className="list-disc pl-5 text-sm space-y-1">
          {report.summary.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Panel>

      {/* Weekly Breakdown */}
      {report.weekly.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">
            {dict.forem.weeklyTitle}
          </h2>
          <TableContainer>
            <Table>
              <thead>
                <tr>
                  <Th>{dict.forem.weekCol}</Th>
                  <Th>{dict.forem.appsCol}</Th>
                  <Th>{dict.forem.actsCol}</Th>
                </tr>
              </thead>
              <tbody>
                {report.weekly.map((w) => (
                  <tr key={w.week} className="group/row">
                    <Td className="font-semi">{w.label}</Td>
                    <Td>{w.applications}</Td>
                    <Td>{w.activities}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        </section>
      )}

      {/* Applications Preview */}
      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold">
          {dict.forem.appsPreview} ({report.applications.length})
        </h2>
        <TableContainer>
          <Table>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>Date</Th>
                <Th>Entreprise</Th>
                <Th>Poste</Th>
                <Th>Statut</Th>
                <Th>Suivi</Th>
              </tr>
            </thead>
            <tbody>
              {report.applications.map((r) => (
                <tr key={r.id} className="group/row">
                  <Td className="font-mono text-xs">{r.number}</Td>
                  <Td className="whitespace-nowrap font-mono text-xs">
                    {r.dateFormatted}
                  </Td>
                  <Td className="font-semi">{r.company}</Td>
                  <Td>{r.position || r.kind}</Td>
                  <Td className="text-xs">{r.status}</Td>
                  <Td className="text-xs text-muted-foreground">
                    {r.timeline.length > 0 ? r.timeline.join(" · ") : "—"}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableContainer>
      </section>

      {/* Activities Preview */}
      {report.activities.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">
            {dict.forem.actsPreview} ({report.activities.length})
          </h2>
          <TableContainer>
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Type</Th>
                  <Th>Organisme</Th>
                  <Th>Démarche</Th>
                  <Th>Suite / résultat</Th>
                </tr>
              </thead>
              <tbody>
                {report.activities.map((a) => (
                  <tr key={a.id} className="group/row">
                    <Td className="whitespace-nowrap font-mono text-xs">
                      {a.dateFormatted}
                    </Td>
                    <Td className="text-xs">{a.kind}</Td>
                    <Td className="font-semi">{a.organisation}</Td>
                    <Td>{a.title}</Td>
                    <Td className="text-xs text-muted-foreground">
                      {a.outcome || "—"}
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
