// Attendance sheet upload — HR drops the biometric exports (daily device .TXT, audit-trail .xlsx), the punches are
// paired into one in / out row per employee per day, and HR revises single rows in the table.
// Original vs revised with an audit trail: the sheet's times are never changed; every edit is a new revision
// (who, when, why) on top, and the History dialog lists all versions of a row.
// Two tables on screen: "Original data" (the sheet as uploaded, read-only) and "Updated data" (same rows, editable).
// Storage: the database through attendanceSheetApi. An upload is stored in both tables (original + updated); an edit
// only changes the updated table. If the server does not answer (or in the signed-out preview) the screen falls back
// to keeping the sheet in this browser.
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  UploadCloud,
  X,
  Search,
  Download,
  AlertTriangle,
  Check,
  RotateCcw,
  History,
  LockKeyhole,
  Pencil,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AmPmTimeInput, formatAmPm } from "@/components/common/AmPmTimeInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { exportXlsx } from "@/lib/export-utils";
import { useScreenAccess } from "@/features/auth/data/module-access";
import { useSessionStore } from "@/features/auth/data/session-store";
import { attendanceSheetApi } from "@/api/attendanceApi";
import { UpdatedAttendanceDrill } from "@/features/attendance/components/UpdatedAttendanceDrill";
import { EmployeeSheetAttendanceDialog } from "@/features/attendance/components/EmployeeSheetAttendanceDialog";
import { ShiftReviewCard } from "@/features/attendance/components/ShiftReviewCard";
import {
  DAY_STATUS,
  applyCorrection,
  buildDayRows,
  displayDate,
  hoursLabel,
  readPunchFile,
} from "@/features/attendance/data/punch-sheet";

const PAGE_SIZE = 25;
const ACCEPT = ".txt,.csv,.xlsx,.xls";
// The uploaded sheet and HR's corrections are kept in this browser, so the file is uploaded once and corrected later.
const STORE_KEY = "hrms.attendance-sheet-upload.v1";
function readStore() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null");
    if (!data || !Array.isArray(data.files)) return null;
    // Older saves kept one correction per row; every row now holds its list of revisions.
    const corrections = Object.fromEntries(
      Object.entries(data.corrections ?? {}).map(([key, value]) => [
        key,
        Array.isArray(value) ? value : [{ ...value, reason: "", by: "", at: null, reverted: false }],
      ]),
    );
    return { ...data, corrections };
  } catch {
    return null;
  }
}
// The empty sheet HR fills in: the audit-trail columns the upload reads, with one employee's in and out punch as an
// example (to be replaced). PAYCODE = employee code, OFFICEPUNCH = "dd/mm/yyyy    hh:mm:ss", one row per punch.
const SHEET_FORMAT_COLUMNS = ["Sr.No.", "PAYCODE", "OFFICEPUNCH", "ID NO", "INOUT", "LOCATION", "REASON CODE", "ERROR CODE", "PUNCH SNO", "PUNCH MODE"];
function downloadSheetFormat(isoDate) {
  const day = (isoDate || new Date().toISOString().slice(0, 10)).split("-").reverse().join("/");
  const punch = (n, time) => [n, "100001", `${day}    ${time}`, "00001", "N", "Head Office", "", "", n, "FP"];
  return exportXlsx("Attendance_Sheet_Format", "Attendance", SHEET_FORMAT_COLUMNS, [punch(1, "08:00:00"), punch(2, "17:00:00")]);
}
const listIn = (res, key) => (Array.isArray(res) ? res : (res?.[key] ?? res?.data?.[key] ?? res?.items ?? []));
const errorText = (err) => {
  const detail = err?.response?.data?.detail ?? err?.response?.data?.message;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg; // FastAPI's [{ loc, msg }] shape
  return typeof detail === "string" ? detail : (err?.message ?? "Something went wrong");
};
// A row of the original table -> the day row the table renders (hours and status worked out from its times).
const fromServerRow = (o) => {
  const punches = (o.punches ?? []).map((p) => ({
    time: String(p.time ?? "").slice(0, 5),
    direction: p.direction ?? null,
    device: p.device_id ?? "",
    location: p.location ?? "",
    punchSno: p.punch_sno ?? "",
    mode: p.punch_mode ?? "",
  }));
  const date = String(o.date ?? "").slice(0, 10);
  const stub = {
    // The row has the same id in attendance_records (original) and attendance_sheet_updated (modified).
    key: o.key ?? `${o.emp_code}|${date}`,
    code: String(o.emp_code ?? ""),
    name: String(o.employee_name ?? ""),
    employeeId: o.employee_id ?? null,
    date,
    shift: o.shift_name ?? "",
    needsReview: Boolean(o.needs_review),
    punches,
    devices: o.device ?? "",
    location: o.location ?? "",
    punchSno: o.punch_sno ?? "",
    extra: punches.length > 2,
  };
  const timed = applyCorrection(stub, { inTime: String(o.in_time ?? "").slice(0, 5), outTime: String(o.out_time ?? "").slice(0, 5) });
  return { ...timed, corrected: false, sheetIn: undefined, sheetOut: undefined };
};
const fromServerRevision = (r) => ({
  inTime: String(r.in_time ?? "").slice(0, 5),
  outTime: String(r.out_time ?? "").slice(0, 5),
  reason: r.reason ?? "",
  reverted: Boolean(r.reverted),
  by: r.by ?? "",
  at: r.at ?? null,
});
/** The punch times a row lists: an edited row shows its edited first in / last out, not the sheet's. */
const punchTimes = (r) => {
  const times = r.punches.map((p) => p.time);
  if (!r.corrected) return times;
  return [r.inTime, ...times.slice(1, -1), r.outTime].filter(Boolean);
};
/** The revision in force for a row: the latest one, unless that one went back to the original. */
const currentRevision = (list) => {
  const last = list?.[list.length - 1];
  return last && !last.reverted ? last : null;
};
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "—");
const todayIso = () => new Date().toLocaleDateString("en-CA");
const STATUS_TONE = {
  [DAY_STATUS.ok]: "border-primary/30 bg-primary/10 text-primary",
  [DAY_STATUS.noOut]: "border-gold/40 bg-gold/15 text-gold",
  [DAY_STATUS.noIn]: "border-destructive/30 bg-destructive/10 text-destructive",
};

