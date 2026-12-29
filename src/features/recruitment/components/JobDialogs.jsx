// Create / edit and view dialogs of a job post (/recruitment/job-postings).
import { amountTyped, groupDigits } from "@/features/recruitment/data/application-form";
import { useState } from "react";
import { ArrowDown, ArrowUp, Download, Loader2, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  apiErrorText,
  formOfJob,
  toFormLink,
  jdField,
  locationField,
  removeJdField,
  toFields,
} from "@/features/recruitment/data/job_posting_adapter";
import {
  createJob,
  downloadJd,
  moveJob,
  updateJob,
  useApplyLink,
} from "@/features/recruitment/integration/useJobPostings";
import { useJobFormOptions, useNextJobId } from "@/features/recruitment/integration/useJobFormOptions";
import { cn } from "@/lib/utils";

const NONE = "none";
const JD_MAX = 10 * 1024 * 1024;

export const jdProblem = (file) =>
  !/\.(pdf|docx)$/i.test(file.name)
    ? "The JD must be a PDF or DOCX file."
    : file.size > JD_MAX
      ? "The JD must be 10 MB or smaller."
      : null;

export const inr = (v) => (v === "" || v == null ? "" : `₹${Number(v).toLocaleString("en-IN")}`);
export const range = (a, b, fmt = (x) => x) =>
  a === "" && b === "" ? "—" : a !== "" && b !== "" ? `${fmt(a)} – ${fmt(b)}` : fmt(a || b);

const localToday = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const negative = (v) => v !== "" && v != null && Number(v) < 0;
const NEGATIVE_EXP = "Experience cannot be negative.";

function problemOf(form, job) {
  const { minExp, maxExp, minSalary, maxSalary, positions, deadline } = form;
  if (minExp !== "" && maxExp !== "" && Number(minExp) > Number(maxExp))
    return "Minimum experience cannot exceed the maximum.";
  if (minSalary !== "" && maxSalary !== "" && Number(minSalary) > Number(maxSalary))
    return "Minimum salary cannot exceed the maximum.";
  if (positions !== "" && !(Number.isInteger(Number(positions)) && Number(positions) >= 1))
    return "Number of positions must be a whole number, at least 1.";
  if ([minSalary, maxSalary].some(negative)) return "Salary cannot be negative.";
  if (deadline && deadline < localToday() && deadline !== job?.deadline)
    return "The application deadline cannot be in the past.";
  return null;
}

