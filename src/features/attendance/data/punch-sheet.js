// Reads the two biometric exports HR receives and turns them into one row per employee per day.
//
//  1. Daily device text file (e.g. 01112026.TXT) — one punch per line, no header:
//       100003,01/11/2026,14:23,00026,P10        emp code, date, time, device id, P10 = in / P20 = out
//  2. Audit-trail report (TBLAUDITTRIALReport.xlsx) — title rows, then a header row:
//       Sr.No. | PAYCODE | OFFICEPUNCH | ID NO | INOUT | LOCATION | REASON CODE | ERROR CODE | … | PUNCH MODE
//     INOUT is "N" on every row there, so in / out is taken from the order of the day's punches.
import * as XLSX from "xlsx";

const DATE_TIME = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+|,)(\d{1,2}):(\d{2})(?::(\d{2}))?/;
const pad = (n) => String(n).padStart(2, "0");

/** "28/11/2026    11:22:56" -> { date: "2026-11-28", time: "11:22" } (day first, as both exports write it). */
function splitDateTime(text) {
  const m = DATE_TIME.exec(String(text ?? ""));
  if (!m) return null;
  const [, d, mo, y, h, mi] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +h > 23 || +mi > 59) return null;
  return { date: `${y}-${pad(mo)}-${pad(d)}`, time: `${pad(h)}:${mi}` };
}

const DIRECTION = { P10: "in", P20: "out", I: "in", IN: "in", O: "out", OUT: "out" };

function parseText(text, fileName) {
  const punches = [];
  const rejected = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const [code, date, time, device, mode] = line.split(",").map((part) => part.trim());
    const when = splitDateTime(`${date} ${time}`);
    if (!code || !when) {
      rejected.push({ file: fileName, line: i + 1, raw: line, reason: !code ? "Employee code missing" : "Date or time not readable" });
      return;
    }
    punches.push({ code, ...when, device: device ?? "", location: "", mode: mode ?? "", direction: DIRECTION[String(mode ?? "").toUpperCase()] ?? null });
  });
  return { format: "Device text file", punches, rejected };
}

function parseWorkbook(buffer, fileName) {
  const wb = XLSX.read(buffer, { type: "array" });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
  const norm = (v) => String(v ?? "").replace(/[^a-z]/gi, "").toUpperCase();
  const headerAt = rows.findIndex((r) => r.some((c) => norm(c) === "PAYCODE") && r.some((c) => norm(c) === "OFFICEPUNCH"));
  if (headerAt === -1) {
    return { format: "Unknown sheet", punches: [], rejected: [{ file: fileName, line: 1, raw: "", reason: "PAYCODE / OFFICEPUNCH header row not found" }] };
  }
  const col = Object.fromEntries(rows[headerAt].map((c, i) => [norm(c), i]).filter(([k]) => k));
  const cell = (r, key) => (col[key] === undefined ? "" : String(r[col[key]] ?? "").trim());
  const punches = [];
  const rejected = [];
  rows.slice(headerAt + 1).forEach((r, i) => {
    const code = cell(r, "PAYCODE");
    const stamp = cell(r, "OFFICEPUNCH");
    if (!code && !stamp) return; // blank spacer rows
    const when = splitDateTime(stamp);
    if (!code || !when) {
      rejected.push({ file: fileName, line: headerAt + 2 + i, raw: `${code} ${stamp}`.trim(), reason: !code ? "PAYCODE missing" : "OFFICEPUNCH not readable" });
      return;
    }
    const inout = cell(r, "INOUT").toUpperCase();
    punches.push({ code, ...when, device: cell(r, "IDNO"), location: cell(r, "LOCATION"), mode: cell(r, "PUNCHMODE"), punchSno: cell(r, "PUNCHSNO"), direction: DIRECTION[inout] ?? null });
  });
  return { format: "Audit-trail report", punches, rejected };
}

/** Reads one uploaded file. Resolves { name, format, punches, rejected }. */
export async function readPunchFile(file) {
  const name = file.name;
  const parsed = /\.(xlsx|xls)$/i.test(name) ? parseWorkbook(await file.arrayBuffer(), name) : parseText(await file.text(), name);
  return { name, ...parsed };
}

const minutes = (time) => +time.slice(0, 2) * 60 + +time.slice(3, 5);
export const hoursLabel = (mins) => (mins == null ? "—" : `${Math.floor(mins / 60)}h ${pad(mins % 60)}m`);

export const DAY_STATUS = { ok: "Complete", noOut: "Missing out", noIn: "Missing in" };

/**
 * One row per employee per day. In = first punch marked in (or simply the first punch when the device does not mark
 * direction); out = last punch marked out (or the last punch of two or more). A lone punch is reported, never guessed.
 */
export function buildDayRows(punches) {
  const groups = new Map();
  const seen = new Set();
  for (const p of punches) {
    const id = `${p.code}|${p.date}|${p.time}|${p.direction ?? ""}`;
    if (seen.has(id)) continue; // the same punch uploaded twice (overlapping files)
    seen.add(id);
    const key = `${p.code}|${p.date}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const rows = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.time.localeCompare(b.time));
    const marked = list.some((p) => p.direction);
    const firstIn = marked ? list.find((p) => p.direction === "in") : list[0];
    const lastOut = marked ? [...list].reverse().find((p) => p.direction === "out") : list.length > 1 ? list[list.length - 1] : null;
    const worked = firstIn && lastOut && minutes(lastOut.time) > minutes(firstIn.time) ? minutes(lastOut.time) - minutes(firstIn.time) : null;
    rows.push({
      key,
      code: list[0].code,
      date: list[0].date,
      inTime: firstIn?.time ?? null,
      outTime: lastOut?.time ?? null,
      worked,
      punches: list,
      devices: [...new Set(list.map((p) => p.device).filter(Boolean))].join(", "),
      location: [...new Set(list.map((p) => p.location).filter(Boolean))].join(", "),
      punchSno: list.map((p) => p.punchSno).filter(Boolean).join(", "),
      extra: list.length > 2,
      status: firstIn && lastOut ? DAY_STATUS.ok : firstIn ? DAY_STATUS.noOut : DAY_STATUS.noIn,
    });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/**
 * A day row with HR's correction on top: `fix` is { inTime, outTime } ("HH:MM" or "" to leave empty). The sheet's own
 * punches stay on the row untouched. An out time earlier than the in time is read as the next morning (night shift).
 */
export function applyCorrection(row, fix) {
  if (!fix) return row;
  const inTime = fix.inTime || null;
  const outTime = fix.outTime || null;
  const nextDay = Boolean(inTime && outTime && minutes(outTime) < minutes(inTime));
  const worked = inTime && outTime ? minutes(outTime) - minutes(inTime) + (nextDay ? 1440 : 0) : null;
  return {
    ...row,
    inTime,
    outTime,
    nextDay,
    worked: worked > 0 ? worked : null,
    status: inTime && outTime ? DAY_STATUS.ok : inTime ? DAY_STATUS.noOut : DAY_STATUS.noIn,
    corrected: true,
    sheetIn: row.inTime,
    sheetOut: row.outTime,
  };
}

/** "2026-11-28" -> "28/11/2026" */
export const displayDate = (iso) => iso.split("-").reverse().join("/");
