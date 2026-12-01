// Attendance sheet upload — HR drops the biometric exports (daily device .TXT, audit-trail .xlsx), the punches are
// paired into one in / out row per employee per day and reviewed here before they go to the register.
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  UploadCloud,
  X,
  Search,
  Download,
  AlertTriangle,
  Pencil,
  Check,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { exportCsv } from "@/lib/export-utils";
import { useScreenAccess } from "@/features/auth/data/module-access";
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
    return data && Array.isArray(data.files) ? data : null;
  } catch {
    return null;
  }
}
const todayIso = () => new Date().toLocaleDateString("en-CA");
const STATUS_TONE = {
  [DAY_STATUS.ok]: "border-primary/30 bg-primary/10 text-primary",
  [DAY_STATUS.noOut]: "border-gold/40 bg-gold/15 text-gold",
  [DAY_STATUS.noIn]: "border-destructive/30 bg-destructive/10 text-destructive",
};

export function AttendanceSheetUploadTab() {
  const access = useScreenAccess("attendance.daily.attendance-upload");
  const canUpload = access.can("Bulk Upload");
  const canExport = access.can("Export");
  const canEdit = access.can("Edit");
  const [stored] = useState(readStore);
  const inputRef = useRef(null);
  const [files, setFiles] = useState(() => stored?.files ?? []); // [{ name, format, punches, rejected }]
  // HR's corrections on top of the sheet: row key ("code|date") -> { inTime, outTime }.
  const [corrections, setCorrections] = useState(() => stored?.corrections ?? {});
  const [editing, setEditing] = useState(null); // { key, inTime, outTime } for the row being corrected
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [q, setQ] = useState("");
  // Attendance is uploaded one day at a time: only punches of this date are reviewed.
  const [day, setDay] = useState(() => stored?.day ?? todayIso());
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  useEffect(() => {
    try {
      if (files.length) localStorage.setItem(STORE_KEY, JSON.stringify({ files, corrections, day }));
      else localStorage.removeItem(STORE_KEY);
    } catch {
      // Storage full or blocked: the sheet still works for this visit, it just will not be kept.
    }
  }, [files, corrections, day]);

  const punches = useMemo(() => files.flatMap((f) => f.punches), [files]);
  const rejected = useMemo(() => files.flatMap((f) => f.rejected), [files]);
  const allRows = useMemo(() => buildDayRows(punches), [punches]);
  const days = useMemo(() => [...new Set(allRows.map((r) => r.date))], [allRows]);
  const rows = useMemo(
    () => allRows.filter((r) => r.date === day).map((r) => applyCorrection(r, corrections[r.key])),
    [allRows, day, corrections],
  );
  const correctedCount = rows.filter((r) => r.corrected).length;
  const count = (s) => rows.filter((r) => r.status === s).length;
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (status === "all" ||
            (status === "extra" ? r.extra : status === "corrected" ? r.corrected : r.status === status)) &&
          (!q || r.code.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [rows, status, q],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  async function addFiles(list) {
    const picked = [...(list ?? [])];
    if (!picked.length) return;
    setBusy(true);
    try {
      const read = [];
      for (const file of picked) {
        if (files.some((f) => f.name === file.name)) {
          toast.info(`${file.name} is already added`);
          continue;
        }
        read.push(await readPunchFile(file));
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
      toast.error(`Could not read the file: ${error?.message ?? "unknown error"}`);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const saveEdit = () => {
    if (!editing) return;
    if (!editing.inTime && !editing.outTime) {
      toast.error("Enter the in time or the out time");
      return;
    }
    setCorrections((prev) => ({ ...prev, [editing.key]: { inTime: editing.inTime, outTime: editing.outTime } }));
    setEditing(null);
    toast.success("Attendance corrected");
  };

  const undoCorrection = (key) =>
    setCorrections((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const downloadAttendance = () =>
    exportCsv(
      `attendance-${day}`,
      ["Emp code", "Date", "In", "Out", "Hours", "Punch SNo", "Status", "Corrected", "Sheet in", "Sheet out"],
      rows.map((r) => [
        r.code,
        displayDate(r.date),
        r.inTime ?? "",
        r.outTime ? `${r.outTime}${r.nextDay ? " (next day)" : ""}` : "",
        r.worked == null ? "" : hoursLabel(r.worked),
        r.punchSno ?? "",
        r.status,
        r.corrected ? "Yes" : "No",
        r.corrected ? (r.sheetIn ?? "") : "",
        r.corrected ? (r.sheetOut ?? "") : "",
      ]),
    );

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
      {/* Step 1 — upload */}
      <Card className="shadow-card">
        <CardContent className="space-y-4 p-5">
          <div>
            <div className="font-semibold">Daily attendance sheet upload</div>
            <p className="text-muted-foreground text-sm">
              Upload the day's punch file from the biometric device once. After that, correct any
              employee's in or out time directly in the table below.
            </p>
          </div>
          {canUpload && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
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
              )}
            >
              <UploadCloud className="text-primary h-9 w-9" />
              <div className="text-sm font-medium">
                {busy ? "Reading file…" : "Drag and drop files here, or click to browse"}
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
          {files.length > 0 && (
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

      {files.length > 0 && (
        <>
          {/* Step 2 — summary */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tile label="Punches" value={rows.reduce((t, r) => t + r.punches.length, 0)} />
            <Tile label="Employees" value={new Set(rows.map((r) => r.code)).size} />
            <Tile label="Attendance date" value={displayDate(day)} />
            <Tile label="Complete" value={count(DAY_STATUS.ok)} tone="text-primary" hint={correctedCount ? `${correctedCount} corrected` : ""} />
            <Tile label="Missing out" value={count(DAY_STATUS.noOut)} tone="text-gold" />
            <Tile label="Rejected lines" value={rejected.length + count(DAY_STATUS.noIn)} tone="text-destructive" />
          </div>

          {/* Step 3 — review */}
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
                  placeholder="Search employee code…"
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
                  <SelectItem value="corrected">Corrected</SelectItem>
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
                    {["Emp code", "Date", "First in", "Last out", "Hours", "All punches", "Device", "Location", "Punch SNo", "Status", ...(canEdit ? ["Action"] : [])].map((h) => (
                      <th key={h} className="p-3 text-left whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={11} className="text-muted-foreground p-8 text-center">
                        No rows match these filters.
                      </td>
                    </tr>
                  )}
                  {visible.map((r) => {
                    const edit = editing?.key === r.key ? editing : null;
                    return (
                    <tr key={r.key} className={cn("hover:bg-muted/30", edit && "bg-primary/5")}>
                      <td className="p-3 font-medium">{r.code}</td>
                      <td className="p-3 whitespace-nowrap">{displayDate(r.date)}</td>
                      <td className="p-3">
                        {edit ? (
                          <Input
                            type="time"
                            aria-label="In time"
                            className="h-8 w-[120px]"
                            value={edit.inTime}
                            onChange={(e) => setEditing({ ...edit, inTime: e.target.value })}
                          />
                        ) : (
                          (r.inTime ?? "—")
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {edit ? (
                          <Input
                            type="time"
                            aria-label="Out time"
                            className="h-8 w-[120px]"
                            value={edit.outTime}
                            onChange={(e) => setEditing({ ...edit, outTime: e.target.value })}
                            onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                          />
                        ) : (
                          <>
                            {r.outTime ?? "—"}
                            {r.nextDay && <span className="text-muted-foreground ml-1 text-[11px]">next day</span>}
                          </>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">{hoursLabel(r.worked)}</td>
                      <td className="text-muted-foreground p-3 text-xs">
                        {r.punches.map((p) => p.time).join(" · ")}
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
                          <Badge
                            variant="outline"
                            className="ml-1.5"
                            title={`In the sheet: in ${r.sheetIn ?? "none"}, out ${r.sheetOut ?? "none"}`}
                          >
                            Corrected
                          </Badge>
                        )}
                      </td>
                      {canEdit && (
                        <td className="p-3 whitespace-nowrap">
                          {edit ? (
                            <div className="flex items-center gap-1">
                              <Button size="sm" className="bg-gradient-emerald h-8 text-white" onClick={saveEdit}>
                                <Check className="h-4 w-4" /> Save
                              </Button>
                              <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditing(null)}>
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8"
                                onClick={() => setEditing({ key: r.key, inTime: r.inTime ?? "", outTime: r.outTime ?? "" })}
                              >
                                <Pencil className="h-3.5 w-3.5" /> Correct
                              </Button>
                              {r.corrected && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8"
                                  title="Go back to the times in the sheet"
                                  onClick={() => undoCorrection(r.key)}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" /> Undo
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

          {rejected.length > 0 && (
            <Card className="shadow-card border-destructive/30">
              <CardContent className="space-y-2 p-4">
                <div className="text-destructive flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4" /> {rejected.length} line(s) could not be read
                </div>
                <div className="text-muted-foreground max-h-40 space-y-1 overflow-y-auto text-xs">
                  {rejected.slice(0, 50).map((r, i) => (
                    <div key={i}>
                      {r.file} · line {r.line} · {r.reason}
                      {r.raw ? ` · ${r.raw}` : ""}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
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