// What one upload holds. The period is chosen before the file; a file with other dates is refused.
const UPLOAD_PERIODS = [
  { id: "day", label: "Day wise" },
  { id: "week", label: "Week wise" },
  { id: "month", label: "Month wise" },
];
const isoOf = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  if (!iso || Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
/** First and last date (yyyy-mm-dd) of the upload: the day, the week `iso`..`to` (at most 7 days) or the calendar
 *  month that contains `iso`. null while the choice is incomplete or not valid. */
const uploadWindow = (period, iso, to) => {
  const d = new Date(`${iso}T00:00:00`);
  if (!iso || Number.isNaN(d.getTime())) return null;
  if (period === "week") return to && to >= iso && to <= addDays(iso, 6) ? [iso, to] : null;
  if (period === "month")
    return [isoOf(new Date(d.getFullYear(), d.getMonth(), 1)), isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  return [iso, iso];
};
const ddmmyyyy = (iso) => iso.split("-").reverse().join("/");

export function AttendanceSheetUploadTab() {
  const access = useScreenAccess("attendance.daily.attendance-upload");
  const canUpload = access.can("Bulk Upload");
  const canExport = access.can("Export");
  const canEdit = access.can("Edit");
  const [stored] = useState(readStore);
  const inputRef = useRef(null);
  const dayInputRef = useRef(null); // file picker of "Upload Excel for this day" (updated data)
  const [files, setFiles] = useState(() => stored?.files ?? []); // [{ name, format, punches, rejected }]
  // Revisions on top of the sheet, oldest first: row key ("code|date") -> [{ inTime, outTime, reason, by, at, reverted }].
  const [corrections, setCorrections] = useState(() => stored?.corrections ?? {});
  const [editing, setEditing] = useState(null); // { key, inTime, outTime, reason } for the row being revised
  const [view, setView] = useState("updated"); // which table is shown: "original" (as uploaded) or "updated"
  const [historyKey, setHistoryKey] = useState(null); // row whose version history is open
  const [person, setPerson] = useState(null); // employee whose day / week / month window is open: { id, code }
  const userName = useSessionStore((s) => s.fullName) || "You";
  const [busy, setBusy] = useState(false);
  const [updating, setUpdating] = useState(""); // month (YYYY-MM) or day whose updated data is being overwritten by a file
  const [uploadPeriod, setUploadPeriod] = useState(""); // "day" | "week" | "month": chosen before the file
  const [uploadDate, setUploadDate] = useState(todayIso); // the day, the week's from date, or a date in the month
  const [uploadTo, setUploadTo] = useState(() => addDays(todayIso(), 6)); // week wise: the to date
  const [dragging, setDragging] = useState(false);
  const [q, setQ] = useState("");
  // Attendance is uploaded one day at a time: only punches of this date are reviewed.
  const [day, setDay] = useState(() => stored?.day ?? todayIso());
  const [status, setStatus] = useState("all");
  // Updated data is opened month first: "months" (list of months) -> "dates" (dates of drill.month) -> "day" (day table)
  const [drill, setDrill] = useState({ level: "months", month: "" });
  const [page, setPage] = useState(1);

  // "server" once the database endpoints answer; "local" (this browser only) otherwise.
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const [mode, setMode] = useState(signedIn ? "checking" : "local");
  const server = mode === "server";
  const [serverDates, setServerDates] = useState([]);
  // The selected day from the server: rows of the original table, and per row the updated table's id and history.
  const [serverDay, setServerDay] = useState({ rows: [], corrections: {}, ids: {}, locked: false });
  const [serverRejected, setServerRejected] = useState([]);
  const [loadingDay, setLoadingDay] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!signedIn) return undefined;
    let alive = true;
    attendanceSheetApi
      .listDates()
      .then((res) => {
        if (!alive) return;
        const dates = listIn(res, "dates").map((d) => String(d).slice(0, 10)).sort();
        setServerDates(dates);
        setMode("server");
        if (dates.length) setDay(dates[dates.length - 1]);
      })
      .catch(() => alive && setMode("local"));
    return () => {
      alive = false;
    };
  }, [signedIn]);

  useEffect(() => {
    if (!server || !day) return undefined;
    let alive = true;
    setLoadingDay(true);
    Promise.all([attendanceSheetApi.getOriginal(day), attendanceSheetApi.getUpdated(day)])
      .then(([original, updated]) => {
        if (!alive) return;
        const fixes = {};
        const ids = {};
        const approved = {}; // row key -> the approved correction request HR still has to enter
        listIn(updated, "items").forEach((u) => {
          const key = u.key ?? `${u.emp_code}|${String(u.date).slice(0, 10)}`;
          ids[key] = u.id;
          if (u.approved_request) approved[key] = u.approved_request;
          fixes[key] = (u.history ?? []).map(fromServerRevision);
        });
        setServerDay({
          rows: listIn(original, "items").map(fromServerRow),
          corrections: fixes,
          ids,
          approved,
          locked: Boolean(updated?.locked), // the month is locked for payroll: no more corrections
        });
      })
      .catch((err) => alive && toast.error(`Could not load ${displayDate(day)}: ${errorText(err)}`))
      .finally(() => alive && setLoadingDay(false));
    return () => {
      alive = false;
    };
  }, [server, day, reload]);

  useEffect(() => {
    if (mode !== "local") return;
    try {
      if (files.length) localStorage.setItem(STORE_KEY, JSON.stringify({ files, corrections, day }));
      else localStorage.removeItem(STORE_KEY);
    } catch {
      // Storage full or blocked: the sheet still works for this visit, it just will not be kept.
    }
  }, [mode, files, corrections, day]);

  const localPunches = useMemo(() => files.flatMap((f) => f.punches), [files]);
  const localRejected = useMemo(() => files.flatMap((f) => f.rejected), [files]);
  const rejected = server ? serverRejected : localRejected;
  const fixes = server ? serverDay.corrections : corrections;
  const localRows = useMemo(() => buildDayRows(localPunches), [localPunches]);
  const allRows = server ? serverDay.rows : localRows;
  const localDays = useMemo(() => [...new Set(allRows.map((r) => r.date))], [allRows]);
  const days = server ? serverDates : localDays;
  const hasData = server ? serverDates.length > 0 : files.length > 0;
  const rows = useMemo(
    () =>
      allRows
        .filter((r) => r.date === day)
        .map((r) => ({ ...applyCorrection(r, currentRevision(fixes[r.key])), history: fixes[r.key] ?? [], original: r })),
    [allRows, day, fixes],
  );
  // The table on screen: the sheet's own rows, or the same rows with the edits applied.
  const updatedView = view === "updated";
  const dayLocked = server && Boolean(serverDay.locked);
  const mayEdit = canEdit && !dayLocked;
  const viewRows = useMemo(() => (updatedView ? rows : rows.map((r) => r.original)), [rows, updatedView]);
  const correctedCount = rows.filter((r) => r.corrected).length;
  const count = (s) => viewRows.filter((r) => r.status === s).length;
  const filtered = useMemo(
    () =>
      viewRows.filter(
        (r) =>
          (status === "all" ||
            (status === "extra" ? r.extra : status === "corrected" ? r.corrected : r.status === status)) &&
          (!q || `${r.code} ${r.name ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [viewRows, status, q],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  // Action (Edit, History, Revert) belongs to the updated table only. A month locked for payroll keeps the
  // column but offers nothing to change.
  const showAction = canEdit && updatedView;

  const uploadRange = uploadPeriod ? uploadWindow(uploadPeriod, uploadDate, uploadTo) : null;
  const weekProblem =
    uploadPeriod !== "week" || uploadRange || !uploadDate || !uploadTo
      ? ""
      : uploadTo < uploadDate
        ? "The to date cannot be before the from date."
        : "A week is at most 7 days. Use Month wise for a longer file.";
  const uploadReady = Boolean(uploadRange);
  const uploadRangeText = !uploadRange
    ? ""
    : uploadPeriod === "day"
      ? ddmmyyyy(uploadRange[0])
      : `${ddmmyyyy(uploadRange[0])} to ${ddmmyyyy(uploadRange[1])}`;

  async function addFiles(list) {
    const picked = [...(list ?? [])];
    if (!picked.length) return;
    if (!uploadReady) {
      toast.error(weekProblem || "First choose Day wise, Week wise or Month wise and its date");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setBusy(true);
    try {
      if (server) {
        // The file itself goes to the server, which reads it and stores every row in both tables:
        // original (never edited) and updated (the working copy).
        const results = [];
        for (const file of picked) {
          try {
            results.push({ name: file.name, ...(await attendanceSheetApi.upload(file, uploadPeriod, uploadDate, uploadTo)) });
          } catch (error) {
            toast.error(`${file.name}: ${errorText(error)}`);
          }
        }
        if (!results.length) return;
        setServerRejected(
          results.flatMap((r) => (r.rejected ?? []).map((line) => ({ ...line, file: r.name }))),
        );
        const dates = listIn(await attendanceSheetApi.listDates(), "dates").map((d) => String(d).slice(0, 10)).sort();
        setServerDates(dates);
        setReload((n) => n + 1);
        setPage(1);
        const fileDays = [...new Set(results.flatMap((r) => r.dates ?? []))].sort();
        if (fileDays.length && !fileDays.includes(day)) {
          const latest = fileDays[fileDays.length - 1];
          setDay(latest);
          toast.info(`Attendance date set to ${displayDate(latest)}, the date in the file`);
        }
        const total = results.reduce((t, r) => t + (r.rows ?? 0), 0);
        toast.success(`${total} attendance row(s) saved from ${results.length} file(s)`);
        const exists = results.reduce((t, r) => t + (r.already_exists ?? 0), 0);
        const unknown = results.reduce((t, r) => t + (r.no_employee ?? 0), 0);
        if (exists) toast.warning(`${exists} row(s) not uploaded: attendance already exists for that employee and day`);
        if (unknown) toast.warning(`${unknown} row(s) not uploaded: no employee has that biometric code`);
        return;
      }
      const read = [];
      for (const file of picked) {
        if (files.some((f) => f.name === file.name)) {
          toast.info(`${file.name} is already added`);
          continue;
        }
        const parsed = await readPunchFile(file);
        const outside = [...new Set(parsed.punches.map((p) => p.date))]
          .filter((d) => d < uploadRange[0] || d > uploadRange[1])
          .sort();
        if (outside.length) {
          toast.error(
            `${file.name}: nothing was uploaded. The file has attendance outside ${uploadRangeText}: ${outside.slice(0, 5).map(ddmmyyyy).join(", ")}`,
          );
          continue;
        }
        read.push(parsed);
      }
      const empty = read.filter((f) => f.punches.length === 0);
      empty.forEach((f) => toast.error(`${f.name}: no punches found. ${f.rejected[0]?.reason ?? ""}`));
      const good = read.filter((f) => f.punches.length > 0);
      if (good.length) {
        setFiles((prev) => [...prev, ...good]);
        setPage(1);
        // A file for another day than the one picked: move to that day instead of showing an empty table.
        const fileDays = [...new Set(good.flatMap((f) => f.punches.map((p) => p.date)))].sort();
        if (!fileDays.includes(day)) {
          const latest = fileDays[fileDays.length - 1];
          setDay(latest);
          toast.info(`Attendance date set to ${displayDate(latest)}, the date in the file`);
        }
        toast.success(`${good.reduce((t, f) => t + f.punches.length, 0)} punches read from ${good.length} file(s)`);
      }
    } catch (error) {
      toast.error(`Could not read the file: ${errorText(error)}`);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  // Upload Excel on the Updated data table: the file overwrites the updated data of that month, or of that day only.
  // Original data stays as uploaded; every changed row gets an entry in its history.
  async function uploadUpdated(file, period, date) {
    const label = period === "month" ? date.slice(0, 7) : date;
    setUpdating(label);
    try {
      const res = await attendanceSheetApi.uploadUpdated(file, period, date);
      setServerRejected((res.rejected ?? []).map((line) => ({ ...line, file: file.name })));
      setReload((n) => n + 1);
      const where = period === "month" ? "this month" : displayDate(date);
      toast.success(
        `${res.updated ?? 0} row(s) of ${where} overwritten from ${file.name}` +
          (res.unchanged ? `, ${res.unchanged} already the same` : ""),
      );
      if (res.skipped) toast.warning(`${res.skipped} row(s) of the file were not used. See the list below the table.`);
    } catch (error) {
      toast.error(`${file.name}: ${errorText(error)}`);
    } finally {
      setUpdating("");
    }
  }

  // Adds one revision to a row (never replaces an earlier one). `reverted` puts the original sheet times back in force.
  const addRevision = async (key, { inTime = "", outTime = "", reason, reverted = false }) => {
    const revision = { inTime, outTime, reason, reverted, by: userName, at: new Date().toISOString() };
    if (server) {
      const id = serverDay.ids[key];
      try {
        // Only the updated table changes; the server appends the change to the row's history.
        const saved = reverted
          ? await attendanceSheetApi.revertRow(id)
          : await attendanceSheetApi.editRow(id, { in_time: inTime || null, out_time: outTime || null, reason });
        const history = (saved?.history ?? []).map(fromServerRevision);
        setServerDay((prev) => ({
          ...prev,
          approved: { ...prev.approved, [key]: null }, // entered now
          corrections: { ...prev.corrections, [key]: history.length ? history : [...(prev.corrections[key] ?? []), revision] },
        }));
      } catch (err) {
        toast.error(`Not saved: ${errorText(err)}`);
        return false;
      }
    } else {
      setCorrections((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), revision] }));
    }
    return true;
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.inTime && !editing.outTime) {
      toast.error("Enter the in time or the out time");
      return;
    }
    if (!editing.reason.trim()) {
      toast.error("Enter the reason for this change");
      return;
    }
    const ok = await addRevision(editing.key, {
      inTime: editing.inTime,
      outTime: editing.outTime,
      reason: editing.reason.trim(),
    });
    if (!ok) return;
    setEditing(null);
    toast.success("Updated data saved. Original data is unchanged.");
  };

  const revertToOriginal = async (key) => {
    if (await addRevision(key, { reason: "Reverted to original", reverted: true })) {
      toast.success("Original attendance restored");
    }
  };

  const historyRow = historyKey ? rows.find((r) => r.key === historyKey) : null;

  const downloadAttendance = () =>
    exportXlsx(
      `attendance-${day}`,
      `Attendance ${day}`,
      ["Emp code", "Employee", "Date", "Original in", "Original out", "Revised in", "Revised out", "Hours", "Punch SNo", "Status", "Revised by", "Revised at", "Reason", "Versions"],
      rows.map((r) => [
        r.code,
        r.name ?? "",
        displayDate(r.date),
        (r.corrected ? r.sheetIn : r.inTime) ?? "",
        (r.corrected ? r.sheetOut : r.outTime) ?? "",
        r.corrected ? (r.inTime ?? "") : "",
        r.corrected && r.outTime ? `${r.outTime}${r.nextDay ? " (next day)" : ""}` : "",
        r.worked == null ? "" : hoursLabel(r.worked),
        r.punchSno ?? "",
        r.status,
        r.corrected ? (r.history[r.history.length - 1].by ?? "") : "",
        r.corrected ? when(r.history[r.history.length - 1].at) : "",
        r.corrected ? (r.history[r.history.length - 1].reason ?? "") : "",
        r.history.length + 1,
      ]),
    ).catch(() => toast.error("Could not create the Excel file."));

  const reset = () => {
    setCorrections({});
    setEditing(null);
    setFiles([]);
    setQ("");
    setStatus("all");
    setPage(1);
  };

  return (
    <div className="space-y-5">
      {/* HR only (hidden for others and when nothing waits): punch-ins that matched no shift */}
      <ShiftReviewCard />
      {/* Step 1 — upload */}
      <Card className="shadow-card">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-semibold">Attendance sheet upload</div>
            {canUpload && (
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => downloadSheetFormat(uploadDate)}>
                <Download className="h-4 w-4" />
                Download Excel format
              </Button>
            )}
          </div>
          {/* {mode === "local" && signedIn && (
            <div className="border-gold/40 bg-gold/10 rounded-lg border px-4 py-3 text-xs">
              The server did not answer for attendance sheets (restart the backend if it was just updated).
              Until it does, the uploaded sheet and the edits are kept in this browser only.
            </div>
          )} */}
          {canUpload && (
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <div className="text-muted-foreground mb-1.5 text-xs">1. What does the file hold?</div>
                <div className="bg-muted/50 inline-flex rounded-lg border p-1">
                  {UPLOAD_PERIODS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={uploadPeriod === p.id}
                      onClick={() => setUploadPeriod(p.id)}
                      className={cn(
                        "rounded-md px-3 py-1.5 text-sm transition-colors",
                        uploadPeriod === p.id
                          ? "bg-background text-primary font-medium shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              {uploadPeriod && (
                <label className="block">
                  <div className="text-muted-foreground mb-1.5 text-xs">
                    2. {uploadPeriod === "day" ? "Date" : uploadPeriod === "week" ? "From date" : "Month"}
                  </div>
                  {uploadPeriod === "month" ? (
                    <Input
                      type="month"
                      value={uploadDate.slice(0, 7)}
                      onChange={(e) => setUploadDate(e.target.value ? `${e.target.value}-01` : "")}
                      className="h-9 w-[190px]"
                    />
                  ) : (
                    <Input
                      type="date"
                      value={uploadDate}
                      onChange={(e) => {
                        setUploadDate(e.target.value);
                        // a new from date moves the to date along: 7 days, from date included
                        if (uploadPeriod === "week") setUploadTo(addDays(e.target.value, 6));
                      }}
                      className="h-9 w-[190px]"
                    />
                  )}
                </label>
              )}
              {uploadPeriod === "week" && (
                <label className="block">
                  <div className="text-muted-foreground mb-1.5 text-xs">To date</div>
                  <Input
                    type="date"
                    value={uploadTo}
                    min={uploadDate || undefined}
                    max={uploadDate ? addDays(uploadDate, 6) : undefined}
                    onChange={(e) => setUploadTo(e.target.value)}
                    className="h-9 w-[190px]"
                  />
                </label>
              )}
              {weekProblem && <div className="text-destructive pb-2 text-xs">{weekProblem}</div>}
              {uploadRange && (
                <div className="pb-2 text-xs">
                  The file must hold attendance of <span className="font-semibold">{uploadRangeText}</span> only
                  .
                </div>
              )}
            </div>
          )}
          {canUpload && (
            <div
              role="button"
              tabIndex={0}
              aria-disabled={!uploadReady}
              onClick={() => (uploadReady ? inputRef.current?.click() : toast.error(weekProblem || "First choose Day wise, Week wise or Month wise"))}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && uploadReady && inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors",
                dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/60 hover:bg-muted/30",
                !uploadReady && "cursor-not-allowed opacity-60",
              )}
            >
              <UploadCloud className="text-primary h-9 w-9" />
              <div className="text-sm font-medium">
                {busy
                  ? "Reading file…"
                  : uploadReady
                    ? "3. Drag and drop files here, or click to browse"
                    : uploadPeriod
                      ? "Choose the date first"
                      : "Choose Day wise, Week wise or Month wise first"}
              </div>
              <div className="text-muted-foreground text-xs">Accepted: .txt, .csv, .xlsx, .xls</div>
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPT}
                multiple
                className="hidden"
                onChange={(e) => addFiles(e.target.files)}
              />
            </div>
          )}
          {!server && files.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {files.map((f) => (
                <Badge key={f.name} variant="outline" className="gap-1.5 py-1 pr-1 pl-2.5">
                  {f.name} · {f.format} · {f.punches.length} punches
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    className="hover:bg-muted rounded p-0.5"
                    onClick={() => setFiles((prev) => prev.filter((x) => x.name !== f.name))}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
              <Button size="sm" variant="ghost" onClick={reset}>
                Clear all
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {hasData && (
        <>
          {/* Step 2 — summary */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tile label="Punches" value={viewRows.reduce((t, r) => t + r.punches.length, 0)} />
            <Tile label="Employees" value={viewRows.length} />
            <Tile label="Attendance date" value={displayDate(day)} />
            <Tile label="Complete" value={count(DAY_STATUS.ok)} tone="text-primary" hint={updatedView && correctedCount ? `${correctedCount} edited` : ""} />
            <Tile label="Missing out" value={count(DAY_STATUS.noOut)} tone="text-gold" />
            <Tile label="Rejected lines" value={rejected.length + count(DAY_STATUS.noIn)} tone="text-destructive" />
          </div>

          {/* Step 3 — the two tables */}
          <div className="border-border bg-muted/40 inline-flex rounded-lg border p-1">
            {[
              ["original", "Original data"],
              ["updated", "Updated data"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={cn(
                  "rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
                  view === value ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => {
                  setView(value);
                  setEditing(null);
                  setPage(1);
                  if (value === "original" && status === "corrected") setStatus("all");
                }}
              >
                {label}
                {value === "updated" && correctedCount > 0 && (
                  <span className="text-muted-foreground ml-1.5 text-xs">({correctedCount} edited)</span>
                )}
              </button>
            ))}
          </div>
          {/* <p className="text-muted-foreground -mt-2 text-xs">
            {updatedView
              ? "Updated data: the uploaded rows with your edits. Editing here never changes the original data."
              : "Original data: exactly as uploaded from the file. This table cannot be edited."}
          </p> */}

          {dayLocked && (
            <div className="border-gold/40 bg-gold/10 flex items-center gap-2 rounded-lg border px-4 py-3 text-sm">
              <LockKeyhole className="text-gold h-4 w-4 shrink-0" />
              Attendance for this month is locked for payroll. Corrections are not allowed.
            </div>
          )}

          {updatedView && drill.level !== "day" ? (
            <UpdatedAttendanceDrill
              days={days}
              month={drill.level === "dates" ? drill.month : ""}
              reloadKey={reload}
              canUpload={server && canEdit}
              onUpload={uploadUpdated}
              uploading={updating}
              onOpenMonth={(m) => setDrill({ level: "dates", month: m })}
              onOpenDate={(d) => {
                setDay(d);
                setPage(1);
                setDrill({ level: "day", month: d.slice(0, 7) });
              }}
              onBack={() => setDrill({ level: "months", month: "" })}
            />
          ) : (
          <>
          {updatedView && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setDrill({ level: "months", month: "" })}>
                <ChevronLeft className="h-4 w-4" /> All months
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDrill({ level: "dates", month: (day || todayIso()).slice(0, 7) })}
              >
                <ChevronLeft className="h-4 w-4" /> Dates of this month
              </Button>
              <span className="text-sm font-semibold">{displayDate(day)}</span>
              {server && mayEdit && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto"
                    title="Upload an Excel for this day: it overwrites the updated data of this day only"
                    disabled={Boolean(updating)}
                    onClick={() => dayInputRef.current?.click()}
                  >
                    <UploadCloud className="h-4 w-4" /> {updating === day ? "Uploading…" : "Upload Excel for this day"}
                  </Button>
                  <input
                    ref={dayInputRef}
                    type="file"
                    accept=".xlsx,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) uploadUpdated(file, "day", day);
                    }}
                  />
                </>
              )}
            </div>
          )}
          <Card className="shadow-card">
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="border-border bg-muted/40 flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3">
                <Search className="text-muted-foreground h-4 w-4" />
                <Input
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search employee name or code…"
                  className="h-7 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                />
              </div>
              <Input
                type="date"
                aria-label="Attendance date"
                className="h-9 w-[160px]"
                min={days[0]}
                max={days[days.length - 1]}
                value={day}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setDay(e.target.value);
                  setPage(1);
                }}
              />
              <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
                <SelectTrigger className="h-9 w-[190px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value={DAY_STATUS.ok}>Complete</SelectItem>
                  <SelectItem value={DAY_STATUS.noOut}>Missing out</SelectItem>
                  <SelectItem value={DAY_STATUS.noIn}>Missing in</SelectItem>
                  <SelectItem value="extra">More than two punches</SelectItem>
                  {updatedView && <SelectItem value="corrected">Edited</SelectItem>}
                </SelectContent>
              </Select>
              {canExport && (
                <Button size="sm" variant="outline" onClick={downloadAttendance}>
                  <Download className="h-4 w-4" /> Download attendance
                </Button>
              )}
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                  <tr>
                    {["Employee", "Date", "Shift", "punch in", "punch out", "Hours", "All punches", "Device", "Location", "Punch SNo", "Status", ...(showAction ? ["Action"] : [])].map((h) => (
                      <th key={h} className="p-3 text-left whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={showAction ? 12 : 11} className="text-muted-foreground p-8 text-center">
                        {loadingDay ? "Loading…" : "No rows match these filters."}
                      </td>
                    </tr>
                  )}
                  {visible.map((r) => {
                    const edit = updatedView && editing?.key === r.key ? editing : null;
                    return (
                    <tr key={r.key} className={cn("hover:bg-muted/30", edit && "bg-primary/5")}>
                      <td className="p-3 whitespace-nowrap">
                        {r.employeeId ? (
                          <button
                            type="button"
                            className="text-primary text-left font-medium hover:underline"
                            title="Day wise, week wise and month wise attendance of this employee"
                            onClick={() => setPerson({ id: r.employeeId, code: r.code })}
                          >
                            {r.name || r.code}
                          </button>
                        ) : (
                          <span className="font-medium">{r.name || r.code}</span>
                        )}
                        {/* the code sits under the name, as on the Employees list */}
                        {r.name && <div className="text-muted-foreground text-xs">Emp ID: {r.code}</div>}
                      </td>
                      <td className="p-3 whitespace-nowrap">{displayDate(r.date)}</td>
                      <td className="p-3 text-xs whitespace-nowrap">
                        {r.shift || "—"}
                        {r.needsReview && (
                          <div className="text-amber-700" title="The punch-in matched no shift">
                            HR review
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        {edit ? (
                          <AmPmTimeInput
                            aria-label="In time"
                            value={edit.inTime}
                            onChange={(inTime) => setEditing({ ...edit, inTime })}
                          />
                        ) : (
                          formatAmPm(r.inTime) || "—"
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {edit ? (
                          <AmPmTimeInput
                            aria-label="Out time"
                            value={edit.outTime}
                            onChange={(outTime) => setEditing({ ...edit, outTime })}
                          />
                        ) : (
                          <>
                            {formatAmPm(r.outTime) || "—"}
                            {r.nextDay && <span className="text-muted-foreground ml-1 text-[11px]">next day</span>}
                          </>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">{hoursLabel(r.worked)}</td>
                      <td className="text-muted-foreground p-3 text-xs">
                        {punchTimes(r).map(formatAmPm).join(" · ")}
                        {r.extra && (
                          <span className="text-gold ml-2 inline-flex items-center gap-1">
                            <AlertTriangle className="h-3 w-3" /> {r.punches.length} punches
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-xs">{r.devices || "—"}</td>
                      <td className="p-3 text-xs">{r.location || "—"}</td>
                      <td className="p-3 text-xs">{r.punchSno || "—"}</td>
                      <td className="p-3">
                        <Badge variant="outline" className={STATUS_TONE[r.status]}>
                          {r.status}
                        </Badge>
                        {r.corrected && (
                          <Badge variant="outline" className="ml-1.5">
                            Edited
                          </Badge>
                        )}
                        {updatedView && server && serverDay.approved?.[r.key] && (
                          <div className="text-gold mt-1 text-xs" title={serverDay.approved[r.key].reason}>
                            Approved request: {formatAmPm(serverDay.approved[r.key].in_time) || "same punch in"} →{" "}
                            {formatAmPm(serverDay.approved[r.key].out_time)}
                            {serverDay.approved[r.key].next_day && " next day"}
                          </div>
                        )}
                      </td>
                      {showAction && (
                        <td className="p-3 whitespace-nowrap">
                          {edit ? (
                            <div className="flex items-center gap-1">
                              <Input
                                aria-label="Reason for the change"
                                placeholder="Reason (required)"
                                className="h-8 w-[180px]"
                                value={edit.reason}
                                onChange={(e) => setEditing({ ...edit, reason: e.target.value })}
                                onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                              />
                              <Button size="sm" className="bg-gradient-emerald h-8 text-white" onClick={saveEdit}>
                                <Check className="h-4 w-4" /> Save
                              </Button>
                              <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditing(null)}>
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              {dayLocked ? (
                                <span
                                  className="text-muted-foreground inline-flex items-center gap-1 text-xs"
                                  title="Attendance for this month is locked for payroll"
                                >
                                  <LockKeyhole className="h-3.5 w-3.5" /> Locked
                                </span>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8"
                                  title="Change the punch in / punch out time of this row"
                                  onClick={() =>
                                    setEditing({
                                      key: r.key,
                                      inTime: r.inTime || "",
                                      outTime: r.outTime || "",
                                      reason: "",
                                    })
                                  }
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Edit
                                </Button>
                              )}
                              {r.history.length > 0 && (
                                <Button size="sm" variant="ghost" className="h-8" onClick={() => setHistoryKey(r.key)}>
                                  <History className="h-3.5 w-3.5" /> History
                                </Button>
                              )}
                              {r.corrected && !dayLocked && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8"
                                  title="Put the original sheet times back in force (recorded in the history)"
                                  onClick={() => revertToOriginal(r.key)}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" /> Revert
                                </Button>
                              )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 text-xs">
            <span>
              Showing {filtered.length ? (current - 1) * PAGE_SIZE + 1 : 0}–
              {Math.min(current * PAGE_SIZE, filtered.length)} of {filtered.length} employee-days
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <span>
                Page {current} of {pages}
              </span>
              <Button size="sm" variant="outline" disabled={current >= pages} onClick={() => setPage(current + 1)}>
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
          </>
          )}

          {rejected.length > 0 && (
            <Card className="shadow-card border-destructive/30">
              <CardContent className="space-y-2 p-4">
                <div className="text-destructive flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4" /> {rejected.length} row(s) were not uploaded
                </div>
                <div className="text-muted-foreground max-h-40 space-y-1 overflow-y-auto text-xs">
                  {rejected.slice(0, 50).map((r, i) => (
                    <div key={i}>
                      {r.file}
                      {r.line != null ? ` · line ${r.line}` : ""} · {r.reason}
                      {r.raw ? ` · ${r.raw}` : ""}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <EmployeeSheetAttendanceDialog employee={person} day={day} view={view} onClose={() => setPerson(null)} />

      <Dialog open={!!historyRow} onOpenChange={(open) => !open && setHistoryKey(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Attendance history: {historyRow?.code} · {historyRow ? displayDate(historyRow.date) : ""}
            </DialogTitle>
          </DialogHeader>
          {historyRow && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                  <tr>
                    {["Version", "In", "Out", "Reason", "Changed by", "Changed at"].map((h) => (
                      <th key={h} className="p-2 text-left whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  <tr>
                    <td className="p-2 font-medium">Original</td>
                    <td className="p-2">{formatAmPm(historyRow.corrected ? historyRow.sheetIn : historyRow.inTime) || "—"}</td>
                    <td className="p-2">{formatAmPm(historyRow.corrected ? historyRow.sheetOut : historyRow.outTime) || "—"}</td>
                    <td className="text-muted-foreground p-2">Uploaded sheet</td>
                    <td className="p-2">—</td>
                    <td className="p-2">—</td>
                  </tr>
                  {historyRow.history.map((v, i) => (
                    <tr key={i} className={cn(i === historyRow.history.length - 1 && "bg-primary/5")}>
                      <td className="p-2 font-medium whitespace-nowrap">
                        Revision {i + 1}
                        {i === historyRow.history.length - 1 && (
                          <Badge variant="outline" className="ml-1.5">
                            Current
                          </Badge>
                        )}
                      </td>
                      <td className="p-2">{v.reverted ? "Original" : formatAmPm(v.inTime) || "—"}</td>
                      <td className="p-2">{v.reverted ? "Original" : formatAmPm(v.outTime) || "—"}</td>
                      <td className="p-2">{v.reason || "—"}</td>
                      <td className="p-2 whitespace-nowrap">{v.by || "—"}</td>
                      <td className="p-2 whitespace-nowrap">{when(v.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}


function Tile({ label, value, hint, tone }) {
  return (
    <Card className="shadow-card">
      <CardContent className="p-4">
        <div className="text-muted-foreground text-[11px] tracking-wider uppercase">{label}</div>
        <div className={cn("mt-1 text-2xl font-bold", tone)}>{value}</div>
        {hint && <div className="text-muted-foreground mt-0.5 text-[11px]">{hint}</div>}
      </CardContent>
    </Card>
  );
}