/** Creates a job, or edits `job` when given. `onSaved(row, created)` runs after the backend saved it. */
export function JobDialog({ job, onClose, onSaved }) {
  const options = useJobFormOptions(true);
  const [form, setForm] = useState(() => formOfJob(job));
  const [locationId, setLocationId] = useState(job ? job.locationId : "");
  const [jd, setJd] = useState(null);
  const [removeJd, setRemoveJd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const nextId = useNextJobId(job ? "" : (form.title ?? ""), form.branchId);

  const moved = Boolean(job) && form.branchId !== job.branchId;
  // A value switched off in Master Data is still shown on the job that has it.
  const withSaved = (list, id, name) =>
    id && name && !list.some((x) => x.id === id) ? [{ id, name }, ...list] : list;
  // Locations come from Master Data › Job locations: those of the chosen branch and those of no branch.
  const locations = withSaved(
    options.locations.filter((l) => !l.branchId || !form.branchId || l.branchId === form.branchId),
    job?.locationId,
    job?.location,
  );
  const location = locations.find((l) => l.id === locationId) ?? null;
  const optional = (list) => (list.length ? [{ id: NONE, name: "None" }, ...list] : []);
  const pick = (k) => (v) => set(k, v === NONE ? "" : v);

  const problem = problemOf(form, job) ?? (jd ? jdProblem(jd) : null);
  const minExpError = negative(form.minExp) ? NEGATIVE_EXP : "";
  const maxExpError = negative(form.maxExp) ? NEGATIVE_EXP : "";
  const valid =
    form.title.trim() &&
    form.jobTypeId &&
    location &&
    form.positions &&
    !problem &&
    !minExpError &&
    !maxExpError;

  async function submit() {
    if (busy || !valid) return;
    setBusy(true);
    setError("");
    try {
      const fields = toFields(form, job);
      if (moved) await moveJob(job, form.branchId);
      if (location.id !== job?.locationId) Object.assign(fields, locationField(location.id));
      if (jd) Object.assign(fields, jdField(jd));
      else if (removeJd) Object.assign(fields, removeJdField());
      if (job && !moved && !Object.keys(fields).length) {
        onClose();
        return;
      }
      const row = job ? await updateJob(job.id, fields) : await createJob(fields, form.branchId);
      onSaved(row, !job);
    } catch (err) {
      setError(
        err?.response || err?.isAxiosError
          ? apiErrorText(err, "The job could not be saved.")
          : err.message,
      );
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{job ? "Edit job" : "Create job"}</DialogTitle>
          <DialogDescription>
            Fields marked <span className="text-destructive">*</span> are required.
          </DialogDescription>
        </DialogHeader>

        <Section title="Job details" first>
          <F label="Job ID">
            <Input
              value={job?.code ?? nextId}
              placeholder="Generated from the job title"
              readOnly
              disabled
              className="font-mono"
            />
          </F>
          <F label="Job title" required>
            <Input
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="e.g. Senior React Developer"
            />
          </F>
          <F label="Department">
            <MasterPick
              value={form.departmentId}
              onChange={pick("departmentId")}
              options={optional(withSaved(options.departments, job?.departmentId, job?.department))}
              loading={options.loading}
              error={options.errors.departments}
              placeholder="Select department"
              empty="No departments."
            />
          </F>
          <F label="Job type" required>
            <MasterPick
              value={form.jobTypeId}
              onChange={pick("jobTypeId")}
              options={withSaved(options.jobTypes, job?.jobTypeId, job?.jobType)}
              loading={options.loading}
              error={options.errors.jobTypes}
              placeholder="Select job type"
              empty="No job types. Add them in Master Data › Recruitment Master."
            />
          </F>
          <F label="Branch">
            <MasterPick
              value={form.branchId}
              onChange={pick("branchId")}
              options={
                // The API can move a job to a branch, but has no way to clear it.
                job?.branchId
                  ? withSaved(options.branches, job.branchId, job.branch)
                  : options.branches.length
                    ? [{ id: NONE, name: "No branch (whole company)" }, ...options.branches]
                    : []
              }
              loading={options.loading}
              error={options.errors.branches}
              placeholder={job ? "No branch (whole company)" : "Select branch"}
              empty="No data"
            />
          </F>
          <F label="Location" required>
            <MasterPick
              value={location?.id ?? ""}
              onChange={setLocationId}
              options={locations}
              loading={options.loading}
              error={options.errors.locations}
              placeholder="Select location"
              empty="No job locations. Add them in Master Data › Job locations."
            />
          </F>
          <F label="Number of positions" required>
            <Input
              type="number"
              min={1}
              value={form.positions}
              onChange={(e) => set("positions", e.target.value)}
            />
          </F>
          <F label="Priority">
            <MasterPick
              value={form.priority}
              onChange={pick("priority")}
              options={optional(withSaved(options.priorities, job?.priority, job?.priority))}
              loading={options.loading}
              error={options.errors.priorities}
              placeholder="Select priority"
              empty="No data"
            />
          </F>
          <F label="Application deadline">
            <Input
              type="date"
              min={localToday()}
              value={form.deadline}
              onChange={(e) => set("deadline", e.target.value)}
            />
          </F>
        </Section>

        <Section title="Requirements">
          <F label="Min experience (yrs)" error={minExpError}>
            <Input
              type="number"
              min={0}
              value={form.minExp}
              aria-invalid={Boolean(minExpError)}
              className={cn(minExpError && "border-destructive focus-visible:ring-destructive")}
              onChange={(e) => set("minExp", e.target.value)}
            />
          </F>
          <F label="Max experience (yrs)" error={maxExpError}>
            <Input
              type="number"
              min={0}
              value={form.maxExp}
              aria-invalid={Boolean(maxExpError)}
              className={cn(maxExpError && "border-destructive focus-visible:ring-destructive")}
              onChange={(e) => set("maxExp", e.target.value)}
            />
          </F>
          <F label="Required skills" full>
            <Input
              value={form.skills}
              onChange={(e) => set("skills", e.target.value)}
              placeholder="Comma separated — e.g. React, Node.js, SQL (used for ATS scoring)"
            />
          </F>
        </Section>

        <Section title="Compensation">
          <F label="Min salary (₹ / year)">
            <Input
              inputMode="decimal"
              value={groupDigits(form.minSalary)}
              onChange={(e) => set("minSalary", amountTyped(e.target.value))}
            />
          </F>
          <F label="Max salary (₹ / year)">
            <Input
              inputMode="decimal"
              value={groupDigits(form.maxSalary)}
              onChange={(e) => set("maxSalary", amountTyped(e.target.value))}
            />
          </F>
        </Section>

        <Section title="Interview rounds">
          <div className="space-y-2 sm:col-span-2">
            <RoundPicker
              value={form.roundIds}
              onChange={(ids) => set("roundIds", ids)}
              options={options.rounds}
              saved={job?.rounds ?? []}
              loading={options.loading}
              error={options.errors.rounds}
            />
          </div>
        </Section>

        <Section title="Description">
          <F label="Job summary (shown on the careers page)" full>
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </F>
          <F label="Job description (JD) file: PDF or DOCX, up to 10 MB" full>
            <Input
              type="file"
              accept=".pdf,.docx"
              className="text-xs"
              onChange={(e) => setJd(e.target.files?.[0] ?? null)}
            />
            {job?.jdFile && !jd && (
              <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                <span className={removeJd ? "line-through" : ""}>Current file: {job.jdFile}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs"
                  onClick={() => setRemoveJd((v) => !v)}
                >
                  {removeJd ? "Keep file" : "Remove file"}
                </Button>
              </p>
            )}
          </F>
        </Section>

        {(problem || error) && (
          <div role="alert" className="text-destructive text-sm">
            {problem || error}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!valid || busy || options.loading}
            className="bg-gradient-emerald text-white"
            onClick={submit}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {job ? "Save changes" : "Create job"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ViewJobDialog({ job, onClose, onEdit }) {
  const apply = useApplyLink(job);
  const details = [
    ["Status", job.status],
    ["Company", job.companyName],
    ["Department", job.department],
    ["Job type", job.jobType],
    ["Branch", job.branch],
    ["Location", job.location],
    ["Positions", job.positions],
    ["Priority", job.priority],
    ["Application deadline", job.deadline],
    ["Experience (yrs)", range(job.minExp, job.maxExp)],
    ["Salary (per year)", range(job.minSalary, job.maxSalary, inr)],
    [
      "Interview rounds",
      (job.rounds ?? []).map((r, i) => `${i + 1}. ${r.name}`).join("  →  "),
      true,
    ],
    ["Applicants", String(job.applicantCount)],
    ["Created", job.createdOn],
    ["Required skills", job.skills, true],
    ["Job summary", job.description, true],
    ["Career page apply link", apply.link || apply.error || "Loading…", true],
    [
      "Google Form apply link",
      apply.link ? toFormLink(apply.link) : apply.error || "Loading…",
      true,
    ],
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{job.title}</DialogTitle>
          <DialogDescription className="font-mono">{job.code}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          {details.map(([k, v, full]) => (
            <div key={k} className={full ? "sm:col-span-2" : ""}>
              <dt className="text-muted-foreground text-xs">{k}</dt>
              <dd className="break-words whitespace-pre-line">{v || "—"}</dd>
            </div>
          ))}
        </dl>
        <DialogFooter>
          {job.jdFile && (
            <Button
              variant="outline"
              onClick={() =>
                downloadJd(job).catch((e) =>
                  toast.error(apiErrorText(e, "Could not download the JD.")),
                )
              }
            >
              <Download className="h-4 w-4" /> {job.jdFile}
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {onEdit && (
            <Button className="bg-gradient-emerald text-white" onClick={onEdit}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The rounds a candidate of this job goes through, picked from the Interview Rounds master, in order. */
function RoundPicker({ value, onChange, options, saved, loading, error }) {
  // A round switched off in Master Data stays on the job that has it.
  const nameOf = (id) => [...options, ...saved].find((r) => r.id === id)?.name ?? "Unknown round";
  const left = options.filter((r) => !value.includes(r.id));
  const move = (i, by) => {
    const next = [...value];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <>
      <p className="text-muted-foreground text-xs">
        Add the rounds in the order candidates go through them. Create new ones in Master Data ›
        Interview rounds.
      </p>
      {value.length > 0 && (
        <ol className="space-y-1.5">
          {value.map((id, i) => (
            <li
              key={id}
              className="border-border flex items-center gap-2 rounded-lg border py-1 pr-1 pl-3 text-sm"
            >
              <span className="text-muted-foreground w-16 shrink-0 text-xs">Round {i + 1}</span>
              <span className="min-w-0 flex-1 break-words">{nameOf(id)}</span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                aria-label={`Move ${nameOf(id)} up`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                aria-label={`Move ${nameOf(id)} down`}
                disabled={i === value.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-destructive h-7 w-7"
                aria-label={`Remove ${nameOf(id)}`}
                onClick={() => onChange(value.filter((x) => x !== id))}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ol>
      )}
      <MasterPick
        // Back to the placeholder after each pick.
        key={value.length}
        value=""
        onChange={(id) => id && onChange([...value, id])}
        options={left}
        loading={loading}
        error={error}
        placeholder="Add the job rounds"
        empty={options.length ? "All rounds are added." : "No interview rounds in Master Data yet."}
      />
    </>
  );
}

function Section({ title, first, children }) {
  return (
    <div className={cn("space-y-3", !first && "border-t pt-4")}>
      <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
        {title}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

/** Dropdown of backend records: the value is the record id. */
function MasterPick({ value, onChange, options, loading, error, placeholder, empty }) {
  return (
    <>
      <Select value={value} onValueChange={onChange} disabled={loading}>
        <SelectTrigger>
          <SelectValue placeholder={loading ? "Loading…" : placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.length === 0 && (
            <div className="text-muted-foreground px-3 py-2 text-sm">{empty}</div>
          )}
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && <p className="text-destructive text-[11px]">{error}</p>}
    </>
  );
}

function F({ label, required, full, error, children }) {
  return (
    <div className={`space-y-1.5 ${full ? "sm:col-span-2" : ""}`}>
      <Label className="text-muted-foreground text-xs font-medium">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {error && (
        <p role="alert" className="text-destructive text-[11px]">
          {error}
        </p>
      )}
    </div>
  );
}
