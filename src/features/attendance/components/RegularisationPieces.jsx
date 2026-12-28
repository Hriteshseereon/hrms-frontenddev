// Regularisation (a missed punch-out, the open punch behind the office geofence, or a day with no punch): the
// employee's request list and the approver queue (manager / HR). The request form is RegularisationDialog.
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ClipboardCheck, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { attendanceApi } from "@/api/attendanceApi";
import { StepDot, STEP_STATE } from "@/components/common/ApprovalSteps";
import { ClockTimePicker } from "@/components/common/ClockTimePicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  approvalSteps,
  clockLabel,
  dayLabel,
  durationLabel,
  workedMinutes,
} from "@/features/attendance/data/regularisation";
import { cn } from "@/lib/utils";

/** `{detail:[{loc,msg}]}` → `{ fields: {name: msg}, general }`. */
export function apiError(err, fallback = "Something went wrong") {
  const detail = err?.response?.data?.detail;
  const fields = {};
  let general = "";
  if (Array.isArray(detail)) {
    detail.forEach((d, i) => {
      const key = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : "";
      if (key && key !== "body" && typeof key === "string") fields[key] = d.msg;
      if (i === 0) general = d.msg;
    });
  } else if (typeof detail === "string") general = detail;
  return { fields, general: general || err?.message || fallback, status: err?.response?.status };
}

export const itemsOf = (res) => (Array.isArray(res) ? res : (res?.items ?? []));

const STATUS_TONE = {
  PENDING: "border-gold/40 bg-gold/15 text-gold",
  APPROVED: "border-primary/30 bg-primary/10 text-primary",
  REJECTED: "border-destructive/30 bg-destructive/10 text-destructive",
  WITHDRAWN: "border-border bg-muted text-muted-foreground",
  CLOSED: "border-border bg-muted text-muted-foreground",
};

const STATUS_TEXT = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  CLOSED: "Closed",
};

function StatusBadge({ status }) {
  return (
    <Badge variant="outline" className={STATUS_TONE[status] ?? ""}>
      {STATUS_TEXT[status] ?? status}
    </Badge>
  );
}

/** "9:30 AM → 6:00 PM · 8h 30m". No in time: the request keeps the time the employee punched in at. */
function RequestTimes({ r }) {
  const out = r.approved_out_time || r.requested_out_time;
  const total = durationLabel(workedMinutes(r.requested_in_time, out, r.next_day));
  const time = (label, value, note) => (
    <div>
      <div className="text-muted-foreground text-[11px]">{label}</div>
      <div className="text-sm font-semibold tabular-nums">
        {value}
        {note && <span className="text-muted-foreground ml-1 text-xs font-normal">{note}</span>}
      </div>
    </div>
  );
  return (
    <div className="bg-muted/50 flex w-fit max-w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-3 py-2">
      {time("Punch in", clockLabel(r.requested_in_time) || "Not changed")}
      <ArrowRight className="text-muted-foreground h-3.5 w-3.5" />
      {time(
        r.approved_out_time && r.approved_out_time !== r.requested_out_time ? "Punch out (approved)" : "Punch out",
        clockLabel(out),
        r.next_day && "next day",
      )}
      {total && time("Total", total)}
    </div>
  );
}

const when = (at) =>
  new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Sent → each approval: who decided it and when, or who it waits for. */
