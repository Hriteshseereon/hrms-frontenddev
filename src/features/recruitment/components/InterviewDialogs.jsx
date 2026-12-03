// Schedule-interview and Feedback + Assessment dialogs shared by Step 2 (Candidates) and Step 3 (Interview stages).
import { useEffect, useState } from "react";
import { CalendarClock, ClipboardCheck, Video, MapPin } from "lucide-react";
import { toast } from "sonner";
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
import { useCurrentUser } from "@/features/auth/data/auth-session";
import {
  INTERVIEW_TYPES,
  INTERVIEW_TYPE_MASTER_SEED,
} from "@/features/recruitment/data/recruitment-data";
import { useMasterNames } from "@/components/common/CrudSection";
import {
  ROUNDS,
  scheduleInterview,
  submitInterviewFeedback,
} from "@/features/recruitment/data/recruitment-engine";
import { useAssessmentParams } from "@/features/recruitment/data/onboarding-data";
import { useScopedJobPosts } from "@/features/recruitment/data/recruitment-engine";
import { apiErrorText, splitEmails } from "@/features/recruitment/data/job_posting_adapter";
import {
  fetchJob,
  scheduleCandidateInterview,
} from "@/features/recruitment/integration/useJobPostings";
import { weightedScore } from "@/features/recruitment/data/onboarding-data";
import { useScopedEmployees } from "@/features/employees/components/CasePieces";

const act = (r) => toast[r.ok ? "success" : "error"](r.message);
/** Today in IST — interviews are scheduled on Indian working days; evaluated in the click handler only. */
const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export function ScheduleInterviewDialog(props) {
  // A candidate who applied online is scheduled on the server; one added by HR stays in this browser.
  return props.applicant.api ? (
    <RoundScheduleDialog {...props} />
  ) : (
    <LocalScheduleDialog {...props} />
  );
}

const isEmail = (v) => /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+$/.test(v);

