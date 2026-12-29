// Application form editor of one job post: its questions, like an online form builder. Applicants are on their own page.
import { useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Circle,
  CirclePlus,
  Copy,
  Eye,
  Link2,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import Link, { useParams } from "@/lib/router";
import { Navigate } from "react-router-dom";
import { useCanScreen } from "@/features/auth/data/module-access";
import { RECRUITMENT_SCREENS } from "@/features/auth/data/rbac";
import { careerLink } from "@/features/recruitment/data/careers_adapter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useScopedJobPosts } from "@/features/recruitment/data/recruitment-engine";
import {
  copyApplyLink,
  useApplicationForm,
  useJobPostings,
} from "@/features/recruitment/integration/useJobPostings";
import {
  copyQuestion,
  FORM_FIELDS,
  formProblem,
  hasOptions,
  newQuestion,
  QUESTION_TYPES,
  SAVED_TYPES,
  scalePoints,
} from "@/features/recruitment/data/application-form";

export default function RecruitmentJobFormView() {
  const { jobId } = useParams();
  const { loading, error } = useJobPostings();
  const job = useScopedJobPosts().find((j) => j.id === jobId);
  const canOn = useCanScreen();
  if (!canOn(RECRUITMENT_SCREENS.postings, "Edit"))
    return <Navigate to="/org/recruitment/postings" replace />;
  if (!job)
    return (
      <Card className="shadow-card">
        <CardContent className="text-muted-foreground space-y-3 p-10 text-center text-sm">
          <div>{loading ? "Loading form…" : error || "This job post was not found."}</div>
          <Button asChild size="sm" variant="outline">
            <Link href="/org/recruitment/postings">
              <ArrowLeft className="h-4 w-4" /> Back to job posts
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  return <JobForm key={job.id} job={job} />;
}

/** Loads the job's form, then opens the editor. Nothing can be edited until it is known whether a form exists. */
function JobForm({ job }) {
  const api = useApplicationForm(job.id);
  if (api.status === "ready") return <FormEditor job={job} api={api} />;
  return (
    <Card className="shadow-card">
      <CardContent className="text-muted-foreground space-y-3 p-10 text-center text-sm">
        {api.status === "loading" ? (
          "Loading form…"
        ) : (
          <>
            <div className="text-destructive">{api.error}</div>
            <Button size="sm" variant="outline" onClick={api.reload}>
              Try again
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

const LINE_INPUT =
  "rounded-none border-0 border-b bg-transparent px-0 shadow-none focus-visible:border-[var(--t)] focus-visible:ring-0";

function FormEditor({ job, api }) {
  const [form, setForm] = useState(api.initial);
  const [dirty, setDirty] = useState(api.draft);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(null); // question waiting for confirmation
  // Result of the last save, shown next to both Save buttons: { ok, text }.
  const [result, setResult] = useState(
    api.draft
      ? { ok: false, text: "This form is only in this browser. Save it to send it to the server." }
      : null,
  );
  const [active, setActive] = useState("title");

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
    setResult(null);
  };
  const setQuestion = (id, patch) =>
    change({ questions: form.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  /** Adds after the selected question, or at the end. */
  const insert = (q) => {
    const at = form.questions.findIndex((x) => x.id === active);
    const list = [...form.questions];
    list.splice(at < 0 ? list.length : at + 1, 0, q);
    change({ questions: list });
    setActive(q.id);
  };
  const move = (i, by) => {
    const list = [...form.questions];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    change({ questions: list });
  };

  async function save() {
    if (busy) return false;
    const problem = formProblem(form);
    if (problem) {
      setActive(problem.id);
      setResult({ ok: false, text: problem.message });
      toast.error(problem.message);
      return false;
    }
    const clean = {
      ...form,
      title: form.title.trim(),
      description: form.description.trim(),
      confirmation: form.confirmation.trim(),
      questions: form.questions.map((q) => ({
        ...q,
        label: q.label.trim(),
        description: (q.description ?? "").trim(),
        options: hasOptions(q.type) ? q.options.map((o) => o.trim()) : [],
      })),
    };
    const at = form.questions.findIndex((q) => q.id === active);
    setBusy(true);
    try {
      const next = await api.save(clean);
      setForm(next);
      // A new question got its server id: keep the same card selected.
      if (at >= 0 && next.questions[at]) setActive(next.questions[at].id);
      setDirty(false);
      const text = `Saved at ${new Date().toLocaleTimeString()}`;
      setResult({ ok: true, text });
      toast.success(`Application form of ${job.code} saved`);
      return true;
    } catch (err) {
      setResult({ ok: false, text: `Not saved. ${err.message}` });
      toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const dropQuestion = (id) => change({ questions: form.questions.filter((x) => x.id !== id) });

  /** A question the server has: deleted there first, then here. Other unsaved changes stay. */
  async function deleteSaved() {
    const q = deleting;
    setDeleting(null);
    setBusy(true);
    try {
      const { archived } = await api.removeQuestion(q.id);
      setForm((f) => ({ ...f, questions: f.questions.filter((x) => x.id !== q.id) }));
      const text = archived ? "Question archived: it already has answers" : "Question deleted";
      setResult(dirty ? null : { ok: true, text });
      toast.success(text);
    } catch (err) {
      setResult({ ok: false, text: err.message });
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  /** The preview shows the saved form, so pending changes are saved first. */
  const preview = async () => {
    if (!dirty) {
      window.open(careerLink(job.id), "_blank", "noopener");
      return;
    }
    // Opened now: after the save has finished the browser would block it as a pop-up.
    const tab = window.open("", "_blank");
    if (await save()) {
      if (tab) {
        tab.opener = null;
        tab.location.href = careerLink(job.id);
      }
    } else tab?.close();
  };
  const copy = () =>
    copyApplyLink(job.id).then(
      () => toast.success("Apply link copied"),
      (e) => toast.error(e.message),
    );

  const card = (id) => ({
    onFocusCapture: () => setActive(id),
    onClick: () => setActive(id),
    className: cn(
      "bg-card relative overflow-hidden rounded-lg border shadow-sm",
      active === id &&
        "before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:bg-[var(--t)]",
    ),
  });

  return (
    <div style={{ "--t": form.theme }} className="overflow-clip rounded-xl border">
      <ConfirmDeleteDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this question?"
        description={`"${deleting?.label ?? ""}" is deleted from the form now. You do not need to save.`}
        onConfirm={deleteSaved}
      />
      <div className="bg-card sticky top-16 z-20 border-b" inert={busy}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <Button asChild size="icon" variant="ghost" aria-label="All job posts">
            <Link href="/org/recruitment/postings">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div className="mr-auto min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{form.title || `Application for ${job.title}`}</span>
              <Badge variant="outline" className="font-mono text-[11px]">
                {job.code}
              </Badge>
            </div>
            <div className="text-muted-foreground text-xs">
              <SaveStatus result={result} dirty={dirty} />
            </div>
          </div>
          <Button
            size="icon"
            variant="ghost"
            title="Preview"
            aria-label="Preview"
            onClick={preview}
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            title="Copy link"
            aria-label="Copy link"
            onClick={copy}
          >
            <Link2 className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            className="bg-[var(--t)] text-white hover:bg-[var(--t)] hover:brightness-110"
            onClick={save}
          >
            {busy ? "Saving…" : "Save form"}
          </Button>
        </div>
      </div>

      <div
        className="px-3 py-4"
        inert={busy}
        aria-busy={busy}
        style={{ background: "color-mix(in srgb, var(--t) 12%, var(--background))" }}
      >
        <div className="mx-auto flex max-w-[770px] items-start gap-3">
          <div className="min-w-0 flex-1 space-y-3">
            <div {...card("title")}>
              <div className="h-2.5 bg-[var(--t)]" />
              <div className="space-y-2 p-6">
                <Input
                  id="form-title"
                  aria-label="Form title"
                  value={form.title}
                  placeholder={`Application for ${job.title}`}
                  className={cn(LINE_INPUT, "h-12 text-2xl md:text-3xl")}
                  onChange={(e) => change({ title: e.target.value })}
                />
                <Textarea
                  id="form-description"
                  aria-label="Form description"
                  rows={1}
                  value={form.description}
                  placeholder="Form description"
                  className={cn(LINE_INPUT, "min-h-9")}
                  onChange={(e) => change({ description: e.target.value })}
                />
              </div>
            </div>

            <div {...card("fields")}>
              <div className="space-y-3 p-6">
                <div>
                  <div className="font-medium">Applicant details</div>
                  <p className="text-muted-foreground text-sm">
                    The first four are asked on every application and cannot be changed. The
                    job&apos;s details are shown at the top of the form.
                  </p>
                </div>
                {/* Always asked (the apply page and the API require them): shown, not editable. */}
                {["Full name", "Email address", "Mobile number", "CV / Resume"].map((label) => (
                  <div key={label} className="flex items-center justify-between gap-3">
                    <span className="text-sm">
                      {label} <span className="text-destructive">*</span>
                    </span>
                    <span
                      className="bg-muted text-muted-foreground flex h-8 w-32 shrink-0 items-center rounded-md border px-3 text-sm"
                      title="Always required"
                    >
                      Required
                    </span>
                  </div>
                ))}
                {FORM_FIELDS.map((f) => (
                  <div key={f.key} className="flex items-center justify-between gap-3">
                    <span className="text-sm">{f.label}</span>
                    <Select
                      value={form.fields[f.key]}
                      onValueChange={(v) => change({ fields: { ...form.fields, [f.key]: v } })}
                    >
                      <SelectTrigger className="h-8 w-32 shrink-0" aria-label={f.label}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="required">Required</SelectItem>
                        <SelectItem value="optional">Optional</SelectItem>
                        <SelectItem value="hidden">Hidden</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>

            {form.questions.map((q, i) => (
              <div key={q.id} {...card(q.id)}>
                <QuestionEditor
                  q={q}
                  n={i + 1}
                  open={active === q.id}
                  onChange={(patch) => setQuestion(q.id, patch)}
                  footer={
                    <>
                      <Tool label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </Tool>
                      <Tool
                        label="Move down"
                        disabled={i === form.questions.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Tool>
                      <Tool label="Duplicate" onClick={() => insert(copyQuestion(q))}>
                        <Copy className="h-4 w-4" />
                      </Tool>
                      <Tool
                        label="Delete question"
                        onClick={() =>
                          api.isSavedQuestion(q.id) ? setDeleting(q) : dropQuestion(q.id)
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Tool>
                    </>
                  }
                />
              </div>
            ))}
            <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 shadow-sm">
              <Button variant="outline" onClick={() => insert(newQuestion())}>
                <CirclePlus className="h-4 w-4" /> Add question
              </Button>
              <div className="flex items-center gap-3 text-xs">
                <SaveStatus result={result} dirty={dirty} />
                <Button
                  className="bg-[var(--t)] text-white hover:bg-[var(--t)] hover:brightness-110"
                  onClick={save}
                >
                  {busy ? "Saving…" : "Save"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SaveStatus({ result, dirty }) {
  if (!result) return <span>{dirty ? "Unsaved changes" : ""}</span>;
  return (
    <span role="status" className={result.ok ? "text-primary" : "text-destructive"}>
      {result.text}
    </span>
  );
}

function Tool({ label, ...props }) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-9 w-9"
      title={label}
      aria-label={label}
      {...props}
    />
  );
}

function QuestionEditor({ q, n, open, onChange, footer }) {
  if (!open)
    return (
      <button type="button" className="block w-full space-y-3 p-6 text-left">
        <span className="block">
          {q.label || `Question ${n}`} {q.required && <span className="text-destructive">*</span>}
        </span>
        <AnswerPreview q={q} />
      </button>
    );
  return (
    <div className="space-y-4 p-6 pb-2">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
        <Input
          autoFocus
          value={q.label}
          placeholder="Question"
          aria-label={`Question ${n}`}
          className={cn(LINE_INPUT, "bg-muted/50 h-12 px-3 text-base")}
          onChange={(e) => onChange({ label: e.target.value })}
        />
        <Select
          value={q.type}
          onValueChange={(type) =>
            onChange({
              type,
              options: hasOptions(type) && !q.options.length ? ["", ""] : q.options,
            })
          }
        >
          <SelectTrigger className="h-12" aria-label={`Type of question ${n}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {QUESTION_TYPES.filter((t) => SAVED_TYPES.includes(t.value) || t.value === q.type).map(
              (t) => (
                <SelectItem key={t.value} value={t.value} disabled={!SAVED_TYPES.includes(t.value)}>
                  {t.label}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>
      </div>
      <Input
        value={q.description ?? ""}
        placeholder="Description (optional)"
        aria-label={`Description of question ${n}`}
        className={LINE_INPUT}
        onChange={(e) => onChange({ description: e.target.value })}
      />
      {hasOptions(q.type) ? (
        <div className="space-y-1">
          {q.options.map((o, k) => (
            <div key={k} className="flex items-center gap-3">
              <Mark type={q.type} n={k + 1} />
              <Input
                value={o}
                placeholder={`Option ${k + 1}`}
                aria-label={`Question ${n} option ${k + 1}`}
                className={LINE_INPUT}
                onChange={(e) =>
                  onChange({ options: q.options.map((x, i) => (i === k ? e.target.value : x)) })
                }
              />
              <Tool
                label={`Remove option ${k + 1}`}
                onClick={() =>
                  onChange({
                    options: q.options.filter((_, i) => i !== k),
                    optionIds: (q.optionIds ?? []).filter((_, i) => i !== k),
                  })
                }
              >
                <X className="h-4 w-4" />
              </Tool>
            </div>
          ))}
          <button
            type="button"
            className="text-muted-foreground flex items-center gap-3 py-2 text-sm hover:underline"
            onClick={() => onChange({ options: [...q.options, ""] })}
          >
            <Mark type={q.type} n={q.options.length + 1} /> Add option
          </button>
        </div>
      ) : q.type === "scale" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select value={String(q.max ?? 5)} onValueChange={(v) => onChange({ max: Number(v) })}>
            <SelectTrigger aria-label={`Scale of question ${n}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((m) => (
                <SelectItem key={m} value={String(m)}>
                  1 to {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={q.minLabel ?? ""}
            placeholder="Label for 1 (optional)"
            onChange={(e) => onChange({ minLabel: e.target.value })}
          />
          <Input
            value={q.maxLabel ?? ""}
            placeholder={`Label for ${q.max ?? 5} (optional)`}
            onChange={(e) => onChange({ maxLabel: e.target.value })}
          />
        </div>
      ) : (
        <AnswerPreview q={q} />
      )}
      <div className="flex flex-wrap items-center justify-end gap-1 border-t pt-2">
        {/* The card selects itself on click; these buttons may select another question. */}
        <div className="flex" onClick={(e) => e.stopPropagation()}>
          {footer}
        </div>
        <label className="ml-2 flex items-center gap-2 border-l py-1 pl-4 text-sm">
          Required
          <Switch
            checked={q.required}
            onCheckedChange={(required) => onChange({ required })}
            className="data-[state=checked]:bg-[var(--t)]"
          />
        </label>
      </div>
    </div>
  );
}

function Mark({ type, n }) {
  if (type === "dropdown") return <span className="w-4 shrink-0 text-sm">{n}.</span>;
  const Icon = type === "checkboxes" ? Square : Circle;
  return <Icon className="text-muted-foreground h-4 w-4 shrink-0" />;
}

function AnswerPreview({ q }) {
  if (hasOptions(q.type))
    return (
      <span className="block space-y-2">
        {q.options.map((o, k) => (
          <span key={k} className="flex items-center gap-3 text-sm">
            <Mark type={q.type} n={k + 1} /> {o}
          </span>
        ))}
      </span>
    );
  if (q.type === "scale")
    return (
      <span className="flex gap-6 text-sm">
        {scalePoints(q).map((p) => (
          <span key={p} className="flex flex-col items-center gap-1">
            {p} <Mark type="choice" />
          </span>
        ))}
      </span>
    );
  return (
    <span className="text-muted-foreground block w-1/2 border-b border-dotted pb-1 text-sm">
      {QUESTION_TYPES.find((t) => t.value === q.type)?.label} text
    </span>
  );
}