function ApprovalTimeline({ r }) {
  const steps = [
    { key: "SENT", label: "Request sent", state: "approved", by: null, at: r.created_at },
    ...approvalSteps(r),
  ];
  return (
    <ol className="grid gap-3 sm:auto-cols-fr sm:grid-flow-col sm:gap-0">
      {steps.map((s, i) => (
        <li key={s.key} className="relative flex gap-2.5 sm:flex-col sm:gap-1.5 sm:pr-3">
          {i < steps.length - 1 && (
            <span
              className={cn(
                "absolute top-6 left-3 h-[calc(100%-0.75rem)] w-px sm:top-3 sm:left-6 sm:h-px sm:w-[calc(100%-1.5rem)]",
                s.state === "approved" ? "bg-primary" : "bg-border",
              )}
            />
          )}
          <span className="bg-card relative h-6 w-6 shrink-0 rounded-full">
            <StepDot step={s} />
          </span>
          <div className="min-w-0 text-xs">
            <div className="font-medium">{s.label}</div>
            <div className="text-muted-foreground break-words">
              {s.key === "SENT"
                ? s.at && when(s.at)
                : s.state === "current"
                  ? `Waiting${s.by ? ` for ${s.by}` : ""}`
                  : s.at
                    ? `${STEP_STATE[s.state].text}${s.by ? ` by ${s.by}` : ""} · ${when(s.at)}`
                    : STEP_STATE[s.state].text}
            </div>
            {s.remarks && <div className="mt-0.5 break-words">“{s.remarks}”</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Missed punch-out banner rows: request / pending+withdraw / rejected+request again. */
export function MissedPunchBanner({ missed, locked, onRequest, onChanged }) {
  const [busyId, setBusyId] = useState(null);
  if (!missed?.length) return null;

  const withdraw = async (id) => {
    setBusyId(id);
    try {
      await attendanceApi.withdrawRegularisation(id);
      toast.success("Request withdrawn");
      onChanged?.();
    } catch (err) {
      toast.error(apiError(err).general);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="border-gold/40 bg-gold/10 space-y-2 rounded-lg border p-3 text-xs">
      <div className="font-semibold">You forgot to punch out. These days are not counted until regularised.</div>
      {missed.map((m) => {
        const reg = m.regularisation;
        return (
          <div key={m.punch_id} className="flex flex-wrap items-center gap-2">
            <span className="whitespace-nowrap">
              {dayLabel(m.date)} · in {clockLabel(m.in_time)}
            </span>
            {reg?.status === "PENDING" && (
              <>
                <Badge variant="outline" className={STATUS_TONE.PENDING}>
                  Pending
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  disabled={busyId === reg.id}
                  onClick={() => withdraw(reg.id)}
                >
                  Withdraw
                </Button>
              </>
            )}
            {reg?.status === "REJECTED" && (
              <Badge variant="outline" className={STATUS_TONE.REJECTED}>
                Rejected
              </Badge>
            )}
            {(!reg || reg.status === "REJECTED") && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={locked}
                onClick={() => onRequest(m)}
              >
                {reg ? "Request again" : "Request regularisation"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The employee's own requests with status and withdraw. `onNew` adds "New request" (a day with no punch, or any
 * punch by its date); with it the card shows even before the first request.
 */
export function MyRegularisationRequests({ refreshKey, onChanged, onNew }) {
  const [items, setItems] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems(itemsOf(await attendanceApi.getMyRegularisations()));
    } catch {
      setItems([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const withdraw = async (id) => {
    setBusyId(id);
    try {
      await attendanceApi.withdrawRegularisation(id);
      toast.success("Request withdrawn");
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(apiError(err).general);
    } finally {
      setBusyId(null);
    }
  };

  if (!items?.length && !onNew) return null;
  return (
    <Card className="shadow-card overflow-hidden">
      <div className="border-border flex flex-wrap items-center gap-3 border-b p-4">
        <div className="text-sm font-semibold">My regularisation requests</div>
        {onNew && (
          <Button size="sm" variant="outline" className="ml-auto h-8" onClick={onNew}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> New request
          </Button>
        )}
      </div>
      {items && !items.length && (
        <div className="text-muted-foreground p-6 text-center text-sm">
          No requests yet. Missed a punch, or worked away from the office? Send a request.
        </div>
      )}
      <div className="divide-border divide-y">
        {items?.map((r) => (
          <div key={r.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{dayLabel(r.date)}</span>
              <span className="text-muted-foreground text-xs">
                {r.kind === "ADD_DAY" ? "Attendance to add" : "Punch correction"}
              </span>
              <span className="ml-auto flex items-center gap-2">
                <StatusBadge status={r.status} />
                {r.can_withdraw && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    disabled={busyId === r.id}
                    onClick={() => withdraw(r.id)}
                  >
                    Withdraw
                  </Button>
                )}
              </span>
            </div>
            <RequestTimes r={r} />
            <p className="text-sm break-words">{r.reason}</p>
            <ApprovalTimeline r={r} />
          </div>
        ))}
      </div>
    </Card>
  );
}

/**
 * Approver queue. Shown to reporting managers (their line), HR / admin, and the roles given a step of the company's
 * regularisation approval flow (Master Data); anyone else gets nothing. `can_decide` says which rows are theirs now.
 */
export function RegularisationApprovals({ isHr = false, onChanged }) {
  const [status, setStatus] = useState("pending");
  const [items, setItems] = useState([]);
  const [visible, setVisible] = useState(isHr);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [edits, setEdits] = useState({});
  const [rejecting, setRejecting] = useState(null);
  const edit = (id, patch) => setEdits((m) => ({ ...m, [id]: { ...m[id], ...patch } }));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await attendanceApi.getRegularisationQueue({ status, page: 1, limit: 50 });
      const rows = itemsOf(res);
      setItems(rows);
      if (rows.length) setVisible(true);
      else if (status === "pending" && !isHr) {
        // a manager with nothing pending still needs the card if they have decided requests before
        const all = await attendanceApi.getRegularisationQueue({ status: "all", page: 1, limit: 1 });
        setVisible(itemsOf(all).length > 0);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [status, isHr]);
  useEffect(() => {
    load();
  }, [load]);

  const decide = async (r, action) => {
    const e = edits[r.id] ?? {};
    if (action === "reject" && !e.reason?.trim()) {
      toast.error("Enter a reason to reject");
      return;
    }
    setBusyId(r.id);
    try {
      const res = await attendanceApi.decideRegularisation(r.id, {
        action,
        ...(action === "reject" ? { reason: e.reason.trim() } : {}),
        ...(action === "approve" && r.stage === "HR" && e.outTime ? { approved_out_time: e.outTime } : {}),
      });
      toast.success(res?.message || (action === "approve" ? "Approved" : "Rejected"));
      setRejecting(null);
      await load();
      onChanged?.();
    } catch (err) {
      const { fields, general } = apiError(err);
      toast.error(fields.reason || general);
    } finally {
      setBusyId(null);
    }
  };

  if (!visible) return null;
  return (
    <Card className="shadow-card overflow-hidden">
      <div className="border-border flex flex-wrap items-center gap-3 border-b p-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ClipboardCheck className="text-muted-foreground h-4 w-4" /> Punch regularisation approvals
          {loading && <Loader2 className="text-muted-foreground h-3.5 w-3.5 animate-spin" />}
        </div>
        <div className="bg-muted ml-auto flex max-w-full gap-0.5 overflow-x-auto rounded-lg p-0.5">
          {["pending", "approved", "rejected", "withdrawn", "closed", "all"].map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium capitalize",
                status === s ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="divide-border divide-y">
        {items.map((r) => (
          <div key={r.id} className="space-y-3 p-4">
            <div className="flex items-start gap-3">
              <span className="bg-muted grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold">
                {String(r.employee_name ?? "?")
                  .split(" ")
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">
                  {r.employee_name}{" "}
                  <span className="text-muted-foreground text-xs font-normal">{r.employee_code}</span>
                </div>
                <div className="text-muted-foreground text-xs">
                  {dayLabel(r.date)} ·{" "}
                  {r.kind === "ADD_DAY" ? "No punch for these hours; approving adds them" : "Punch correction"}
                </div>
              </div>
              <StatusBadge status={r.status} />
            </div>
            <RequestTimes r={r} />
            <p className="text-sm break-words">{r.reason}</p>
            <ApprovalTimeline r={r} />
            {r.can_decide &&
              (rejecting === r.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    autoFocus
                    className="h-8 min-w-[200px] flex-1"
                    placeholder="Why is it rejected? The employee sees this."
                    value={edits[r.id]?.reason ?? ""}
                    onChange={(e) => edit(r.id, { reason: e.target.value })}
                  />
                  <Button size="sm" variant="ghost" className="h-8" onClick={() => setRejecting(null)}>
                    Back
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-8"
                    disabled={busyId === r.id || !edits[r.id]?.reason?.trim()}
                    onClick={() => decide(r, "reject")}
                  >
                    Reject request
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {/* the last step (HR, or the flow's final approval) may set the out time */}
                  {r.stage === "HR" && (
                    <ClockTimePicker
                      size="sm"
                      label="Approved out time"
                      placeholder="Change out time"
                      value={edits[r.id]?.outTime ?? ""}
                      start={r.requested_out_time}
                      onChange={(outTime) => edit(r.id, { outTime })}
                    />
                  )}
                  <span className="ml-auto flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8"
                      disabled={busyId === r.id}
                      onClick={() => setRejecting(r.id)}
                    >
                      Reject
                    </Button>
                    <Button size="sm" className="h-8" disabled={busyId === r.id} onClick={() => decide(r, "approve")}>
                      Approve
                    </Button>
                  </span>
                </div>
              ))}
          </div>
        ))}
        {!loading && items.length === 0 && (
          <div className="text-muted-foreground p-6 text-center text-sm">
            No {status === "all" ? "" : `${status} `}requests.
          </div>
        )}
      </div>
    </Card>
  );
}
