// Step 2 · Candidates applied — every applicant per job post from every source. View CV, edit, schedule, shortlist
// (manual) or "Run shortlisting" (ATS engine → scores, remarks, best-fit reasons → auto-shortlist above cut-off).
import { groupDigits } from "@/features/recruitment/data/application-form";
import { useCallback, useMemo, useState } from "react";
import { AttachmentChips } from "@/components/common/AttachmentViewer";
import { attachmentOf, attachmentStore, isImageName, isPdfName } from "@/lib/attachments";
import { captureFiles } from "@/lib/attachments";
import Link, { useSearchParams } from "@/lib/router";
import { PIPELINE_STAGES } from "@/features/recruitment/data/recruitment-data";
import {
  MAIL_VIA,
  SHOW_ATS,
  interviewProgress,
  openInterview,
  toDecisionMail,
  toMailLink,
} from "@/features/recruitment/data/job_posting_adapter";
import { OfferButton } from "@/features/recruitment/components/OfferDialogs";
import {
  EvaluationsButton,
  InterviewEvaluationDialog,
} from "@/features/recruitment/components/InterviewEvaluation";
import {
  copyApplyLink,
  loadCandidates,
  rejectCandidate,
  runShortlisting,
  shortlistCandidate,
  useCandidateCv,
  useCandidateDetails,
  useLoadCandidates,
  useJobPostings,
} from "@/features/recruitment/integration/useJobPostings";
import {
  ClipboardCheck,
  Download,
  Eye,
  Search,
  Sparkles,
  FileText,
  CalendarClock,
  UserCheck,
  Plus,
  Pencil,
  XCircle,
  Info,
  ArrowLeft,
  Briefcase,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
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
import { cn } from "@/lib/utils";
import { useCanScreen } from "@/features/auth/data/module-access";
import { RECRUITMENT_SCREENS } from "@/features/auth/data/rbac";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import { SOURCE_MASTER_SEED } from "@/features/recruitment/data/recruitment-data";
import { useMasterNames } from "@/components/common/CrudSection";
import {
  addApplicant,
  findDuplicateApplicant,
  rejectApplicant,
  shortlistManually,
  stageLabel,
  stageTone,
  updateApplicant,
  useScopedApplicants,
  useScopedJobPosts,
} from "@/features/recruitment/data/recruitment-engine";
import { ScheduleInterviewDialog } from "@/features/recruitment/components/InterviewDialogs";

/** Applied through the apply link (its first history entry is written by the candidate, not by an HR user). */
const selfApplied = (a) => Boolean(a.selfApplied) || a.history?.[0]?.by === "Candidate";

/** A number the candidate left blank, or whose details are not loaded yet, is not shown as 0. */
const given = (a, key) => !a.api || (a.detailed && !a.blank.includes(key));
// The "Not shortlisted" tab: candidates still waiting for CV screening, and those who were rejected.
const NOT_SHORTLISTED = "notShortlisted";
const inStage = (a, s) =>
  s === "all" ||
  (s === NOT_SHORTLISTED ? a.stage === "Applied" || a.stage === "Rejected" : a.stage === s);
const shown = (a, key, format) => (given(a, key) ? format(a[key]) : "—");
const rupees = (n) => `₹${n.toLocaleString("en-IN")}`;
const years = (n) => `${n} yrs`;
const days = (n) => `${n} days`;

/**
 * `lockedJobId` (from /org/recruitment/candidates/:jobId, the "View applicants" button of a job post) shows only that
 * job's applicants: job header + back link, no job picker, no "Job post" column, new applicants go to that job.
 */
export function CandidatesWorkspace({ lockedJobId } = {}) {
  const { loading, error } = useJobPostings();
  const candidates = useLoadCandidates();
  const canOn = useCanScreen();
  const canEdit = canOn(RECRUITMENT_SCREENS.candidates, "Edit");
  const canInterview = canOn(RECRUITMENT_SCREENS.interviews, "Edit");
  // Scoped to the entity in view (applicants of every entity were listed and could be shortlisted by any entity).
  const jobs = useScopedJobPosts();
  const all = useScopedApplicants();
  // "View all" of a pipeline column opens this page on that stage, across every job post.
  const linkedStage = useSearchParams().get("stage");
  const [pickedJobId, setJobId] = useState(linkedStage ? "all" : (jobs[0]?.id ?? "all"));
  const jobId = lockedJobId ?? pickedJobId;
  // A job id from another entity (after switching entity) would leave the list empty with no matching option.
  if (!lockedJobId && jobId !== "all" && jobs.length && !jobs.some((j) => j.id === jobId))
    setJobId("all");
  const [q, setQ] = useState("");
  const [stage, setStage] = useState(
    !lockedJobId && PIPELINE_STAGES.includes(linkedStage) ? linkedStage : "all",
  );
  const [cvId, setCvId] = useState(null);
  const [detailsId, setDetailsId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [deciding, setDeciding] = useState(null); // { id, shortlist }
  const [evaluatingId, setEvaluatingId] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [cutoff, setCutoff] = useState(65);
  const [atsRun, setAtsRun] = useState(null); // result of the last Run shortlisting
  const [running, setRunning] = useState(false);
  // The result belongs to the job it was run for.
  const run = atsRun?.jobId === jobId ? atsRun : null;
  const inView = useCallback(
    (a) => (jobId === "all" || a.jobId === jobId) && (!run || run.ids.includes(a.id)),
    [jobId, run],
  );
  const rows = useMemo(
    () =>
      all
        .filter(
          (a) =>
            inView(a) &&
            inStage(a, stage) &&
            (!q ||
              [a.name, a.email, a.currentCompany, a.skills.join(" "), a.source]
                .join(" ")
                .toLowerCase()
                .includes(q.toLowerCase())),
        )
        .sort((a, b) => (b.ats?.score ?? -1) - (a.ats?.score ?? -1)),
    [all, inView, stage, q],
  );
  const job = jobs.find((j) => j.id === jobId);
  const counts = (s) => all.filter((a) => inView(a) && inStage(a, s)).length;

  async function runAts() {
    setRunning(true);
    try {
      const result = await runShortlisting(jobId === "all" ? null : jobId, cutoff);
      setAtsRun({ ...result, jobId });
      setStage("all");
      setQ("");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRunning(false);
    }
  }
  if (lockedJobId && !job)
    return (
      <Card className="shadow-card">
        <CardContent className="text-muted-foreground space-y-3 p-10 text-center text-sm">
          <div>
            {loading ? "Loading job…" : error || "This job post was not found for this company."}
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/org/recruitment/postings">
              <ArrowLeft className="h-4 w-4" /> Back to job posts
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  return (
    <div className="space-y-4">
      {lockedJobId ? (
        <JobHeader
          job={job}
          total={all.filter((a) => a.jobId === jobId).length}
          onAdd={canEdit ? () => setAddOpen(true) : undefined}
        />
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Step 2 · Candidates applied</h2>
            <p className="text-muted-foreground text-sm">
              Applicants from the careers portal, LinkedIn, Naukri, referrals and agencies. Do the
              CV screening yourself{SHOW_ATS && " or run the ATS screening"}, then schedule the
              interviews and record the results here.
            </p>
          </div>
          {canEdit && (
            <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add applicant
            </Button>
          )}
        </div>
      )}
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          {!lockedJobId && (
            <div className="min-w-[260px] space-y-1">
              <Label className="text-xs">Job post</Label>
              <Select value={jobId} onValueChange={setJobId}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All job posts</SelectItem>
                  {jobs.map((j) => (
                    <SelectItem key={j.id} value={j.id}>
                      {j.title} · {j.code || j.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="border-border bg-muted/40 flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3">
            <Search className="text-muted-foreground h-4 w-4" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, company, skill, source…"
              className="h-7 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
            />
          </div>
          {SHOW_ATS && canEdit && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">ATS cut-off</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  className="h-9 w-20"
                  value={cutoff}
                  onChange={(e) =>
                    setCutoff(Math.min(100, Math.max(0, Math.round(+e.target.value || 0))))
                  }
                />
              </div>
              <Button
                className="bg-gradient-emerald shadow-premium h-9 text-white"
                disabled={running}
                onClick={runAts}
              >
                <Sparkles className="h-4 w-4" /> {running ? "Running…" : "Run ATS screening"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-1">
        {[
          // "all" is the Applied tab: everyone who applied, whatever stage they are in now.
          "all",
          ...(stage === "Applied" ? ["Applied"] : []),
          NOT_SHORTLISTED,
          "Shortlisted",
          "Interviewing",
          "Finalised",
          "Offered",
          "Onboarding",
          "Onboarded",
          "Rejected",
        ].map((s) => (
          <Button
            key={s}
            size="sm"
            variant={stage === s ? "default" : "outline"}
            className={stage === s ? "bg-gradient-emerald text-white" : ""}
            onClick={() => setStage(s)}
          >
            {s === "all"
              ? "Applied"
              : s === "Applied"
                ? "Awaiting screening"
                : s === NOT_SHORTLISTED
                  ? "Not shortlisted"
                  : stageLabel(s)}{" "}
            (
            {counts(s)})
          </Button>
        ))}
      </div>
      {SHOW_ATS && job && (
        <div className="text-muted-foreground flex items-center gap-1 text-xs">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0">
            ATS score out of 100: required skills matched (70) and minimum experience (30). Skills{" "}
            <b>{job.skills || "—"}</b> · minimum {job.minExp || 0} yrs
          </span>
        </div>
      )}
      {run && (
        <div
          role="status"
          className="border-primary/30 bg-primary/5 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"
        >
          <span className="min-w-0 flex-1">
            {run.ids.length} of {run.evaluated} candidate(s) scored {run.cutoff} or higher. No stage
            was changed: use CV screening on the ones you want.
          </span>
          <Button size="sm" variant="outline" onClick={() => setAtsRun(null)}>
            Show all candidates
          </Button>
        </div>
      )}
      {candidates.error && (
        <div role="alert" className="text-destructive flex flex-wrap items-center gap-3 text-sm">
          {candidates.error}
          <Button size="sm" variant="outline" onClick={loadCandidates}>
            Try again
          </Button>
        </div>
      )}
      <Card className="shadow-card">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {[
                  "Candidate",
                  !lockedJobId && "Job post",
                  "Applied on",
                  "Source",
                  "Exp / notice",
                  "Current → expected CTC",
                  "Skills",
                  SHOW_ATS && "ATS",
                  "Stage",
                  "",
                ]
                  .filter((h) => h !== false)
                  .map((h, i) => (
                    <th key={i} className="p-3 text-left">
                      {h}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={(lockedJobId ? 9 : 10) - (SHOW_ATS ? 0 : 1)}
                    className="text-muted-foreground p-8 text-center"
                  >
                    {candidates.loading
                      ? "Loading candidates…"
                      : candidates.error
                        ? "The candidates could not be loaded."
                        : run && run.ids.length === 0
                          ? "No candidate reached the cut-off score."
                          : lockedJobId && counts("all") === 0
                            ? "No one has applied for this job yet — add an applicant or share the career link."
                            : "No candidates in this view."}
                  </td>
                </tr>
              )}
              {rows.map((a) => {
                const progress = interviewProgress(a, jobs.find((j) => j.id === a.jobId)?.rounds);
                return (
                  <tr key={a.id} className="hover:bg-muted/30 align-top">
                    <td className="p-3">
                      <div className="font-medium">{a.name}</div>
                      <div className="text-muted-foreground text-xs">
                        {[a.code, a.currentCompany, a.education].filter(Boolean).join(" · ")}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {a.email} · {a.phone}
                      </div>
                    </td>
                    {!lockedJobId && (
                      <td className="p-3 text-xs">
                        {a.jobTitle}
                        <div className="text-muted-foreground">
                          {jobs.find((j) => j.id === a.jobId)?.code || a.jobId}
                        </div>
                      </td>
                    )}
                    <td className="p-3 text-xs whitespace-nowrap">{a.appliedOn}</td>
                    <td className="p-3">
                      <Badge variant="outline">{a.source}</Badge>
                    </td>
                    <td className="p-3 text-xs">
                      {shown(a, "experienceYears", years)}
                      <div className="text-muted-foreground">
                        {shown(a, "noticeDays", days)} notice
                      </div>
                    </td>
                    <td className="p-3 text-xs">
                      {shown(a, "currentCtc", rupees)}
                      <div className="text-muted-foreground">
                        → {shown(a, "expectedCtc", rupees)}
                      </div>
                    </td>
                    <td className="max-w-[200px] p-3 text-xs">{a.skills.join(", ")}</td>
                    {SHOW_ATS && (
                      <td className="p-3">
                        {a.ats ? (
                          <div title={a.ats.reasons.join("\n")}>
                            <div
                              className={cn(
                                "text-lg font-bold",
                                a.ats.score >= 80
                                  ? "text-primary"
                                  : a.ats.score >= 65
                                    ? ""
                                    : "text-destructive",
                              )}
                            >
                              {a.ats.score}
                            </div>
                            <div className="text-muted-foreground max-w-[160px] text-[10px]">
                              {a.ats.remarks}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>
                    )}
                    <td className="p-3">
                      <Badge variant="outline" className={stageTone(a.stage)}>
                        {progress?.label ?? stageLabel(a.stage)}
                      </Badge>
                      {progress?.detail && (
                        <div className="text-muted-foreground mt-0.5 max-w-[170px] text-[10px]">
                          {progress.detail}
                        </div>
                      )}
                      {a.api && a.stage === "Finalised" && a.interviews.length > 0 && (
                        <div className="text-muted-foreground mt-0.5 text-[10px]">
                          All rounds cleared
                        </div>
                      )}
                      {!progress && a.shortlist && (
                        <div className="text-muted-foreground text-[10px]">
                          {a.shortlist.how} · {a.shortlist.on}
                        </div>
                      )}
                      {a.stage === "Rejected" && a.rejectedReason && (
                        <div
                          className="text-muted-foreground line-clamp-3 max-w-[160px] text-[10px] break-words"
                          title={a.rejectedReason}
                        >
                          Remark: {a.rejectedReason}
                        </div>
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          aria-label={`View details of ${a.name}`}
                          title="View details"
                          onClick={() => setDetailsId(a.id)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => setCvId(a.id)}
                        >
                          <FileText className="h-3.5 w-3.5" /> CV
                        </Button>
                        <EvaluationsButton applicant={a} className="h-7 text-xs" />
                        <OfferButton applicant={a} className="h-7 text-xs" />
                        {/* What a candidate submitted through the apply link is theirs; HR edits only its own entries. */}
                        {canEdit && !selfApplied(a) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs"
                            aria-label={`Edit ${a.name}`}
                            onClick={() => setEdit(a)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canEdit && a.stage === "Applied" && (
                          <Button
                            size="sm"
                            className="bg-gradient-emerald h-7 text-xs text-white"
                            onClick={() => setDeciding({ id: a.id, shortlist: true })}
                          >
                            <UserCheck className="h-3.5 w-3.5" /> CV screening
                          </Button>
                        )}
                        {canInterview && a.api && a.stage === "Interviewing" && openInterview(a) && (
                          <Button
                            size="sm"
                            className="bg-gradient-emerald h-7 text-xs text-white"
                            onClick={() => setEvaluatingId(a.id)}
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" /> Evaluate
                          </Button>
                        )}
                        {canInterview && (a.stage === "Shortlisted" || a.stage === "Interviewing") && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => setSchedule(a)}
                          >
                            <CalendarClock className="h-3.5 w-3.5" />{" "}
                            {a.api && openInterview(a)
                              ? "Reschedule"
                              : progress?.next
                                ? `Schedule ${progress.next}`
                                : "Schedule"}
                          </Button>
                        )}
                        {/* While an interview is open, Evaluate decides it (with its own Reject). */}
                        {canEdit &&
                          (a.stage === "Applied" ||
                            a.stage === "Shortlisted" ||
                            (a.api && a.stage === "Interviewing" && !openInterview(a))) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive h-7 text-xs"
                            title="Reject"
                            aria-label={`Reject ${a.name}`}
                            onClick={() => setDeciding({ id: a.id, shortlist: false })}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <CvDialog a={all.find((a) => a.id === cvId)} onClose={() => setCvId(null)} />
      <DetailsDialog a={all.find((a) => a.id === detailsId)} onClose={() => setDetailsId(null)} />
      <EditDialog a={edit} onClose={() => setEdit(null)} />
      {deciding && (
        <DecisionDialog
          key={deciding.id}
          a={all.find((a) => a.id === deciding.id)}
          shortlist={deciding.shortlist}
          onClose={() => setDeciding(null)}
        />
      )}
      {evaluatingId &&
        (() => {
          const a = all.find((x) => x.id === evaluatingId);
          const interview = a && openInterview(a);
          return interview ? (
            <InterviewEvaluationDialog
              key={interview.id}
              applicant={a}
              interview={interview}
              onClose={() => setEvaluatingId(null)}
            />
          ) : null;
        })()}
      {schedule && (
        <ScheduleInterviewDialog applicant={schedule} onClose={() => setSchedule(null)} />
      )}
      <AddApplicantDialog
        key={lockedJobId ?? "any"}
        open={addOpen}
        onClose={() => setAddOpen(false)}
        lockedJobId={lockedJobId}
      />
    </div>
  );
}

/** Header of the per-job applicants page: which job, its key facts, back to Step 1. */
function JobHeader({ job, total, onAdd }) {
  const st = job.status ?? "Open";
  const facts = [
    job.jobType,
    job.location + (job.branch ? ` · ${job.branch}` : ""),
    job.department,
    job.positions && `${job.positions} position(s)`,
    job.deadline && `Apply by ${job.deadline}`,
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      <Link
        href="/org/recruitment/postings"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="h-4 w-4" /> All job posts
      </Link>
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-center gap-4 p-4">
          <div className="bg-gradient-emerald grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white">
            <Briefcase className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{job.title}</h2>
              <Badge variant="outline" className="font-mono text-[11px]">
                {job.code || job.id}
              </Badge>
              <Badge
                variant="outline"
                className={
                  st === "Open"
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "text-muted-foreground"
                }
              >
                {st}
              </Badge>
            </div>
            <div className="text-muted-foreground mt-0.5 text-xs">{facts.join(" · ")}</div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold">{total}</div>
            <div className="text-muted-foreground text-xs">applicants</div>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={st !== "Open"}
            onClick={() =>
              copyApplyLink(job.id).then(
                () => toast.success("Apply link copied"),
                (e) => toast.error(e.message),
              )
            }
          >
            <Link2 className="h-4 w-4" /> Copy apply link
          </Button>
          {onAdd && (
            <Button
              size="sm"
              variant="outline"
              onClick={onAdd}
              disabled={st !== "Open"}
              title={st !== "Open" ? "Only open job posts accept new applicants" : ""}
            >
              <Plus className="h-4 w-4" /> Add applicant
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Valid Indian phone: optional +91 / 0, then 10 digits starting 6-9 (spaces and hyphens ignored). */
const PHONE = /^(\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}$/;

/** The interview rounds of a candidate, with HR's results. */
function InterviewResults({ list }) {
  return (
    <div className="border-border space-y-3 rounded-xl border p-4 text-sm">
      <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
        Interview rounds
      </div>
      {list.map((i) => (
        <div key={i.id} className="space-y-0.5">
          <div className="font-medium">
            {i.round} · {i.result ?? i.status}
            {i.percent != null && ` · ${i.percent}%`}
          </div>
          <div className="text-muted-foreground text-xs">
            {i.date} {i.time} · {i.venue}
            {i.completedBy && ` · evaluated by ${i.completedBy} on ${i.completedOn}`}
          </div>
          {i.scoreText && <div className="text-xs">{i.scoreText}</div>}
          {i.feedback && <div className="text-xs whitespace-pre-line">{i.feedback}</div>}
        </div>
      ))}
    </div>
  );
}

/** CV of a candidate who applied online, read from the backend. */
function ApiCv({ a }) {
  const { url, isPdf, error } = useCandidateCv(a);
  if (error)
    return (
      <p role="alert" className="text-destructive text-sm">
        {error}
      </p>
    );
  if (!url) return <p className="text-muted-foreground text-sm">Loading CV…</p>;
  return (
    <div className="space-y-2">
      <Button asChild size="sm" variant="outline">
        <a href={url} download={a.cvFile || "CV"}>
          <Download className="h-4 w-4" /> Download CV
        </a>
      </Button>
      {isPdf && (
        <iframe
          src={url}
          title={a.cvFile}
          className="border-border h-[50dvh] w-full rounded-lg border"
        />
      )}
    </div>
  );
}

/** The actual uploaded CV, when its bytes were captured in this browser (PDF inline, image inline). */
function UploadedCv({ name }) {
  attachmentStore.use();
  const file = name ? attachmentOf(name) : null;
  if (!file?.dataUrl) return null;
  if (file.type === "application/pdf" || isPdfName(name))
    return (
      <iframe
        src={file.dataUrl}
        title={name}
        className="border-border h-[50dvh] w-full rounded-lg border"
      />
    );
  if (file.type.startsWith("image/") || isImageName(name))
    return (
      <img
        src={file.dataUrl}
        alt={name}
        className="border-border max-h-[50dvh] w-full rounded-lg border object-contain"
      />
    );
  return null;
}

/** The CV icon: the candidate's CV file and nothing else. */
function CvDialog({ a, onClose }) {
  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {a && (
          <>
            <DialogHeader>
              <DialogTitle>{a.name} — CV</DialogTitle>
              <DialogDescription>
                {a.api ? (
                  a.cvFile
                ) : a.cvFile ? (
                  <AttachmentChips names={[a.cvFile]} context={`CV · ${a.name}`} size="xs" />
                ) : (
                  "No file uploaded"
                )}
              </DialogDescription>
            </DialogHeader>
            {a.api ? <ApiCv a={a} /> : <UploadedCv name={a.cvFile} />}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Clicking a candidate: every detail of the application except the CV (that is the CV icon). */
function DetailsDialog({ a, onClose }) {
  // Opening it reads the candidate's record from the backend (answers, interview results); the list only has the summary.
  const fresh = useCandidateDetails(a?.api ? a.id : null);
  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {a && (
          <>
            <DialogHeader>
              <DialogTitle>{a.name}</DialogTitle>
              <DialogDescription>
                Applied <span className="whitespace-nowrap">{a.appliedOn}</span> via {a.source} for{" "}
                {a.jobTitle}
              </DialogDescription>
            </DialogHeader>
            {fresh.loading && <p className="text-muted-foreground text-xs">Loading details…</p>}
            {fresh.error && (
              <p role="alert" className="text-destructive text-xs">
                {fresh.error}
              </p>
            )}
            {a.api && a.interviews.length > 0 && <InterviewResults list={a.interviews} />}
            {a.answers?.length > 0 && (
              <dl className="border-border space-y-3 rounded-xl border p-5 text-sm">
                {a.answers.map((x) => (
                  <div key={x.id}>
                    <dt className="text-muted-foreground text-xs">{x.question}</dt>
                    <dd className="whitespace-pre-line">{x.answer.join(", ")}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="border-border bg-muted/20 space-y-3 rounded-xl border p-5 font-serif text-sm">
              <div>
                <div className="text-xl font-bold">{a.name}</div>
                <div className="text-muted-foreground">
                  {[a.email, a.phone, a.location].filter(Boolean).join(" · ")}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                  Profile
                </div>
                <p>
                  {a.coverNote ||
                    (a.api
                      ? "—"
                      : `${a.experienceYears} years of experience, currently at ${a.currentCompany}. ${a.education}.`)}
                </p>
              </div>
              <div>
                <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                  Skills
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {a.skills.map((s) => (
                    <Badge key={s} variant="outline">
                      {s}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    Experience
                  </div>
                  {[shown(a, "experienceYears", years), a.currentCompany]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                <div>
                  <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    Education
                  </div>
                  {a.education || "—"}
                </div>
                <div>
                  <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    Compensation
                  </div>
                  {shown(a, "currentCtc", rupees)} → {shown(a, "expectedCtc", rupees)}
                </div>
                <div>
                  <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    Notice
                  </div>
                  {shown(a, "noticeDays", days)}
                </div>
              </div>
              {SHOW_ATS && a.ats && (
                <div className="border-primary/30 bg-primary/5 rounded-lg border p-3">
                  <div className="font-semibold">
                    ATS score {a.ats.score} — {a.ats.remarks}
                  </div>
                  <ul className="mt-1 list-disc pl-5 text-xs">
                    {a.ats.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="text-muted-foreground space-y-0.5 text-xs">
              {a.history.map((h, i) => (
                <div key={i}>
                  {h.at} · {h.by} — {h.action}
                </div>
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Pass screening or Reject one candidate. Rejecting needs a remark. The candidate can be e-mailed: the backend sends the
 * e-mail; for a candidate added by HR (not on the server) a draft opens in HR's mail.
 */
export function DecisionDialog({ a, shortlist, onClose }) {
  const me = useCurrentUser();
  const job = useScopedJobPosts().find((j) => j.id === a?.jobId);
  const [remark, setRemark] = useState("");
  const [sendMail, setSendMail] = useState(shortlist);
  // One mailbox only: the company Outlook mailbox (Microsoft 365) sends, although the screen says "Gmail".
  const via = MAIL_VIA;
  const [mail, setMail] = useState(
    () => a && toDecisionMail(a, { company: job?.companyName, sender: me.name }, shortlist),
  );
  const [busy, setBusy] = useState(false);
  if (!a) return null;
  const withMail = sendMail && Boolean(a.email);
  const byServer = Boolean(a.api);
  const ready =
    (shortlist || remark.trim()) && (!withMail || (mail.subject.trim() && mail.message.trim()));
  const verb = shortlist ? "CV screening" : "Reject candidate";

  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    const draft = withMail ? toMailLink(via, a.email, mail) : "";
    const link = byServer ? "" : draft;
    // Opened during the click: after saving, the browser would block it as a pop-up.
    const tab = link && via === "gmail" ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;
    const openMail = () =>
      via === "gmail" ? window.open(draft, "_blank", "noopener") : window.location.assign(draft);
    setBusy(true);
    let sent = null; // the e-mail the backend was asked to send
    try {
      if (a.api) {
        const asked = withMail ? { ...mail, via } : null;
        const result = shortlist
          ? await shortlistCandidate(a.id, me.name, asked)
          : await rejectCandidate(a.id, me.name, remark.trim(), asked);
        if (asked) sent = result;
      } else {
        // Added by HR in this browser: the backend does not have this candidate.
        const r = shortlist
          ? shortlistManually(a.id, me)
          : rejectApplicant(a.id, me, remark.trim());
        if (!r.ok) throw new Error(r.message);
      }
    } catch (err) {
      tab?.close();
      toast.error(err.message);
      setBusy(false);
      return;
    }
    const done = `${a.name} ${shortlist ? "moved to Screening" : "rejected"}`;
    if (sent?.queued)
      toast.success(done, { description: `The e-mail to ${sent.to || a.email} is being sent.` });
    else if (sent)
      toast.warning(done, {
        description: "But the server could not send the e-mail.",
        action: { label: "Write it myself", onClick: openMail },
        duration: 15000,
      });
    else if (!link) toast.success(done);
    else {
      if (tab) tab.location.href = link;
      else if (via === "app") openMail();
      toast.success(done, {
        description: `The e-mail is not sent yet: press Send in ${via === "gmail" ? "Gmail" : "your mail app"}.`,
        action: { label: "Open e-mail", onClick: openMail },
        duration: 15000,
      });
    }
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <form className="space-y-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {shortlist ? (
                <UserCheck className="text-primary h-5 w-5 shrink-0" />
              ) : (
                <XCircle className="text-destructive h-5 w-5 shrink-0" />
              )}
              {shortlist ? "CV screening" : "Reject candidate"}
            </DialogTitle>
            <DialogDescription>
              {[a.name, a.code, a.jobTitle].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>
          {!shortlist && (
            <div className="space-y-1.5">
              <Label htmlFor="decision-remark">
                Remark <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="decision-remark"
                rows={3}
                autoFocus
                maxLength={500}
                value={remark}
                placeholder="Why is this candidate rejected?"
                onChange={(e) => setRemark(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                For HR only: it is not put in the e-mail.
              </p>
            </div>
          )}
          <div className="border-border space-y-3 rounded-lg border p-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary mt-0.5 h-4 w-4 shrink-0"
                checked={withMail}
                disabled={!a.email}
                onChange={(e) => setSendMail(e.target.checked)}
              />
              <span className="min-w-0 break-words">
                E-mail the candidate
                <span className="text-muted-foreground block text-xs">
                  {a.email || "No e-mail address"}
                </span>
              </span>
            </label>
            {withMail && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="mail-subject">Subject</Label>
                  <Input
                    id="mail-subject"
                    maxLength={150}
                    value={mail.subject}
                    onChange={(e) => setMail({ ...mail, subject: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mail-message">Message</Label>
                  <Textarea
                    id="mail-message"
                    rows={8}
                    maxLength={1200}
                    value={mail.message}
                    onChange={(e) => setMail({ ...mail, message: e.target.value })}
                  />
                </div>
                <p className="text-muted-foreground text-xs">
                  {byServer
                    ? "Sent with Gmail when you confirm."
                    : "The e-mail opens ready to send. It goes only when you press Send there."}
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={shortlist ? "default" : "destructive"}
              className={shortlist ? "bg-gradient-emerald text-white" : ""}
              disabled={!ready || busy}
            >
              {busy
                ? "Saving…"
                : withMail
                  ? `${verb} & ${byServer ? "send" : "open"} e-mail`
                  : verb}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ a, onClose }) {
  const me = useCurrentUser();
  const [f, setF] = useState(a);
  if (a && (!f || f.id !== a.id)) setF(a);
  // Drop the draft on close so cancelled edits do not resurface the next time the same candidate is opened.
  const close = () => {
    setF(null);
    onClose();
  };
  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-xl">
        {f && (
          <>
            <DialogHeader>
              <DialogTitle>Edit candidate</DialogTitle>
              <DialogDescription>
                {f.id} · {f.jobTitle}
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                ["name", "Name"],
                ["email", "E-mail"],
                ["phone", "Phone"],
                ["currentCompany", "Current company"],
                ["education", "Education"],
                ["location", "Location"],
              ].map(([k, l]) => (
                <div key={k} className="space-y-1">
                  <Label className="text-xs">{l}</Label>
                  <Input
                    value={String(f[k] ?? "")}
                    onChange={(e) => setF({ ...f, [k]: e.target.value })}
                  />
                </div>
              ))}
              {[
                ["experienceYears", "Experience (yrs)"],
                ["currentCtc", "Current CTC"],
                ["expectedCtc", "Expected CTC"],
                ["noticeDays", "Notice (days)"],
              ].map(([k, l]) => (
                <div key={k} className="space-y-1">
                  <Label className="text-xs">{l}</Label>
                  <Input
                    type="number"
                    value={Number(f[k] ?? 0)}
                    onChange={(e) => setF({ ...f, [k]: +e.target.value })}
                  />
                </div>
              ))}
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Skills (comma separated)</Label>
                <Input
                  value={f.skills.join(", ")}
                  onChange={(e) =>
                    setF({
                      ...f,
                      skills: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Replace CV</Label>
                <Input
                  type="file"
                  className="text-xs"
                  onChange={(e) => {
                    captureFiles(e.target.files);
                    setF({ ...f, cvFile: e.target.files?.[0]?.name ?? f.cvFile });
                  }}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button
                className="bg-gradient-emerald text-white"
                disabled={!f.name.trim() || !/^\S+@\S+\.\S+$/.test(f.email)}
                onClick={() => {
                  // Patch only the profile fields: saving the whole snapshot overwrote stage / interviews / offer changes made while the dialog was open.
                  const {
                    name,
                    email,
                    phone,
                    currentCompany,
                    education,
                    location,
                    experienceYears,
                    currentCtc,
                    expectedCtc,
                    noticeDays,
                    skills,
                    cvFile,
                  } = f;
                  if ([experienceYears, currentCtc, expectedCtc, noticeDays].some((n) => n < 0)) {
                    toast.error("Experience, CTC and notice cannot be negative.");
                    return;
                  }
                  updateApplicant(
                    f.id,
                    {
                      name: name.trim(),
                      email: email.trim(),
                      phone,
                      currentCompany,
                      education,
                      location,
                      experienceYears,
                      currentCtc,
                      expectedCtc,
                      noticeDays,
                      skills,
                      cvFile,
                    },
                    me.name,
                  );
                  toast.success("Candidate updated");
                  close();
                }}
              >
                Save
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddApplicantDialog({ open, onClose, lockedJobId }) {
  const sourceNames = useMasterNames("CS", "Candidate Sources", SOURCE_MASTER_SEED);
  const me = useCurrentUser();
  // Only open posts of the entity in view accept new applicants.
  const jobs = useScopedJobPosts().filter((j) => (j.status ?? "Open") === "Open");
  const blank = () => ({
    jobId: lockedJobId ?? jobs[0]?.id ?? "",
    name: "",
    email: "",
    phone: "",
    source: "Career Portal",
    currentCompany: "",
    experienceYears: 3,
    currentCtc: 800000,
    expectedCtc: 1100000,
    skills: "",
    education: "",
    noticeDays: 30,
    location: "",
    cvFile: "",
    coverNote: "",
  });
  const [f, setF] = useState(blank);
  const set = (k, v) => setF({ ...f, [k]: v });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add applicant</DialogTitle>
          <DialogDescription>
            Walk-in, agency or e-mail applications that did not come through the careers portal.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Job post</Label>
            <Select
              value={f.jobId}
              onValueChange={(v) => set("jobId", v)}
              disabled={Boolean(lockedJobId)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {jobs.map((j) => (
                  <SelectItem key={j.id} value={j.id}>
                    {j.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Name *</Label>
            <Input value={f.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">E-mail *</Label>
            <Input value={f.email} onChange={(e) => set("email", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Phone *</Label>
            <Input
              value={f.phone}
              onChange={(e) => set("phone", e.target.value)}
              placeholder="+91 98XXXXXXXX"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Source</Label>
            <Select value={f.source} onValueChange={(v) => set("source", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sourceNames.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Current company</Label>
            <Input
              value={f.currentCompany}
              onChange={(e) => set("currentCompany", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Education</Label>
            <Input value={f.education} onChange={(e) => set("education", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Experience (yrs)</Label>
            <Input
              type="number"
              value={f.experienceYears}
              onChange={(e) => set("experienceYears", +e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Notice (days)</Label>
            <Input
              type="number"
              value={f.noticeDays}
              onChange={(e) => set("noticeDays", +e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Current CTC</Label>
            <Input
              inputMode="numeric"
              value={f.currentCtc ? groupDigits(f.currentCtc) : ""}
              onChange={(e) => set("currentCtc", +e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Expected CTC</Label>
            <Input
              inputMode="numeric"
              value={f.expectedCtc ? groupDigits(f.expectedCtc) : ""}
              onChange={(e) => set("expectedCtc", +e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Skills (comma separated) *</Label>
            <Input value={f.skills} onChange={(e) => set("skills", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">CV *</Label>
            <Input
              type="file"
              className="text-xs"
              onChange={(e) => {
                captureFiles(e.target.files);
                set("cvFile", e.target.files?.[0]?.name ?? "");
              }}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Location</Label>
            <Input value={f.location} onChange={(e) => set("location", e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Cover note</Label>
            <Textarea
              rows={2}
              value={f.coverNote}
              onChange={(e) => set("coverNote", e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            disabled={!f.name.trim() || !/^\S+@\S+\.\S+$/.test(f.email) || !f.jobId}
            onClick={() => {
              const job = jobs.find((j) => j.id === f.jobId);
              if (!job) {
                toast.error("Pick a job post");
                return;
              }
              if (!PHONE.test(f.phone.trim())) {
                toast.error("Enter a valid phone number (10 digits, +91 optional).");
                return;
              }
              if (!f.skills.split(",").some((x) => x.trim())) {
                toast.error("List at least one skill.");
                return;
              }
              if (!f.cvFile) {
                toast.error("Attach the candidate's CV.");
                return;
              }
              if (
                [f.experienceYears, f.currentCtc, f.expectedCtc, f.noticeDays].some((n) => n < 0)
              ) {
                toast.error("Experience, CTC and notice cannot be negative.");
                return;
              }
              const dup = findDuplicateApplicant(f.email, f.jobId);
              if (dup) {
                toast.error(`${dup.name} already applied for this post (${dup.id}).`);
                return;
              }
              addApplicant(
                {
                  ...f,
                  jobTitle: job.title,
                  skills: f.skills
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                },
                me.name,
              );
              toast.success("Applicant added");
              setF(blank());
              onClose();
            }}
          >
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
