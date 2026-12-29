/**
 * Employee portal → My Dashboard, laid out like the mobile app's Home tab. Server data only:
 * GET /me, /me/record (manager), /attendance/today + /attendance/my-summary, /leave/balances/me,
 * /emp/movements (promotion), /documents/policies-circulars and the holiday calendars.
 * A card whose module is switched off for the employee is not shown and its endpoint is never called.
 *
 * Order, as on mobile: the greeting (photo, greeting, name, designation, manager / employee ID pills), quick actions,
 * today's punch card with a live "time worked today" timer and the punch button (only within the office geofence), My Overview (present, absent, average hours, overtime),
 * the holiday calendar, leave balance, promotion, notices. On wide screens two rows under the greeting, both sides
 * the same height: punch card | quick actions + My Overview, then calendar | leave balance + promotion + notices; on
 * phones one column in the mobile order.
 * Neutral cards; colour only on icons and numbers that carry a meaning (present green, absent red, holidays orange …).
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Link from "@/lib/router";
import {
  Award,
  Briefcase,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  Hourglass,
  IdCard,
  Loader2,
  LogIn,
  LogOut,
  MessageCircleMore,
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
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { attendanceApi } from "@/api/attendanceApi";
import { leaveApi } from "@/api/leaveApi";
import { getMe, getMyRecord } from "@/api/meApi";
import { resolveApiUrl } from "@/api/employeeApi";
import SuperAdmin_policyCircular from "@/api/policy_circular";
import { api } from "@/services/api/client";
import { canOpen, useCurrentUser } from "@/features/auth/data/auth-session";
import { useModuleAccess } from "@/features/auth/data/module-access";
import { useDisplayRole } from "@/features/auth/data/session-store";
import { fmtDay } from "@/features/employees/components/MyRecordTabs";
import {
  PunchNotice,
  RegularisationLink,
  regularisationTarget,
  usePunchGate,
} from "@/features/attendance/components/OfficeGeofence";
import { RegularisationDialog } from "@/features/attendance/components/RegularisationDialog";
import {
  apiError,
} from "@/features/attendance/components/RegularisationPieces";
import {
  FRESH_HOLIDAYS,
  loadEmployeeHolidays,
} from "@/features/organization/data/employeeHolidayAdapter";
import { useAssignedComplaints } from "@/features/exit/components/AssignedComplaints";

const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const oneDecimal = (v) => (num(v) == null ? null : Number(v).toFixed(1));
const round = (v) => Math.round(v * 100) / 100;
const up = (v) => String(v ?? "").toUpperCase();
const pad = (n) => String(n).padStart(2, "0");
const initials = (name) =>
  String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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
/** Whole days from today to a YYYY-MM-DD date (negative = in the past). */
const dayDiff = (isoDate) => {
  const [y, m, d] = String(isoDate).split("-").map(Number);
  const now = new Date();
  return Math.round(
    (new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) /
      86_400_000,
  );
};
/** "today", "tomorrow", "in 10 days" (the holiday panel's subtitle). */
const daysAway = (isoDate) => {
  const diff = dayDiff(isoDate);
  return diff <= 0 ? "today" : diff === 1 ? "tomorrow" : `in ${diff} days`;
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

/** The current time, refreshed every 15 seconds. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
/** 15130 → "04:12:10". */
const stopwatch = (secs) => {
  const s = Math.max(0, Math.floor(secs));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(pad).join(":");
};
/**
 * A server date-time ("2026-12-22T04:28:00.123456+00:00") in ms. Fractions are cut to milliseconds, which every
 * browser parses; a time without a zone is UTC, as the server stores it.
 */
function instantMs(v) {
  if (!v) return NaN;
  const s = String(v)
    .trim()
    .replace(" ", "T")
    .replace(/(\.\d{3})\d+/, "$1");
  return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : `${s}Z`);
}
/** A punch's date and "HH:MM:SS" in ms. The server sends punch times in India time. */
const istMs = (date, time) =>
  date && time ? Date.parse(`${date}T${String(time).slice(0, 8)}+05:30`) : NaN;
/**
 * Seconds worked today (the mobile Home tab's timer): each closed punch (in → out, the server's own hours: no break
 * taken off) plus the open punch up to `nowMs`. A missed punch-out counts nothing until it is regularised.
 */
