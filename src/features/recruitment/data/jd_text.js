// Turns the text of a job description document into blocks the career page shows as plain text.
// Pure layout rules, no file reading. A block is one of:
//   { type: "heading", text } · { type: "para", text } · { type: "list", items } · { type: "table", rows: [[cell]] }

const MARKER = "[•●▪■◦○‣·∙*–—-]|\\d{1,2}[.)]";
const BULLET = new RegExp(`^(?:${MARKER})\\s+`);
const ONLY_MARKER = new RegExp(`^(?:${MARKER})$`);
/** A page's footer: a bare number, or "Page 2" / "Page 2 of 5" beside anything else. */
const PAGE_NUMBER = /^\d+(\s*(of|\/)\s*\d+)?$/;
const PAGE_LABEL = /^page\s*\d+(\s*(of|\/)\s*\d+)?$/i;
const isFooter = (l) => PAGE_NUMBER.test(l.text) || l.cells.some((c) => PAGE_LABEL.test(c.text));
const SENTENCE_END = /[.!?:;]$/;
/** Column positions closer than this (PDF points) are the same column. */
const SAME_COLUMN = 8;

const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const tidy = (s) => s.replace(/\s+/g, " ").trim();
const join = (a, b) => (a && b ? `${a} ${b}` : a || b);

/**
 * The text pieces of one page -> its lines, top to bottom. A piece is { str, x, y, w, size, bold }, with y growing
 * upwards as in a PDF. A wide gap inside a line starts a new cell: that is how a table row looks.
 */
export function linesOf(pieces, page) {
  const lines = [];
  for (const it of [...pieces].filter((p) => p.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - it.y) <= Math.max(line.size, it.size) * 0.45) line.items.push(it);
    else lines.push({ y: it.y, size: it.size, items: [it] });
  }
  return lines.map(({ y, items }) => {
    items.sort((a, b) => a.x - b.x);
    const cells = [];
    let end = 0;
    for (const it of items) {
      const cell = cells.at(-1);
      const gap = it.x - end;
      // A bullet stands far from its text, but they are one cell.
      if (!cell || (gap > it.size * 2.2 && !ONLY_MARKER.test(cell.text.trim())))
        cells.push({ x: it.x, text: it.str });
      else {
        const spaced = /\s$/.test(cell.text) || /^\s/.test(it.str);
        cell.text += (gap > it.size * 0.15 && !spaced ? " " : "") + it.str;
      }
      end = it.x + it.w;
    }
    cells.forEach((c) => {
      c.text = tidy(c.text);
    });
    // The size of the line is that of most of its text.
    const bySize = new Map();
    items.forEach((it) => bySize.set(it.size, (bySize.get(it.size) ?? 0) + it.str.length));
    const size = [...bySize].sort((a, b) => b[1] - a[1])[0][0];
    return {
      page,
      y,
      x: cells[0].x,
      size,
      bold: items.every((it) => it.bold),
      cells,
      text: cells.map((c) => c.text).join(" "),
    };
  });
}

