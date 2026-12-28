// Regularisation (a missed punch-out, the open punch behind the office geofence, or a day with no punch): the
// employee's request dialog + list, and the approver queue (manager / HR).
import { useCallback, useEffect, useState } from "react";
import { Loader2, ClipboardCheck, Send } from "lucide-react";
import { toast } from "sonner";
import { attendanceApi } from "@/api/attendanceApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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

/**
 * "Pending · First approval" / "Pending · Final approval" (the company's regularisation approval flow, Master Data)
 * or "Pending · Manager" / "Pending · HR"; under a flow step, who it waits for ("With Asha, Ravi").
 */
export function RequestStatus({ r }) {
  const pending = r.status === "PENDING" && r.stage;
  const stage = r.stage_label || (r.stage === "HR" ? "HR" : "Manager");
  const waitingFor = pending && r.pending_with?.length ? r.pending_with.join(", ") : "";
  return (
    <div className="flex flex-col items-start gap-0.5">
      <Badge variant="outline" className={STATUS_TONE[r.status] ?? ""}>
        {pending ? `Pending · ${stage}` : r.status}
      </Badge>
      {waitingFor && <span className="text-muted-foreground text-[11px]">With {waitingFor}</span>}
    </div>
  );
}

const hhmm = (t) => (t ? String(t).slice(0, 5) : "—");

/** Today as YYYY-MM-DD in the browser's time zone (the latest date a request can be for). */
const todayIso = () => new Date().toLocaleDateString("en-CA");

/**
 * Employee request. `target`:
 *   { punch_id, date, in_time }        – a missed punch-out: the actual out time
 *   { punch_id, date, in_time, open }  – the open punch, when the office geofence stops the punch-out
 *   { kind: "day", date }              – a day with no punch (e.g. worked away from the office): in + out time
 * Plus next day (night shifts) and a reason. Server validates the rules.
 */
