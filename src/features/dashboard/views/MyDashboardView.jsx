/**
 * Employee portal → My Dashboard. Server data only (the mobile app's dashboard shows the same cards):
 * GET /me, /me/record (manager), /attendance/today + /attendance/my-summary, /leave/balances/me,
 * /me/payslips/months, /emp/movements (promotion), /documents/policies-circulars and the holiday calendars.
 * A card whose module is switched off for the employee is not shown and its endpoint is never called.
 *
 * Layout, in full-width rows so no row is left half empty: greeting header; KPIs + this month beside today's punch
 * card; quick actions; leave balance + upcoming holidays (sharing the row by how many leave types there are);
 * promotion; notices. Neutral surfaces; colour only for the primary button and attendance status.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "@/lib/router";
import {
  AlarmClock,
  Award,
  Briefcase,
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  History,
  Hourglass,
  LogIn,
  LogOut,
  MessageSquareWarning,
  Plane,
  Sun,
  TriangleAlert,
  UserRound,
  Wallet,
  XCircle,
  Zap,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { attendanceApi } from "@/api/attendanceApi";
import { leaveApi } from "@/api/leaveApi";
import { payrollRunApi } from "@/api/payrollRunApi";
import { getMe, getMyRecord } from "@/api/meApi";
import { resolveApiUrl } from "@/api/employeeApi";
import SuperAdmin_policyCircular from "@/api/policy_circular";
import { api } from "@/services/api/client";
import { canOpen, useCurrentUser } from "@/features/auth/data/auth-session";
import { useModuleAccess } from "@/features/auth/data/module-access";
import { useDisplayRole } from "@/features/auth/data/session-store";
import { fmtDay, money } from "@/features/employees/components/MyRecordTabs";
import { loadEmployeeHolidays } from "@/features/organization/data/employeeHolidayAdapter";

const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const round = (v) => Math.round(v * 100) / 100;
const hours = (v) => (num(v) == null ? "—" : `${Number(v).toFixed(1)}h`);
const up = (v) => String(v ?? "").toUpperCase();
const initials = (name) =>
  String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";
const isoOf = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};
/** "2026-12" → "December 2026". */
const monthName = (period) => {
  const m = /^(\d{4})-(\d{2})/.exec(String(period ?? ""));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
};
/** Days from today to a YYYY-MM-DD date: "Today", "Tomorrow", "In 10 days". */
const daysAway = (isoDate) => {
  const [y, m, d] = String(isoDate).split("-").map(Number);
  const now = new Date();
  const diff = Math.round(
    (new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) /
      86_400_000,
  );
  return diff <= 0 ? "Today" : diff === 1 ? "Tomorrow" : `In ${diff} days`;
};

/** "09:30:00" → "09:30 am"; an ISO date-time → its local time. */
function fmtTime(v) {
  if (!v) return "—";
  const m = /^(\d{2}):(\d{2})/.exec(String(v));
  const d = m ? new Date() : new Date(v);
  if (m) d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * GET /leave/balances/me ({ data: [...] }) → { name, code, entitled, used, pending, available } per type, as on mobile.
 * Unpaid leave (LOP) is left out: the backend sends 999 as "unlimited".
 */
function balanceLines(response) {
  const d = response?.data ?? response;
  const rows = Array.isArray(d) ? d : (d?.items ?? []);
  return rows
    .map((b) => {
      const entitled = num(b.entitled ?? b.total ?? b.allocated) ?? 0;
      const used = num(b.used) ?? 0;
      const pending = num(b.pending) ?? 0;
      const raw = num(b.available ?? b.balance);
      return {
        name: String(b.leave_type_name ?? b.type ?? b.leave_type ?? b.code ?? "Leave"),
        code: b.code ?? "",
        entitled,
        used,
        pending,
        available: raw == null ? Math.max(0, entitled - used - pending) : raw,
      };
    })
    .filter((l) => l.available < 999);
}

/** The server's message, e.g. {"detail": "…"}, else the fallback. */
function errorText(err, fallback) {
  const detail = err?.response?.data?.detail ?? err?.detail;
  return typeof detail === "string" && detail ? detail : err?.userMessage || fallback;
}

/** 404 until HR publishes the first payslip on some backend versions: that just means "none yet". */
async function loadPayslipMonths(employeeId) {
  try {
    const data = await payrollRunApi.myPayslipMonths(employeeId);
    return data?.items ?? (Array.isArray(data) ? data : []);
  } catch (e) {
    if (e?.response?.status === 404) return [];
    throw e;
  }
}

async function loadNotices() {
  const { data } = await SuperAdmin_policyCircular.getAll({
    page: 1,
    page_size: 4,
    sort_by: "effective_date",
    sort_order: "desc",
  });
  return Array.isArray(data) ? data : (data?.items ?? []);
}

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="text-4xl font-semibold tracking-tight tabular-nums">
      {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
    </div>
  );
}

