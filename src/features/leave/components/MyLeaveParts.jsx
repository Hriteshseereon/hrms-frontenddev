// Pieces of the employee's My Leave page: request rows, the request detail with its approval timeline, the
// withdraw dialog, the approval route and the "Coming up" list (own leave + holidays).
import { useState } from "react";
import {
  Check,
  Clock3,
  FileText,
  Layers,
  Send,
  Undo2,
  X,
  ExternalLink,
  CalendarDays,
  CalendarCheck2,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "@/lib/router";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { namesText, withdrawLeaveRequest } from "@/features/leave/data/leaveRequestAdapter";
import { LeaveMailFields, mailReady } from "@/features/leave/components/LeaveMailFields";
import {
  TONES,
  Panel,
  Pill,
  StatusPill,
  DateChip,
  EmptyNote,
  statusOf,
  fmtDate,
  fmtRange,
  daysText,
  dayDiff,
  whenText,
  holidayTone,
  HOLIDAY_TYPES,
  errorText,
  todayIso,
  isoOf,
} from "@/features/leave/components/emp-kit";

/** Local calendar day (YYYY-MM-DD) of a date-time the server sends in UTC. */
const localDay = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : isoOf(d);
};

/** An approved leave the employee cancelled before it started: both steps approved, then Cancelled. */
export const cancelledAfterApproval = (r) =>
  r.status === "Cancelled" &&
  (r.approvalSteps ?? []).length > 0 &&
  r.approvalSteps.every((a) => a.status === "approved");

/** One line on where the request stands: the step it waits for (approval_steps), or its decision. */
export function progressText(r) {
  const known = r.approvalSteps ?? [];
  if (r.status === "Pending") {
    const done = known.find((a) => a.status === "approved");
    const next = known.find((a) => a.status === "pending");
    // The other step already approved: "Waiting for final approval" says it (short enough for a phone row), with
    // who it is pending with when the server names them.
    const people = namesText(next?.pendingWith ?? []);
    if (next && done)
      return `Waiting for ${next.label.toLowerCase()}${people ? ` · ${people}` : ""}`;
    if (next)
      return `Waiting for ${next.label.toLowerCase()} · applied ${fmtDate(r.appliedOn, { short: true })}`;
    return `With your approvers · applied ${fmtDate(r.appliedOn, { short: true })}`;
  }
  if (r.status === "Approved")
    return `Approved${r.decidedOn ? ` on ${fmtDate(r.decidedOn, { short: true })}` : ""}`;
  if (r.status === "Rejected") {
    const at = known.find((a) => a.status === "rejected");
    return `Rejected${at ? ` at ${at.label.toLowerCase()}` : ""}${r.decidedOn ? ` on ${fmtDate(r.decidedOn, { short: true })}` : ""}`;
  }
  if (r.status === "Cancelled")
    return `${cancelledAfterApproval(r) ? "Cancelled" : "Withdrawn"}${r.decidedOn ? ` on ${fmtDate(r.decidedOn, { short: true })}` : ""}`;
  return r.status;
}

