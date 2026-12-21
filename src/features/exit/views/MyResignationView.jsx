import { useCallback, useEffect, useState } from "react";
import { LogOut, Send, Info, Undo2, CalendarClock, FileText } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { userById, useCurrentUser } from "@/features/auth/data/auth-session";
import {
  ACTIVE_STAGES,
  RESIGNATION_REASONS,
  addDays,
  fmtDate,
  myExit,
  myExitHistory,
  stageTone,
  todayISO,
  withdrawResignation,
  useExitRequests,
} from "@/features/exit/data/exit-data";
import {
  ClearanceSummary,
  ExitStepper,
  ExitTimeline,
  NoticePeriodCard,
} from "@/features/exit/components/ExitPieces";
import { ExitSurveyForm } from "@/features/exit/components/SeparationPieces";
import { useFnf } from "@/features/exit/data/separation-data";
import { inr } from "@/lib/store";
import {
  LETTER_ACCEPT,
  applyForResignation,
  loadResignationReasons,
  resignationErrorMessage,
  validateLetter,
} from "@/features/exit/data/resignation_adapter";
import { StepTrail } from "@/components/common/ApprovalSteps";
import {
  careerExitFlowApi,
  openResignationLetter,
  resignationApprovalApi,
} from "@/api/careerExitApi";
import { MyFnfCard } from "@/features/exit/components/FnfSettlements";

// A resignation from the API is "open" while it waits for approval or once it is approved (notice period).
const apiIsOpen = (r) => r?.status === "Pending" || r?.status === "Approved";

const API_STATUS_TONE = {
  Pending: "border-gold/30 bg-gold/10 text-gold",
  Approved: "border-primary/30 bg-primary/10 text-primary",
  Rejected: "border-destructive/30 bg-destructive/10 text-destructive",
  Withdrawn: "border-border bg-muted text-muted-foreground",
};

