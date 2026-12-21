// One employee's attendance for a day, a week or a month — opened by clicking an employee on the Attendance Sheet
// Upload screen. Reads both tables for the period (attendance_records = original, attendance_sheet_updated = modified)
// through attendanceSheetApi.getEmployee and shows the table the screen is on (Original data or Updated data).
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { exportXlsx } from "@/lib/export-utils";
import { attendanceSheetApi, attendanceApi, employeeAttendanceApi } from "@/api/attendanceApi";
import { DAY_STATUS, displayDate, hoursLabel } from "@/features/attendance/data/punch-sheet";
import { formatAmPm } from "@/components/common/AmPmTimeInput";

const PERIODS = [
  { value: "day", label: "Day wise" },
  { value: "week", label: "Week wise" },
  { value: "month", label: "Month wise" },
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS_TONE = {
  [DAY_STATUS.ok]: "border-primary/30 bg-primary/10 text-primary",
  [DAY_STATUS.noOut]: "border-gold/40 bg-gold/15 text-gold",
};

// Dates are handled as "YYYY-MM-DD" strings and moved in UTC, so the local time zone never shifts a day.
const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (d) => d.toISOString().slice(0, 10);
const addDays = (iso, n) => {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};
const weekday = (iso) => WEEKDAYS[toDate(iso).getUTCDay()];

/** First and last date of the period that contains `anchor` (weeks run Monday to Sunday). */
function periodRange(period, anchor) {
  if (period === "day") return [anchor, anchor];
  if (period === "week") {
    const start = addDays(anchor, -((toDate(anchor).getUTCDay() + 6) % 7));
    return [start, addDays(start, 6)];
  }
  const d = toDate(anchor);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return [toIso(first), toIso(last)];
}
function shiftAnchor(period, anchor, step) {
  if (period === "day") return addDays(anchor, step);
  if (period === "week") return addDays(anchor, 7 * step);
  const d = toDate(anchor);
  return toIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + step, 1)));
}
function periodLabel(period, from, to) {
  if (period === "day") return `${weekday(from)}, ${displayDate(from)}`;
  if (period === "week") return `${displayDate(from)} – ${displayDate(to)}`;
  return toDate(from).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
const minutes = (hhmm) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null);
/** A server row -> what the table shows. Hours come from the two times (an out before the in is the next day). */
function toRow(o) {
  const inTime = o.in_time ? String(o.in_time).slice(0, 5) : null;
  const outTime = o.out_time ? String(o.out_time).slice(0, 5) : null;
  const a = minutes(inTime);
  const b = minutes(outTime);
  const worked = a != null && b != null ? (b > a ? b - a : b + 1440 - a) : null;
  return {
    id: o.id,
    date: String(o.date).slice(0, 10),
    inTime,
    outTime,
    worked,
    punches: (o.punches ?? []).map((p) => String(p.time ?? "").slice(0, 5)).filter(Boolean),
    location: o.location ?? "",
    shift: o.shift_name ?? "",
    needsReview: Boolean(o.needs_review),
    status: outTime ? DAY_STATUS.ok : DAY_STATUS.noOut,
    edited: Boolean(o.is_edited),
    reason: o.edit_reason ?? "",
  };
}
const errorText = (err) => {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  if (err?.response?.status === 404) return "the server does not have this feature yet (restart the backend)";
  return typeof detail === "string" ? detail : (err?.message ?? "Something went wrong");
};

/**
 * @param {{ employee: { id: string, code: string } | null, day: string, view: "original" | "updated",
 *           onClose: () => void }} props
 */