function workedSeconds(t, nowMs) {
  const punches = t?.today_punches ?? [];
  let total = 0;
  for (const p of punches) {
    if (!p.out_time) continue;
    const from = istMs(p.date, p.in_time);
    const to = istMs(p.out_date || p.date, p.out_time);
    total +=
      Number.isFinite(from) && Number.isFinite(to) && to >= from
        ? (to - from) / 1000
        : (Number(p.hours) || 0) * 3600;
  }
  if (t?.is_punched_in) {
    let start = instantMs(t.active_punch?.punch_in);
    if (!Number.isFinite(start)) {
      const open = [...punches].reverse().find((x) => !x.out_time);
      start = istMs(open?.date, open?.in_time);
    }
    if (Number.isFinite(start)) total += Math.max(0, (nowMs - start) / 1000);
  }
  return Math.floor(total);
}
/** Minutes after midnight of "09:00", "09:00:00" or a date-time; null when there is no time in it. */
const minutesOf = (v) => {
  const m = /(\d{1,2}):(\d{2})/.exec(String(v ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const span = (mins) =>
  mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ""}` : `${mins}m`;
/** Where now is inside today's shift: { ratio 0..1, label "Starts in 1h 10m" / "4h 12m left" / "Shift over" }. */
function shiftProgress(shift, now) {
  const start = minutesOf(shift?.start);
  let end = minutesOf(shift?.end);
  if (start == null || end == null) return null;
  if (end <= start) end += 1440; // night shift
  let cur = now.getHours() * 60 + now.getMinutes();
  if (cur < start && cur + 1440 <= end) cur += 1440; // after midnight, still inside a night shift
  const ratio = Math.min(1, Math.max(0, (cur - start) / (end - start)));
  const label =
    cur < start
      ? `Starts in ${span(start - cur)}`
      : cur >= end
        ? "Shift over"
        : `${span(end - cur)} left`;
  return { ratio, label };
}

/**
 * Fixed colours for icons and numbers that carry a meaning (the mobile app's ui/tones.js): ink, soft background
 * and a bar fill, in light and dark mode. Full class names, so Tailwind keeps them.
 */
const TONES = {
  green: {
    ink: "text-emerald-700 dark:text-emerald-400",
    soft: "bg-emerald-50 dark:bg-emerald-500/15",
    fill: "bg-emerald-700 dark:bg-emerald-400",
  },
  red: {
    ink: "text-red-600 dark:text-red-400",
    soft: "bg-red-50 dark:bg-red-500/15",
    fill: "bg-red-600 dark:bg-red-400",
  },
  orange: {
    ink: "text-orange-700 dark:text-orange-400",
    soft: "bg-orange-50 dark:bg-orange-500/15",
    fill: "bg-orange-700 dark:bg-orange-400",
  },
  blue: {
    ink: "text-blue-700 dark:text-blue-400",
    soft: "bg-blue-50 dark:bg-blue-500/15",
    fill: "bg-blue-700 dark:bg-blue-400",
  },
  violet: {
    ink: "text-violet-600 dark:text-violet-400",
    soft: "bg-violet-50 dark:bg-violet-500/15",
    fill: "bg-violet-600 dark:bg-violet-400",
  },
  teal: {
    ink: "text-teal-700 dark:text-teal-400",
    soft: "bg-teal-50 dark:bg-teal-500/15",
    fill: "bg-teal-700 dark:bg-teal-400",
  },
  gold: {
    ink: "text-amber-700 dark:text-amber-300",
    soft: "bg-amber-50 dark:bg-amber-500/15",
    fill: "bg-amber-700 dark:bg-amber-300",
  },
  slate: {
    ink: "text-slate-600 dark:text-slate-300",
    soft: "bg-slate-100 dark:bg-slate-500/20",
    fill: "bg-slate-600 dark:bg-slate-300",
  },
};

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

/**
 * A card with a title row (optional subtitle and link) and a body (the mobile DashPanel). A flex column, so a body
 * with `flex-1` can fill a card that is stretched to the height of its row. The body is a size container, so a row
 * of tiles inside can choose its columns by the card's width (`@lg:` …) rather than the screen's.
 */
function Panel({ title, subtitle, to, action, className = "", children }) {
  return (
    <Card className={`shadow-card flex flex-col rounded-2xl ${className}`}>
      <CardContent className="@container flex flex-1 flex-col p-5">
        <div className="mb-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold">{title}</h2>
            {subtitle && <p className="text-muted-foreground mt-0.5 text-xs">{subtitle}</p>}
          </div>
          {to && action ? (
            <Link
              href={to}
              className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center gap-0.5 text-[12.5px] font-semibold transition"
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

/** A pill beside / under my name: icon, a muted label and the value (Manager, Emp ID). Hidden when there is no value. */
function InfoPill({ icon: Icon, label, value }) {
  if (!value) return null;
  return (
    <span
      title={`${label}: ${value}`}
      className="bg-card border-border inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px]"
    >
      <Icon className="text-primary h-3.5 w-3.5 shrink-0" />
      <span className="text-muted-foreground shrink-0 text-xs">{label}</span>
      <span className="truncate font-bold">{value}</span>
    </span>
  );
}

/** Check in / Check out: tinted icon, label, time. */
function TimeBox({ icon: Icon, tone, label, value }) {
  const t = TONES[tone];
  return (
    <div className="bg-background border-border flex items-center gap-2 rounded-xl border px-2.5 py-2">
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${t.soft} ${t.ink}`}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0">
        <div className="text-muted-foreground truncate text-[11px]">{label}</div>
        <div className="truncate text-sm font-extrabold tabular-nums">{value}</div>
      </div>
    </div>
  );
}

/**
 * A My Overview card: neutral background, the label with a tinted icon bubble, the big number (with its unit) and an
 * optional bar (share of the working days) in the tone colour, and a short note. Opens My Attendance.
 */
function OverviewTile({ icon: Icon, tone, label, value, unit, ratio, note, to }) {
  // Also the leave summary tiles (Available / Used / On hold / Total), which open My Leave.
  const t = TONES[tone];
  const shown = value != null && value !== "";
  return (
    <Link
      href={to}
      className="bg-background border-border hover:border-primary/40 block space-y-1 rounded-2xl border p-3 transition"
    >
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">{label}</span>
        <span
          className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full ${t.soft} ${t.ink}`}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className={`truncate text-2xl font-extrabold tracking-tight tabular-nums ${t.ink}`}>
        {shown ? value : "—"}
        {shown && unit ? <span className="text-[12.5px] font-bold">{unit}</span> : null}
      </div>
      {/* Without a bar an empty strip of the same height, so the notes of a row of tiles line up */}
      {ratio != null ? (
        <div className="bg-muted h-[5px] overflow-hidden rounded-full">
          <div
            className={`h-full rounded-full ${t.fill}`}
            style={{ width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%` }}
          />
        </div>
      ) : (
        <div className="h-[5px]" aria-hidden="true" />
      )}
      {note ? (
        <div className="text-muted-foreground truncate text-[11px] font-medium">{note}</div>
      ) : null}
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