/** Schedules the job's next face-to-face round. */
function RoundScheduleDialog({ applicant, onClose }) {
  const me = useCurrentUser();
  const job = useScopedJobPosts().find((j) => j.id === applicant.jobId);
  const [loaded, setLoaded] = useState({ status: "loading", error: "" });
  useEffect(() => {
    let live = true;
    // The job is read again: its rounds may have been changed.
    fetchJob(applicant.jobId).then(
      () => live && setLoaded({ status: "ready", error: "" }),
      (err) =>
        live && setLoaded({ status: "error", error: apiErrorText(err, "Could not load the job.") }),
    );
    return () => {
      live = false;
    };
  }, [applicant.jobId]);

  const rounds = job?.rounds ?? [];
  // Results are not recorded yet, so the next round is the one scheduled, or else round 1.
  const scheduled = applicant.interviews.find((i) => i.roundId && i.status === "Scheduled");
  const round = scheduled ? rounds.find((r) => r.id === scheduled.roundId) : rounds[0];
  const number = round ? rounds.indexOf(round) + 1 : 0;
  const [f, setF] = useState(() => ({
    date: scheduled?.date ?? "",
    time: scheduled?.time ?? "",
    place: scheduled?.venue ?? job?.location ?? "",
    interviewers: scheduled?.panel ?? "",
    instructions: scheduled?.instructions ?? "",
  }));
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const emails = splitEmails(f.interviewers);
  const wrong = emails.find((e) => !isEmail(e));
  const starts = f.date && f.time ? new Date(`${f.date}T${f.time}:00+05:30`) : null;
  const problem =
    (starts && starts <= new Date() && "The interview must be in the future.") ||
    (wrong && `"${wrong}" is not a valid e-mail address.`) ||
    (emails.length > 5 && "At most 5 interviewers can be added.") ||
    (emails.includes(applicant.email.toLowerCase()) &&
      "The candidate cannot be their own interviewer.") ||
    "";
  const ready = round && starts && f.place.trim().length >= 3 && emails.length > 0 && !problem;

  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      const sent = await scheduleCandidateInterview(
        applicant.id,
        { ...f, roundId: round.id, reschedule: Boolean(scheduled) },
        me.name,
      );
      toast.success(`${round.name} ${scheduled ? "rescheduled" : "scheduled"}`, {
        description: `E-mails are being sent to ${sent.candidate} and ${sent.interviewers.length} interviewer(s).`,
      });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <form className="space-y-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="text-primary h-5 w-5 shrink-0" />
              {scheduled ? "Reschedule interview" : "Schedule interview"}
            </DialogTitle>
            <DialogDescription>
              {[applicant.name, applicant.code, applicant.jobTitle].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>

          <div className="border-border bg-muted/30 rounded-lg border p-3 text-sm">
            {loaded.status === "loading" ? (
              "Loading the job's rounds…"
            ) : loaded.status === "error" ? (
              <span className="text-destructive">{loaded.error}</span>
            ) : round ? (
              <>
                <div className="font-medium">
                  Round {number} of {rounds.length} · {round.name}
                </div>
                <div className="text-muted-foreground text-xs">
                  {rounds.map((r, i) => `${i + 1}. ${r.name}`).join("  →  ")}
                </div>
              </>
            ) : (
              <span className="text-destructive">
                This job has no interview rounds. Edit the job post and add them first.
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Mode</Label>
              <div className="flex flex-wrap gap-2 text-sm">
                <span className="border-primary bg-primary/5 flex items-center gap-2 rounded-lg border px-3 py-2">
                  <MapPin className="h-4 w-4" /> Face to face
                </span>
                <span className="border-border text-muted-foreground flex items-center gap-2 rounded-lg border px-3 py-2">
                  <Video className="h-4 w-4" /> Virtual (coming later)
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iv-date" className="text-xs">
                Date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="iv-date"
                type="date"
                min={istToday()}
                value={f.date}
                onChange={(e) => set("date", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iv-time" className="text-xs">
                Time (IST) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="iv-time"
                type="time"
                value={f.time}
                onChange={(e) => set("time", e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="iv-place" className="text-xs">
                Place <span className="text-destructive">*</span>
              </Label>
              <Input
                id="iv-place"
                maxLength={300}
                value={f.place}
                placeholder="Office address, floor and room"
                onChange={(e) => set("place", e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="iv-people" className="text-xs">
                Interviewer e-mails <span className="text-destructive">*</span>
              </Label>
              <Input
                id="iv-people"
                value={f.interviewers}
                placeholder="name@company.com, another@company.com"
                onChange={(e) => set("interviewers", e.target.value)}
              />
              <p className="text-muted-foreground text-xs">Up to 5, separated by commas.</p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="iv-note" className="text-xs">
                Instructions for the candidate (optional)
              </Label>
              <Textarea
                id="iv-note"
                rows={2}
                maxLength={500}
                value={f.instructions}
                placeholder="e.g. Please bring a photo ID."
                onChange={(e) => set("instructions", e.target.value)}
              />
            </div>
          </div>

          {(problem || error) && (
            <div role="alert" className="text-destructive text-sm">
              {problem || error}
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            The server e-mails the candidate ({applicant.email}) and every interviewer.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="bg-gradient-emerald text-white"
              disabled={!ready || busy || loaded.status !== "ready"}
            >
              {busy ? "Scheduling…" : `${scheduled ? "Reschedule" : "Schedule"} & send e-mails`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LocalScheduleDialog({ applicant, onClose, defaultRound }) {
  const me = useCurrentUser();
  // Panel members come from the employee directory of the active entity (the old fixed list mislabelled people,
  // e.g. an HR business partner as "COO", and could not be extended).
  const people = useScopedEmployees();
  const PANEL = Array.from(new Set(people.map((e) => `${e.name} (${e.role})`)));
  const defaultPanel = PANEL.find((p) => p.startsWith(`${me.name} (`)) ?? PANEL[0] ?? "";
  const done = applicant.interviews.map((i) => i.round);
  const nextRound = defaultRound || ROUNDS.find((r) => !done.includes(r)) || ROUNDS[0];
  const interviewTypes = useMasterNames("IT", "Interview Types", INTERVIEW_TYPE_MASTER_SEED);
  const [f, setF] = useState({
    round: nextRound,
    type: INTERVIEW_TYPES[1],
    mode: "Online",
    date: "",
    time: "10:30",
    durationMin: 45,
    panel: defaultPanel,
    link: "https://meet.google.com/seereon-" + applicant.id.toLowerCase(),
    venue: "Seereon HQ, Khandagiri — Meeting room 2",
  });
  const set = (k, v) => setF({ ...f, [k]: v });
  const schedule = () => {
    if (f.date && f.date < istToday()) {
      toast.error("Pick today or a future date for the interview.");
      return;
    }
    if (!f.panel) {
      toast.error("Choose the interviewer / panel.");
      return;
    }
    if (!(f.durationMin > 0)) {
      toast.error("Duration must be at least a few minutes.");
      return;
    }
    const r = scheduleInterview(
      applicant.id,
      {
        ...f,
        link: f.mode === "Online" ? f.link : "",
        venue: f.mode === "In-person" ? f.venue : "",
      },
      me,
    );
    act(r);
    if (r.ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="text-primary h-5 w-5" /> Schedule interview — {applicant.name}
          </DialogTitle>
          <DialogDescription>
            {applicant.jobTitle} · {applicant.interviews.length} round(s) so far. Calendar invites
            go to the candidate and the panel.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Round / stage</Label>
            <Select value={f.round} onValueChange={(v) => set("round", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROUNDS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                    {done.includes(r) ? " (done)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Interview type (Master Data)</Label>
            <Select value={f.type} onValueChange={(v) => set("type", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(new Set([...interviewTypes, f.type]))
                  .filter(Boolean)
                  .map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Mode</Label>
            <div className="flex gap-2">
              {["Online", "In-person"].map((m) => (
                <label
                  key={m}
                  className={cn(
                    "flex flex-1 cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm",
                    f.mode === m ? "border-primary bg-primary/5" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="mode"
                    checked={f.mode === m}
                    onChange={() => set("mode", m)}
                  />
                  {m === "Online" ? (
                    <Video className="text-primary h-4 w-4" />
                  ) : (
                    <MapPin className="text-primary h-4 w-4" />
                  )}{" "}
                  {m}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Date *</Label>
            <Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Time *</Label>
            <Input type="time" value={f.time} onChange={(e) => set("time", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Duration (min)</Label>
            <Input
              type="number"
              value={f.durationMin}
              onChange={(e) => set("durationMin", +e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Panel / interviewer</Label>
            <Select value={f.panel} onValueChange={(v) => set("panel", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PANEL.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {f.mode === "Online" ? (
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Meeting link *</Label>
              <Input value={f.link} onChange={(e) => set("link", e.target.value)} />
            </div>
          ) : (
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Venue *</Label>
              <Input value={f.venue} onChange={(e) => set("venue", e.target.value)} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button className="bg-gradient-emerald text-white" onClick={schedule}>
            Schedule &amp; send invites
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FeedbackDialog({ applicant, interview, onClose }) {
  const me = useCurrentUser();
  const params = useAssessmentParams().filter((p) => p.active);
  const [feedback, setFeedback] = useState("");
  const [scores, setScores] = useState({});
  const [rec, setRec] = useState("Proceed");
  const [result, setResult] = useState("Proceed to next round");
  const done = applicant.interviews.map((i) => i.round);
  const [nextRound, setNextRound] = useState(ROUNDS.find((r) => !done.includes(r)) ?? "");
  const live = params
    .map((p) => ({
      paramId: p.id,
      score: scores[p.id]?.score ?? 0,
      note: scores[p.id]?.note ?? "",
    }))
    .filter((s) => s.score > 0);
  const pct = weightedScore(live, params);
  const missing = params.filter((p) => p.mandatory && !(scores[p.id]?.score > 0));
  const submit = (res) => {
    const r = submitInterviewFeedback(
      applicant.id,
      interview.id,
      {
        feedback,
        result: res,
        nextRound: res === "Proceed to next round" ? nextRound : undefined,
        scores: live,
        recommendation:
          res === "Fit for the job"
            ? pct >= 80
              ? "Strong hire"
              : "Proceed"
            : res === "Reject"
              ? "Reject"
              : rec,
        params,
      },
      me,
    );
    act(r);
    if (r.ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="text-primary h-5 w-5" /> Feedback &amp; assessment —{" "}
            {applicant.name}
          </DialogTitle>
          <DialogDescription>
            {interview.round} · {interview.type} · {interview.mode} ·{" "}
            <span className="whitespace-nowrap">{interview.date}</span> {interview.time} · panel{" "}
            {interview.panel}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label className="text-xs">Interview feedback (descriptive) *</Label>
            <Textarea
              rows={5}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Strengths, gaps, how they solved the problems, communication, culture fit, salary discussion, red flags…"
            />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-semibold">
                Assessment scorecard{" "}
                <span className="text-muted-foreground text-xs font-normal">
                  — parameters from Master Data; weighted total live
                </span>
              </div>
              <div className="border-primary/20 bg-primary/5 rounded-lg border px-3 py-1 text-center">
                <div className="text-primary text-lg font-bold">{pct} %</div>
              </div>
            </div>
            <div className="space-y-2">
              {params.map((p) => (
                <div
                  key={p.id}
                  className="border-border grid grid-cols-1 items-center gap-2 rounded-lg border p-2 sm:grid-cols-[1.4fr_auto_1.6fr]"
                >
                  <div>
                    <div className="text-sm font-medium">
                      {p.name}
                      {p.mandatory && <span className="text-destructive"> *</span>}{" "}
                      <span className="text-muted-foreground text-xs">
                        · {p.group} · {p.weight} %
                      </span>
                    </div>
                    <div className="text-muted-foreground text-xs">{p.description}</div>
                  </div>
                  <div className="flex gap-1">
                    {Array.from({ length: p.scale }, (_, i) => i + 1).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          setScores({
                            ...scores,
                            [p.id]: { score: n, note: scores[p.id]?.note ?? "" },
                          })
                        }
                        className={cn(
                          "h-9 w-9 rounded-md border text-xs font-semibold sm:h-7 sm:w-7",
                          (scores[p.id]?.score ?? 0) >= n
                            ? "bg-gradient-emerald border-primary text-white"
                            : "border-border hover:bg-muted",
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <Input
                    className="h-8"
                    placeholder="Evidence / note"
                    value={scores[p.id]?.note ?? ""}
                    onChange={(e) =>
                      setScores({
                        ...scores,
                        [p.id]: { score: scores[p.id]?.score ?? 0, note: e.target.value },
                      })
                    }
                  />
                </div>
              ))}
            </div>
            {missing.length > 0 && (
              <div className="text-destructive mt-1 text-xs">
                Score mandatory parameters: {missing.map((m) => m.name).join(", ")}
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Outcome of this round</Label>
              <Select value={result} onValueChange={(v) => setResult(v)}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["Proceed to next round", "Fit for the job", "Hold", "Reject"].map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {result === "Proceed to next round" && (
              <div className="space-y-1">
                <Label className="text-xs">Next round / stage</Label>
                <Select value={nextRound} onValueChange={setNextRound}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Choose" />
                  </SelectTrigger>
                  <SelectContent>
                    {ROUNDS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                        {done.includes(r) ? " (repeat)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {result !== "Fit for the job" && result !== "Reject" && (
              <div className="space-y-1">
                <Label className="text-xs">Recommendation</Label>
                <Select value={rec} onValueChange={(v) => setRec(v)}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Strong hire", "Proceed", "Hold", "Reject"].map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="text-muted-foreground text-xs">
            Previous rounds:{" "}
            {applicant.interviews
              .filter((i) => i.status === "Completed")
              .map((i) => (
                <Badge key={i.id} variant="outline" className="mr-1">
                  {i.round} · {i.result}
                </Badge>
              ))}
            {applicant.interviews.filter((i) => i.status === "Completed").length === 0 && "none"}
          </div>
        </div>
        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {result === "Fit for the job" ? (
            <Button
              className="bg-gradient-emerald text-white"
              disabled={!feedback.trim() || missing.length > 0}
              onClick={() => submit("Fit for the job")}
            >
              Fit for the job — select for onboarding
            </Button>
          ) : result === "Reject" ? (
            <Button
              variant="outline"
              className="border-destructive/40 text-destructive"
              disabled={!feedback.trim()}
              onClick={() => submit("Reject")}
            >
              Reject candidate
            </Button>
          ) : (
            <Button
              className="bg-gradient-emerald text-white"
              disabled={!feedback.trim() || missing.length > 0}
              onClick={() => submit(result)}
            >
              Save feedback {result === "Proceed to next round" ? "& move to next stage" : ""}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