export function RegularisationDialog({ target, onClose, onDone }) {
  const addDay = target?.kind === "day";
  const [day, setDay] = useState("");
  const [inTime, setInTime] = useState("");
  const [outTime, setOutTime] = useState("");
  const [nextDay, setNextDay] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDay(target?.date ?? "");
    setInTime("");
    setOutTime("");
    setNextDay(false);
    setReason("");
    setErrors({});
  }, [target]);

  const submit = async () => {
    setSaving(true);
    setErrors({});
    try {
      await attendanceApi.createRegularisation({
        ...(addDay
          ? { date: day, requested_in_time: inTime }
          : target.punch_id
            ? { punch_id: target.punch_id }
            : { date: target.date }),
        requested_out_time: outTime,
        next_day: nextDay,
        reason: reason.trim(),
      });
      toast.success("Regularisation request sent");
      onDone?.();
      onClose();
    } catch (err) {
      const { fields, general } = apiError(err);
      if (Object.keys(fields).length) setErrors(fields);
      toast.error(general);
    } finally {
      setSaving(false);
    }
  };

  const description = !target
    ? ""
    : addDay
      ? "No punch that day? Tell us when you started and finished work. Your manager / HR will approve it."
      : target.open
        ? `You punched in at ${hhmm(target.in_time)} today. Tell us when you finished work; your manager / HR will approve it.`
        : `${target.date}${target.in_time ? ` · punched in ${hhmm(target.in_time)}` : ""} — tell us when you actually finished. Your manager / HR will approve it.`;
  const fieldError = (name) =>
    errors[name] && <p className="text-destructive text-[11px]">{errors[name]}</p>;
  const ready = outTime && reason.trim() && (!addDay || (day && inTime));
  // about today: the out time cannot be later than now, so a request sent while still at work is refused
  const aboutToday = target?.open || (addDay && day === todayIso());

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Request regularisation</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {addDay && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">Date</Label>
                <Input
                  type="date"
                  value={day}
                  max={todayIso()}
                  onChange={(e) => setDay(e.target.value)}
                  className={errors.date ? "border-destructive" : ""}
                />
                {fieldError("date")}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">In time</Label>
                <Input
                  type="time"
                  value={inTime}
                  onChange={(e) => setInTime(e.target.value)}
                  className={errors.requested_in_time ? "border-destructive" : ""}
                />
                {fieldError("requested_in_time")}
              </div>
            </>
          )}
          <div className="space-y-1">
            <Label className="text-xs">{addDay ? "Out time" : "Actual out time"}</Label>
            <Input
              type="time"
              value={outTime}
              onChange={(e) => setOutTime(e.target.value)}
              className={errors.requested_out_time ? "border-destructive" : ""}
            />
            {fieldError("requested_out_time")}
            {aboutToday && !errors.requested_out_time && (
              <p className="text-muted-foreground text-[11px]">
                Still working? Send this once you finish for the day: the out time can't be later than now.
              </p>
            )}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <Checkbox checked={nextDay} onCheckedChange={(v) => setNextDay(!!v)} />
            Out time is on the next day (night shift)
          </label>
          <div className="space-y-1">
            <Label className="text-xs">Reason (required)</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                addDay
                  ? "Client visit, field work, forgot to punch…"
                  : target?.open
                    ? "Client visit, left for a meeting…"
                    : "Forgot to punch out, client site, power cut…"
              }
              className={errors.reason ? "border-destructive" : ""}
            />
            {fieldError("reason")}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            disabled={saving || !ready}
            onClick={submit}
          >
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
              {m.date} · in {hhmm(m.in_time)}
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
            <Send className="mr-1.5 h-3.5 w-3.5" /> New request
          </Button>
        )}
      </div>
      {items && !items.length && (
        <div className="text-muted-foreground p-6 text-center text-sm">
          No requests yet. Missed a punch, or worked away from the office? Send a request.
        </div>
      )}
      {items?.length > 0 && (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
            <tr>
              <th className="p-3 text-left">Date</th>
              <th className="p-3 text-left">Time</th>
              <th className="p-3 text-left">Reason</th>
              <th className="p-3 text-left">Status</th>
              <th className="p-3 text-left">Decision</th>
              <th className="p-3 text-right" />
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {items.map((r) => {
              const d = r.hr_decision ?? r.manager_decision;
              return (
                <tr key={r.id}>
                  <td className="p-3 whitespace-nowrap">
                    {r.date}
                    {r.kind === "ADD_DAY" && <div className="text-muted-foreground text-[11px]">No punch that day</div>}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {r.requested_in_time ? `${hhmm(r.requested_in_time)} – ` : "out "}
                    {hhmm(r.approved_out_time || r.requested_out_time)}
                    {r.next_day ? " (+1 day)" : ""}
                  </td>
                  <td className="p-3">{r.reason}</td>
                  <td className="p-3">
                    <RequestStatus r={r} />
                  </td>
                  <td className="text-muted-foreground p-3 text-xs">{d?.reason || (d ? d.status : "—")}</td>
                  <td className="p-3 text-right">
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
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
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
        ...(e.reason?.trim() ? { reason: e.reason.trim() } : {}),
        ...(action === "approve" && r.stage === "HR" && e.outTime ? { approved_out_time: e.outTime } : {}),
      });
      toast.success(res?.message || (action === "approve" ? "Approved" : "Rejected"));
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
          <ClipboardCheck className="text-primary h-4 w-4" /> Punch regularisation approvals
          {loading && <Loader2 className="text-primary h-3.5 w-3.5 animate-spin" />}
        </div>
        <div className="ml-auto w-[150px]">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["pending", "approved", "rejected", "withdrawn", "closed", "all"].map((s) => (
                <SelectItem key={s} value={s} className="capitalize">
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="divide-border divide-y">
        {items.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <div className="min-w-[180px]">
              <div className="font-medium">
                {r.employee_name} <span className="text-muted-foreground text-xs">{r.employee_code}</span>
              </div>
              <div className="text-muted-foreground text-xs">
                {r.date} · in {hhmm(r.requested_in_time)} · out {hhmm(r.requested_out_time)}
                {r.next_day ? " (+1 day)" : ""}
              </div>
              {r.kind === "ADD_DAY" && (
                <Badge variant="outline" className="mt-1 text-[10px]">No punch that day · adds the attendance</Badge>
              )}
            </div>
            <div className="min-w-[160px] flex-1 text-xs">{r.reason}</div>
            <RequestStatus r={r} />
            {r.can_decide && (
              <div className="flex flex-wrap items-center gap-2">
                {/* the last step (HR, or the flow's final approval) may set the out time */}
                {r.stage === "HR" && (
                  <Input
                    type="time"
                    className="h-8 w-28"
                    aria-label="Approved out time"
                    value={edits[r.id]?.outTime ?? ""}
                    onChange={(e) =>
                      setEdits((m) => ({ ...m, [r.id]: { ...m[r.id], outTime: e.target.value } }))
                    }
                  />
                )}
                <Input
                  className="h-8 w-40"
                  placeholder="Reason (needed to reject)"
                  value={edits[r.id]?.reason ?? ""}
                  onChange={(e) =>
                    setEdits((m) => ({ ...m, [r.id]: { ...m[r.id], reason: e.target.value } }))
                  }
                />
                <Button
                  size="sm"
                  className="bg-gradient-emerald h-8 text-white"
                  disabled={busyId === r.id}
                  onClick={() => decide(r, "approve")}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={busyId === r.id}
                  onClick={() => decide(r, "reject")}
                >
                  Reject
                </Button>
              </div>
            )}
          </div>
        ))}
        {!loading && items.length === 0 && (
          <div className="text-muted-foreground p-6 text-center text-sm">No {status} requests.</div>
        )}
      </div>
    </Card>
  );
}
