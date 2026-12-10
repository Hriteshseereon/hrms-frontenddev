import { useCallback, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import Link from "@/lib/router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { attendanceApi } from "@/api/attendanceApi";
import { leaveApi } from "@/api/leaveApi";
import { payrollRunApi } from "@/api/payrollRunApi";
import { api } from "@/services/api/client";
import { caseItems, leaveLines, timelineEvents } from "@/features/employees/data/record-history";

/**
 * Employee portal → My Profile → My record: the Payroll, Attendance & Leave, Cases & Letters and Timeline tabs,
 * filled from the endpoints those modules already use. The page that owns the data is one click away.
 * `can(route)` says whether the employee may open that page (role + company module), as in the sidebar.
 */

/**
 * "2021-06-14" → "14 Jun 2021", "2016-07" → "Jul 2016". Date-only values are read as local dates, so they never
 * move by a day.
 */
export function fmtDay(v) {
  if (!v) return "";
  const month = /^(\d{4})-(\d{2})$/.exec(String(v));
  if (month)
    return new Date(Number(month[1]), Number(month[2]) - 1, 1).toLocaleDateString(undefined, {
      month: "short",
      year: "numeric",
    });
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
export const money = (v) =>
  v === null || v === undefined || v === "" || Number.isNaN(Number(v))
    ? ""
    : `₹ ${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const figure = (v) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("en-IN"));
const join = (...v) => v.filter(Boolean).join(" · ");
const monthTitle = (period) => {
  const m = /^(\d{4})-(\d{2})/.exec(String(period ?? ""));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
};

/** Loads `fn` once; returns { data, error, loading, reload }. */
function useLoad(fn, enabled = true) {
  const [state, setState] = useState({ data: null, error: null, loading: enabled });
  const reload = useCallback(async () => {
    if (!enabled) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await fn(), error: null, loading: false });
    } catch (error) {
      setState({ data: null, error, loading: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { ...state, reload };
}

/** Card with a plain title and an optional link on the right. */
export function Block({ title, action, children }) {
  return (
    <Card className="shadow-card">
      <CardContent className="p-5">
        {(title || action) && (
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">{title}</h3>
            {action}
          </div>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

export function BlockLink({ href, children }) {
  return (
    <Link
      href={href}
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 text-xs font-medium"
    >
      {children} <ChevronRight className="h-3.5 w-3.5" />
    </Link>
  );
}

export const Muted = ({ children }) => <p className="text-muted-foreground text-sm">{children}</p>;

function Failed({ state, what }) {
  if (state.loading) return <Muted>Loading…</Muted>;
  return (
    <p className="text-muted-foreground text-sm">
      Could not load {what}.{" "}
      <Button variant="link" className="h-auto p-0 text-sm" onClick={state.reload}>
        Try again
      </Button>
    </p>
  );
}

/** Label / value grid. Empty values are left out, so only what HR has filled in is shown. */
export function Fields({ items, empty = "Nothing on record yet." }) {
  const shown = items.filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!shown.length) return empty ? <Muted>{empty}</Muted> : null;
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {shown.map(([k, v]) => (
        <div key={k}>
          <dt className="text-muted-foreground text-xs">{k}</dt>
          <dd className="mt-0.5 text-sm font-medium break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Divided list rows: title + muted detail on the left, an optional value on the right. */
export function Rows({ rows }) {
  return (
    <ul className="divide-border -my-2.5 divide-y">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-4 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">{r.title}</div>
            {[]
              .concat(r.sub ?? [])
              .filter(Boolean)
              .map((s, i) => (
                <div key={i} className="text-muted-foreground text-xs">
                  {s}
                </div>
              ))}
          </div>
          {r.right ? <div className="text-sm font-medium whitespace-nowrap">{r.right}</div> : null}
        </li>
      ))}
    </ul>
  );
}

/** Salary details from the record and the last six payslips HR has published (GET /me/payslips/months). */
export function PayrollTab({ record: r, can }) {
  const payslipsOn = can("/emp/payslips");
  const months = useLoad(() => payrollRunApi.myPayslipMonths(), payslipsOn);
  const list = months.data?.items ?? (Array.isArray(months.data) ? months.data : []);
  return (
    <div className="space-y-4">
      <Block title="Salary">
        <Fields
          empty="No salary details on record yet."
          items={[
            // CTC is only returned when the company lets employees see it.
            ["Annual CTC", r.ctc != null ? money(r.ctc) : null],
            ["Salary grade", r.grade],
            ["Wage type", r.wage_type],
            ["Pay frequency", r.pay_frequency],
            ["Payment mode", r.payment_mode],
            ["Salary account", join(r.bank_name, r.bank_account_number)],
          ]}
        />
      </Block>
      {payslipsOn && (
        <Block
          title="Payslips"
          action={list.length > 0 && <BlockLink href="/emp/payslips">All payslips</BlockLink>}
        >
          {months.data ? (
            list.length ? (
              <Rows
                rows={list.slice(0, 6).map((m) => ({
                  key: m.month,
                  title: m.label || monthTitle(m.month),
                  sub: "Net pay",
                  right: money(m.net_pay),
                }))}
              />
            ) : (
              <Muted>No payslips have been published yet.</Muted>
            )
          ) : months.error?.response?.status === 404 ? (
            <Muted>No payslips have been published yet.</Muted>
          ) : (
            <Failed state={months} what="your payslips" />
          )}
        </Block>
      )}
    </div>
  );
}

/** This month's attendance (GET /attendance/my-summary) and this year's leave (GET /leave/balances/me). */
export function AttendanceTab({ can }) {
  const attendanceOn = can("/emp/attendance");
  const leaveOn = can("/emp/leave");
  const summary = useLoad(() => attendanceApi.getMySummary(), attendanceOn);
  const balances = useLoad(() => leaveApi.getMyBalances(), leaveOn);
  if (!attendanceOn && !leaveOn)
    return <Muted>Attendance and leave are not switched on for you.</Muted>;
  const s = summary.data;
  const lines = leaveLines(balances.data);
  return (
    <div className="space-y-4">
      {attendanceOn && (
        <Block
          title={`Attendance · ${monthTitle(s?.period)}`}
          action={<BlockLink href="/emp/attendance">Attendance</BlockLink>}
        >
          {s ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4 sm:grid-cols-6">
                {[
                  ["Present", s.present_days],
                  ["Absent", s.absent_days],
                  ["On leave", s.leave_days],
                  ["Working days", s.working_days],
                  ["Late marks", s.late_marks],
                  ["Avg hours / day", s.avg_work_hours],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="text-xl font-semibold">{figure(v)}</div>
                    <div className="text-muted-foreground text-xs">{k}</div>
                  </div>
                ))}
              </div>
              <Fields
                empty=""
                items={[
                  ["Half days", s.half_days ? figure(s.half_days) : null],
                  ["Missed punches", s.missed_punches ? figure(s.missed_punches) : null],
                  ["Overtime", s.overtime_hours ? `${figure(s.overtime_hours)} h` : null],
                  ["Short hours", s.short_hours ? `${figure(s.short_hours)} h` : null],
                ]}
              />
            </div>
          ) : (
            <Failed state={summary} what="your attendance" />
          )}
        </Block>
      )}
      {leaveOn && (
        <Block
          title={`Leave balance · ${new Date().getFullYear()}`}
          action={<BlockLink href="/emp/leave">Leave</BlockLink>}
        >
          {!balances.data ? (
            <Failed state={balances} what="your leave balance" />
          ) : lines.length ? (
            <>
              <Rows
                rows={lines.map((b) => ({
                  key: `${b.code}-${b.name}`,
                  title: b.name,
                  sub: b.paid
                    ? join(
                        `Used ${figure(b.used)}`,
                        b.pending ? `Pending ${figure(b.pending)}` : "",
                      )
                    : "Unpaid",
                  right:
                    b.paid && b.available != null
                      ? `${figure(b.available)}${b.entitled != null ? ` / ${figure(b.entitled)}` : ""}`
                      : "",
                }))}
              />
              {lines.some((b) => b.paid) && (
                <p className="text-muted-foreground mt-2 text-xs">Available / entitled days</p>
              )}
            </>
          ) : (
            <Muted>No leave types are set up for you yet.</Muted>
          )}
        </Block>
      )}
    </div>
  );
}

const getMovements = () => api.get("/emp/movements");

/** Promotions, transfers and warnings issued to the employee (GET /emp/movements). */
export function CasesTab({ can }) {
  const movements = useLoad(getMovements);
  const items = caseItems(movements.data);
  return (
    <Block
      title="Cases & Letters"
      action={
        items.length > 0 &&
        can("/emp/movements") && <BlockLink href="/emp/movements">My Movements & Letters</BlockLink>
      }
    >
      {!movements.data ? (
        <Failed state={movements} what="your letters" />
      ) : items.length ? (
        <Rows
          rows={items.map((it) => ({
            key: it.id,
            title: it.title,
            sub: [join(it.kind, `${it.dateLabel} ${fmtDay(it.date)}`), it.detail],
            right: it.status,
          }))}
        />
      ) : (
        <Muted>No promotions, transfers or warnings on record.</Muted>
      )}
    </Block>
  );
}

/** Career events from the record and the movements, newest first. */
export function TimelineTab({ record }) {
  const movements = useLoad(getMovements);
  const events = timelineEvents(record, movements.data);
  return (
    <Block title="Timeline">
      {movements.loading ? (
        <Muted>Loading…</Muted>
      ) : (
        <>
          {movements.error && (
            <p className="text-muted-foreground mb-3 text-xs">
              Promotions and transfers could not be loaded.
            </p>
          )}
          {events.length ? (
            <ol className="ml-1.5">
              {events.map((e, i) => (
                <li
                  key={`${e.date}-${i}`}
                  className="border-muted-foreground/30 relative border-l pb-5 pl-5 last:border-transparent last:pb-0"
                >
                  <span
                    className={`border-muted-foreground absolute top-1 -left-[6px] h-[11px] w-[11px] rounded-full border-[1.5px] ${
                      i === 0 ? "bg-foreground" : "bg-background"
                    }`}
                  />
                  <div className="text-muted-foreground text-xs">
                    {e.end ? `${fmtDay(e.date)} – ${fmtDay(e.end)}` : fmtDay(e.date)}
                  </div>
                  <div className="text-sm font-medium">{e.title}</div>
                  {e.detail && <div className="text-muted-foreground text-xs">{e.detail}</div>}
                </li>
              ))}
            </ol>
          ) : (
            <Muted>Nothing on your timeline yet.</Muted>
          )}
        </>
      )}
    </Block>
  );
}
