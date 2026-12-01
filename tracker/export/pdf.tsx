/**
 * The report as a PDF: A4 landscape, in the same sober style and font as the
 * CVs and cover letters (documents/render/theme.ts), so it reads as part of
 * the same set. Rows never split across pages; every page is numbered.
 */

import { grey, ink, noLigatures } from "@portfolio/documents/render/theme";
import {
  Document,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import { formatDate } from "../dates";
import { periodLabel, type Report, UNCERTAIN_NOTE } from "../report";

const line = "#bbbbbb";
const s = StyleSheet.create({
  // No lineHeight here: on the page (or a wrapping View) it stops react-pdf
  // from drawing the page number, or spaces every line out.
  page: {
    fontFamily: "Source Sans",
    fontSize: 8.5,
    color: ink,
    fontFeatureSettings: noLigatures,
    paddingTop: 32,
    paddingBottom: 40,
    paddingHorizontal: 32,
  },
  title: { fontSize: 15, fontWeight: 700, lineHeight: 1.2, marginBottom: 4 },
  name: { fontSize: 10.5, fontWeight: 600 },
  muted: { color: grey },
  summary: { marginTop: 8, marginBottom: 4 },
  bullet: { flexDirection: "row", marginBottom: 1 },
  section: { fontSize: 11, fontWeight: 700, marginTop: 12, marginBottom: 4 },
  row: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: line,
    paddingVertical: 3,
  },
  head: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: ink,
    paddingBottom: 2,
    fontWeight: 600,
  },
  cell: { paddingRight: 5 },
  // Only "right": a dynamic text with both sides set is measured empty and not drawn.
  pageNumber: {
    position: "absolute",
    bottom: 18,
    right: 32,
    color: grey,
    fontSize: 7.5,
  },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 32,
    right: 32,
    color: grey,
    fontSize: 7.5,
  },
});

/**
 * A line of text. A long word (a link, a reference) would overflow its column,
 * since words are never hyphenated: such a line is cut after spaces and / ? & =
 * (or every 24 characters at worst) into lines that fit the narrowest column.
 */
const LONG_WORD = /\S{25,}/;
const WIDTH = 24;

export function splitLongLine(text: string): string[] {
  if (!LONG_WORD.test(text)) return [text];
  const pieces = text
    .split(/(?<=[\s/?&=])/)
    .flatMap((piece) => piece.match(new RegExp(`.{1,${WIDTH}}`, "gs")) ?? []);
  const lines = [""];
  for (const piece of pieces) {
    const last = lines.length - 1;
    if (lines[last] && (lines[last] + piece).trimEnd().length > WIDTH)
      lines.push(piece);
    else lines[last] += piece;
  }
  return lines.map((line) => line.trimEnd());
}

function Line({ text }: { text: string }) {
  return splitLongLine(text).map((line, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one string, in order
    <Text key={i}>{line}</Text>
  ));
}

type Column = { label: string; width: string };

function Table({
  columns,
  rows,
}: {
  columns: Column[];
  rows: (string | string[])[][];
}) {
  return (
    <View>
      <View style={s.head} wrap={false}>
        {columns.map((c) => (
          <Text key={c.label} style={[s.cell, { width: c.width }]}>
            {c.label}
          </Text>
        ))}
      </View>
      {rows.map((row, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static rows, never reordered
        <View key={r} style={s.row} wrap={false}>
          {row.map((value, i) => (
            <View
              key={columns[i].label}
              style={[s.cell, { width: columns[i].width }]}
            >
              {Array.isArray(value) ? (
                value.map((item, j) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines may repeat, never reordered
                  <Line key={j} text={item} />
                ))
              ) : (
                <Line text={value} />
              )}
            </View>
          ))}
        </View>
      ))}
      {rows.length === 0 && (
        <Text style={[s.muted, { marginTop: 4 }]}>
          Aucune sur cette période.
        </Text>
      )}
    </View>
  );
}

export function ReportDocument({ report }: { report: Report }) {
  const subtitle = `Période ${periodLabel(report.period)} · établi le ${formatDate(report.generated)}`;
  return (
    <Document
      title={`Relevé des démarches de recherche d'emploi – ${report.owner.name}`}
      author={report.owner.name}
      subject={subtitle}
      language="fr"
    >
      <Page size="A4" orientation="landscape" style={s.page}>
        <Text style={s.title}>
          Relevé de mes démarches de recherche d'emploi
        </Text>
        <Text style={s.name}>{report.owner.name}</Text>
        {report.owner.intro && (
          <Text style={s.muted}>{report.owner.intro}</Text>
        )}
        <Text style={s.muted}>{subtitle}</Text>
        <View style={s.summary}>
          {report.summary.map((item) => (
            <View key={item} style={s.bullet}>
              <Text style={{ width: 10 }}>•</Text>
              <Text>{item}</Text>
            </View>
          ))}
        </View>

        <Text style={s.section} minPresenceAhead={40}>
          Candidatures
        </Text>
        <Table
          columns={[
            { label: "N°", width: "3%" },
            { label: "Date", width: "7%" },
            { label: "Entreprise", width: "14%" },
            { label: "Poste", width: "14%" },
            { label: "Type, canal", width: "11%" },
            { label: "Accusé", width: "7%" },
            { label: "Réponse", width: "7%" },
            { label: "Statut", width: "9%" },
            { label: "Suivi", width: "28%" },
          ]}
          rows={report.applications.map((r) => [
            String(r.number),
            formatDate(r.date),
            [r.company, ...[r.location, r.contact].filter(Boolean)],
            [r.position, ...(r.reference ? [`Réf. ${r.reference}`] : [])],
            [r.kind, ...(r.channel ? [r.channel] : [])],
            formatDate(r.acknowledged) || "–",
            formatDate(r.responded) || "–",
            r.status,
            r.timeline.length ? r.timeline : ["–"],
          ])}
        />

        <Text style={s.section} minPresenceAhead={40}>
          Autres démarches
        </Text>
        <Table
          columns={[
            { label: "Date", width: "7%" },
            { label: "Organisme", width: "17%" },
            { label: "Démarche", width: "22%" },
            { label: "Détail", width: "32%" },
            { label: "Suite, résultat", width: "22%" },
          ]}
          rows={report.activities.map((r) => [
            formatDate(r.date),
            r.organisation,
            r.title,
            r.detail,
            r.outcome,
          ])}
        />
        {report.hasUncertainDates && (
          <Text style={[s.muted, { marginTop: 8 }]}>{UNCERTAIN_NOTE}</Text>
        )}
        <Text style={s.footer} fixed>
          {report.owner.name} · {subtitle}
        </Text>
        <Text
          style={s.pageNumber}
          fixed
          render={({ pageNumber, totalPages }) =>
            `Page ${pageNumber} / ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

export const renderReportPdf = (report: Report) =>
  renderToBuffer(<ReportDocument report={report} />);