/** The value that covers the most text. */
function commonest(lines, of) {
  const weight = new Map();
  lines.forEach((l) => weight.set(of(l), (weight.get(of(l)) ?? 0) + l.text.length));
  return [...weight].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Lines `from`.. that form one table: its rows, and the pieces of cells that wrapped onto a line of their own (above
 * or below their row). Empty when no table starts here.
 */
function tableLines(lines, from) {
  const starts = [];
  let i = from;
  for (; i < lines.length; i += 1) {
    const l = lines[i];
    if (l.page !== lines[from].page) break;
    if (l.cells.length > 1) {
      starts.push(...l.cells.map((c) => c.x));
      continue;
    }
    // A wrapped piece stands in a column of a row already read, or of the row that follows.
    const ahead = lines.slice(i + 1, i + 3).find((n) => n.cells.length > 1 && n.page === l.page);
    const known = [...starts, ...(ahead?.cells.map((c) => c.x) ?? [])];
    // The piece above the first row may be all there is of its column so far: it only has to stand inside the row.
    const first = i === from;
    const close = first ? (ahead ? l.y - ahead.y : Infinity) : lines[i - 1].y - l.y;
    const wrapped =
      known.length > 0 &&
      l.text.length <= 60 &&
      !BULLET.test(l.text) &&
      l.x > Math.min(...known) + SAME_COLUMN &&
      (first ? l.x < Math.max(...known) : known.some((x) => Math.abs(x - l.x) <= SAME_COLUMN)) &&
      close < l.size * (first ? 1.6 : 3);
    if (!wrapped) break;
    starts.push(l.x);
  }
  const run = lines.slice(from, i);
  return run.some((l) => l.cells.length > 1) ? run : [];
}

/** The lines of a table -> rows of cells, each wrapped piece joined to the cell it belongs to. */
function rowsOf(run) {
  const columns = [];
  for (const x of run.flatMap((l) => l.cells.map((c) => c.x)).sort((a, b) => a - b))
    if (!columns.length || x - columns.at(-1) > SAME_COLUMN) columns.push(x);
  const columnOf = (x) =>
    columns.reduce((best, c, j) => (Math.abs(c - x) < Math.abs(columns[best] - x) ? j : best), 0);
  const placed = run.map((l) => {
    const cells = columns.map(() => "");
    l.cells.forEach((c) => {
      const j = columnOf(c.x);
      cells[j] = join(cells[j], c.text);
    });
    return cells;
  });
  // A row is a line with its first cell; a piece without one belongs to the row printed nearest to it.
  const rows = placed.flatMap((cells, k) => (cells[0] ? [{ k, after: 0, parts: [cells] }] : []));
  if (!rows.length) return placed;
  placed.forEach((cells, k) => {
    if (cells[0]) return;
    const away = (row) => Math.abs(run[row.k].y - run[k].y);
    const home = rows.reduce((best, row) => (away(row) < away(best) ? row : best));
    if (k < home.k) home.parts.splice(home.parts.length - 1 - home.after, 0, cells);
    else {
      home.parts.push(cells);
      home.after += 1;
    }
  });
  return rows.map((row) => row.parts.reduce((a, b) => a.map((v, j) => join(v, b[j]))));
}

/** A document's own title repeats what the page already shows above it. */
const repeatsTitle = (text, jobTitle) => {
  const t = plain(text);
  const job = plain(jobTitle ?? "");
  return t === "jobdescription" || t === "jd" || (job && (t.includes(job) || job.includes(t)));
};

/** Lines of the whole document, in reading order -> blocks. `jobTitle` is left out when the document repeats it. */
export function blocksOf(lines, jobTitle) {
  lines = lines.filter((l) => !isFooter(l));
  const body = commonest(lines, (l) => l.size) ?? 0;
  const boldShare =
    lines.reduce((n, l) => n + (l.bold ? l.text.length : 0), 0) /
    Math.max(
      1,
      lines.reduce((n, l) => n + l.text.length, 0),
    );
  const isHeading = (l, next) => {
    const t = l.text;
    if (BULLET.test(t) || t.length > 80 || /[.,;]$/.test(t)) return false;
    if (l.size >= body * 1.12) return true;
    if (l.bold && boldShare < 0.5) return true;
    if (t.length <= 50 && /\p{Lu}{3}/u.test(t) && t === t.toUpperCase()) return true;
    return t.length <= 40 && t.endsWith(":") && Boolean(next) && BULLET.test(next.text);
  };

  const blocks = [];
  let prev = null; // the line before, when it was running text, a list item or a heading
  let kind = "";
  let markerX = 0;
  // Bullets drawn as pictures leave no character: such a list is known by its lines standing in from the margin.
  const left = Math.min(...lines.map((l) => l.x));
  const aligned = (line, other) =>
    Boolean(other) && other.cells.length === 1 && Math.abs(other.x - line.x) < 1.5;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const last = blocks.at(-1);
    const run = tableLines(lines, i);
    if (run.length) {
      blocks.push({ type: "table", rows: rowsOf(run) });
      i += run.length - 1;
      prev = null;
      kind = "";
      continue;
    }
    const near = prev && (prev.page !== line.page || prev.y - line.y < prev.size * 1.9);
    if (isHeading(line, lines[i + 1])) {
      const text = line.text.replace(/:$/, "");
      const early = line.page === 1 && blocks.every((b) => b.type !== "heading");
      if (early && (line.size >= body * 1.5 || i < 3) && repeatsTitle(text, jobTitle)) {
        prev = null;
        kind = "";
        continue;
      }
      // A long heading wraps onto a second line.
      if (kind === "heading" && near && prev.size === line.size) last.text = join(last.text, text);
      else blocks.push({ type: "heading", text });
      kind = "heading";
    } else if (BULLET.test(line.text)) {
      const item = line.text.replace(BULLET, "");
      if (last?.type === "list" && kind === "list") last.items.push(item);
      else blocks.push({ type: "list", items: [item] });
      kind = "list";
      markerX = line.x;
    } else if (
      kind === "list" &&
      near &&
      (line.x > markerX + 2 || !SENTENCE_END.test(last.items.at(-1)))
    ) {
      last.items[last.items.length - 1] = join(last.items.at(-1), line.text);
    } else if (
      line.x > left + 6 &&
      ((kind === "list" && aligned(line, prev)) || aligned(line, lines[i + 1]))
    ) {
      if (last?.type === "list" && kind === "list") last.items.push(line.text);
      else blocks.push({ type: "list", items: [line.text] });
      kind = "list";
      markerX = Infinity;
    } else if (kind === "para" && near) {
      last.text = join(last.text, line.text);
    } else {
      blocks.push({ type: "para", text: line.text });
      kind = "para";
    }
    prev = line;
  }
  return blocks;
}