/**
 * Time worked today, in a soft box: ticks every second from the punch-in and stops at the punch-out (the total of
 * today's punches then stays). The green dot blinks while it runs. Same as the mobile Home tab.
 */
function WorkTimer({ today: t }) {
  const running = Boolean(t?.is_punched_in);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return undefined;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  const secs = workedSeconds(t, nowMs);
  const punches = t?.today_punches ?? [];
  const open = [...punches].reverse().find((x) => !x.out_time);
  const lastOut = [...punches].reverse().find((x) => x.out_time);
  const note = running
    ? `Running since ${fmtTime(open?.in_time ?? t?.active_punch?.punch_in)}`
    : lastOut
      ? `Stopped at ${fmtTime(lastOut.out_time)}`
      : "Starts when you punch in";
  return (
    <div
      role="timer"
      aria-label={`Time worked today ${stopwatch(secs)}. ${note}`}
      className="bg-muted flex flex-col items-center gap-0.5 rounded-2xl px-3 py-3.5"
    >
      <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.06em]">
        TIME WORKED TODAY
      </span>
      <span
        className={`text-[40px] leading-[48px] font-extrabold tracking-tight tabular-nums ${secs || running ? "" : "text-muted-foreground"}`}
      >
        {stopwatch(secs)}
      </span>
      <span
        className={`inline-flex max-w-full items-center gap-1.5 text-[12.5px] font-semibold ${running ? TONES.green.ink : "text-muted-foreground"}`}
      >
        {running && (
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full bg-current transition-opacity ${secs % 2 ? "opacity-100" : "opacity-30"}`}
          />
        )}
        <span className="truncate">{note}</span>
      </span>
    </div>
  );
}

/**
 * The Today card's Punch in / Punch out (a manual punch, as on My Attendance). The button always shows; with an office
 * geofence a click reads the browser's position first and punches only at the office (else it says why). "Request
 * regularisation" is under it wherever the employee is.
 */
function PunchButton({ today: t }) {
  const qc = useQueryClient();
  const gate = usePunchGate(t?.geofence);
  const [busy, setBusy] = useState(false);
  const [regTarget, setRegTarget] = useState(null);
  const punchedIn = Boolean(t?.is_punched_in);

  const punch = async () => {
    setBusy(true);
    try {
      const fields = await gate.check();
      if (!fields) return;
      if (punchedIn) {
        const rec = await attendanceApi.punchOut(fields);
        if (rec?.warning) toast.info(rec.warning);
        else
          toast.success(
            `Punched out at ${fmtTime(rec?.out_time) || "now"}${rec?.hours != null ? ` · ${Number(rec.hours).toFixed(2)} h` : ""}`,
          );
      } else {
        const rec = await attendanceApi.punchIn({
          source: "MANUAL",
          device_id: null,
          location_name: "Self-marked · Web portal",
          ...fields,
        });
        if (rec?.warning?.startsWith("Duplicate")) toast.info(rec.warning);
        else {
          toast.success(`Punched in at ${fmtTime(rec?.in_time) || "now"}`);
          if (rec?.warning) toast.warning(rec.warning);
        }
      }
      await qc.invalidateQueries({ queryKey: ["emp-dashboard"] });
    } catch (err) {
      const { general, status } = apiError(err, `Failed to punch ${punchedIn ? "out" : "in"}`);
      toast.error(status === 423 ? "Attendance for this month is locked" : general);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-auto space-y-2">
      <Button
        variant={punchedIn ? "outline" : "default"}
        className="h-[42px] w-full rounded-xl text-[15px]"
        disabled={!t || busy || Boolean(t.locked)}
        onClick={() => void punch()}
      >
        {busy ? (
          <Loader2 className="h-[18px] w-[18px] animate-spin" />
        ) : punchedIn ? (
          <LogOut className="h-[18px] w-[18px]" />
        ) : (
          <LogIn className="h-[18px] w-[18px]" />
        )}
        {gate.checking ? "Checking your location…" : punchedIn ? "Punch out" : "Punch in"}
      </Button>
      <PunchNotice notice={gate.notice} />
      <RegularisationLink today={t} onRequest={() => setRegTarget(regularisationTarget(t))} />
      <RegularisationDialog
        target={regTarget}
        onClose={() => setRegTarget(null)}
        onDone={() => qc.invalidateQueries({ queryKey: ["emp-dashboard"] })}
      />
    </div>
  );
}

/**
 * Today's punch card (GET /attendance/today), as on the mobile Home tab: "Today" with the date and the status pill, the
 * live time-worked timer, where now is in the shift, check in / check out and the punch button (pushed to the bottom
 * when the card is stretched to the height of its row). Soft shadow and no border in
 * light mode; a border in dark mode, where a shadow does not show.
 */
function TodayCard({ query, className = "" }) {
  const now = useNow();
  const t = query.data;
  const punchedIn = Boolean(t?.is_punched_in);
  const punches = t?.today_punches ?? [];
  const open = [...punches].reverse().find((x) => !x.out_time);
  const lastOut = [...punches].reverse().find((x) => x.out_time);
  const checkIn = punchedIn
    ? fmtTime(open?.in_time ?? t?.active_punch?.punch_in)
    : fmtTime(punches[0]?.in_time);
  const missed = t?.missed_punch_outs?.length ?? 0;
  const status = punchedIn
    ? "Checked in"
    : t?.locked
      ? "Locked"
      : lastOut
        ? "Checked out"
        : "Not checked in";
  const statusTone = punchedIn
    ? `${TONES.green.soft} ${TONES.green.ink}`
    : t?.locked
      ? "bg-gold/15 text-gold"
      : "bg-muted text-muted-foreground";
  const progress = shiftProgress(t?.shift, now);
  return (
    <Card
      className={`dark:border-border flex flex-col rounded-[22px] border-transparent shadow-[0_6px_16px_rgba(15,80,60,0.08)] ${className}`}
    >
      <CardContent className="flex flex-1 flex-col gap-3.5 p-5">
        <div className="flex items-center gap-2.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold">Today</h2>
            <p className="text-muted-foreground mt-0.5 truncate text-xs">
              {now.toLocaleDateString(undefined, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </p>
          </div>
          {!query.isLoading && !query.error && (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${statusTone}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {status}
            </span>
          )}
        </div>

        {query.isLoading ? (
          <Skeleton className="h-28 w-full rounded-2xl" />
        ) : !query.error ? (
          <WorkTimer today={t} />
        ) : null}

        {t?.shift ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[13px]">
              <Briefcase className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate font-semibold">{t.shift.name}</span>
              {progress && (
                <span className="text-muted-foreground shrink-0 text-xs font-semibold">
                  {progress.label}
                </span>
              )}
            </div>
            {progress && (
              <div className="bg-muted h-2 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: `${Math.round(progress.ratio * 100)}%` }}
                />
              </div>
            )}
            <div className="text-muted-foreground flex justify-between text-[11.5px]">
              <span>{fmtTime(t.shift.start)}</span>
              <span>{fmtTime(t.shift.end)}</span>
            </div>
          </div>
        ) : null}

        {query.isLoading ? (
          <Skeleton className="h-[52px] w-full rounded-xl" />
        ) : query.error ? (
          <p className="text-destructive text-sm">
            {errorText(query.error, "Could not load today’s status.")}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <TimeBox icon={LogIn} tone="green" label="Check in" value={checkIn} />
            <TimeBox
              icon={LogOut}
              tone="orange"
              label="Check out"
              value={punchedIn ? "—" : fmtTime(lastOut?.out_time)}
            />
          </div>
        )}

        {missed ? (
          <Link
            href="/emp/attendance"
            className="bg-gold/15 text-gold flex items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] font-semibold transition hover:opacity-90"
          >
            <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">
              {missed} missed punch-out{missed > 1 ? "s" : ""} — regularise
            </span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        ) : null}

        {query.error ? null : <PunchButton today={t} />}
      </CardContent>
    </Card>
  );
}

/**
 * Holiday calendar (the mobile HolidayMonth): a tinted month header, holiday dates filled orange, today ringed in the
 * brand colour, Sat / Sun dimmed (week off), a small legend, and that month's holidays listed under the grid with an
 * "In N days" pill.
 */
const DOW = ["M", "T", "W", "T", "F", "S", "S"];

/** Holiday type colours, the same as the Holiday page: Public orange, State blue, Optional violet. */
const HOLIDAY_TONE = { Public: "orange", State: "blue", Optional: "violet" };
const holidayTone = (type) => TONES[HOLIDAY_TONE[type] ?? "orange"];

function HolidayMonth({ holidays }) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const byDate = useMemo(() => {
    const map = new Map();
    holidays.forEach((h) => map.set(h.from, [...(map.get(h.from) ?? []), h]));
    return map;
  }, [holidays]);
  const mark = TONES.orange;
  const todayIso = isoOf(new Date());

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const prefix = `${year}-${pad(month + 1)}`;
  const inMonth = holidays.filter((h) => String(h.from).startsWith(prefix));
  const shift = (dir) => setCursor(new Date(year, month + dir, 1));

  return (
    <div className="space-y-3">
      <div className={`flex items-center gap-2 rounded-xl p-1.5 ${mark.soft}`}>
        <button
          type="button"
          onClick={() => shift(-1)}
          aria-label="Previous month"
          className={`bg-card grid h-[30px] w-[30px] place-items-center rounded-lg transition hover:opacity-80 ${mark.ink}`}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className={`flex-1 text-center text-[14.5px] font-extrabold ${mark.ink}`}>
          {cursor.toLocaleDateString(undefined, { month: "long" })} {year}
        </span>
        <button
          type="button"
          onClick={() => shift(1)}
          aria-label="Next month"
          className={`bg-card grid h-[30px] w-[30px] place-items-center rounded-lg transition hover:opacity-80 ${mark.ink}`}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div>
        <div className="grid grid-cols-7">
          {DOW.map((d, i) => (
            <span
              key={`${d}${i}`}
              className={`pb-1.5 text-center text-[11.5px] font-bold ${i > 4 ? mark.ink : "text-muted-foreground"}`}
            >
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, i) => {
            if (!day) return <span key={`blank-${i}`} />;
            const iso = `${prefix}-${pad(day)}`;
            const hol = byDate.get(iso);
            const today = iso === todayIso;
            const weekend = i % 7 > 4;
            const names = hol ? hol.map((h) => h.name).join(", ") : "";
            return (
              <div key={iso} className="flex justify-center py-[3px]">
                <span
                  title={names || undefined}
                  aria-label={`${day}${names ? `, ${names}` : ""}${today ? ", today" : ""}`}
                  className={`grid h-[34px] w-[34px] place-items-center rounded-full text-[13px] tabular-nums ${
                    hol
                      ? `${holidayTone(hol[0].type).fill} font-extrabold text-white dark:text-[#1C1007]`
                      : today
                        ? "border-primary bg-primary/10 text-primary border-[1.5px] font-extrabold"
                        : weekend
                          ? "text-muted-foreground font-medium"
                          : "font-medium"
                  }`}
                >
                  {day}
                </span>
              </div>
            );
          })}
        </div>
        <div className="text-muted-foreground flex flex-wrap justify-center gap-x-4 gap-y-1 pt-2 text-[11.5px]">
          {Object.keys(HOLIDAY_TONE).map((type) => (
            <span key={type} className="inline-flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-full ${holidayTone(type).fill}`} /> {type}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="border-primary bg-primary/10 h-2.5 w-2.5 rounded-full border-[1.5px]" />{" "}
            Today
          </span>
        </div>
      </div>

      <div className="border-border space-y-2.5 border-t pt-3">
        {inMonth.length ? (
          inMonth.map((h) => {
            const d = new Date(`${h.from}T00:00:00`);
            const diff = dayDiff(h.from);
            const when =
              diff < 0
                ? "Passed"
                : diff === 0
                  ? "Today"
                  : diff === 1
                    ? "Tomorrow"
                    : `In ${diff} days`;
            return (
              <div key={`${h.id}-${h.from}`} className="flex items-center gap-3">
                <div
                  className={`grid h-[42px] w-[42px] shrink-0 place-content-center rounded-xl text-center ${holidayTone(h.type).soft} ${holidayTone(h.type).ink}`}
                >
                  <div className="text-[15px] leading-none font-extrabold">{d.getDate()}</div>
                  <div className="mt-0.5 text-[9px] font-bold uppercase">
                    {d.toLocaleDateString(undefined, { weekday: "short" })}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{h.name}</div>
                  <div className="text-muted-foreground truncate text-xs">
                    {[h.type, h.paid ? "Paid" : "Unpaid"].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {when === "Passed" ? (
                  <span className="text-muted-foreground shrink-0 text-xs font-semibold">
                    {when}
                  </span>
                ) : (
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${mark.soft} ${mark.ink}`}
                  >
                    {when}
                  </span>
                )}
              </div>
            );
          })
        ) : (
          <p className="text-muted-foreground text-[13px]">No holidays this month.</p>
        )}
      </div>
    </div>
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
function PromotionCard({ done, live, className = "" }) {
  if (!done && !live) return null;
  const grade = (p) =>
    p.from_grade || p.to_grade ? `${p.from_grade ?? "—"} → ${p.to_grade ?? "—"}` : "";
  return (
    <Panel title="Promotion" to="/emp/movements" action="Open" className={className}>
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

/**
 * The leave cards by how many there are and how wide the leave panel is (container queries on the panel body, named
 * "leave", not on the screen). A narrow panel lists one card per row. Once there is room for each card to keep its
 * text on one line, `grid` sets the columns, with no half-empty row where it can be avoided. Two or three types fit in
 * one row, which the panel stretches to the calendar's height, so they turn from rows into tall tiles with a larger
 * ring (`row` hides the row layout, `tile` shows the tile layout) rather than leaving each card mostly blank.
 * Full class names, so Tailwind keeps them.
 */
const LEAVE_LAYOUT = {
  1: { grid: "" },
  2: { grid: "@lg/leave:grid-cols-2", row: "@lg/leave:hidden", tile: "@lg/leave:flex" },
  3: { grid: "@4xl/leave:grid-cols-3", row: "@4xl/leave:hidden", tile: "@4xl/leave:flex" },
  4: { grid: "@xl/leave:grid-cols-2" },
};
const LEAVE_LAYOUT_MANY = { grid: "@xl/leave:grid-cols-2 @4xl/leave:grid-cols-3" };

/** Columns for the quick actions by how many there are: two even rows, or one row when there are four or fewer. */
const ACTION_GRID = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-3",
  6: "grid-cols-3",
};

const RING_SIZE = { sm: "h-[72px] w-[72px]", md: "h-28 w-28", lg: "h-32 w-32" };

/** A ring filled to `ratio` (0..1) in the brand colour, with `children` in the middle. 72, 112 or 128 px. */
function Ring({ ratio, size = "sm", children }) {
  const r = 40;
  const length = 2 * Math.PI * r;
  const share = Math.min(1, Math.max(0, ratio || 0));
  return (
    <div className={`relative shrink-0 ${RING_SIZE[size]}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-muted" />
        {share > 0 && (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - share)}
            className="stroke-primary"
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
    </div>
  );
}

/** Used / On hold beside a wide leave card: the number (in the colour of its summary tile when not 0) over a label. */
function LeaveStat({ tone, label, value }) {
  return (
    <div className="w-16 text-center">
      <div
        className={`text-lg leading-tight font-extrabold tabular-nums ${value ? TONES[tone].ink : "text-muted-foreground"}`}
      >
        {round(value)}
      </div>
      <div className="text-muted-foreground text-[11px] font-medium">{label}</div>
    </div>
  );
}

/**
 * One leave type: a ring of the days left out of the entitlement, then name + code and days left.
 * - Row (the default): ring on the left. A wide card shows used / on hold as two small figures on the right; a narrow
 *   one as a line under the days left (a container query on the card), so the text never wraps word by word.
 * - Tile (`layout.tile`, two or three types side by side): a larger ring over centred text.
 * - `big` (the only leave type, alone in a wide card): the largest ring beside the text, centred in the card.
 * Each card grows with its grid row and keeps its content centred, so a tall leave panel is filled rather than blank.
 */
function LeaveCard({ line: l, big = false, layout = {} }) {
  const ring = (size) => (
    <Ring ratio={l.entitled ? l.available / l.entitled : 0} size={size}>
      <div
        className={`leading-none font-extrabold tabular-nums ${size === "sm" ? "text-xl" : size === "md" ? "text-3xl" : "text-4xl"}`}
      >
        {round(l.available)}
      </div>
      <div
        className={`text-muted-foreground font-semibold ${size === "sm" ? "mt-0.5 text-[10px]" : "mt-1 text-xs"}`}
      >
        {l.entitled ? `of ${round(l.entitled)}` : "left"}
      </div>
    </Ring>
  );
  const codePill = l.code ? (
    <span className="bg-muted text-muted-foreground inline-block shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
      {l.code}
    </span>
  ) : null;
  const daysLeft = (
    <>
      <span className="font-bold tabular-nums">{round(l.available)}</span>
      <span className="text-muted-foreground">
        {l.entitled ? ` of ${round(l.entitled)} days left` : " days left"}
      </span>
    </>
  );
  const usedLine = `${round(l.used)} used${l.pending ? ` · ${round(l.pending)} on hold` : ""}`;

  if (big) {
    return (
      <div className="border-border flex flex-wrap items-center justify-center gap-x-10 gap-y-4 rounded-xl border p-6">
        {ring("lg")}
        <div className="min-w-0 space-y-1.5 text-center sm:text-left">
          {codePill && <div>{codePill}</div>}
          <div className="text-lg font-bold">{l.name}</div>
          <div className="text-sm">{daysLeft}</div>
          <div className="text-muted-foreground text-[13px]">{usedLine}</div>
        </div>
      </div>
    );
  }

  // Both layouts are rendered and a container query shows one; the hidden one takes no place in the grid.
  return (
    <>
      <div
        className={`border-border bg-background @container flex items-center rounded-xl border px-4 py-3 ${layout.row ?? ""}`}
      >
        <div className="flex w-full items-center gap-4">
          {ring("sm")}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex min-w-0 items-center gap-2">
              <span title={l.name} className="truncate text-sm font-bold">
                {l.name}
              </span>
              {codePill}
            </div>
            <div className="truncate text-[13px]">{daysLeft}</div>
            <div className="text-muted-foreground truncate text-xs @md:hidden">{usedLine}</div>
          </div>
          <div className="hidden shrink-0 items-center @md:flex">
            <LeaveStat tone="orange" label="Used" value={l.used} />
            <span className="bg-border mx-1 h-8 w-px" aria-hidden="true" />
            <LeaveStat tone="gold" label="On hold" value={l.pending} />
          </div>
        </div>
      </div>
      {layout.tile ? (
        <div
          className={`border-border bg-background hidden min-w-0 flex-col items-center justify-center gap-3 rounded-xl border p-5 text-center ${layout.tile}`}
        >
          {ring("md")}
          <div className="w-full min-w-0 space-y-1">
            <div className="flex min-w-0 items-center justify-center gap-2">
              <span title={l.name} className="truncate text-[15px] font-bold">
                {l.name}
              </span>
              {codePill}
            </div>
            <div className="text-[13px]">{daysLeft}</div>
            <div className="text-muted-foreground text-xs">{usedLine}</div>
          </div>
        </div>
      ) : null}
    </>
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
  const holidaysOn = can("/emp/holidays");
  const noticesOn = can("/emp/notices");
  const complaints = useAssignedComplaints(ready && can("/emp/complaints"));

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
    ...FRESH_HOLIDAYS,
  });

  const name = profile?.full_name || user.name || "";
  const subtitle =
    [profile?.designation, profile?.department].filter(Boolean).join(" · ") ||
    profile?.company_name ||
    roleLabel;
  const photo = resolveApiUrl(profile?.profile_photo_url);
  const rec = record.data?.record ?? record.data;
  const managerName = rec?.reporting_manager?.name ?? null;
  const employeeCode = profile?.employee_code ?? null;
  const s = summary.data;
  const workDays = num(s?.working_days);

  const leave = leaveOn ? balanceLines(balances.data) : [];
  const leaveTotal = leave.reduce((sum, l) => sum + l.entitled, 0);
  const leaveUsed = leave.reduce((sum, l) => sum + l.used, 0);
  const leavePending = leave.reduce((sum, l) => sum + l.pending, 0);
  const leaveLeft = leaveTotal - leaveUsed - leavePending;
  const leaveLayout = LEAVE_LAYOUT[leave.length] ?? LEAVE_LAYOUT_MANY;

  const todayIso = isoOf(new Date());
  const nextHoliday = (holidays.data ?? []).find((h) => (h.to ?? h.from) >= todayIso);
  const noticeList = noticesOn ? (notices.data ?? []) : [];
  const promotion = promotionsOf(movements.data);

  const actions = [
    { label: "Apply leave", to: "/emp/leave", icon: Plane, tone: "orange" },
    { label: "History", to: "/emp/attendance", icon: Calendar, tone: "blue" },
    { label: "Regularise", to: "/emp/attendance", icon: Clock, tone: "teal" },
    { label: "Timesheets", to: "/emp/timesheets", icon: FileText, tone: "slate" },
    { label: "Payslips", to: "/emp/payslips", icon: Wallet, tone: "violet" },
    { label: "Holidays", to: "/emp/holidays", icon: Sun, tone: "gold" },
    { label: "Documents", to: "/emp/profile", icon: FolderOpen, tone: "blue" },
    { label: "Grievance", to: "/emp/complaints", icon: MessageCircleMore, tone: "teal" },
  ].filter((a) => can(a.to));

  // Under the greeting, rows on wide screens, both sides stretched to the same height (the last card of a stack
  // grows): today's punch card | quick actions over My Overview; the holiday calendar | leave balance; then promotion
  // and notices. Without a leave balance, promotion and notices sit beside the calendar instead. Phones: one column in
  // the mobile order (quick actions, punch card, My Overview, calendar, leave balance …). The left column is a third
  // of the width but never under 320 px, so the timer and the punch tiles keep their room on a narrow desktop window;
  // the cards on the right switch their tile rows by their own width (container queries).
  const rowGrid = "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(320px,1fr)_2fr]";
  const hasPromotion = Boolean(promotion.done || promotion.live);
  const hasNotices = noticeList.length > 0;
  const lowerRight = leave.length > 0 || hasPromotion || hasNotices;
  const extrasRow = leave.length > 0 && (hasPromotion || hasNotices);
  const stack = "flex flex-col gap-6 [&>*:last-child]:flex-1";

  const promotionPanel = <PromotionCard {...promotion} />;
  const noticesPanel = hasNotices ? (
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
                <p className="text-muted-foreground mt-0.5 line-clamp-1 text-xs">{d.description}</p>
              )}
            </div>
            <span className="text-muted-foreground shrink-0 text-xs whitespace-nowrap">
              {d.effective_date ? fmtDay(d.effective_date) : ""}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  ) : null;

  return (
    <div className="space-y-6">
      {/* As on the mobile Home tab: my photo in a ring in the brand colour, the greeting, my name and designation ·
          department (opens My Profile); the manager and employee ID pills beside it on wide screens, under it on
          phones */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <Link href="/emp/profile" className="group flex min-w-0 items-center gap-3">
          <span className="border-primary shrink-0 rounded-full border-2">
            <Avatar className="border-background h-[58px] w-[58px] border-2">
              {photo && <AvatarImage src={photo} alt={name} />}
              <AvatarFallback className="bg-primary/10 text-primary text-lg font-bold">
                {initials(name)}
              </AvatarFallback>
            </Avatar>
          </span>
          <div className="min-w-0">
            <p className="text-muted-foreground truncate text-[13.5px]">{greeting()} 👋</p>
            <h1 className="group-hover:text-primary truncate text-[21px] leading-tight font-extrabold tracking-tight transition">
              {name}
            </h1>
            {subtitle && (
              <p className="text-muted-foreground truncate text-[13px] font-medium">{subtitle}</p>
            )}
          </div>
        </Link>
        {(managerName || employeeCode) && (
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <InfoPill icon={UserRound} label="Manager" value={managerName} />
            <InfoPill icon={IdCard} label="Emp ID" value={employeeCode} />
          </div>
        )}
      </div>

      {!linked && (
        <Card className="shadow-card rounded-2xl">
          <CardContent className="text-muted-foreground p-5 text-center text-sm">
            Your employee profile is not linked yet — ask HR.
          </CardContent>
        </Card>
      )}

      {complaints.open.length > 0 && (
        <Panel
          title="Complaints assigned to you"
          subtitle={`${complaints.open.length} open`}
          to="/emp/complaints?view=assigned"
          action="View all"
        >
          <ul className="divide-border -my-2 divide-y">
            {complaints.open.slice(0, 3).map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  <span className="font-medium">{g.subject}</span>
                  <span className="text-muted-foreground"> · {g.employee}</span>
                </span>
                <Badge variant="outline" className="shrink-0">
                  {g.status}
                </Badge>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className={rowGrid}>
        {/* Home card: photo, greeting, name, designation · department, manager and ID pills; a divider; then today's
            punch status. Soft shadow and no border in light mode; a border in dark mode, where a shadow does not show. */}
        <Card
          className={`dark:border-border rounded-[22px] border-transparent shadow-[0_6px_16px_rgba(15,80,60,0.08)] ${upperRight ? "" : "lg:col-span-2"}`}
        >
          <CardContent className="space-y-3.5 p-5">
            <Link href="/emp/profile" className="group flex items-center gap-3">
              <span className="border-primary/15 shrink-0 rounded-full border-[3px]">
                <Avatar className="border-card h-14 w-14 border-2">
                  {photo && <AvatarImage src={photo} alt={name} />}
                  <AvatarFallback className="bg-muted text-foreground text-lg font-bold">
                    {initials(name)}
                  </AvatarFallback>
                </Avatar>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-muted-foreground truncate text-[13px]">{greeting()} 👋</p>
                <h1 className="truncate text-[21px] leading-tight font-extrabold tracking-tight">
                  {name}
                </h1>
                {subtitle && (
                  <p className="text-muted-foreground line-clamp-2 text-[13px]">{subtitle}</p>
                )}
              </div>
              <span className="bg-muted text-muted-foreground group-hover:text-foreground grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full transition">
                <ChevronRight className="h-4 w-4" />
              </span>
            </Link>
            {(managerName || employeeCode) && (
              <div className="flex flex-wrap gap-2">
                <InfoPill icon={UserRound} label="Manager" value={managerName} />
                <InfoPill icon={IdCard} label="Employee ID" value={employeeCode} />
      {(actions.length > 0 || attendanceOn) && (
        <div className={rowGrid}>
          {/* Quick actions: tiles in even rows that fill the card, so it has no blank band when its row grows */}
          {actions.length > 0 && (
            <Panel
              title="Quick actions"
              className={attendanceOn ? "lg:col-start-2 lg:row-start-1" : "lg:col-span-2"}
            >
              <div
                className={`grid flex-1 auto-rows-fr gap-1.5 sm:gap-2.5 ${ACTION_GRID[actions.length] ?? "grid-cols-4"}`}
              >
                {actions.map((a) => (
                  <Link
                    key={a.label}
                    href={a.to}
                    className="group bg-background border-border hover:border-primary/40 flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-center transition"
                  >
                    <span
                      className={`grid h-8 w-8 place-items-center rounded-lg transition group-hover:scale-105 ${TONES[a.tone].soft} ${TONES[a.tone].ink}`}
                    >
                      <a.icon className="h-4 w-4" />
                    </span>
                    <span className="w-full truncate text-[10.5px] leading-tight font-semibold sm:text-[11.5px]">
                      {a.label}
                    </span>
                  </Link>
                ))}
              </div>
            </Panel>
          )}

          {/* Punch in / out with the live time-worked timer: the left column, as tall as quick actions + My Overview */}
          {attendanceOn && (
            <TodayCard
              query={today}
              className={actions.length > 0 ? "lg:col-start-1 lg:row-span-2 lg:row-start-1" : ""}
            />
          )}

          {/* My Overview: this month's attendance */}
          {attendanceOn && (
            <Panel
              className={actions.length > 0 ? "lg:col-start-2 lg:row-start-2" : ""}
              title="My Overview"
              subtitle={
                s
                  ? `${monthName(s.period)}${s.working_days != null ? ` · ${s.working_days} working days` : ""}`
                  : monthName()
              }
              to="/emp/attendance"
              action="History"
            >
              {summary.isLoading ? (
                <Skeleton className="h-36 w-full rounded-xl" />
              ) : summary.error ? (
                <p className="text-destructive text-sm">
                  {errorText(summary.error, "Could not load this month’s attendance.")}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 @lg:grid-cols-4">
                  <OverviewTile
                    icon={CheckCircle2}
                    tone="green"
                    label="Present"
                    value={num(s?.present_days)}
                    ratio={workDays ? num(s?.present_days) / workDays : null}
                    note={workDays ? `of ${workDays} working days` : "days this month"}
                    to="/emp/attendance"
                  />
                  <OverviewTile
                    icon={XCircle}
                    tone="red"
                    label="Absent"
                    value={num(s?.absent_days)}
                    ratio={workDays ? num(s?.absent_days) / workDays : null}
                    note={workDays ? `of ${workDays} working days` : "days this month"}
                    to="/emp/attendance"
                  />
                  <OverviewTile
                    icon={Hourglass}
                    tone="blue"
                    label="Avg hours"
                    value={oneDecimal(s?.avg_work_hours)}
                    unit=" h"
                    note="per working day"
                    to="/emp/attendance"
                  />
                  <OverviewTile
                    icon={Zap}
                    tone="violet"
                    label="Overtime"
                    value={oneDecimal(s?.overtime_hours)}
                    unit=" h"
                    note="this month"
                    to="/emp/attendance"
                  />
                </div>
              )}
            </Panel>
          )}
        </div>
      )}

      {(holidaysOn || lowerRight) && (
        <div className={rowGrid}>
          {/* Holidays as a month calendar */}
          {holidaysOn && (
            <Panel
              title="Upcoming holidays"
              subtitle={
                nextHoliday
                  ? `Next: ${nextHoliday.name}, ${daysAway(nextHoliday.from)}`
                  : "No upcoming holidays"
              }
              to="/emp/holidays"
              action="See all"
            >
              {holidays.isLoading ? (
                <Skeleton className="h-80 w-full rounded-xl" />
              ) : holidays.error ? (
                <p className="text-destructive text-sm">
                  {errorText(holidays.error, "Could not load holidays.")}
                </p>
              ) : (
                <HolidayMonth holidays={holidays.data ?? []} />
              )}
            </Panel>
          )}

          {lowerRight && (
            <div className={`${stack} ${holidaysOn ? "" : "lg:col-span-2"}`}>
              {/* Leave balance; without one, promotion and notices take this place */}
              {leave.length === 0 ? (
                <>
                  {promotionPanel}
                  {noticesPanel}
                </>
              ) : (
                <Panel
                  title="Leave balance"
                  subtitle={`${round(leaveLeft)} of ${round(leaveTotal)} days left this year`}
                  to="/emp/leave"
                  action="My leave"
                >
                  {/* All types together, then one card per type; the cards fill the rest of the panel. The panel
                      body is the container the leave grid's columns are measured against. */}
                  <div className="@container/leave flex flex-1 flex-col gap-2.5">
                    <div className="grid grid-cols-2 gap-2.5 @lg:grid-cols-4">
                      <OverviewTile
                        icon={CheckCircle2}
                        tone="green"
                        label="Available"
                        value={round(leaveLeft)}
                        ratio={leaveTotal ? leaveLeft / leaveTotal : null}
                        note="days left"
                        to="/emp/leave"
                      />
                      <OverviewTile
                        icon={Plane}
                        tone="orange"
                        label="Used"
                        value={round(leaveUsed)}
                        ratio={leaveTotal ? leaveUsed / leaveTotal : null}
                        note="days taken"
                        to="/emp/leave"
                      />
                      <OverviewTile
                        icon={Hourglass}
                        tone="gold"
                        label="On hold"
                        value={round(leavePending)}
                        ratio={leaveTotal ? leavePending / leaveTotal : null}
                        note="awaiting approval"
                        to="/emp/leave"
                      />
                      <OverviewTile
                        icon={CalendarDays}
                        tone="slate"
                        label="Total"
                        value={round(leaveTotal)}
                        note="days this year"
                        to="/emp/leave"
                      />
                    </div>
                    <div className={`grid flex-1 grid-cols-1 gap-2.5 ${leaveLayout.grid}`}>
                      {leave.map((l) => (
                        <LeaveCard
                          key={`${l.code}-${l.name}`}
                          line={l}
                          big={leave.length === 1}
                          layout={leaveLayout}
                        />
                      ))}
                    </div>
                  </div>
                </Panel>
              )}
            </div>
          )}
        </div>
      )}

      {/* Promotion and notices: a row of their own (side by side when both), so the calendar and the leave balance
          above stay the same height */}
      {extrasRow && (
        <div
          className={`grid grid-cols-1 gap-6 ${hasPromotion && hasNotices ? "lg:grid-cols-2" : ""}`}
        >
          {promotionPanel}
          {noticesPanel}
        </div>
      )}
    </div>
  );
}

export default EmpDashboard;
