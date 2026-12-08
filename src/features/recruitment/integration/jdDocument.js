// Reads the text of a job description file (PDF or Word) in the browser. Loaded only by the career page, on demand:
// the PDF and Word readers are large.
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import mammoth from "mammoth/mammoth.browser.min.js";
import { blocksOf, htmlBlocks, linesOf } from "@/features/recruitment/data/jd_text";

GlobalWorkerOptions.workerSrc = workerUrl;

/** A job description is a few pages; a longer file is read up to here. */
const MAX_PAGES = 20;

async function pdfLines(data) {
  const task = getDocument({ data });
  try {
    const pdf = await task.promise;
    const lines = [];
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n += 1) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      // Whether a font is bold is known once the page's drawing was read (and not for every font).
      const bold = new Map();
      try {
        await page.getOperatorList();
        for (const name of new Set(items.map((it) => it.fontName)))
          if (page.commonObjs.has(name)) {
            const font = page.commonObjs.get(name);
            bold.set(name, Boolean(font?.bold || font?.black));
          }
      } catch {
        // headings are then found by their size only
      }
      lines.push(
        ...linesOf(
          items
            .filter((it) => typeof it.str === "string")
            .map((it) => ({
              str: it.str,
              x: it.transform[4],
              y: it.transform[5],
              w: it.width,
              size: Math.round((it.height || Math.abs(it.transform[3])) * 10) / 10,
              bold: bold.get(it.fontName) ?? false,
            })),
          n,
        ),
      );
    }
    return lines;
  } finally {
    await task.destroy();
  }
}

/** The file's bytes -> blocks of text (see jd_text.js). */
export async function readJd(buffer, isPdf, jobTitle) {
  if (isPdf) return blocksOf(await pdfLines(new Uint8Array(buffer)), jobTitle);
  const { value } = await mammoth.convertToHtml({ arrayBuffer: buffer });
  return htmlBlocks(value, jobTitle);
}
