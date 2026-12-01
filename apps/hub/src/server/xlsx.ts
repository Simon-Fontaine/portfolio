/**
 * Dependency-free OOXML `.xlsx` writer: A4 landscape print setup,
 * fit-to-1-page-width, repeated print header rows (`_xlnm.Print_Titles`),
 * frozen header row, autofilter, wrapped text, column widths, and real Excel dates.
 */
import { createZip } from "./zip";

export type Cell = string | number | Date | null | undefined;

export interface Sheet {
  name: string;
  heading?: string[];
  columns: { header: string; width: number }[];
  rows: Cell[][];
}

const xmlEscape = (text: string) =>
  text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip invalid XML 1.0 control chars
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const column = (index: number): string =>
  index < 26
    ? String.fromCharCode(65 + index)
    : column(Math.floor(index / 26) - 1) + column(index % 26);

/** Days since 30/12/1899 (Excel's date serial origin). */
const serial = (date: Date) => Math.round(date.getTime() / 86_400_000) + 25_569;

const STYLE = { header: 1, date: 2, text: 3, title: 4, subtitle: 5 };
const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEAE4"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFBFB8AD"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cellXml(ref: string, value: Cell, style: number) {
  if (value === null || value === undefined || value === "")
    return `<c r="${ref}" s="${style}"/>`;
  if (value instanceof Date)
    return `<c r="${ref}" s="${STYLE.date}"><v>${serial(value)}</v></c>`;
  if (typeof value === "number")
    return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

function sheetXml(sheet: Sheet) {
  const heading = sheet.heading ?? [];
  const headerRow = heading.length ? heading.length + 2 : 1;
  const lastColumn = column(sheet.columns.length - 1);
  const lastRow = headerRow + sheet.rows.length;
  const rows: string[] = [];
  heading.forEach((line, i) => {
    rows.push(
      `<row r="${i + 1}">${cellXml(`A${i + 1}`, line, i === 0 ? STYLE.title : STYLE.subtitle)}</row>`,
    );
  });
  rows.push(
    `<row r="${headerRow}">${sheet.columns.map((c, i) => cellXml(`${column(i)}${headerRow}`, c.header, STYLE.header)).join("")}</row>`,
  );
  sheet.rows.forEach((row, r) => {
    const n = headerRow + 1 + r;
    rows.push(
      `<row r="${n}">${row.map((value, i) => cellXml(`${column(i)}${n}`, value, STYLE.text)).join("")}</row>`,
    );
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${lastColumn}${lastRow}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${sheet.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rows.join("")}</sheetData>
<autoFilter ref="A${headerRow}:${lastColumn}${Math.max(lastRow, headerRow + 1)}"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

export function writeXlsx(sheets: Sheet[]): Buffer {
  const names = sheets.map((s) =>
    xmlEscape(s.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31)),
  );
  const definedNames = sheets
    .map((sheet, i) => {
      const headerRow = sheet.heading?.length ? sheet.heading.length + 2 : 1;
      const last = column(sheet.columns.length - 1);
      const end = Math.max(headerRow + sheet.rows.length, headerRow + 1);
      return (
        `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${names[i]}'!$A$${headerRow}:$${last}$${end}</definedName>` +
        `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${names[i]}'!$${headerRow}:$${headerRow}</definedName>`
      );
    })
    .join("");
  const files = [
    {
      name: "[Content_Types].xml",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    },
    {
      name: "_rels/.rels",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${definedNames}</definedNames></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { name: "xl/styles.xml", xml: stylesXml },
    ...sheets.map((sheet, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      xml: sheetXml(sheet),
    })),
  ];
  return createZip(
    files.map((f) => ({ name: f.name, data: Buffer.from(f.xml, "utf8") })),
  );
}