export function RequestRow({ r, onOpen, onWithdraw }) {
  const s = statusOf(r.status);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(r)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onOpen(r)}
      className="border-border hover:border-primary/40 bg-background flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition"
    >
      <DateChip iso={r.from} tone={s.tone} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 truncate">
            <span className="text-[14px] font-semibold">{r.leaveType}</span>
            <span className="text-muted-foreground ml-2 hidden text-[11px] font-semibold sm:inline">
              {r.id}
            </span>
          </div>
          <StatusPill
            status={r.status}
            label={cancelledAfterApproval(r) ? "Cancelled" : undefined}
          />
        </div>
        <div className="text-[12.5px]">
          {fmtRange(r.from, r.to)}
          <span className="text-muted-foreground">
            {" "}
            · {daysText(r.days)}
            {r.dayPart && !/full/i.test(r.dayPart) ? ` · ${r.dayPart}` : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
          <span className={`text-xs font-semibold ${TONES[s.tone].ink}`}>{progressText(r)}</span>
          {r.clubbing && (
            <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
              <Layers className="h-3 w-3" /> {r.clubbing.summary}
            </span>
          )}
          {r.files?.length > 0 && (
            <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
              <FileText className="h-3 w-3" /> {r.files.length}
            </span>
          )}
        </div>
        {r.decisionReason && r.status !== "Pending" && (
          <div className="text-muted-foreground truncate text-xs">“{r.decisionReason}”</div>
        )}
      </div>
      {r.canCancel && onWithdraw && (
        <Button
          size="sm"
          variant="outline"
          className="text-destructive hover:text-destructive hidden shrink-0 sm:inline-flex"
          onClick={(e) => {
            e.stopPropagation();
            onWithdraw(r);
          }}
        >
          {r.status === "Approved" ? "Cancel leave" : "Withdraw"}
        </Button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ timeline */

const NODE = {
  done: { icon: Check, cls: `${TONES.green.fill} text-white dark:text-[#06281C]` },
  current: {
    icon: Clock3,
    cls: `${TONES.gold.soft} ${TONES.gold.ink} border-[1.5px] ${TONES.gold.ring}`,
  },
  waiting: { icon: null, cls: "bg-background border-border border-[1.5px]" },
  failed: { icon: X, cls: `${TONES.red.fill} text-white dark:text-[#2A0A0A]` },
  withdrawn: { icon: Undo2, cls: `${TONES.slate.fill} text-white dark:text-[#111]` },
  skipped: { icon: null, cls: "bg-muted border-border border border-dashed" },
};

/**
 * The approval steps as timeline nodes. With the request's approval_steps: approved / rejected by whom and when, the
 * step under review now, a later step still waiting, or a step the request never reached. A request from a server
 * that does not send them yet shows every step "In review" while pending.
 */
function stepNodes(r, steps) {
  const known = r.approvalSteps ?? [];
  if (!known.length) {
    const state = r.status === "Approved" ? "done" : r.status === "Pending" ? "current" : "skipped";
    return steps.map((st) => ({
      title: st.label,
      state,
      note: st.who,
      tag: r.status === "Pending" ? "In review" : null,
    }));
  }
  let earlierOpen = false;
  return steps.map((st) => {
    const a = known.find((x) => x.key === st.key);
    const day = a?.on ? localDay(a.on) : "";
    const when = day ? fmtDate(day) : "";
    // The remark of the step that closed the request is the decision reason, shown on the last node.
    const remark = a?.remarks && a.remarks !== r.decisionReason ? a.remarks : "";
    if (a?.status === "approved" || a?.status === "rejected") {
      const verb = a.status === "approved" ? "Approved" : "Rejected";
      return {
        title: st.label,
        state: a.status === "approved" ? "done" : "failed",
        note: [a.by ? `${verb} by ${a.by}` : verb, when].filter(Boolean).join(" · "),
        remark,
      };
    }
    if (a?.status === "pending") {
      // the people it is pending with (any one of them decides the step), else the route's roles
      const people = namesText(a.pendingWith ?? []);
      const node = earlierOpen
        ? {
            state: "waiting",
            tag: "Waiting",
            tagTone: "slate",
            note: people ? `Then ${people}` : st.who,
          }
        : { state: "current", tag: "In review", note: people ? `Pending with ${people}` : st.who };
      earlierOpen = true;
      return { title: st.label, ...node };
    }
    return { title: st.label, state: "skipped", note: "Not reached" };
  });
}

/** Applied → first approval → final approval → decision, each step with who decided it and when. */
export function ApprovalTimeline({ r, steps }) {
  const s = r.status;
  const final =
    s === "Approved"
      ? { title: "Approved", state: "done", note: r.decidedOn && fmtDate(r.decidedOn) }
      : s === "Rejected"
        ? { title: "Rejected", state: "failed", note: r.decidedOn && fmtDate(r.decidedOn) }
        : s === "Cancelled"
          ? {
              title: cancelledAfterApproval(r) ? "Cancelled by you" : "Withdrawn by you",
              state: "withdrawn",
              note: r.decidedOn && fmtDate(r.decidedOn),
            }
          : { title: "Decision", state: "waiting", note: "Once both approvals are done" };
  const nodes = [
    { title: "Applied", state: "done", note: fmtDate(r.appliedOn), icon: Send },
    ...stepNodes(r, steps),
    { ...final, remark: s !== "Pending" ? r.decisionReason : "" },
  ];

  return (
    <ol className="space-y-0">
      {nodes.map((n, i) => {
        const v = NODE[n.state];
        const Icon = n.state === "done" && n.icon ? n.icon : v.icon;
        const last = i === nodes.length - 1;
        return (
          <li key={n.title} className="relative flex gap-3 pb-4 last:pb-0">
            {!last && (
              <span
                className={`absolute top-7 bottom-0 left-[13px] w-0.5 ${
                  n.state === "done" && nodes[i + 1].state !== "skipped"
                    ? TONES.green.fill
                    : "bg-border"
                }`}
              />
            )}
            <span
              className={`relative z-[1] grid h-7 w-7 shrink-0 place-items-center rounded-full ${v.cls}`}
            >
              {Icon && <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[13.5px] font-bold ${n.state === "skipped" || n.state === "waiting" ? "text-muted-foreground" : ""}`}
                >
                  {n.title}
                </span>
                {n.tag && <Pill tone={n.tagTone ?? "gold"}>{n.tag}</Pill>}
              </div>
              {n.note && <div className="text-muted-foreground text-xs">{n.note}</div>}
              {n.remark && (
                <div className="bg-muted mt-1.5 rounded-lg px-2.5 py-1.5 text-xs">“{n.remark}”</div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ detail */

/**
 * A clubbed leave shown as one: its split (e.g. 3 CL + 2 EL + 1 LOP) and each part with its own id and dates.
 * The parts move together - one approval, rejection, withdrawal or cancellation covers all of them.
 */
export function ClubParts({ r, note = "All parts are approved, rejected or withdrawn together." }) {
  const c = r.clubbing;
  if (!r.clubParts?.length) return null;
  return (
    <div className={`rounded-xl px-3 py-2.5 text-xs ${TONES.gold.soft} ${TONES.gold.ink}`}>
      <div className="flex items-center gap-2 font-semibold">
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span>
          Clubbed leave: {c?.summary} · {daysText(r.days)}
        </span>
      </div>
      <ul className="mt-1.5 space-y-1">
        {r.clubParts.map((p) => (
          <li key={p.requestId || p.code} className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold">{p.leaveType || p.code}</span>
            <span>
              {daysText(p.days)} · {fmtRange(p.from, p.to)}
              {p.paid ? "" : " · unpaid"}
            </span>
            {p.requestId && <span className="opacity-70">{p.requestId}</span>}
          </li>
        ))}
      </ul>
      {note && <p className="mt-1.5 opacity-80">{note}</p>}
    </div>
  );
}

function Fact({ label, children }) {
  if (children == null || children === "") return null;
  return (
    <div className="min-w-0">
      <div className="text-muted-foreground text-[11px] font-semibold">{label}</div>
      <div className="text-[13px] font-medium break-words">{children}</div>
    </div>
  );
}

export function RequestDetail({ r, steps, onClose, onWithdraw }) {
  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        {r && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2 pr-6">
                <DialogTitle className="text-lg">{r.leaveType}</DialogTitle>
                <StatusPill
                  status={r.status}
                  label={cancelledAfterApproval(r) ? "Cancelled" : undefined}
                />
              </div>
              <DialogDescription>
                {r.id} · applied {fmtDate(r.appliedOn)}
              </DialogDescription>
            </DialogHeader>

            <div className="bg-muted/60 grid grid-cols-2 gap-3 rounded-xl p-3.5 sm:grid-cols-3">
              <Fact label="Dates">{fmtRange(r.from, r.to)}</Fact>
              <Fact label="Days">
                {daysText(r.days)}
                {r.dayPart && !/full/i.test(r.dayPart) ? ` · ${r.dayPart}` : ""}
              </Fact>
              <Fact label="Reason">{r.reasonCategory || "—"}</Fact>
            </div>

            {r.clubParts ? (
              <ClubParts r={r} />
            ) : (
              r.clubbing && (
                <div
                  className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${TONES.gold.soft} ${TONES.gold.ink}`}
                >
                  <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Part of a clubbed leave: <b>{r.clubbing.summary}</b> (
                    {daysText(r.clubbing.totalDays)} applied as {r.clubbing.requestedLeaveType}).
                  </span>
                </div>
              )
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="mb-2.5 text-sm font-bold">Approval progress</h3>
                <ApprovalTimeline r={r} steps={steps} />
              </div>
              <div className="space-y-3">
                <h3 className="text-sm font-bold">Details</h3>
                <Fact label="Description">{r.description}</Fact>
                <Fact label="Contact during leave">{r.contactDuringLeave}</Fact>
                <Fact label="Location during leave">{r.locationDuringLeave}</Fact>
                <Fact label="Handover to">{r.handoverTo}</Fact>
                <Fact label="Handover notes">{r.handoverNotes}</Fact>
                {r.files?.length > 0 && (
                  <div>
                    <div className="text-muted-foreground mb-1 text-[11px] font-semibold">
                      Documents
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.files.map((f) =>
                        /^https?:/i.test(f.url) ? (
                          <a
                            key={f.name + f.url}
                            href={f.url}
                            target="_blank"
                            rel="noreferrer"
                            className="bg-muted hover:text-primary inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"
                          >
                            <FileText className="h-3 w-3 shrink-0" />
                            <span className="truncate">{f.name}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : (
                          <span
                            key={f.name}
                            className="bg-muted inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs"
                          >
                            <FileText className="h-3 w-3" /> {f.name}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2">
              {r.canCancel && (
                <Button
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  onClick={() => onWithdraw(r)}
                >
                  <Undo2 className="h-4 w-4" />{" "}
                  {r.status === "Approved" ? "Cancel leave" : "Withdraw request"}
                </Button>
              )}
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ withdraw */

/**
 * Withdraw a pending request, or cancel an approved leave that has not started (the server allows both while
 * actions.can_cancel is true). Either way the request closes and the days go back to the balance.
 */
export function WithdrawDialog({ r, onClose, onDone }) {
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState(null); // {subject, body}; null on the remark step
  const approved = r?.status === "Approved";

  const close = () => {
    setMail(null);
    onClose();
  };

  // The mail the approvers will get, ready to be edited.
  const writeMail = () => {
    const leave = `${r.leaveType} for ${fmtRange(r.from, r.to)} (${daysText(r.days)})`;
    setMail({
      subject: approved ? `Approved leave ${r.id} cancelled` : `Leave request ${r.id} withdrawn`,
      body: [
        approved
          ? `I have cancelled my approved leave ${r.id}, ${leave}.`
          : `I am withdrawing my leave request ${r.id}, ${leave}.`,
        `Reason: ${remark.trim()}`,
        "No further action is needed.",
      ].join("\n\n"),
    });
  };

  const confirm = async () => {
    if (!remark.trim() || !mailReady(mail)) return;
    setBusy(true);
    try {
      // POST /leave-requests/{id}/withdraw — a Pending request, or Approved before its first day.
      await withdrawLeaveRequest(r._apiId ?? r.id, remark.trim(), mail);
      toast.success(approved ? `Leave ${r.id} cancelled.` : `Leave request ${r.id} withdrawn.`);
    } catch (err) {
      const msg = errorText(
        err,
        approved ? "Could not cancel this leave." : "Could not withdraw this request.",
      );
      if (err?.response?.status === 409) toast.info(`${msg}. Your requests were refreshed.`);
      else toast.error(msg);
    } finally {
      setBusy(false);
      setRemark("");
      setMail(null);
      onDone();
    }
  };

  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && !busy && close()}>
      <DialogContent className={mail ? "sm:max-w-xl" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>
            {approved ? "Cancel this approved leave?" : "Withdraw this request?"}
          </DialogTitle>
          <DialogDescription>
            {r
              ? `${r.leaveType} · ${fmtRange(r.from, r.to)} · ${daysText(r.days)}. ${
                  approved
                    ? "The leave is cancelled and the days go back to your balance."
                    : "The request closes and the days go back to your balance."
                }${
                  r.clubParts
                    ? ` This is a clubbed leave (${r.clubbing?.summary}): all ${r.clubParts.length} parts are ${approved ? "cancelled" : "withdrawn"} together.`
                    : ""
                }`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {mail && (
          <>
            <p className="text-muted-foreground text-sm">
              This mail goes to your approvers. You can edit it before it is sent.
            </p>
            <LeaveMailFields mail={mail} onChange={setMail} />
          </>
        )}
        <div className={mail ? "hidden" : "space-y-1.5"}>
          <label className="text-muted-foreground text-xs font-semibold">
            Remark <span className="text-destructive">*</span>
          </label>
          <Textarea
            rows={3}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            placeholder={approved ? "Why are you cancelling it?" : "Why are you withdrawing it?"}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => (mail ? setMail(null) : close())}>
            {mail ? "Back" : approved ? "Keep leave" : "Keep request"}
          </Button>
          <Button
            variant="destructive"
            disabled={!remark.trim() || (mail && !mailReady(mail)) || busy}
            onClick={mail ? confirm : writeMail}
          >
            {busy
              ? approved
                ? "Cancelling…"
                : "Withdrawing…"
              : !mail
                ? "Next: review mail"
                : approved
                  ? "Send & cancel leave"
                  : "Send & withdraw"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ side panels */

/**
 * The route the server applies to this employee's requests, the same for every employee: the company's saved leave
 * approval flow, or the standard one (reporting manager, then HR Manager) — see flowSteps.
 */
export function ApprovalRoute({ steps, configured }) {
  const items = [
    { title: "You apply", note: "Working days are counted for you", icon: Send, tone: "blue" },
    ...steps.map((s, i) => ({ title: s.label, note: s.who, n: i + 1, tone: "gold" })),
    { title: "Approved", note: "Days are deducted from your balance", icon: Check, tone: "green" },
  ];
  return (
    <Panel
      title="Approval route"
      subtitle={configured ? "As set by your company" : "Standard route"}
    >
      <ol className="space-y-3">
        {items.map((it) => {
          const t = TONES[it.tone];
          const Icon = it.icon;
          return (
            <li key={it.title} className="flex items-center gap-3">
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-extrabold ${t.soft} ${t.ink}`}
              >
                {Icon ? <Icon className="h-4 w-4" /> : it.n}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-bold">{it.title}</div>
                <div className="text-muted-foreground truncate text-xs">{it.note}</div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-muted-foreground border-border mt-3.5 border-t pt-3 text-xs">
        You can withdraw a request while it is pending, and cancel approved leave until its first
        day. If it is rejected, the reason shows on the request.
      </p>
    </Panel>
  );
}

/** Own approved / pending leave that has not ended yet, and holidays in the next 90 days. */
export function ComingUp({ requests, holidays }) {
  const today = todayIso();
  const leave = requests
    .filter((r) => (r.status === "Approved" || r.status === "Pending") && r.to >= today)
    .map((r) => ({
      key: `l-${r.id}`,
      date: r.from < today ? today : r.from,
      title: r.leaveType,
      sub: `${fmtRange(r.from, r.to)} · ${daysText(r.days)}`,
      tone: statusOf(r.status).tone,
      tag: r.status === "Approved" ? "Leave" : "Pending",
    }));
  const hol = holidays
    .filter((h) => {
      const d = dayDiff(h.from);
      return d >= 0 && d <= 90;
    })
    .map((h) => ({
      key: `h-${h.id}`,
      date: h.from,
      title: h.name,
      sub: `${fmtDate(h.from)} · ${h.type}`,
      tone: HOLIDAY_TYPES.find((x) => x.key === h.type)?.tone ?? "orange",
      tag: "Holiday",
      holiday: h,
    }));
  const items = [...leave, ...hol].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);

  return (
    <Panel
      title="Coming up"
      subtitle="Your leave and holidays"
      action={
        <Link
          href="/emp/holidays"
          className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold"
        >
          <CalendarDays className="h-3.5 w-3.5" /> Holidays
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyNote icon={CalendarCheck2} title="Nothing planned">
          Approved leave and holidays in the next three months show here.
        </EmptyNote>
      ) : (
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.key} className="flex items-center gap-3">
              <DateChip iso={it.date} tone={it.tone} size={40} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold">{it.title}</div>
                <div className="text-muted-foreground truncate text-xs">{it.sub}</div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  it.holiday
                    ? `${holidayTone(it.holiday.type).soft} ${holidayTone(it.holiday.type).ink}`
                    : `${TONES[it.tone].soft} ${TONES[it.tone].ink}`
                }`}
              >
                {it.tag === "Holiday" ? whenText(dayDiff(it.date)) : it.tag}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
