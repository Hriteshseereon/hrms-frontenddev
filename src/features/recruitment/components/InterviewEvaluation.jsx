// Step 3 · Evaluating an interview of a candidate who applied online: scores per assessment parameter of the round,
// feedback, and Pass (optionally scheduling the next round) / Hold / Reject. Also the date, place and interviewer fields
// shared with the schedule dialog.
import { useEffect, useState } from "react";
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Download,
  MapPin,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { exportReportPdf } from "@/lib/export-utils";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import { useScopedJobPosts } from "@/features/recruitment/data/recruitment-engine";
import {
  apiErrorText,
  nextRoundOf,
  roundsReport,
  scorePercent,
  splitEmails,
  toDecisionMail,
} from "@/features/recruitment/data/job_posting_adapter";
import {
  fetchJob,
  fetchRoundParameters,
  recordInterviewResult,
} from "@/features/recruitment/integration/useJobPostings";

/** Today in IST: interviews are scheduled on Indian working days. */
const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const istStart = (date, time) => new Date(`${date}T${time}:00+05:30`);
const isEmail = (v) => /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+$/.test(v);

/** { problem, ready } of the schedule fields. The server checks the same again. */
export function checkSlot(f, candidateEmail) {
  const emails = splitEmails(f.interviewers);
  const wrong = emails.find((e) => !isEmail(e));
  const past = f.date && f.time && istStart(f.date, f.time) <= new Date();
  const problem =
    (past && "The interview must be in the future.") ||
    (wrong && `"${wrong}" is not a valid e-mail address.`) ||
    (emails.length > 5 && "At most 5 interviewers can be added.") ||
    (emails.includes(candidateEmail.toLowerCase()) &&
      "The candidate cannot be their own interviewer.") ||
    "";
  const filled = f.date && f.time && f.place.trim().length >= 3 && emails.length > 0;
  return { problem, ready: Boolean(filled) && !problem };
}

function Field({ id, label, required, full, children }) {
  return (
    <div className={cn("space-y-1.5", full && "sm:col-span-2")}>
      <Label htmlFor={id} className="text-xs">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
    </div>
  );
}

/** Mode, date, time, place, interviewers and instructions of a face-to-face interview. */
export function ScheduleFields({ value: f, onChange }) {
  const set = (k) => (e) => onChange({ ...f, [k]: e.target.value });
  return (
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
      <Field id="iv-date" label="Date" required>
        <Input id="iv-date" type="date" min={istToday()} value={f.date} onChange={set("date")} />
      </Field>
      <Field id="iv-time" label="Time (IST)" required>
        <Input id="iv-time" type="time" value={f.time} onChange={set("time")} />
      </Field>
      <Field id="iv-place" label="Place" required full>
        <Input
          id="iv-place"
          maxLength={300}
          value={f.place}
          placeholder="Office address, floor and room"
          onChange={set("place")}
        />
      </Field>
      <Field id="iv-people" label="Interviewer e-mails" required full>
        <Input
          id="iv-people"
          value={f.interviewers}
          placeholder="name@company.com, another@company.com"
          onChange={set("interviewers")}
        />
        <p className="text-muted-foreground text-xs">Up to 5, separated by commas.</p>
      </Field>
      <Field id="iv-note" label="Instructions for the candidate (optional)" full>
        <Textarea
          id="iv-note"
          rows={2}
          maxLength={500}
          value={f.instructions}
          placeholder="e.g. Please bring a photo ID."
          onChange={set("instructions")}
        />
      </Field>
    </div>
  );
}

const OUTCOMES = [
  ["pass", "Pass", "border-primary bg-primary/10 text-primary"],
  ["hold", "Hold", "border-amber-500 bg-amber-500/10 text-amber-700"],
  ["reject", "Reject", "border-destructive bg-destructive/10 text-destructive"],
];