export function EmployeeSheetAttendanceDialog({ employee, day, view, onClose }) {
  const [period, setPeriod] = useState("day");
  const [anchor, setAnchor] = useState(day);
  const [data, setData] = useState(null); // { employee, original: [], updated: [] }
  const [loading, setLoading] = useState(false);

  // A newly opened employee starts on the day the screen is showing.
  useEffect(() => {
    if (!employee) return;
    setPeriod("day");
    setAnchor(day);
    setData(null);
  }, [employee, day]);

  const [from, to] = useMemo(() => periodRange(period, anchor), [period, anchor]);

  useEffect(() => {
    if (!employee?.id) return undefined;
    let alive = true;
    setLoading(true);
    attendanceSheetApi
      .getEmployee(employee.id, from, to)
      .then((res) => alive && setData(res))
      .catch((err) => alive && toast.error(`Could not load the attendance: ${errorText(err)}`))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [employee?.id, from, to]);

  // Month wise also shows the month's present / absent totals: the same counts as the Attendance Lock screen
  // (weekly offs, holidays and leave are not absences, which this dialog cannot tell from its own rows).
  const [monthTotals, setMonthTotals] = useState(null);
  const month = period === "month" ? from.slice(0, 7) : "";
  useEffect(() => {
    setMonthTotals(null);
    if (!employee?.id || !month) return undefined;
    let alive = true;
    attendanceApi
      .getLockSummary(month, { suppressAccessError: true })
      .then((res) => {
        const mine = (res?.employees ?? []).find((e) => String(e.employee_id) === String(employee.id));
        if (alive && mine) setMonthTotals({ present: mine.present, absent: mine.absent });
      })
      .catch(() => {}); // the cards then show a dash
    return () => {
      alive = false;
    };
  }, [employee?.id, month]);

  // The employee's weekly offs in the period (from the attendance calendar): they are not days on which
  // attendance was expected, so "Days with attendance" leaves them out of its total.
  const [weekOffs, setWeekOffs] = useState([]);
  useEffect(() => {
    setWeekOffs([]);
    if (!employee?.id) return undefined;
    let alive = true;
    employeeAttendanceApi
      .employee(employee.id, { start_date: from, end_date: to })
      .then((res) => {
        if (!alive) return;
        setWeekOffs((res?.days ?? []).filter((d) => d.status === "WO").map((d) => String(d.date).slice(0, 10)));
      })
      .catch(() => {}); // the total then counts every day of the period
    return () => {
      alive = false;
    };
  }, [employee?.id, from, to]);

  const rows = useMemo(() => (data?.[view] ?? []).map(toRow), [data, view]);
  // Every date of the period gets a line, so the days without attendance are visible too.
  const lines = useMemo(() => {
    const out = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const ofDay = rows.filter((r) => r.date === d);
      if (ofDay.length) ofDay.forEach((r) => out.push(r));
      else out.push({ id: `none-${d}`, date: d, none: true });
    }
    return out;
  }, [rows, from, to]);
  const present = new Set(rows.map((r) => r.date)).size;
  // every day of the period, less the weekly offs nobody worked on
  const dayCount = new Set(lines.filter((r) => !(r.none && weekOffs.includes(r.date))).map((r) => r.date)).size;
  const total = rows.reduce((t, r) => t + (r.worked ?? 0), 0);
  const missingOut = rows.filter((r) => r.status === DAY_STATUS.noOut).length;
  const edited = rows.filter((r) => r.edited).length;
  const who = data?.employee;

  const download = () =>
    exportXlsx(
      `attendance-${employee.code}-${from}-to-${to}-${view}`,
      `Attendance ${employee.code}`,
      ["Emp code", "Employee", "Date", "Day", "Shift", "Punch in", "Punch out", "Hours", "All punches", "Location", "Status", "Edited", "Reason"],
      lines.map((r) => [
        employee.code,
        who?.name ?? "",
        displayDate(r.date),
        weekday(r.date),
        r.none ? "" : `${r.shift}${r.needsReview ? " (HR review)" : ""}`,
        formatAmPm(r.inTime),
        formatAmPm(r.outTime),
        r.none ? "" : hoursLabel(r.worked),
        r.none ? "" : r.punches.map(formatAmPm).join(" "),
        r.location ?? "",
        r.none ? "No attendance" : r.status,
        r.edited ? "Yes" : "",
        r.reason ?? "",
      ]),
    );

  const switchClass = (active) =>
    cn(
      "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
      active ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <Dialog open={!!employee} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {employee?.code}
            {who?.name ? ` · ${who.name}` : ""}
          </DialogTitle>
          {(who?.designation || who?.department) && (
            <p className="text-muted-foreground text-xs">
              {[who.designation, who.department].filter(Boolean).join(" · ")}
            </p>
          )}
        </DialogHeader>

        <div className="bg-muted/40 inline-flex w-fit rounded-lg border p-1">
          {PERIODS.map((p) => (
            <button key={p.value} type="button" onClick={() => setPeriod(p.value)} className={switchClass(period === p.value)}>
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" aria-label="Previous" onClick={() => setAnchor(shiftAnchor(period, anchor, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[190px] text-center text-sm font-semibold">{periodLabel(period, from, to)}</span>
            <Button size="sm" variant="outline" aria-label="Next" onClick={() => setAnchor(shiftAnchor(period, anchor, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <Button size="sm" variant="outline" onClick={download} disabled={loading || !data}>
            <Download className="h-4 w-4" /> Download
          </Button>
        </div>

        <div className={cn("grid grid-cols-2 gap-3", period === "month" ? "sm:grid-cols-3 lg:grid-cols-6" : view === "original" ? "sm:grid-cols-3" : "sm:grid-cols-4")}>
          {[
            ["Days with attendance", `${present} of ${dayCount}`],
            ...(period === "month"
              ? [
                  ["Total present", monthTotals?.present ?? "—"],
                  ["Total absent", monthTotals?.absent ?? "—"],
                ]
              : []),
            ["Total hours", hoursLabel(total)],
            ["Missing out", missingOut],
            // edits exist only on the updated data; the original data is never edited
            ...(view === "original" ? [] : [["Edited", edited]]),
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border p-3">
              <div className="text-muted-foreground text-[11px] tracking-wider uppercase">{label}</div>
              <div className="mt-1 text-lg font-semibold">{value}</div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {["Date", "Day", "Shift", "Punch in", "Punch out", "Hours", "All punches", "Location", "Status"].map((h) => (
                  <th key={h} className="p-2.5 text-left whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {!data && (
                <tr>
                  <td colSpan={9} className="text-muted-foreground p-6 text-center">
                    {loading ? "Loading…" : "The attendance could not be loaded."}
                  </td>
                </tr>
              )}
              {data &&
                lines.map((r) => (
                  <tr key={r.id} className={cn(r.none && "text-muted-foreground", r.edited && "bg-primary/5", loading && "opacity-60")}>
                    <td className="p-2.5 whitespace-nowrap">{displayDate(r.date)}</td>
                    <td className="p-2.5">{weekday(r.date)}</td>
                    <td className="p-2.5 text-xs whitespace-nowrap">
                      {r.none ? "—" : r.shift || "—"}
                      {r.needsReview && <div className="text-gold text-[11px]">HR review</div>}
                    </td>
                    <td className="p-2.5 whitespace-nowrap">{formatAmPm(r.inTime) || "—"}</td>
                    <td className="p-2.5 whitespace-nowrap">
                      {formatAmPm(r.outTime) || "—"}
                      {r.outTime && r.inTime && r.outTime <= r.inTime && (
                        <span className="text-muted-foreground ml-1 text-[11px]">next day</span>
                      )}
                    </td>
                    <td className="p-2.5 whitespace-nowrap">{r.none ? "—" : hoursLabel(r.worked)}</td>
                    <td className="text-muted-foreground p-2.5 text-xs">{r.none ? "—" : r.punches.map(formatAmPm).join(" · ")}</td>
                    <td className="p-2.5 text-xs">{r.location || "—"}</td>
                    <td className="p-2.5 whitespace-nowrap">
                      {r.none ? (
                        "No attendance"
                      ) : (
                        <>
                          <Badge variant="outline" className={STATUS_TONE[r.status]}>
                            {r.status}
                          </Badge>
                          {r.edited && (
                            <Badge variant="outline" className="ml-1.5" title={r.reason}>
                              Edited
                            </Badge>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
