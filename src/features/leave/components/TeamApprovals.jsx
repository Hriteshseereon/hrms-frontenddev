// Team approvals on My Leave, for employees who approve leave (reporting managers, HR Managers, flow roles):
//   GET /leave-approvals (first step) + GET /hr-leave-approvals (final step), merged by listLeaveApprovals;
//   POST {step}/{id}/approve | reject with remarks (a remark is required to reject).
import { useState } from "react";
import {
  Check,
  X,
  Inbox,
  FileText,
  ExternalLink,
  Clock3,
  CheckCircle2,
  XCircle,
  MinusCircle,
} from "lucide-react";
import { toast } from "sonner";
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
import { decideLeaveApproval } from "@/features/leave/data/leaveApprovalAdapter";
import { namesText } from "@/features/leave/data/leaveRequestAdapter";
import { ClubParts } from "@/features/leave/components/MyLeaveParts";
import {
  Panel,
  Pill,
  StatTile,
  FilterChips,
  EmptyNote,
  statusOf,
  fmtDate,
  fmtRange,
  daysText,
  errorText,
  isoOf,
  TONES,
} from "@/features/leave/components/emp-kit";

const initials = (name) =>
  String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

const stepLabel = (r) =>
  r.stage === "hr" || r._level === "hr" ? "Final approval" : "First approval";

/** "Mon, 22 Dec" of a date-time the server sends in UTC, on the viewer's own calendar. */
const dayOf = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : fmtDate(isoOf(d), { short: true });
};

const STEP_LOOK = {
  approved: { icon: CheckCircle2, cls: TONES.green.ink },
  rejected: { icon: XCircle, cls: TONES.red.ink },
  pending: { icon: Clock3, cls: TONES.gold.ink },
  skipped: { icon: MinusCircle, cls: "text-muted-foreground" },
};

/**
 * First and final approval, each with its own outcome: who approved or rejected it ("you" for the viewer), when, and
 * their remark. A pending step says who it is pending with - "Pending from you" when the viewer can decide it now.
 * One approval finishes a step: whoever of its people approves first decides it for all of them.
 */