/** A card with a title row (optional subtitle and link) and a body. */
function Panel({ title, subtitle, to, action, className = "", children }) {
  return (
    <Card className={`shadow-card ${className}`}>
      <CardContent className="p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {subtitle && <p className="text-muted-foreground mt-0.5 text-xs">{subtitle}</p>}
          </div>
          {to && action ? (
            <Link
              href={to}
              className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center gap-0.5 text-xs font-medium transition"
            >
              {action} <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function InfoChip({ icon: Icon, label, value }) {
  return (
    <span className="border-border bg-card inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs">
      <Icon className="text-muted-foreground h-3.5 w-3.5" />
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </span>
  );
}

function Kpi({ label, value, sub, icon: Icon, to }) {
  return (
    <Link href={to} className="group block h-full">
      <Card className="shadow-card group-hover:border-primary/40 h-full transition">
        <CardContent className="flex items-start gap-3 p-4">
          <div className="bg-primary/10 text-primary grid h-10 w-10 shrink-0 place-items-center rounded-lg">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-muted-foreground text-xs font-medium">{label}</div>
            <div className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums">{value}</div>
            {sub && <div className="text-muted-foreground mt-0.5 truncate text-xs">{sub}</div>}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

function MonthStat({ icon: Icon, tone = "text-muted-foreground", label, value }) {
  return (
    <div className="bg-muted/40 rounded-lg px-4 py-3">
      <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Icon className={`h-3.5 w-3.5 ${tone}`} /> {label}
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value ?? "—"}</div>
    </div>
  );
}

function TimeBox({ icon: Icon, label, value }) {
  return (
    <div className="border-border rounded-lg border px-3 py-2.5">
      <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-0.5 text-base font-semibold tabular-nums">{value}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

/** Today's punch status (GET /attendance/today) with a link to the punch card on My Attendance. */
function TodayCard({ query }) {
  const t = query.data;
  const punchedIn = Boolean(t?.is_punched_in);
  const punches = t?.today_punches ?? [];
  const open = [...punches].reverse().find((x) => !x.out_time);
  const lastOut = [...punches].reverse().find((x) => x.out_time);
  const checkIn = punchedIn
    ? fmtTime(open?.in_time ?? t?.active_punch?.punch_in)
    : fmtTime(punches[0]?.in_time);
  const missed = t?.missed_punch_outs?.length ?? 0;
  const status = punchedIn ? "Checked in" : t?.locked ? "Locked" : "Not checked in";
  const statusTone = punchedIn
    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
    : t?.locked
      ? "border-gold/40 bg-gold/15 text-gold"
      : "border-border bg-muted text-muted-foreground";
  return (
    <Card className="shadow-card h-full">
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Today</h2>
            <p className="text-muted-foreground mt-0.5 text-xs">
              {new Date().toLocaleDateString(undefined, {
                weekday: "long",
                day: "numeric",
                month: "short",
              })}
            </p>
          </div>
          {!query.isLoading && !query.error && (
            <Badge variant="outline" className={`gap-1.5 ${statusTone}`}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${punchedIn ? "bg-emerald-500" : "bg-muted-foreground/60"}`}
              />
              {status}
            </Badge>
          )}
        </div>

        <LiveClock />

        {query.isLoading ? (
          <Skeleton className="h-16 w-full rounded-lg" />
        ) : query.error ? (
          <p className="text-destructive text-sm">
            {errorText(query.error, "Could not load today’s status.")}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <TimeBox icon={LogIn} label="Check in" value={checkIn} />
            <TimeBox
              icon={LogOut}
              label="Check out"
              value={punchedIn ? "—" : fmtTime(lastOut?.out_time)}
            />
          </div>
        )}

        {t?.shift ? (
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <Briefcase className="h-3.5 w-3.5" />
            <span>
              {t.shift.name} · {fmtTime(t.shift.start)} – {fmtTime(t.shift.end)}
            </span>
          </div>
        ) : null}

        {missed ? (
          <Link
            href="/emp/attendance"
            className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 transition hover:bg-amber-500/15 dark:text-amber-300"
          >
            <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">
              {missed} missed punch-out{missed > 1 ? "s" : ""} — regularise
            </span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        ) : null}

        <Button asChild variant={punchedIn ? "outline" : "default"} className="mt-auto w-full">
          <Link href="/emp/attendance">{punchedIn ? "Go to punch out" : "Go to punch in"}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/** GET /emp/movements → the latest effective promotion and one still in progress (either may be missing). */
function promotionsOf(movements) {
  const promos = (movements?.promotions ?? []).filter(
    (p) => !["CANCELLED", "REJECTED", "DRAFT"].includes(up(p.status)),
  );
  const done = promos
    .filter((p) => up(p.status) === "EFFECTIVE")
    .sort((x, y) =>
      String(y.effective_from ?? "").localeCompare(String(x.effective_from ?? "")),
    )[0];
  const live = promos.find((p) => up(p.status) !== "EFFECTIVE");
  return { done, live };
}

/** The promotion card. Hidden when there is no promotion. */
function PromotionCard({ done, live }) {
  if (!done && !live) return null;
  const grade = (p) =>
    p.from_grade || p.to_grade ? `${p.from_grade ?? "—"} → ${p.to_grade ?? "—"}` : "";
  return (
    <Panel title="Promotion" to="/emp/movements" action="Open">
      <div className="space-y-3">
        {done ? (
          <div className="flex items-start gap-3">
            <div className="bg-gold/15 text-gold grid h-10 w-10 shrink-0 place-items-center rounded-lg">
              <Award className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">
                {done.to_designation ?? "—"}
                <span className="text-muted-foreground font-normal">
                  {" "}
                  · promoted from {done.from_designation ?? "—"}
                </span>
              </div>
              <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span>Effective {fmtDay(done.effective_from) || "—"}</span>
                {grade(done) && <span>Grade {grade(done)}</span>}
                {done.letter_ref && (
                  <span>
                    {done.letter_type ?? "Letter"} {done.letter_ref}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : null}
        {live ? (
          <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs">
            <span className="min-w-0">
              Promotion to <span className="font-medium">{live.to_designation ?? "—"}</span>
              {live.purpose ? ` · ${live.purpose}` : ""}
            </span>
            <Badge variant="outline" className="shrink-0">
              {live.status}
            </Badge>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

/** Columns for the leave cards and holiday tiles by how many there are, so a row is never left half empty. */
const LEAVE_GRID = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2",
  6: "grid-cols-1 sm:grid-cols-3",
};
const HOLIDAY_GRID_WIDE = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2",
};
const HOLIDAY_GRID_FULL = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

function LeaveCard({ line: l }) {
  return (
    <div className="border-border space-y-2.5 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">{l.name}</span>
        {l.code && (
          <span className="text-muted-foreground text-[11px] font-semibold">{l.code}</span>
        )}
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-bold tabular-nums">{round(l.available)}</span>
        <span className="text-muted-foreground text-xs">
          {l.entitled ? `of ${round(l.entitled)} left` : "left"}
        </span>
      </div>
      <Progress value={l.entitled ? (l.available / l.entitled) * 100 : 0} className="h-1.5" />
      <div className="text-muted-foreground text-xs">
        {round(l.used)} used{l.pending ? ` · ${round(l.pending)} on hold` : ""}
      </div>
    </div>
  );
}

/** One holiday: date chip, name, weekday · type · paid, and how far away it is. `boxed` draws it as a tile. */
function HolidayRow({ holiday: h, boxed = false }) {
  const d = new Date(`${h.from}T00:00:00`);
  return (
    <div
      className={`flex items-center gap-3 ${boxed ? "border-border rounded-lg border p-3" : ""}`}
    >
      <div className="bg-gold/15 text-gold w-11 shrink-0 rounded-lg py-1.5 text-center">
        <div className="text-base leading-none font-bold">{d.getDate()}</div>
        <div className="mt-0.5 text-[10px] font-semibold uppercase">
          {d.toLocaleDateString(undefined, { month: "short" })}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{h.name}</div>
        <div className="text-muted-foreground truncate text-xs">
          {[
            d.toLocaleDateString(undefined, { weekday: "long" }),
            h.type,
            h.paid ? "Paid" : "Unpaid",
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      <span className="text-muted-foreground shrink-0 text-xs">{daysAway(h.from)}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

function EmpDashboard() {
  const user = useCurrentUser();
  const roleLabel = useDisplayRole(user.role);
  const moduleOn = useModuleAccess();
  const can = (route) => canOpen(user.role, route) && moduleOn(route);

  const meQuery = useQuery({ queryKey: ["emp-dashboard", "me"], queryFn: getMe });
  const profile = meQuery.data;
  const employeeId = profile?.employee_id ?? null;
  // GET /me answers employee_id: null for a login with no employee record; the employee endpoints would refuse it.
  const linked = !profile || Boolean(employeeId);
  const ready = Boolean(employeeId);
  const attendanceOn = ready && can("/emp/attendance");
  const leaveOn = ready && can("/emp/leave");
  const payOn = ready && can("/emp/payslips");
  const holidaysOn = can("/emp/holidays");
  const noticesOn = can("/emp/notices");

  // staleTime 0: a punch made on My Attendance shows as soon as the employee comes back here.
  const today = useQuery({
    queryKey: ["emp-dashboard", "today"],
    queryFn: () => attendanceApi.getTodayStatus(),
    enabled: attendanceOn,
    staleTime: 0,
  });
  const summary = useQuery({
    queryKey: ["emp-dashboard", "summary"],
    queryFn: () => attendanceApi.getMySummary(),
    enabled: attendanceOn,
    staleTime: 0,
  });
  const balances = useQuery({
    queryKey: ["emp-dashboard", "leave-balances"],
    queryFn: () => leaveApi.getMyBalances(),
    enabled: leaveOn,
  });
  const payslips = useQuery({
    queryKey: ["emp-dashboard", "payslip-months", employeeId],
    queryFn: () => loadPayslipMonths(employeeId),
    enabled: payOn,
  });
  const record = useQuery({
    queryKey: ["emp-dashboard", "record-job"],
    queryFn: () => getMyRecord(["job"]),
    enabled: ready,
  });
  const movements = useQuery({
    queryKey: ["emp-dashboard", "movements"],
    queryFn: () => api.get("/emp/movements"),
    enabled: ready,
  });
  const notices = useQuery({
    queryKey: ["emp-dashboard", "notices"],
    queryFn: loadNotices,
    enabled: noticesOn,
  });
  const holidays = useQuery({
    queryKey: ["emp-dashboard", "holidays"],
    queryFn: () => loadEmployeeHolidays(),
    enabled: holidaysOn,
  });

  const name = profile?.full_name || user.name || "";
  const firstName = name.split(" ")[0];
  const subtitle =
    [profile?.designation, profile?.department, profile?.branch_name].filter(Boolean).join(" · ") ||
    profile?.company_name ||
    roleLabel;
  const photo = resolveApiUrl(profile?.profile_photo_url);
  const rec = record.data?.record ?? record.data;
  const managerName = rec?.reporting_manager?.name ?? null;
  const s = summary.data;

  const leave = balanceLines(balances.data);
  const leaveTotal = leave.reduce((sum, l) => sum + l.entitled, 0);
  const leaveUsed = leave.reduce((sum, l) => sum + l.used + l.pending, 0);

  const lastPaid = [...(payslips.data ?? [])].sort((a, b) =>
    String(b.month).localeCompare(String(a.month)),
  )[0];

  const todayIso = isoOf(new Date());
  const upcoming = (holidays.data ?? []).filter((h) => (h.to ?? h.from) >= todayIso).slice(0, 4);
  const noticeList = noticesOn ? (notices.data ?? []) : [];

  const actions = [
    { label: "Apply leave", to: "/emp/leave", icon: Plane },
    { label: "Attendance", to: "/emp/attendance", icon: History },
    { label: "Regularise", to: "/emp/attendance", icon: Clock },
    { label: "Timesheets", to: "/emp/timesheets", icon: FileText },
    { label: "Payslips", to: "/emp/payslips", icon: Wallet },
    { label: "Holidays", to: "/emp/holidays", icon: Sun },
    { label: "Documents", to: "/emp/profile", icon: FolderOpen },
    { label: "Grievance", to: "/emp/complaints", icon: MessageSquareWarning },
  ].filter((a) => can(a.to));

  const kpis = [
    attendanceOn && {
      label: "Present days",
      value: s ? String(s.present_days ?? 0) : "—",
      sub: s ? `${s.absent_days ?? 0} absent · ${s.leave_days ?? 0} leave` : undefined,
      icon: CalendarCheck2,
      to: "/emp/attendance",
    },
    leaveOn && {
      label: "Leave balance",
      value: leave.length ? `${round(leaveTotal - leaveUsed)} days` : "—",
      sub: leave.length ? `${round(leaveUsed)} of ${round(leaveTotal)} used` : undefined,
      icon: Plane,
      to: "/emp/leave",
    },
    payOn && {
      label: "Last net pay",
      value: lastPaid?.net_pay != null ? money(lastPaid.net_pay) : "—",
      sub: lastPaid ? (lastPaid.label ?? lastPaid.month) : "No processed payroll yet",
      icon: Wallet,
      to: "/emp/payslips",
    },
  ].filter(Boolean);

  const hasTopRow = attendanceOn || kpis.length > 0;
  const promotion = promotionsOf(movements.data);

  // Leave cards and holidays share one row. One leave type leaves most of the row free, so the holidays take ⅔
  // (as tiles); with more types the leave cards take ⅔ and the holidays list ⅓. Alone, either takes the full row.
  const leaveShown = leaveOn && leave.length > 0;
  const holidayCount = upcoming.length;
  const holidayTiles = !leaveShown || leave.length === 1;
  const leaveSpan = !holidaysOn
    ? "lg:col-span-3"
    : leave.length === 1
      ? "lg:col-span-1"
      : "lg:col-span-2";
  const holidaySpan = !leaveShown
    ? "lg:col-span-3"
    : leave.length === 1
      ? "lg:col-span-2"
      : "lg:col-span-1";
  const leaveGrid = LEAVE_GRID[leave.length] ?? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";
  const holidayGrid =
    (!leaveShown ? HOLIDAY_GRID_FULL : HOLIDAY_GRID_WIDE)[holidayCount] ?? "grid-cols-1";

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Avatar className="border-border h-12 w-12 shrink-0 border sm:h-14 sm:w-14">
            {photo && <AvatarImage src={photo} alt={name} />}
            <AvatarFallback className="bg-muted text-foreground text-lg font-semibold">
              {initials(name)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {greeting()}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            {subtitle && <p className="text-muted-foreground mt-0.5 text-sm">{subtitle}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <InfoChip icon={Clock} label="Shift" value={today.data?.shift?.name ?? "—"} />
          <InfoChip icon={UserRound} label="Manager" value={managerName ?? "—"} />
        </div>
      </div>

      {!linked && (
        <Card className="shadow-card">
          <CardContent className="text-muted-foreground p-5 text-center text-sm">
            Your employee profile is not linked yet — ask HR.
          </CardContent>
        </Card>
      )}

      {/* KPIs + this month | today */}
      {hasTopRow && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className={`space-y-6 ${attendanceOn ? "lg:col-span-2" : "lg:col-span-3"}`}>
            {kpis.length > 0 && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {kpis.map((k) => (
                  <Kpi key={k.label} {...k} />
                ))}
              </div>
            )}
            {attendanceOn && (
              <Panel
                title="This month"
                subtitle={
                  s
                    ? `${monthName(s.period)}${s.working_days != null ? ` · ${s.working_days} working days` : ""}`
                    : monthName()
                }
                to="/emp/attendance"
                action="History"
              >
                {summary.isLoading ? (
                  <Skeleton className="h-36 w-full rounded-lg" />
                ) : summary.error ? (
                  <p className="text-destructive text-sm">
                    {errorText(summary.error, "Could not load this month’s attendance.")}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <MonthStat
                      icon={CheckCircle2}
                      tone="text-emerald-600 dark:text-emerald-400"
                      label="Present"
                      value={s?.present_days}
                    />
                    <MonthStat
                      icon={XCircle}
                      tone="text-red-500 dark:text-red-400"
                      label="Absent"
                      value={s?.absent_days}
                    />
                    <MonthStat
                      icon={Plane}
                      tone="text-gold"
                      label="On leave"
                      value={s?.leave_days}
                    />
                    <MonthStat icon={AlarmClock} label="Late marks" value={s?.late_marks} />
                    <MonthStat
                      icon={Hourglass}
                      label="Avg hours"
                      value={hours(s?.avg_work_hours)}
                    />
                    <MonthStat icon={Zap} label="Overtime" value={hours(s?.overtime_hours)} />
                  </div>
                )}
              </Panel>
            )}
          </div>
          {attendanceOn && (
            <div className="order-first lg:order-none">
              <TodayCard query={today} />
            </div>
          )}
        </div>
      )}

      {/* Quick actions */}
      {actions.length > 0 && (
        <Panel title="Quick actions">
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-8">
            {actions.map((a) => (
              <Link
                key={a.label}
                href={a.to}
                className="group hover:bg-muted/60 flex flex-col items-center gap-1.5 rounded-lg px-1 py-2.5 text-center transition"
              >
                <span className="bg-muted group-hover:bg-primary/10 group-hover:text-primary grid h-10 w-10 place-items-center rounded-lg transition">
                  <a.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="text-[11px] leading-tight font-medium">{a.label}</span>
              </Link>
            ))}
          </div>
        </Panel>
      )}

      {/* Leave balance | upcoming holidays: the holidays take whatever width the leave cards leave free */}
      {(leaveShown || holidaysOn) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {leaveShown && (
            <Panel
              className={leaveSpan}
              title="Leave balance"
              subtitle={`${round(leaveTotal - leaveUsed)} of ${round(leaveTotal)} days left this year`}
              to="/emp/leave"
              action="Apply leave"
            >
              <div className={`grid gap-3 ${leaveGrid}`}>
                {leave.map((l) => (
                  <LeaveCard key={`${l.code}-${l.name}`} line={l} />
                ))}
              </div>
            </Panel>
          )}
          {holidaysOn && (
            <Panel
              className={holidaySpan}
              title="Upcoming holidays"
              to="/emp/holidays"
              action="See all"
            >
              {holidays.isLoading ? (
                <Skeleton className="h-24 w-full rounded-lg" />
              ) : holidays.error ? (
                <p className="text-destructive text-sm">
                  {errorText(holidays.error, "Could not load holidays.")}
                </p>
              ) : upcoming.length === 0 ? (
                <p className="text-muted-foreground text-sm">No upcoming holidays.</p>
              ) : holidayTiles ? (
                <div className={`grid gap-3 ${holidayGrid}`}>
                  {upcoming.map((h) => (
                    <HolidayRow key={h.id} holiday={h} boxed />
                  ))}
                </div>
              ) : (
                <ul className="space-y-3">
                  {upcoming.map((h) => (
                    <li key={h.id}>
                      <HolidayRow holiday={h} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      )}

      <PromotionCard {...promotion} />

      {noticeList.length > 0 && (
        <Panel title="Notices & circulars" to="/emp/notices" action="View all">
          <ul className="divide-border -my-3 divide-y">
            {noticeList.map((d) => (
              <li key={d.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium break-words">{d.document_name}</span>
                    {d.category && (
                      <Badge variant="outline" className="text-[10px] font-medium">
                        {d.category}
                      </Badge>
                    )}
                  </div>
                  {d.description && (
                    <p className="text-muted-foreground mt-0.5 line-clamp-1 text-xs">
                      {d.description}
                    </p>
                  )}
                </div>
                <span className="text-muted-foreground shrink-0 text-xs whitespace-nowrap">
                  {d.effective_date ? fmtDay(d.effective_date) : ""}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

export default EmpDashboard;