function MyResignation() {
  const me = useCurrentUser();
  const all = useExitRequests();
  const active = myExit(all, me.id);
  const history = myExitHistory(all, me.id);
  const manager = userById(me.managerId);

  // The latest resignation on the server, with its approval steps (GET /career-exit/resignation-requests/mine).
  const [apiResignation, setApiResignation] = useState(null);
  const loadMine = useCallback(
    () =>
      resignationApprovalApi
        .mine()
        .then((res) => setApiResignation(res.items[0] ?? null))
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const apiOpen = apiIsOpen(apiResignation);
  const openRequest = active && ACTIVE_STAGES.includes(active.stage) ? active : null;
  const [applyOpen, setApplyOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <LogOut className="text-primary h-6 w-6" /> Resignation &amp; Exit
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {openRequest
              ? "Track your resignation through manager approval, HR clearance and your notice period."
              : "Apply for resignation here. It is approved in three steps, then your notice period starts."}
          </p>
        </div>
        <Button
          className="bg-gradient-emerald shadow-premium text-white"
          disabled={!!openRequest || apiOpen}
          title={openRequest || apiOpen ? "A resignation is already in progress" : ""}
          onClick={() => setApplyOpen(true)}
        >
          <Send className="h-4 w-4" /> Apply for resignation
        </Button>
      </div>

      {apiResignation && (
        <ApiResignationCard key={apiResignation.id} r={apiResignation} onChanged={loadMine} />
      )}
      {apiResignation?.status === "Approved" && <MyFnfCard key={`fnf-${apiResignation.id}`} />}

      {apiOpen ? null : openRequest ? (
        <ActiveExit request={openRequest} />
      ) : active && (active.stage === "Exit Completed" || active.stage === "Retained") ? (
        // Closed outcomes used to disappear from this page (only a one-line history row remained).
        <div className="space-y-5">
          <ExitStepper request={active} />
          <Card className="shadow-card border-primary/30">
            <CardContent className="p-4 text-sm">
              {active.stage === "Exit Completed" ? (
                <>
                  <div className="font-semibold">
                    Exit completed on{" "}
                    <span className="whitespace-nowrap">{fmtDate(active.completedOn)}</span>
                  </div>
                  <p className="text-muted-foreground mt-1">
                    Last working day{" "}
                    <span className="whitespace-nowrap">
                      {fmtDate(active.noticeEnd ?? active.requestedLwd)}
                    </span>
                    . Relieving and experience letters have been issued
                    {active.fnfRef ? ` · F&F reference ${active.fnfRef}` : ""}.
                  </p>
                </>
              ) : (
                <>
                  <div className="font-semibold">
                    Resignation withdrawn — you have been retained
                  </div>
                  <p className="text-muted-foreground mt-1">
                    Closed on{" "}
                    <span className="whitespace-nowrap">{fmtDate(active.retainedOn)}</span> after
                    the retention discussion; your employment continues on the existing records.
                  </p>
                </>
              )}
            </CardContent>
          </Card>
          <MyFnf exitId={active.id} />
          <ExitTimeline request={active} />
        </div>
      ) : (
        <Card className="shadow-card border-dashed">
          <CardContent className="p-6 text-sm">
            <div className="font-semibold">No resignation in progress</div>
            <p className="text-muted-foreground mt-1">
              {manager ? (
                <>
                  Your reporting manager is <b className="text-foreground">{manager.name}</b>.{" "}
                </>
              ) : null}
              Your resignation goes through the approval steps saved in the Career &amp; Exit flow,
              whatever your position, and you cannot approve your own. When you apply, HR may open a retention discussion before the exit proceeds; if you
              complete the exit and return within the continuity window, your original joining date
              is kept.
            </p>
            <Button
              className="bg-gradient-emerald mt-3 text-white"
              onClick={() => setApplyOpen(true)}
            >
              <Send className="h-4 w-4" /> Apply for resignation
            </Button>
          </CardContent>
        </Card>
      )}

      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Apply for resignation</DialogTitle>
            <DialogDescription>
              Approved in three steps before your notice period starts.
            </DialogDescription>
          </DialogHeader>
          <ResignationForm
            onSubmitted={() => {
              loadMine();
              setApplyOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>

      {history.length > 0 && (
        <Card className="shadow-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">My exit records</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {history.map((r) => (
              <div
                key={r.id}
                className="border-border flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-medium">{r.id}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · applied <span className="whitespace-nowrap">
                      {fmtDate(r.appliedOn)}
                    </span> · {r.reason}
                  </span>
                </div>
                <Badge variant="outline" className={stageTone(r.stage)}>
                  {r.stage}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// The employee's resignation on the server, with where it stands in the three approvals.
function ApiResignationCard({ r, onChanged }) {
  const me = useCurrentUser();
  // The mail to the first approver, shown after the remarks: {subject, body}; null on the remarks step.
  const [mail, setMail] = useState(null);
  const [flow, setFlow] = useState(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  // Who each step is waiting for. The card works without it.
  useEffect(() => {
    careerExitFlowApi
      .get()
      .then(setFlow)
      .catch(() => {});
  }, []);
  const rolesOf = (key) =>
    (flow?.steps.find((s) => s.key === key)?.roles ?? []).map((role) => role.name).join(", ");

  const closeWithdraw = () => {
    setWithdrawOpen(false);
    setMail(null);
  };

  const writeMail = () =>
    setMail({
      subject: `Resignation withdrawn - ${me.name}`,
      body: [
        `I am writing to withdraw my resignation request ${r.request_no}.`,
        `Remarks: ${note.trim()}`,
        "Kindly treat the request as cancelled. No further action is needed on it.",
      ].join("\n\n"),
    });

  const withdraw = async () => {
    if (!note.trim()) {
      toast.error("Remarks are required to withdraw");
      return;
    }
    setSaving(true);
    try {
      await resignationApprovalApi.withdraw(r.id, {
        remarks: note.trim(),
        email_subject: mail.subject.trim(),
        email_message: mail.body.trim(),
      });
      toast.success("Resignation withdrawn");
      closeWithdraw();
    } catch (err) {
      toast.error(resignationErrorMessage(err, "Could not withdraw the resignation"));
    } finally {
      setSaving(false);
      onChanged();
    }
  };

  return (
    <Card className="shadow-card">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
          <FileText className="text-primary h-4 w-4" /> My Resignation · {r.request_no}
          <Badge variant="outline" className={API_STATUS_TONE[r.status]}>
            {r.status_label}
          </Badge>
        </CardTitle>
        {r.status_message !== r.status_label && (
          <p className="text-muted-foreground text-xs">{r.status_message}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Kv k="Reason" v={r.reason} />
          <Kv k="Applied on" v={fmtDate(String(r.submitted_at).slice(0, 10))} />
          <Kv k="Requested last working day" v={fmtDate(r.requested_last_working_day)} />
          <Kv k="Reporting manager" v={r.reporting_manager || "—"} />
          {r.notice_period_days != null && (
            <Kv k="Notice period" v={`${r.notice_period_days} days`} />
          )}
          {r.final_last_working_day && (
            <Kv k="Final last working day" v={fmtDate(r.final_last_working_day)} />
          )}
          <Kv
            k="Letter"
            v={
              r.letter?.url ? (
                <button
                  type="button"
                  className="text-primary underline"
                  onClick={() =>
                    openResignationLetter(r.id).catch(() => toast.error("Could not open the letter."))
                  }
                >
                  {r.letter.name || "View letter"}
                </button>
              ) : (
                "Not attached"
              )
            }
          />
        </div>
        <p className="border-border bg-muted/30 text-muted-foreground rounded-lg border p-3">
          {r.note}
        </p>
        <StepTrail steps={r.steps} rolesOf={rolesOf} />
        {r.actions.can_withdraw && (
          <Button size="sm" variant="outline" onClick={() => setWithdrawOpen(true)}>
            <Undo2 className="h-4 w-4" /> Withdraw resignation
          </Button>
        )}
      </CardContent>

      <Dialog open={withdrawOpen} onOpenChange={(open) => !saving && !open && closeWithdraw()}>
        <DialogContent className={mail ? "sm:max-w-xl" : "sm:max-w-md"}>
          <DialogHeader>
            <DialogTitle>Withdraw {r.request_no}?</DialogTitle>
            <DialogDescription>
              {mail
                ? "This mail goes to your first approver. You can edit it before it is sent."
                : "The approval stops and you can apply again later."}
            </DialogDescription>
          </DialogHeader>
          {mail ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="withdraw-mail-subject">
                  Subject <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="withdraw-mail-subject"
                  maxLength={300}
                  value={mail.subject}
                  onChange={(e) => setMail({ ...mail, subject: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="withdraw-mail-body">
                  Message <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  id="withdraw-mail-body"
                  rows={9}
                  maxLength={5000}
                  value={mail.body}
                  onChange={(e) => setMail({ ...mail, body: e.target.value })}
                />
              </div>
            </div>
          ) : (
            <Textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Remarks (required)"
              aria-required="true"
            />
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => (mail ? setMail(null) : closeWithdraw())}
              disabled={saving}
            >
              Back
            </Button>
            {mail ? (
              <Button
                variant="destructive"
                onClick={withdraw}
                disabled={saving || !mail.subject.trim() || !mail.body.trim()}
              >
                {saving ? "Withdrawing…" : "Send and withdraw"}
              </Button>
            ) : (
              <Button variant="destructive" onClick={writeMail} disabled={!note.trim()}>
                Withdraw
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function ActiveExit({ request }) {
  const me = useCurrentUser();
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [note, setNote] = useState("");
  const req = request;

  return (
    <div className="space-y-5">
      <ExitStepper request={req} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="shadow-card lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <FileText className="text-primary h-4 w-4" /> My Resignation
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Kv k="Reference" v={req.id} />
              <Kv k="Applied on" v={fmtDate(req.appliedOn)} />
              <Kv k="Reason" v={req.reason} />
              <Kv k="Requested last working day" v={fmtDate(req.requestedLwd)} />
              <Kv k="Reporting manager" v={req.managerName} />
              <Kv k="Letter" v={req.document || "Not attached"} />
            </div>
            <p className="border-border bg-muted/30 text-muted-foreground rounded-lg border p-3">
              {req.description}
            </p>

            {req.managerDecision && (
              <div className="border-border bg-muted/20 rounded-lg border p-3 text-xs">
                <span className="text-foreground font-semibold">
                  Manager · {req.managerDecision.action}
                </span>{" "}
                — {req.managerDecision.by},{" "}
                <span className="whitespace-nowrap">{fmtDate(req.managerDecision.on)}</span>.{" "}
                {req.managerDecision.note}
              </div>
            )}
            {req.hrDecision && (
              <div className="border-border bg-muted/20 rounded-lg border p-3 text-xs">
                <span className="text-foreground font-semibold">HR · {req.hrDecision.action}</span>{" "}
                — {req.hrDecision.by},{" "}
                <span className="whitespace-nowrap">{fmtDate(req.hrDecision.on)}</span>.{" "}
                {req.hrDecision.note}
              </div>
            )}

            {req.stage === "Manager Review" && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="border-gold/40 bg-gold/10 text-gold flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
                  <Info className="h-3.5 w-3.5" /> Waiting for {req.managerName} to review your
                  resignation.
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setNote("");
                    setWithdrawOpen(true);
                  }}
                >
                  <Undo2 className="h-4 w-4" /> Withdraw resignation
                </Button>
              </div>
            )}
            {req.stage === "HR Review" && (
              <div className="flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-600 dark:text-blue-400">
                <Info className="h-3.5 w-3.5" /> Your manager approved. HR is reviewing the
                resignation and will confirm your notice period.
              </div>
            )}
            {req.stage === "Notice Period" && (
              <div className="border-primary/30 bg-primary/10 text-primary flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
                <CalendarClock className="h-3.5 w-3.5" /> HR accepted your resignation. Your notice
                period is running — see the countdown alongside.
              </div>
            )}
            {req.stage === "HR Clearance" && (
              <div className="flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-600 dark:text-blue-400">
                <Info className="h-3.5 w-3.5" /> Clearance checklist in progress — finance, payroll,
                documents, project handover, assets, IT access and admin. Return your assets and
                complete the handover.
              </div>
            )}
            {req.stage === "Final Settlement" && (
              <div className="flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-600 dark:text-blue-400">
                <Info className="h-3.5 w-3.5" /> All clearances received. Your full &amp; final
                settlement is being processed
                {req.exitInterviewDone ? "" : " — please submit the exit survey below"}.
              </div>
            )}
            {req.stage === "Retained" && (
              <div className="border-primary/30 bg-primary/10 text-primary flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
                <Info className="h-3.5 w-3.5" /> Your resignation was withdrawn after the retention
                discussion on <span className="whitespace-nowrap">{fmtDate(req.retainedOn)}</span> —
                your employment continues on the existing records.
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          {["Notice Period", "HR Clearance", "Final Settlement", "Exit Completed"].includes(
            req.stage,
          ) ? (
            <NoticePeriodCard request={req} />
          ) : (
            <Card className="shadow-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Notice Period</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                Your notice period is confirmed by HR when the resignation is accepted. It will
                appear here with your confirmed last working day and a live countdown.
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ClearanceSummary request={req} />
        <ExitTimeline request={req} />
      </div>
      {["Notice Period", "HR Clearance", "Final Settlement", "Exit Completed"].includes(
        req.stage,
      ) && <ExitSurveyForm request={req} by={me} />}
      <MyFnf exitId={req.id} />

      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Withdraw resignation</DialogTitle>
            <DialogDescription>
              This closes {req.id}. You can submit a new resignation later.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label className="text-muted-foreground text-xs">
              Reason <span className="text-destructive">*</span>
            </Label>
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWithdrawOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!note.trim()}
              className="bg-destructive text-destructive-foreground"
              onClick={() => {
                if (withdrawResignation(req.id, me, note.trim()))
                  toast.success("Resignation withdrawn");
                else toast.error("Your manager has already acted — speak to HR to withdraw.");
                setWithdrawOpen(false);
              }}
            >
              Withdraw
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Kv({ k, v }) {
  return (
    <div className="border-border bg-muted/30 rounded-lg border px-3 py-2">
      <div className="text-muted-foreground text-[10px] tracking-wider uppercase">{k}</div>
      <div className="mt-0.5 text-sm font-semibold">{v}</div>
    </div>
  );
}

function ResignationForm({ onSubmitted }) {
  const me = useCurrentUser();
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [lwd, setLwd] = useState(addDays(todayISO(), 30));
  const [letter, setLetter] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // The mail that goes to the first approvers: filled in when the confirm box opens; the employee may edit it.
  const [mailSubject, setMailSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const openConfirm = () => {
    setMailSubject(`Resignation request - ${me.name}`);
    setMailBody(
      [
        "I am writing to formally submit my resignation.",
        `Reason for leaving: ${reason}.\nMy requested last working day is ${fmtDate(lwd)}.`,
        description.trim(),
        "I will ensure a smooth handover of my responsibilities. Kindly review my request and let me know the next steps.",
      ].join("\n\n"),
    );
    setConfirm(true);
  };
  // GET /resignations/reasons - fall back to the built-in list if the call fails.
  const [reasons, setReasons] = useState(RESIGNATION_REASONS);
  useEffect(() => {
    loadResignationReasons()
      .then((list) => list.length && setReasons(list))
      .catch(() => {});
  }, []);
  const letterError = validateLetter(letter);
  // shown under the note as soon as the employee starts typing
  const noteError =
    description && description.trim().length <= 10
      ? "Resignation note must be more than 10 characters."
      : "";
  const valid =
    reason && description.trim().length > 10 && lwd && lwd >= todayISO() && !letterError;

  const submit = async () => {
    setSubmitting(true);
    try {
      await applyForResignation({
        reason,
        requestedLwd: lwd,
        note: description,
        letter,
        emailSubject: mailSubject,
        emailMessage: mailBody,
      });
      toast.success("Resignation submitted for approval");
      setConfirm(false);
      onSubmitted?.();
    } catch (err) {
      toast.error(resignationErrorMessage(err, "Could not submit resignation"));
      setConfirm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Card className="shadow-card lg:col-span-2">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Submit Resignation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="border-border bg-muted/30 rounded-lg border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Submitting as</span>{" "}
            <span className="font-semibold">{me.name}</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>
                Reason<span className="text-destructive">*</span>
              </Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a reason" />
                </SelectTrigger>
                <SelectContent>
                  {reasons.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>
                Requested last working day <span className="text-destructive">*</span>
              </Label>
              <Input
                type="date"
                value={lwd}
                min={todayISO()}
                onChange={(e) => setLwd(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>
              Resignation note <span className="text-destructive">*</span>
            </Label>
            <Textarea
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share the context of your decision and your handover plan…"
              aria-invalid={!!noteError}
            />
            {noteError && <p className="text-destructive text-xs">{noteError}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>Resignation letter (optional · PDF/JPG/PNG, max 5 MB)</Label>
            <Input
              type="file"
              accept={LETTER_ACCEPT}
              onChange={(e) => setLetter(e.target.files?.[0] ?? null)}
            />
            {letterError && <p className="text-destructive text-xs">{letterError}</p>}
          </div>

          <Button
            className="bg-gradient-emerald shadow-premium text-white"
            disabled={!valid}
            onClick={openConfirm}
          >
            <Send className="h-4 w-4" /> Submit resignation
          </Button>
        </CardContent>
      </Card>

      <Card className="shadow-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">How the exit process works</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4 text-sm">
            {[
              ["You submit", "Your resignation is recorded and waits for the first approval."],
              ["Three approvals", "First, second and final approval, each by the role your company chose."],
              ["Notice period", "Starts with the final approval, which confirms your last working day."],
              ["Exit complete", "Exit interview and full & final settlement close the record."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="bg-primary/10 text-primary grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold">
                  {i + 1}
                </span>
                <span>
                  <span className="font-semibold">{t}</span>
                  <span className="text-muted-foreground block text-xs">{d}</span>
                </span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Confirm resignation</DialogTitle>
            <DialogDescription>
              This sends your resignation for approval and mails your first approver. Requested last
              working day <span className="whitespace-nowrap">{fmtDate(lwd)}</span>. You can edit the
              mail below before it is sent.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="resign-mail-subject">
                Subject <span className="text-destructive">*</span>
              </Label>
              <Input
                id="resign-mail-subject"
                maxLength={300}
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="resign-mail-body">
                Message <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="resign-mail-body"
                rows={9}
                maxLength={5000}
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              className="bg-gradient-emerald shadow-premium text-white"
              disabled={submitting || !mailSubject.trim() || !mailBody.trim()}
              onClick={submit}
            >
              {submitting ? "Submitting…" : "Submit resignation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MyFnf({ exitId }) {
  const f = useFnf().find((x) => x.exitId === exitId);
  if (!f) return null;
  return (
    <Card className="shadow-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">
          Full &amp; Final settlement · {f.id}{" "}
          <Badge variant="outline" className="ml-2">
            {f.status}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-sm">
        {f.lines
          .filter((l) => l.enabled)
          .map((l, i) => (
            <div key={i} className="flex justify-between">
              <span className="text-muted-foreground">{l.label}</span>
              <span className={l.kind === "deduction" ? "text-destructive" : ""}>
                {l.kind === "deduction" ? "−" : ""}
                {inr(l.amount)}
              </span>
            </div>
          ))}
        <div className="border-border flex justify-between border-t pt-2 font-bold">
          <span>Net payable</span>
          <span className="text-primary">{inr(f.net)}</span>
        </div>
        {f.paidOn && (
          <div className="text-muted-foreground text-xs">
            Paid on <span className="whitespace-nowrap">{f.paidOn}</span> · ref {f.paymentRef}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default MyResignation;
