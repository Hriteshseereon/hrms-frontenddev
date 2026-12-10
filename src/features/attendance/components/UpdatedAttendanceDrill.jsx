// Updated attendance, month first: the months that have attendance (filter by month) -> click a month for its dates,
// one row per date with that day's figures -> click a date for the day table (shown by the parent screen).
// Figures come from the updated attendance (GET /attendance/lock-summary); if that call is not allowed or fails the
// months and dates are still listed, only without the figures.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Eye, Loader2, LockKeyhole, UploadCloud } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { attendanceApi } from "@/api/attendanceApi";
import { displayDate } from "@/features/attendance/data/punch-sheet";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const monthLabel = (m) =>
  new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const weekday = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00`).getDay()];
const num = (v) => (v === undefined || v === null ? "—" : v);

function hoursText(hours) {
  const mins = Math.round(Number(hours || 0) * 60);
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}

/** "Upload Excel" of one row: picks a file and hands it to onPick. The click does not open the row. */
function UploadExcel({ title, busy, disabled, onPick }) {
  const input = useRef(null);
  return (
    <span onClick={(e) => e.stopPropagation()}>
      <Button size="sm" variant="outline" className="h-8" title={title} disabled={disabled} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
        {busy ? "Uploading…" : "Upload Excel"}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </span>
  );
}

/**
 * days: every date ("YYYY-MM-DD") that has attendance. month: "" for the list of months, or the opened "YYYY-MM".
 * reloadKey changes after an edit so the figures are fetched again.
 * canUpload + onUpload(file, "month" | "day", "YYYY-MM-DD"): the Upload Excel action of a month / a date, which
 * overwrites the updated data of that month / that day with the file. uploading: "YYYY-MM" or "YYYY-MM-DD" in progress.
 */
export function UpdatedAttendanceDrill({ days, month, onOpenMonth, onOpenDate, onBack, reloadKey, canUpload, onUpload, uploading }) {
  const [pick, setPick] = useState(""); // month filter on the list of months
  const [summaries, setSummaries] = useState({}); // "YYYY-MM" -> lock summary, or null when it could not be loaded

  const months = useMemo(() => [...new Set(days.map((d) => d.slice(0, 7)))].sort().reverse(), [days]);
  const monthsKey = months.join(",");

  useEffect(() => {
    let live = true;
    const wanted = monthsKey ? monthsKey.split(",") : [];
    Promise.allSettled(wanted.map((m) => attendanceApi.getLockSummary(m, { suppressAccessError: true }))).then(
      (results) => {
        if (!live) return;
        setSummaries(Object.fromEntries(wanted.map((m, i) => [m, results[i].status === "fulfilled" ? results[i].value : null])));
      },
    );
    return () => {
      live = false;
    };
  }, [monthsKey, reloadKey]);

  const th = "p-3 text-left whitespace-nowrap";
  const head = "bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase";

  // ---- level 2: the dates of the opened month
  if (month) {
    const summary = summaries[month];
    const byDate = {};
    for (const e of summary?.employees ?? []) {
      for (const d of e.days ?? []) {
        const row = (byDate[String(d.date).slice(0, 10)] ??= { employees: 0, missing: 0, edited: 0, hours: 0 });
        row.employees += 1;
        row.missing += !d.in || !d.out ? 1 : 0;
        row.edited += d.edited ? 1 : 0;
        row.hours += Number(d.worked_hours || 0);
      }
    }
    const dates = [...new Set([...days.filter((d) => d.startsWith(month)), ...Object.keys(byDate)])].sort();
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" onClick={onBack}>
            <ChevronLeft className="h-4 w-4" /> All months
          </Button>
          <div className="text-sm font-semibold">{monthLabel(month)}</div>
          {summary?.locked && (
            <Badge variant="outline" className="gap-1">
              <LockKeyhole className="h-3 w-3" /> Locked
            </Badge>
          )}
        </div>
        <Card className="shadow-card">
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className={head}>
                <tr>
                  {["Date", "Day", "Employees", "Missing punch", "Edited", "Total hours", "Action"].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {dates.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-muted-foreground p-8 text-center">
                      No attendance in this month.
                    </td>
                  </tr>
                )}
                {dates.map((d) => {
                  const row = byDate[d];
                  return (
                    <tr key={d} className="hover:bg-muted/30 cursor-pointer" onClick={() => onOpenDate(d)}>
                      <td className="text-primary p-3 font-medium whitespace-nowrap">{displayDate(d)}</td>
                      <td className="p-3">{weekday(d)}</td>
                      <td className="p-3">{num(row?.employees)}</td>
                      <td className="p-3">{num(row?.missing)}</td>
                      <td className="p-3">{num(row?.edited)}</td>
                      <td className="p-3 whitespace-nowrap">{row ? hoursText(row.hours) : "—"}</td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Button size="sm" variant="outline" className="h-8">
                            <Eye className="h-3.5 w-3.5" /> View
                          </Button>
                          {canUpload && !summary?.locked && (
                            <UploadExcel
                              title={`Upload an Excel for ${displayDate(d)}: it overwrites the updated data of this day only`}
                              busy={uploading === d}
                              disabled={Boolean(uploading)}
                              onPick={(file) => onUpload(file, "day", d)}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ---- level 1: the months
  const shown = pick ? months.filter((m) => m === pick) : months;
  return (
    <div className="space-y-3">
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <span className="text-muted-foreground text-sm">Month</span>
          <Input
            type="month"
            aria-label="Attendance month"
            className="h-9 w-[180px]"
            min={months[months.length - 1]}
            max={months[0]}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
          />
          {pick && (
            <Button size="sm" variant="ghost" onClick={() => setPick("")}>
              Show all months
            </Button>
          )}
        </CardContent>
      </Card>
      <Card className="shadow-card">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className={head}>
              <tr>
                {["Month", "Days with attendance", "Employees", "Present", "Absent", "Leave", "Edited days", "Status", "Action"].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {shown.length === 0 && (
                <tr>
                  <td colSpan={9} className="text-muted-foreground p-8 text-center">
                    {pick ? `No attendance uploaded for ${monthLabel(pick)}.` : "No attendance uploaded yet."}
                  </td>
                </tr>
              )}
              {shown.map((m) => {
                const s = summaries[m];
                return (
                  <tr key={m} className="hover:bg-muted/30 cursor-pointer" onClick={() => onOpenMonth(m)}>
                    <td className="text-primary p-3 font-medium whitespace-nowrap">{monthLabel(m)}</td>
                    <td className="p-3">{days.filter((d) => d.startsWith(m)).length}</td>
                    <td className="p-3">{num(s?.total_employees)}</td>
                    <td className="p-3">{num(s?.totals?.present)}</td>
                    <td className="p-3">{num(s?.totals?.absent)}</td>
                    <td className="p-3">{num(s?.totals?.leave)}</td>
                    <td className="p-3">{num(s?.totals?.edited_days)}</td>
                    <td className="p-3">
                      {s ? <Badge variant="outline">{s.locked ? "Locked" : "Open"}</Badge> : "—"}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="outline" className="h-8">
                          <Eye className="h-3.5 w-3.5" /> View
                        </Button>
                        {canUpload && !s?.locked && (
                          <UploadExcel
                            title={`Upload an Excel for ${monthLabel(m)}: it overwrites the updated data of this month`}
                            busy={uploading === m}
                            disabled={Boolean(uploading)}
                            onPick={(file) => onUpload(file, "month", `${m}-01`)}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}