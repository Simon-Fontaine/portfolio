/** What a PDF holds, read with pdf.js. */
import { readFileSync } from "node:fs";

import { getDocument, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";

export async function readPdf(path: URL | string) {
  const task = getDocument({
    data: new Uint8Array(readFileSync(path)),
    verbosity: VerbosityLevel.ERRORS,
  });
  const document = await task.promise;
  const page = await document.getPage(1);
  const content = await page.getTextContent();
  const annotations = await page.getAnnotations();
  const { info } = await document.getMetadata();
  const [, , width, height] = page.view;
  const result = {
    pages: document.numPages,
    /** Page size in millimetres. */
    size: [width, height].map((points) => Math.round((points / 72) * 25.4)),
    title: (info as { Title?: string }).Title,
    text: content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" "),
    links: annotations.flatMap((a) => (a.subtype === "Link" ? [a.url] : [])),
  };
  await task.destroy();
  return result;
}
