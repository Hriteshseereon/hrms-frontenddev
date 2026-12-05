import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  Check,
  LockKeyhole,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { attendanceApi } from "@/api/attendanceApi";
import { detailText } from "@/api/payrollRunApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  attendanceLockStore,
  lockAttendance,
  setPayrollAttendanceSnapshot,
  unlockAttendance,
} from "@/features/attendance/data/attendance-pattern";

// No company-wide register endpoint is used; day-wise records come from the work-hours rows.
const NO_REGISTER_ROWS = [];

const listOf = (value) => {
  if (Array.isArray(value)) return value;
  for (const key of ["items", "rows", "employees", "results", "data"]) {
    if (Array.isArray(value?.[key])) return value[key];
    if (Array.isArray(value?.data?.[key])) return value.data[key];
  }
  return [];
};
const idOf = (row) =>
  String(
    row?.employee_id ??
      row?.employeeId ??
      row?.emp_id ??
      row?.empId ??
      row?.employee?.id ??
      row?.id ??
      "",
  );
const nameOf = (row) =>
  row?.employee_name ??
  row?.name ??
  row?.employee?.name ??
  ([row?.first_name, row?.last_name].filter(Boolean).join(" ") || row?.work_email || "Employee");
const valueOf = (row, ...keys) => {
  for (const key of keys) if (row?.[key] !== undefined && row?.[key] !== null) return row[key];
  return null;
};
const metric = (row, ...keys) => {
  const value = valueOf(row, ...keys);
  return value === null ? "—" : value;
};
const numeric = (row, ...keys) => {
  const value = valueOf(row, ...keys);
  const n = Number(value);
  return value === null || value === "" || !Number.isFinite(n) ? null : n;
};
const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? String(value)
    : date.toLocaleString("en-IN", { dateStyle: "medium" });
};
const periodName = (period) =>
  new Date(`${period}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const lockInfo = (payload, period) => {
  const source =
    payload?.locks ?? payload?.data?.locks ?? payload?.items ?? payload?.data ?? payload ?? {};
  if (Array.isArray(source)) return source.find((item) => item.period === period) ?? null;
  return source?.[period] ?? null;
};

const EMPLOYEE_PAGE_SIZE = 20;

export function PayrollAttendanceLockPanel({
  period,
  payrollOrgId,
  canLock,
  actorName,
  employees = [],
}) {
  const [loading, setLoading] = useState(false);
  const [savingLock, setSavingLock] = useState(false);
  const [error, setError] = useState("");
  const [lockStatusUnavailable, setLockStatusUnavailable] = useState(false);
  const [reportRows, setReportRows] = useState([]);
  const [workHourRows, setWorkHourRows] = useState([]);
  const [lockOn, setLockOn] = useState(""); // the date this month locks for payroll (lock day of the next month)
  const [autoLock, setAutoLock] = useState(true); // the automatic lock is on for this company
  const registerRows = NO_REGISTER_ROWS;
  const [locks, setLocks] = useState({});
  const [query, setQuery] = useState("");
  const [employeePage, setEmployeePage] = useState(1);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError("");
    setLocks({});
    try {
      // One call gives the monthly counts and the day-wise records (`days` per employee), both read from
      // attendance_sheet_updated: the table that carries HR's corrections. Late marks are not part of it.
      const results = await Promise.allSettled([
        attendanceApi.getLockSummary(period, { suppressAccessError: true }),
        attendanceApi.getLocks({ suppressAccessError: true }),
      ]);
      const [reportResult, locksResult] = results;
      const hoursResult = reportResult;
      setLockOn(reportResult.status === "fulfilled" ? (reportResult.value?.lock_on ?? "") : "");
      setAutoLock(reportResult.status !== "fulfilled" || reportResult.value?.auto_lock_enabled !== false);
      const failures = results.filter((result) => result.status === "rejected");
      const nextReportRows = reportResult.status === "fulfilled" ? listOf(reportResult.value) : [];
      setReportRows(nextReportRows);
      setPayrollAttendanceSnapshot(period, nextReportRows, employees);
      // Each employee carries `days` plus a `totals` block: lift the totals to the row.
      if (hoursResult.status === "fulfilled")
        setWorkHourRows(
          listOf(hoursResult.value).map((row) =>
            row?.totals
              ? {
                  ...row,
                  half_days: row.totals.half_days,
                  overtime_hours: row.totals.overtime_hours,
                  short_hours: row.totals.short_hours,
                }
              : row,
          ),
        );
      else setWorkHourRows([]);
      if (locksResult.status === "rejected") {
        setLockStatusUnavailable(true);
        unlockAttendance(period, payrollOrgId);
        throw locksResult.reason;
      }
      setLockStatusUnavailable(false);
      const lockList = locksResult.value;
      const nextLocks = lockList?.locks ?? lockList?.data ?? lockList ?? {};
      setLocks(nextLocks);
      const currentLock = lockInfo(lockList, period);
      // Keep the payroll engine's synchronous lock check aligned with the server's persisted state.
      if (currentLock) {
        attendanceLockStore.set((current) => ({
          ...current,
          [`${payrollOrgId}:${period}`]: {
            by: currentLock.by ?? currentLock.locked_by ?? currentLock.lockedBy ?? "HR / Payroll",
            on: currentLock.on ?? currentLock.locked_at ?? currentLock.lockedAt ?? "",
          },
        }));
      } else {
        unlockAttendance(period, payrollOrgId);
      }
      if (failures.length) {
        const reasons = failures
          .map((result) => detailText(result.reason, ""))
          .filter(Boolean);
        setError(reasons.join(" · ") || "Some attendance summaries could not be loaded.");
      }
    } catch (err) {
      setError(
        detailText(err, "Could not load attendance from the server."),
      );
    } finally {
      setLoading(false);
    }
  }, [period, payrollOrgId, employees]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const currentLock = lockInfo(locks, period);
  const locked = loading || lockStatusUnavailable || Boolean(currentLock);
  const allRows = useMemo(() => {
    const reportById = new Map();
    reportRows.forEach((row) => reportById.set(idOf(row).toLowerCase(), row));
    const reportByName = new Map(reportRows.map((row) => [nameOf(row).trim().toLowerCase(), row]));
    const hoursGrouped = new Map();
    workHourRows.forEach((row) => {
      const key = idOf(row).toLowerCase() || nameOf(row).trim().toLowerCase();
      hoursGrouped.set(key, [...(hoursGrouped.get(key) ?? []), row]);
    });
    const hoursById = new Map();
    for (const [key, records] of hoursGrouped) {
      const total = (keys, eventFallback) => {
        const direct = records.map((record) => numeric(record, ...keys));
        if (direct.some((value) => value !== null))
          return direct.reduce((sum, value) => sum + (value ?? 0), 0);
        const isDaily = records.some(
          (record) => record.date || record.att_date || record.work_date,
        );
        return isDaily
          ? records.reduce((sum, record) => sum + (eventFallback(record) ? 1 : 0), 0)
          : null;
      };
      hoursById.set(key, {
        ...records[records.length - 1],
        days:
          records.length === 1 && Array.isArray(records[0].days) ? records[0].days : records,
        half_days: total(["half_days", "halfDays", "half_day_count"], (record) =>
          /half/i.test(String(record.day_type ?? record.dayType ?? "")),
        ),
        overtime_hours: total(["overtime_hours", "overtime", "ot_hours"], () => false),
        short_hours: total(["short_hours", "shortHours"], () => false),
      });
    }
    const hoursByName = new Map(
      [...hoursGrouped.values()].map((records) => [
        nameOf(records[0]).trim().toLowerCase(),
        hoursById.get(idOf(records[0]).toLowerCase() || nameOf(records[0]).trim().toLowerCase()),
      ]),
    );
    const source = employees.length ? employees : reportRows;
    return source.map((employee) => {
      const report =
        reportById.get(idOf(employee).toLowerCase()) ??
        reportByName.get(nameOf(employee).trim().toLowerCase());
      const hours =
        hoursById.get(idOf(employee).toLowerCase()) ??
        hoursByName.get(nameOf(employee).trim().toLowerCase());
      const id = idOf(employee);
      const registerEntry =
        registerRows.find((row) => idOf(row).toLowerCase() === id.toLowerCase()) ??
        registerRows.find(
          (row) => nameOf(row).trim().toLowerCase() === nameOf(employee).trim().toLowerCase(),
        ) ??
        (Array.isArray(hours?.days) && hours.days.length ? hours : undefined);
      return {
        employee,
        report: report?.attendance ?? report?.summary ?? report ?? {},
        hours: hours?.summary ?? hours?.work_hours ?? hours ?? {},
        registerEntry,
      };
    });
  }, [employees, reportRows, workHourRows, registerRows]);
  const rows = useMemo(
    () =>
      allRows.filter(({ employee, report }) =>
        `${nameOf(employee)} ${idOf(employee)} ${employee.department ?? report.department ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [allRows, query],
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / EMPLOYEE_PAGE_SIZE));
  const visibleRows = rows.slice(
    (employeePage - 1) * EMPLOYEE_PAGE_SIZE,
    employeePage * EMPLOYEE_PAGE_SIZE,
  );
  useEffect(() => {
    setEmployeePage((page) => Math.min(page, pageCount));
  }, [pageCount]);
  const readyToLock =
    allRows.length > 0 &&
    allRows.every(({ report, hours }) => {
      const required = [
        numeric(report, "present", "present_days", "present_count"),
        numeric(report, "absent", "absent_days", "absent_count"),
        numeric(report, "leave", "paidLeave", "leave_days", "leave_count"),
        numeric(report, "working_days", "workingDays", "work_days"),
        numeric(hours, "half_days", "halfDays", "half_day_count"),
        numeric(hours, "overtime_hours", "overtime", "ot_hours"),
        numeric(hours, "short_hours", "shortHours"),
      ];
      return required.every((value) => value !== null);
    });

  const totals = useMemo(() => {
    const fields = [
      ["present", "present_days", "present_count"],
      ["absent", "absent_days", "absent_count"],
      ["leave", "leave_days", "leave_count"],
      ["half_days", "halfDays", "half_day_count"],
      ["overtime_hours", "overtime", "ot_hours"],
      ["short_hours", "shortHours"],
      ["working_days", "workingDays", "work_days"],
    ];
    return fields.map(([label, ...keys]) => {
      const values = allRows
        .map((row) => numeric(row.report, ...keys) ?? numeric(row.hours, ...keys))
        .filter((value) => value !== null);
      return {
        label: label.replaceAll("_", " "),
        value: values.length ? values.reduce((sum, value) => sum + value, 0) : "—",
      };
    });
  }, [allRows]);

  const lockMonth = async () => {
    setSavingLock(true);
    try {
      const response = await attendanceApi.lockPayrollMonth(period);
      lockAttendance(period, actorName, payrollOrgId);
      setLocks((previous) => {
        const record = response?.lock ?? response ?? { by: actorName };
        if (Array.isArray(previous))
          return [...previous.filter((item) => item.period !== period), { period, ...record }];
        return { ...previous, [period]: record };
      });
      toast.success(`${periodName(period)} attendance locked`);
      await loadAttendance();
    } catch (err) {
      toast.error(detailText(err, "Could not lock attendance."));
    } finally {
      setSavingLock(false);
    }
  };

  /** DELETE /attendance/locks/{period}: 409 while a payroll run for the month is in progress, 404 if not locked. */
  const unlockMonth = async () => {
    setSavingLock(true);
    try {
      await attendanceApi.unlockPayrollMonth(period);
      unlockAttendance(period, payrollOrgId);
      toast.success(`${periodName(period)} attendance unlocked`);
      await loadAttendance();
    } catch (err) {
      toast.error(detailText(err, "Could not unlock attendance."));
      if ([404, 409].includes(err?.response?.status)) await loadAttendance();
    } finally {
      setSavingLock(false);
    }
  };

  return (
    <>
      <Card className="shadow-card">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-primary/10 text-primary grid h-10 w-10 place-items-center rounded-xl">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Payroll Attendance Lock · {periodName(period)}</div>
              <div className="text-muted-foreground text-xs">
                Review monthly attendance and resolve punch issues before payroll calculation.
              </div>
            </div>
            <Badge
              variant="outline"
              className={
                locked
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-gold/40 bg-gold/15 text-gold"
              }
            >
              {loading
                ? "Checking lock status…"
                : lockStatusUnavailable
                  ? "Status unavailable · read-only"
                  : locked
                    ? "Locked"
                    : "Open for review"}
            </Badge>
            {canLock && !locked && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button disabled={loading || savingLock || !readyToLock || Boolean(error)}>
                    <LockKeyhole className="h-4 w-4" /> Lock Attendance
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Lock {periodName(period)} attendance?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This records the monthly attendance for payroll. After the lock, punches and
                      attendance corrections for this month are not allowed.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Review again</AlertDialogCancel>
                    <AlertDialogAction disabled={savingLock} onClick={lockMonth}>
                      Confirm lock
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            {canLock && !loading && !lockStatusUnavailable && currentLock && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" disabled={savingLock}>
                    Unlock
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Unlock {periodName(period)} attendance?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Punches and leave for this month become editable again. The server refuses
                      this while a payroll run for the month is pending approval, approved,
                      processed or paid.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep locked</AlertDialogCancel>
                    <AlertDialogAction disabled={savingLock} onClick={unlockMonth}>
                      Unlock
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <Button
              variant="outline"
              size="icon"
              onClick={loadAttendance}
              disabled={loading}
              title="Refresh attendance from server"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>

          {!loading && currentLock && (
            <div className="border-primary/20 bg-primary/5 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border px-3 py-2 text-xs">
              <span className="text-primary flex items-center gap-1.5 font-medium">
                <Check className="h-3.5 w-3.5" /> Attendance is read-only for payroll
              </span>
              <span>
                Locked by{" "}
                <b>{currentLock?.by ?? currentLock?.locked_by ?? currentLock?.lockedBy ?? "—"}</b>
              </span>
              <span>
                Locked on{" "}
                <b>
                  {formatDate(currentLock?.on ?? currentLock?.locked_at ?? currentLock?.lockedAt)}
                </b>
              </span>
            </div>
          )}

          {!loading && !currentLock && lockOn && (
            <div className="border-gold/40 bg-gold/10 rounded-lg border px-3 py-2 text-xs">
              Counts are taken from the updated attendance (with HR corrections).{" "}
              {autoLock ? (
                <>
                  This month locks automatically on <b>{lockOn.split("-").reverse().join("/")}</b> at 00:00. It can
                  also be locked earlier with Lock Attendance.
                </>
              ) : (
                <>The automatic lock is off: this month stays open until someone locks it with Lock Attendance.</>
              )}{" "}
              After the lock, the updated attendance of this month cannot be changed.
            </div>
          )}

          {!loading && !locked && allRows.length > 0 && !readyToLock && (
            <div className="border-gold/40 bg-gold/10 rounded-md border p-3 text-xs">
              Attendance cannot be locked until the monthly summary (present, absent, leave, working days,
              half days, overtime and short hours) is available for every employee.
            </div>
          )}

          {error && (
            <div className="border-destructive/30 bg-destructive/5 text-destructive rounded-md border p-3 text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
            <div className="bg-muted/20 rounded-lg border p-3">
              <div className="text-muted-foreground text-xs">Employees</div>
              <div className="mt-1 text-lg font-semibold">{allRows.length}</div>
            </div>
            {totals.map((item) => (
              <div key={item.label} className="bg-muted/20 rounded-lg border p-3">
                <div className="text-muted-foreground text-xs capitalize">{item.label}</div>
                <div className="mt-1 text-lg font-semibold tabular-nums">{item.value}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-muted/20 flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3 py-1.5">
              <Search className="text-muted-foreground h-4 w-4" />
              <Input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setEmployeePage(1);
                }}
                placeholder="Search employee or department"
                className="h-7 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
              />
            </div>
            <span className="text-muted-foreground text-xs">
              {rows.length} of {allRows.length} employees · source: attendance API
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs uppercase">
                <tr>
                  {[
                    "Employee",
                    "Present",
                    "Absent",
                    "Leave",
                    "Half days",
                    "Overtime",
                    "Short hours",
                    "Working days",
                  ].map((heading) => (
                    <th key={heading} className="p-3 text-left">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {loading && !rows.length ? (
                  <tr>
                    <td colSpan={8} className="text-muted-foreground p-8 text-center">
                      Loading attendance from server…
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => {
                    const report = row.report;
                    const hours = row.hours;
                    return (
                      <tr key={idOf(row.employee)} className="hover:bg-muted/20">
                        <td className="p-3 font-medium">
                          {nameOf(row.employee)}
                          <div className="text-muted-foreground font-mono text-xs">
                            {row.employee.employee_code ?? idOf(row.employee)} ·{" "}
                            {row.employee.department ?? report.department ?? "—"}
                          </div>
                        </td>
                        <td className="p-3 tabular-nums">
                          {metric(report, "present", "present_days", "present_count")}
                        </td>
                        <td className="p-3 tabular-nums">
                          {metric(report, "absent", "absent_days", "absent_count")}
                        </td>
                        <td className="p-3 tabular-nums">
                          {metric(report, "leave", "paidLeave", "leave_days", "leave_count")}
                        </td>
                        <td className="p-3 tabular-nums">
                          {metric(hours, "half_days", "halfDays", "half_day_count")}
                        </td>
                        <td className="p-3 tabular-nums">
                          {metric(hours, "overtime_hours", "overtime", "ot_hours")}
                        </td>
                        <td className="p-3 tabular-nums">
                          {metric(hours, "short_hours", "shortHours")}
                        </td>
                        <td className="p-3 tabular-nums">
                          {metric(report, "working_days", "workingDays", "work_days")}
                        </td>
                      </tr>
                    );
                  })
                )}
                {!loading && !error && !rows.length && (
                  <tr>
                    <td colSpan={8} className="text-muted-foreground p-8 text-center">
                      No employee attendance was returned for this month.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {!loading && rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                Showing {(employeePage - 1) * EMPLOYEE_PAGE_SIZE + 1}–
                {Math.min(employeePage * EMPLOYEE_PAGE_SIZE, rows.length)} of {rows.length} employees
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={employeePage <= 1}
                  onClick={() => setEmployeePage((page) => Math.max(1, page - 1))}
                >
                  Previous
                </Button>
                <span className="text-muted-foreground tabular-nums">
                  Page {employeePage} of {pageCount}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={employeePage >= pageCount}
                  onClick={() => setEmployeePage((page) => Math.min(pageCount, page + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