function StepLines({ steps, canAct }) {
  let waitingShown = false;
  return (
    <ul className="border-border flex flex-col gap-2 border-t pt-3">
      {steps.map((st) => {
        const look = STEP_LOOK[st.status] ?? STEP_LOOK.skipped;
        const Icon = look.icon;
        const when = st.on ? dayOf(st.on) : "";
        let text;
        if (st.status === "approved" || st.status === "rejected") {
          const verb = st.status === "approved" ? "Approved" : "Rejected";
          text = st.byYou ? `${verb} by you` : st.by ? `${verb} by ${st.by}` : verb;
        } else if (st.status === "pending") {
          const people = namesText(st.pendingWith ?? []);
          if (waitingShown) text = people ? `Next: ${people}` : "Waiting";
          else if (canAct) text = "Pending from you";
          else text = people ? `Pending with ${people}` : "Pending";
          waitingShown = true;
        } else {
          text = "Not reached";
        }
        return (
          <li key={st.key || st.label} className="flex items-start gap-2 text-[12.5px]">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${look.cls}`} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{st.label}</span>
                {when && <span className="text-muted-foreground shrink-0 text-[11px]">{when}</span>}
              </div>
              <div className={st.status === "skipped" ? "text-muted-foreground" : look.cls}>
                {text}
              </div>
              {st.remarks && (
                <div className="text-muted-foreground text-xs">
                  {st.status === "rejected" ? "Reason" : "Remark"}:{" "}
                  <span className="text-foreground">“{st.remarks}”</span>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ApprovalCard({ r, onDecide }) {
  const s = statusOf(r.status);
  const files = r._attachments ?? [];
  const hasSteps = (r.approvalSteps ?? []).length > 0;
  return (
    <div className="border-border bg-background flex flex-col gap-3 rounded-2xl border p-4">
      <div className="flex items-start gap-3">
        <span className="bg-primary/10 text-primary grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold">
          {initials(r.employee)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-bold">{r.employee || "Employee"}</div>
          <div className="text-muted-foreground truncate text-xs">
            {[r.empId, r.designation, r.department].filter(Boolean).join(" · ")}
          </div>
        </div>
        <span className="text-muted-foreground shrink-0 text-[11px] font-semibold">{r.id}</span>
      </div>

      <div className="bg-muted/60 grid grid-cols-2 gap-2 rounded-xl px-3 py-2.5 text-[12.5px]">
        <div className="col-span-2 font-semibold">
          {r.leaveType} · {daysText(r.days)}
        </div>
        <div className="col-span-2">{fmtRange(r.from, r.to)}</div>
        <div className="text-muted-foreground">Applied {fmtDate(r.appliedOn, { short: true })}</div>
        <div className="text-muted-foreground text-right">
          {r.available != null && !r.clubParts ? `Balance ${r.available}` : ""}
        </div>
      </div>

      {r.clubParts && (
        <ClubParts
          r={r}
          note={
            r.canApprove || r.canReject
              ? "One decision covers all parts: approve or reject the whole leave."
              : "All parts are decided together."
          }
        />
      )}

      {r.description && <p className="text-[13px]">“{r.description}”</p>}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {files.map((f) =>
            /^https?:/i.test(f?.file_url ?? "") ? (
              <a
                key={f.file_url}
                href={f.file_url}
                target="_blank"
                rel="noreferrer"
                className="bg-muted hover:text-primary inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"
              >
                <FileText className="h-3 w-3 shrink-0" />
                <span className="truncate">{f.document_name}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            ) : (
              <span key={f?.document_name} className="bg-muted rounded-full px-2.5 py-1 text-xs">
                {f?.document_name}
              </span>
            ),
          )}
        </div>
      )}

      {hasSteps ? (
        <StepLines steps={r.approvalSteps} canAct={r.canApprove || r.canReject} />
      ) : (
        r.status !== "Pending" &&
        r.decisionReason && (
          <div className="text-muted-foreground text-xs">
            Remark: <span className="text-foreground">“{r.decisionReason}”</span>
          </div>
        )
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        <Pill tone={s.tone} dot>
          {/* a closed request: its plain status, the steps above say who decided what */}
          {hasSteps && r.status !== "Pending" ? s.label : r.statusLabel || s.label}
        </Pill>
        <span className="text-muted-foreground text-xs">
          {/* the step lines above already say which step waits and for whom */}
          {hasSteps ? "" : r.status === "Pending" ? stepLabel(r) : r.statusNote || ""}
        </span>
      </div>
      {r.status === "Pending" && (r.canApprove || r.canReject) ? (
        <div className="grid grid-cols-2 gap-2">
          {r.canReject && (
            <Button
              size="sm"
              variant="outline"
              className="text-destructive hover:text-destructive"
              onClick={() => onDecide(r, "Rejected")}
            >
              <X className="h-4 w-4" /> Reject
            </Button>
          )}
          {r.canApprove && (
            <Button
              size="sm"
              className={r.canReject ? "" : "col-span-2"}
              onClick={() => onDecide(r, "Approved")}
            >
              <Check className="h-4 w-4" /> Approve
            </Button>
          )}
        </div>
      ) : r.status === "Pending" && r.actionMessage && !hasSteps ? (
        <p className="text-muted-foreground text-xs">{r.actionMessage}</p>
      ) : null}
    </div>
  );
}

function DecideDialog({ target, onClose, onDone }) {
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const row = target?.row;
  const approving = target?.action === "Approved";

  const confirm = async () => {
    if (!approving && !remark.trim()) return;
    setBusy(true);
    try {
      await decideLeaveApproval(row, target.action, remark);
      toast.success(
        `${row.employee}'s leave ${approving ? "approved" : "rejected"}${
          approving && stepLabel(row) === "First approval" ? " — sent on for final approval" : ""
        }.`,
      );
      setRemark("");
      onDone();
    } catch (err) {
      toast.error(errorText(err, "Could not save the decision."));
      if (err?.response?.status === 409) onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        {row && (
          <>
            <DialogHeader>
              <DialogTitle>{approving ? "Approve leave?" : "Reject leave?"}</DialogTitle>
              <DialogDescription>
                {row.employee} · {row.leaveType} · {fmtRange(row.from, row.to)} ·{" "}
                {daysText(row.days)}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <label className="text-muted-foreground text-xs font-semibold">
                Remark {approving ? "(optional)" : <span className="text-destructive">*</span>}
              </label>
              <Textarea
                rows={3}
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder={approving ? "Add a note for the employee" : "Tell the employee why"}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant={approving ? "default" : "destructive"}
                disabled={busy || (!approving && !remark.trim())}
                onClick={confirm}
              >
                {busy ? "Saving…" : approving ? "Approve" : "Reject"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function TeamApprovals({ items, loading, error, onChanged }) {
  const [filter, setFilter] = useState("Pending");
  const [target, setTarget] = useState(null);
  const count = (st) => items.filter((r) => r.status === st).length;
  const shown = items.filter((r) => (filter === "All" ? true : r.status === filter));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile
          icon={Clock3}
          tone="gold"
          label="Waiting"
          value={loading ? null : count("Pending")}
          note="Need a decision"
          onClick={() => setFilter("Pending")}
          active={filter === "Pending"}
        />
        <StatTile
          icon={CheckCircle2}
          tone="green"
          label="Approved"
          value={loading ? null : count("Approved")}
          note="By the approvers"
          onClick={() => setFilter("Approved")}
          active={filter === "Approved"}
        />
        <StatTile
          icon={XCircle}
          tone="red"
          label="Rejected"
          value={loading ? null : count("Rejected")}
          note="With a reason"
          onClick={() => setFilter("Rejected")}
          active={filter === "Rejected"}
        />
        <StatTile
          icon={Inbox}
          tone="slate"
          label="All requests"
          value={loading ? null : items.length}
          note="In your queue"
          onClick={() => setFilter("All")}
          active={filter === "All"}
        />
      </div>

      <Panel title="Team leave requests" subtitle="Requests you approve, newest first">
        <div className="mb-3.5">
          <FilterChips
            value={filter}
            onChange={setFilter}
            options={[
              { key: "Pending", label: "Waiting", count: count("Pending") },
              { key: "Approved", label: "Approved", count: count("Approved") },
              { key: "Rejected", label: "Rejected", count: count("Rejected") },
              { key: "Cancelled", label: "Withdrawn", count: count("Cancelled") },
              { key: "All", label: "All", count: items.length },
            ]}
          />
        </div>
        {error ? (
          <EmptyNote icon={Inbox} title="Could not load team requests">
            {error}
          </EmptyNote>
        ) : loading ? (
          <div className="text-muted-foreground py-8 text-center text-sm">Loading…</div>
        ) : shown.length === 0 ? (
          <EmptyNote icon={Inbox} title={filter === "Pending" ? "All caught up" : "Nothing here"}>
            {filter === "Pending"
              ? "No leave request is waiting for you."
              : "No requests with this status."}
          </EmptyNote>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((r) => (
              <ApprovalCard
                key={`${r._level}-${r._apiId ?? r.id}`}
                r={r}
                onDecide={(row, action) => setTarget({ row, action })}
              />
            ))}
          </div>
        )}
      </Panel>

      <DecideDialog
        target={target}
        onClose={() => setTarget(null)}
        onDone={() => {
          setTarget(null);
          onChanged();
        }}
      />
    </div>
  );
}