/** The HTML made from a Word document -> blocks. Only its text is taken; none of its markup is shown. */
export function htmlBlocks(html, jobTitle) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const text = (el) => tidy(el.textContent ?? "");
  const blocks = [];
  for (const el of doc.body.children) {
    const tag = el.tagName.toLowerCase();
    if (tag === "ul" || tag === "ol") {
      const items = [...el.querySelectorAll("li")].map(text).filter(Boolean);
      if (items.length) blocks.push({ type: "list", items });
    } else if (tag === "table") {
      const rows = [...el.querySelectorAll("tr")]
        .map((tr) => [...tr.children].map(text))
        .filter((r) => r.some(Boolean));
      const width = Math.max(0, ...rows.map((r) => r.length));
      if (rows.length)
        blocks.push({
          type: "table",
          rows: rows.map((r) => [...r, ...Array(width - r.length).fill("")]),
        });
    } else if (text(el)) {
      const t = text(el);
      // A short line all in bold is a heading typed without a heading style.
      const bold = [...el.childNodes].every(
        (n) => (n.nodeType === 1 && /^(strong|b)$/i.test(n.tagName)) || !n.textContent.trim(),
      );
      const heading = /^h[1-6]$/.test(tag) || (bold && t.length <= 80 && !/[.,;]$/.test(t));
      if (!heading) blocks.push({ type: "para", text: t });
      else if (blocks.some((b) => b.type === "heading") || !repeatsTitle(t, jobTitle))
        blocks.push({ type: "heading", text: t.replace(/:$/, "") });
    }
  }
  return blocks;
}

/** Enough text to show in place of the file: a scanned PDF has none. */
export const hasText = (blocks) =>
  blocks.reduce(
    (n, b) => n + (b.text ?? [].concat(...(b.items ? [b.items] : b.rows)).join("")).length,
    0,
  ) >= 80;