export function InterviewEvaluationDialog({ applicant, interview, onClose }) {
  const me = useCurrentUser();
  const job = useScopedJobPosts().find((j) => j.id === applicant.jobId);
  const [loaded, setLoaded] = useState({ status: "loading", parameters: [], error: "" });
  useEffect(() => {
    let live = true;
    Promise.all([
      fetchRoundParameters(applicant.id, interview.id),
      // The job is read again: its rounds may have been changed.
      fetchJob(applicant.jobId).catch((err) => {
        throw new Error(apiErrorText(err, "Could not load the job."));
      }),
    ]).then(
      ([parameters]) => live && setLoaded({ status: "ready", parameters, error: "" }),
      (err) => live && setLoaded({ status: "error", parameters: [], error: err.message }),
    );
    return () => {
      live = false;
    };
  }, [applicant.id, applicant.jobId, interview.id]);

  const [scores, setScores] = useState({});
  const [feedback, setFeedback] = useState("");
  const [outcome, setOutcome] = useState("");
  const [scheduleNext, setScheduleNext] = useState(true);
  const [slot, setSlot] = useState(() => ({
    date: "",
    time: "",
    place: interview.venue,
    interviewers: interview.panel,
    instructions: "",
  }));
  const [sendMail, setSendMail] = useState(false);
  const [mail, setMail] = useState(() =>
    toDecisionMail(applicant, { company: job?.companyName, sender: me.name }, false),
  );
  const [via, setVia] = useState("app");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const { parameters } = loaded;
  const next = nextRoundOf(job?.rounds ?? [], applicant.interviews, interview.roundId);
  const withNext = outcome === "pass" && Boolean(next) && scheduleNext;
  const withMail = outcome === "reject" && sendMail;
  const missing = outcome === "hold" ? [] : parameters.filter((p) => p.mandatory && !scores[p.id]);
  const slotCheck = checkSlot(slot, applicant.email);
  const percent = scorePercent(parameters, scores);
  const later = istStart(interview.date, interview.time) > new Date();
  const ready =
    loaded.status === "ready" &&
    outcome &&
    feedback.trim() &&
    missing.length === 0 &&
    (!withNext || slotCheck.ready) &&
    (!withMail || (mail.subject.trim() && mail.message.trim()));
  const action =
    outcome === "pass"
      ? !next
        ? "Pass final round"
        : withNext
          ? "Pass & schedule next round"
          : "Pass round"
      : outcome === "hold"
        ? "Put on hold"
        : outcome === "reject"
          ? withMail
            ? "Reject & send e-mail"
            : "Reject candidate"
          : "Save result";

  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      const done = await recordInterviewResult(
        applicant.id,
        interview,
        {
          outcome,
          feedback,
          scores,
          next: withNext ? slot : null,
          mail: withMail ? { ...mail, via } : null,
        },
        me.name,
      );
      const title =
        outcome === "hold"
          ? `${applicant.name} is on hold for ${interview.round}`
          : outcome === "reject"
            ? `${applicant.name} rejected`
            : done.stage === "Finalised"
              ? `${applicant.name} cleared every round and is shortlisted`
              : `${applicant.name} passed ${interview.round}`;
      toast.success(title, {
        description: done.queued
          ? withNext
            ? `E-mails about ${next.name} are being sent to the candidate and ${done.interviewers.length} interviewer(s).`
            : "The e-mail to the candidate is being sent."
          : outcome === "pass" && next
            ? `Schedule ${next.name} when you are ready.`
            : undefined,
      });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <form className="space-y-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="text-primary h-5 w-5 shrink-0" /> Evaluate{" "}
              {interview.round}
            </DialogTitle>
            <DialogDescription>
              {[applicant.name, applicant.code, applicant.jobTitle, interview.type]
                .filter(Boolean)
                .join(" · ")}{" "}
              · {interview.date} {interview.time} · {interview.venue}
            </DialogDescription>
          </DialogHeader>
          {later && (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
              This interview is scheduled for {interview.date} {interview.time}. Evaluate it after
              it has happened.
            </p>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">Assessment</div>
              {percent !== null && (
                <div className="text-primary text-sm font-bold">Weighted score {percent}%</div>
              )}
            </div>
            {loaded.status === "loading" && (
              <p className="text-muted-foreground text-sm">Loading the parameters…</p>
            )}
            {loaded.status === "error" && (
              <p role="alert" className="text-destructive text-sm">
                {loaded.error}
              </p>
            )}
            {loaded.status === "ready" && parameters.length === 0 && (
              <p className="text-muted-foreground text-sm">
                No assessment parameter applies to this round. Set “Applies to” in Master Data ›
                Assessment parameters.
              </p>
            )}
            {parameters.map((p) => (
              <fieldset key={p.id} className="border-border rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">
                  {p.name} {p.mandatory && <span className="text-destructive">*</span>}
                  <span className="text-muted-foreground text-xs font-normal">
                    {" "}
                    · weight {p.weight}
                  </span>
                </legend>
                {p.description && (
                  <p className="text-muted-foreground mb-2 text-xs">{p.description}</p>
                )}
                <div className="flex flex-wrap gap-1">
                  {Array.from({ length: p.max }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-label={`${p.name}: ${n} of ${p.max}`}
                      aria-pressed={scores[p.id] === n}
                      className={cn(
                        "border-border h-8 w-8 rounded-md border text-xs font-semibold",
                        scores[p.id] === n
                          ? "bg-primary text-primary-foreground border-primary"
                          : "hover:bg-muted",
                      )}
                      onClick={() =>
                        setScores(({ [p.id]: current, ...rest }) =>
                          current === n ? rest : { ...rest, [p.id]: n },
                        )
                      }
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-feedback" className="text-xs">
              Feedback from the interviewers <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="ev-feedback"
              rows={3}
              maxLength={1000}
              value={feedback}
              placeholder="Strengths, gaps, concerns…"
              onChange={(e) => setFeedback(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">For HR only: never e-mailed.</p>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">
              Decision <span className="text-destructive">*</span>
            </Label>
            <div className="flex flex-wrap gap-2">
              {OUTCOMES.map(([value, text, on]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={outcome === value}
                  className={cn(
                    "border-border rounded-lg border px-4 py-2 text-sm font-medium",
                    outcome === value ? on : "hover:bg-muted",
                  )}
                  onClick={() => setOutcome(value)}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          {outcome === "pass" && !next && loaded.status === "ready" && (
            <p className="border-primary/30 bg-primary/5 rounded-lg border p-3 text-sm">
              This is the final round: the candidate becomes <b>Shortlisted</b> and gets an e-mail
              that they qualified this round and the team will get back to them soon.
            </p>
          )}
          {outcome === "pass" && next && (
            <div className="border-border space-y-3 rounded-lg border p-3">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary mt-0.5 h-4 w-4 shrink-0"
                  checked={scheduleNext}
                  onChange={(e) => setScheduleNext(e.target.checked)}
                />
                <span>
                  Schedule <b>{next.name}</b> now
                  <span className="text-muted-foreground block text-xs">
                    One e-mail tells {applicant.email} they cleared {interview.round} and when the
                    next interview is. The interviewers are e-mailed too.
                  </span>
                </span>
              </label>
              {scheduleNext && <ScheduleFields value={slot} onChange={setSlot} />}
            </div>
          )}
          {outcome === "reject" && (
            <div className="border-border space-y-3 rounded-lg border p-3">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary mt-0.5 h-4 w-4 shrink-0"
                  checked={sendMail}
                  onChange={(e) => setSendMail(e.target.checked)}
                />
                <span>
                  E-mail the candidate
                  <span className="text-muted-foreground block text-xs">{applicant.email}</span>
                </span>
              </label>
              {sendMail && (
                <>
                  <Field id="ev-subject" label="Subject">
                    <Input
                      id="ev-subject"
                      maxLength={150}
                      value={mail.subject}
                      onChange={(e) => setMail({ ...mail, subject: e.target.value })}
                    />
                  </Field>
                  <Field id="ev-message" label="Message">
                    <Textarea
                      id="ev-message"
                      rows={7}
                      maxLength={1200}
                      value={mail.message}
                      onChange={(e) => setMail({ ...mail, message: e.target.value })}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <span className="text-muted-foreground">Send with</span>
                    {[
                      ["gmail", "Gmail"],
                      ["app", "Mail app (Outlook)"],
                    ].map(([value, text]) => (
                      <label key={value} className="flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="ev-via"
                          className="accent-primary"
                          checked={via === value}
                          onChange={() => setVia(value)}
                        />
                        {text}
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {(error || (withNext && slotCheck.problem)) && (
            <div role="alert" className="text-destructive text-sm">
              {(withNext && slotCheck.problem) || error}
            </div>
          )}
          {outcome && missing.length > 0 && (
            <p className="text-muted-foreground text-xs">
              Still to score: {missing.map((p) => p.name).join(", ")}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={outcome === "reject" ? "destructive" : "default"}
              className={outcome === "reject" ? "" : "bg-gradient-emerald text-white"}
              disabled={!ready || busy}
            >
              {busy ? "Saving…" : action}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------ All evaluations of a candidate ------------------------------------ */
const percentText = (v) => (v == null ? "—" : `${v}%`);

function downloadReport(a, rows, average) {
  const evaluations = rows.flatMap(({ number, name, i }) =>
    i
      ? [
          ...i.earlier.map((e) => ({ title: `${number}. ${name} (earlier)`, e })),
          { title: `${number}. ${name}`, e: i, status: i.result ?? i.status },
        ]
      : [{ title: `${number}. ${name}`, e: {}, status: "Not scheduled" }],
  );
  exportReportPdf({
    title: `Interview evaluations — ${a.name}`,
    subtitle: [a.code, a.jobTitle].filter(Boolean).join(" · "),
    summary: [{ label: "Overall average", value: percentText(average) }],
    columns: ["Round", "Result", "Weighted score", "Evaluated by", "Date", "Feedback"],
    rows: evaluations.map(({ title, e, status }) => [
      title,
      status ?? e.result,
      percentText(e.percent),
      e.completedBy || "—",
      e.completedOn || "—",
      e.feedback || "—",
    ]),
    sections: evaluations
      .filter(({ e }) => e.marks?.length)
      .map(({ title, e }) => ({
        title,
        columns: ["Parameter", "Score", "Weight"],
        rows: e.marks.map((m) => [m.name, `${m.score} / ${m.max}`, String(m.weight)]),
      })),
  });
}

function Evaluation({ e }) {
  return (
    <div className="space-y-2">
      {e.marks?.length > 0 ? (
        <table className="w-full text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 text-left font-medium">Parameter</th>
              <th className="py-1 text-right font-medium">Score</th>
              <th className="py-1 text-right font-medium">Weight</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {e.marks.map((m) => (
              <tr key={m.name}>
                <td className="py-1 break-words">{m.name}</td>
                <td className="py-1 text-right font-semibold whitespace-nowrap">
                  {m.score} / {m.max}
                </td>
                <td className="text-muted-foreground py-1 text-right">{m.weight}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-muted-foreground text-xs">No parameters were scored.</p>
      )}
      <div className="text-xs">
        <span className="text-muted-foreground">Feedback: </span>
        <span className="break-words whitespace-pre-line">{e.feedback}</span>
      </div>
      <div className="text-muted-foreground text-xs">
        Evaluated by {e.completedBy || "—"} on {e.completedOn}
      </div>
    </div>
  );
}

function EvaluationsDialog({ applicant, onClose }) {
  const job = useScopedJobPosts().find((j) => j.id === applicant.jobId);
  const { rows, average } = roundsReport(applicant, job?.rounds);
  const evaluated = rows.filter((r) => r.i && (r.i.result || r.i.earlier.length));
  // The latest evaluation is open to start with.
  const [open, setOpen] = useState(() => new Set(evaluated.slice(-1).map((r) => r.key)));
  const allOpen = evaluated.length > 0 && evaluated.every((r) => open.has(r.key));
  const toggle = (key) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="text-primary h-5 w-5 shrink-0" /> Evaluations — {applicant.name}
          </DialogTitle>
          <DialogDescription>
            {[applicant.code, applicant.jobTitle].filter(Boolean).join(" · ")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">Overall average: {percentText(average)}</div>
          {evaluated.length > 1 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOpen(new Set(allOpen ? [] : evaluated.map((r) => r.key)))}
            >
              {allOpen ? "Collapse all" : "Expand all"}
            </Button>
          )}
        </div>
        <ol className="space-y-2">
          {rows.map(({ key, number, name, i }) => {
            const canOpen = evaluated.some((r) => r.key === key);
            const shown = open.has(key);
            const Chevron = shown ? ChevronDown : ChevronRight;
            return (
              <li key={key} className="border-border rounded-lg border">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 p-3 text-left text-sm disabled:cursor-default"
                  disabled={!canOpen}
                  aria-expanded={canOpen ? shown : undefined}
                  onClick={() => toggle(key)}
                >
                  <Chevron className={cn("h-4 w-4 shrink-0", !canOpen && "opacity-0")} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      Round {number} · {name}
                    </span>
                    <span className="text-muted-foreground block text-xs">
                      {i ? `${i.date} ${i.time} · ${i.venue}` : "Not scheduled yet"}
                    </span>
                  </span>
                  <span className="text-xs font-semibold">{i ? (i.result ?? i.status) : "—"}</span>
                  <span className="text-primary w-12 text-right font-bold">
                    {percentText(i?.percent)}
                  </span>
                </button>
                {shown && i && (
                  <div className="border-border space-y-3 border-t p-3">
                    {i.result && <Evaluation e={i} />}
                    {i.earlier.map((e, n) => (
                      <div key={n} className="bg-muted/30 space-y-2 rounded-lg p-3">
                        <div className="text-xs font-semibold">
                          Earlier evaluation: {e.result} · {percentText(e.percent)}
                        </div>
                        <Evaluation e={e} />
                      </div>
                    ))}
                    <div className="text-muted-foreground text-xs break-words">
                      Interviewers: {i.panel}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            onClick={() => downloadReport(applicant, rows, average)}
          >
            <Download className="h-4 w-4" /> Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Evaluations" button of a candidate who has had interviews, with the window it opens. */
export function EvaluationsButton({ applicant, className }) {
  const [open, setOpen] = useState(false);
  if (!applicant.api || !applicant.interviews.length) return null;
  return (
    // The window's clicks must not reach a clickable table row behind it.
    <span onClick={(e) => e.stopPropagation()}>
      <Button size="sm" variant="outline" className={className} onClick={() => setOpen(true)}>
        <BarChart3 className="h-3.5 w-3.5" /> Evaluations
      </Button>
      {open && <EvaluationsDialog applicant={applicant} onClose={() => setOpen(false)} />}
    </span>
  );
}
