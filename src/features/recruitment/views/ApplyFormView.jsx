// Public application form of one job in the Google Forms style, reached from its "Google Form apply link"
// (/careers/form/<job-title>/<Job ID>?job=<id>) — no HRMS login. The career page of the same job is CareersApplyView.
// Always light: it is a standalone page, independent of the workspace theme.
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, FileText, Upload, X } from "lucide-react";
import { useParams } from "@/lib/router";
import {
  answerErrors,
  ANSWER_MAX,
  EMAIL_MAX,
  emailError,
  FORM_FIELDS,
  NAME_MAX,
  PHONE_DIGITS,
  nameError,
  inputChars,
  phoneError,
  scalePoints,
} from "@/features/recruitment/data/application-form";
import LocationSelect from "@/features/recruitment/components/LocationSelect";
import {
  applyToJob,
  getPublicJob,
  jobIdOfLink,
} from "@/features/recruitment/integration/careersIntegration";
import { cn } from "@/lib/utils";

const EMPTY = {
  name: "",
  email: "",
  phone: "",
  currentCompany: "",
  experienceYears: "",
  currentCtc: "",
  expectedCtc: "",
  noticeDays: "",
  skills: "",
  education: "",
  location: "",
  coverNote: "",
  consent: false,
};

const REQUIRED = "This is a required question";
const cvFormats = (job) => job.cvTypes.map((t) => t.slice(1).toUpperCase()).join(" or ");

function validate(f, cv, job, answers) {
  const e = {};
  for (const [key, check] of [
    ["name", nameError],
    ["email", emailError],
    ["phone", phoneError],
  ]) {
    const problem = check(f[key]);
    if (problem) e[key] = problem;
  }
  Object.assign(e, answerErrors(job.form, f, answers));
  if (!cv) e.cv = REQUIRED;
  else if (!job.cvTypes.some((x) => cv.name.toLowerCase().endsWith(x)))
    e.cv = `Upload a ${cvFormats(job)} file`;
  else if (cv.size > job.cvMaxMb * 1024 * 1024)
    e.cv = `The file must be ${job.cvMaxMb} MB or smaller`;
  if (!f.consent) e.consent = REQUIRED;
  return e;
}

export default function ApplyFormView() {
  const { jobId } = useParams();
  const id = jobId ?? jobIdOfLink();
  return <CareersApply key={id} jobId={id} />;
}

function CareersApply({ jobId }) {
  const [job, setJob] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [answers, setAnswers] = useState({});
  const [cv, setCv] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [reference, setReference] = useState(null);
  // Counts "Clear", so the location dropdowns start again.
  const [round, setRound] = useState(0);
  const fileInput = useRef(null);

  useEffect(() => {
    let live = true;
    getPublicJob(jobId)
      .then((j) => live && setJob(j))
      .catch((e) => live && setLoadError(e));
    return () => {
      live = false;
    };
  }, [jobId]);

  const clearError = (k) => setErrors((p) => ({ ...p, [k]: undefined }));
  const set = (k, v) => {
    setForm((p) => ({ ...p, [k]: inputChars(k, v) }));
    clearError(k);
  };
  const setLocation = useCallback((v) => {
    setForm((p) => ({ ...p, location: v }));
    setErrors((p) => ({ ...p, location: undefined }));
  }, []);
  // A field is checked when the candidate leaves it, so a mistake shows before Submit.
  const check = (k) => {
    if (!job) return;
    const problem = validate(form, cv, job, answers)[k];
    if (problem && String(form[k] ?? answers[k] ?? "").trim())
      setErrors((p) => ({ ...p, [k]: problem }));
  };
  const answer = (id, v) => {
    setAnswers((p) => ({ ...p, [id]: v }));
    clearError(id);
  };
  const reset = () => {
    setForm(EMPTY);
    setAnswers({});
    setCv(null);
    setErrors({});
    setSubmitError("");
    setRound((n) => n + 1);
  };

  const heading = job ? job.form.title || `Application for ${job.title}` : "";
  useEffect(() => {
    if (heading) document.title = heading;
  }, [heading]);

  const fields = job ? FORM_FIELDS.filter((f) => job.form.fields[f.key] !== "hidden") : [];
  // Page order, so the first wrong answer on the page is the one shown.
  const order = [
    "name",
    "email",
    "phone",
    ...fields.map((f) => f.key),
    ...(job?.form.questions.map((q) => q.id) ?? []),
    "cv",
    "consent",
  ];
  const showFirst = (found) => {
    const first = order.find((k) => found[k]);
    if (!first) return false;
    document.getElementById(`card-${first}`)?.scrollIntoView({ block: "center" });
    document.getElementById(`apply-${first}`)?.focus({ preventScroll: true });
    return true;
  };

  async function submit(ev) {
    ev.preventDefault();
    if (busy) return;
    const found = validate(form, cv, job, answers);
    setErrors(found);
    setSubmitError("");
    if (showFirst(found)) return;
    setBusy(true);
    try {
      const r = await applyToJob(job, form, answers, cv);
      setReference(r.reference);
      window.scrollTo(0, 0);
    } catch (e) {
      setSubmitError(e.message);
      // HR may have changed the form or closed the job after the candidate opened the page.
      if (["invalid", "conflict", "not_found"].includes(e.code)) {
        try {
          const fresh = await getPublicJob(jobId);
          setJob(fresh);
          setErrors(validate(form, cv, fresh, answers));
        } catch (gone) {
          if (gone.code !== "failed") setLoadError(gone);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (loadError)
    body =
      loadError.code === "not_found" ? (
        <TitleCard title="This job link is not valid">
          <p>Please check the link or ask the recruiter for a new one.</p>
        </TitleCard>
      ) : loadError.code === "closed" ? (
        <TitleCard title={heading || "Job application"}>
          <p className="font-medium">Applications are closed</p>
          <p>This form is no longer accepting responses.</p>
        </TitleCard>
      ) : (
        <TitleCard title="We could not load this job">
          <p>{loadError.message}</p>
        </TitleCard>
      );
  else if (!job) body = <TitleCard title="Loading job…" />;
  else if (reference !== null)
    body = (
      <TitleCard title={heading}>
        <p className="whitespace-pre-line">
          {job.form.confirmation || "Your response has been recorded."}
        </p>
        {reference && <p className="mt-2">Reference: {reference}</p>}
      </TitleCard>
    );
  else
    body = (
      <form onSubmit={submit} noValidate className="space-y-3">
        <TitleCard title={heading}>
          {job.form.description && (
            <p className="mb-4 whitespace-pre-line">{job.form.description}</p>
          )}
          <JobFacts job={job} />
          <div className="-mx-6 mt-4 border-t border-[#dadce0] px-6 pt-3 text-[#d93025]">
            * Indicates required question
          </div>
        </TitleCard>

        <TextCard
          name="name"
          label="Full name"
          required
          error={errors.name}
          value={form.name}
          onChange={set}
          onBlur={() => check("name")}
          maxLength={NAME_MAX}
          autoComplete="name"
        />
        <TextCard
          name="email"
          label="Email"
          required
          error={errors.email}
          value={form.email}
          onChange={set}
          onBlur={() => check("email")}
          maxLength={EMAIL_MAX}
          type="email"
          autoComplete="email"
        />
        <TextCard
          name="phone"
          label="Mobile number"
          required
          error={errors.phone}
          value={form.phone}
          onChange={set}
          onBlur={() => check("phone")}
          maxLength={PHONE_DIGITS}
          placeholder="10-digit mobile number"
          inputMode="numeric"
          type="tel"
          autoComplete="tel"
        />
        {fields.map((f) =>
          f.place ? (
            <QCard
              key={f.key}
              name={f.key}
              label={f.label}
              required={job.form.fields[f.key] === "required"}
              error={errors[f.key]}
            >
              <LocationSelect
                key={round}
                id={`apply-${f.key}`}
                value={form[f.key]}
                onChange={setLocation}
                required={job.form.fields[f.key] === "required"}
                invalid={Boolean(errors[f.key])}
                className={SELECT}
                textClassName={cn(LINE, "w-full sm:w-1/2")}
                maxLength={f.maxLength}
              />
            </QCard>
          ) : (
            <TextCard
              key={f.key}
              name={f.key}
              label={f.label}
              help={f.help}
              long={f.long}
              required={job.form.fields[f.key] === "required"}
              error={errors[f.key]}
              value={form[f.key]}
              onChange={set}
              onBlur={() => check(f.key)}
              maxLength={f.maxLength}
              {...(f.number
                ? {
                    inputMode: f.whole ? "numeric" : "decimal",
                    maxLength: 15,
                  }
                : {})}
            />
          ),
        )}
        {job.form.questions.map((q) => (
          <QuestionCard
            key={q.id}
            q={q}
            value={answers[q.id]}
            onChange={(v) => answer(q.id, v)}
            error={errors[q.id]}
          />
        ))}

        <QCard
          name="cv"
          label="CV / Resume"
          help={`Upload 1 supported file: ${cvFormats(job)}. Max ${job.cvMaxMb} MB.`}
          required
          error={errors.cv}
        >
          <input
            id="apply-cv"
            ref={fileInput}
            type="file"
            accept={job.cvTypes.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-labelledby="label-cv"
            onChange={(e) => {
              if (e.target.files?.[0]) setCv(e.target.files[0]);
              e.target.value = "";
              clearError("cv");
            }}
          />
          {cv ? (
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#dadce0] py-1.5 pr-2 pl-3 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-[var(--t)]" />
              <span className="truncate">{cv.name}</span>
              <button
                type="button"
                aria-label="Remove file"
                className="rounded-full p-1 hover:bg-black/5"
                onClick={() => setCv(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded border border-[#dadce0] px-4 py-2 text-sm font-medium text-[var(--t)] hover:bg-black/[0.03]"
              onClick={() => fileInput.current?.click()}
            >
              <Upload className="h-4 w-4" /> Add file
            </button>
          )}
        </QCard>

        <QCard name="consent" label="Declaration" required error={errors.consent}>
          <label className="flex items-start gap-3 text-sm">
            <input
              id="apply-consent"
              type="checkbox"
              className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[var(--t)]"
              checked={form.consent}
              onChange={(e) => set("consent", e.target.checked)}
            />
            <span>
              {job.declaration ||
                "I confirm these details are correct and agree to their use for this recruitment."}
            </span>
          </label>
        </QCard>

        {submitError && (
          <p role="alert" className="flex items-center gap-2 text-sm text-[#d93025]">
            <AlertCircle className="h-5 w-5 shrink-0" /> {submitError}
          </p>
        )}
        <div className="flex items-center justify-between pt-1">
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-[var(--t)] px-6 py-2 text-sm font-medium text-white shadow-sm hover:brightness-110 disabled:opacity-60"
          >
            {busy ? "Submitting…" : "Submit"}
          </button>
          <button
            type="button"
            disabled={busy}
            className="rounded px-2 py-2 text-sm font-medium text-[var(--t)] hover:bg-black/5"
            onClick={() => window.confirm("Clear all your answers?") && reset()}
          >
            Clear form
          </button>
        </div>
        <p className="text-xs text-[#70757a]">
          Never submit passwords through this form. Your details are sent to
          {job.company ? ` ${job.company}` : " the company"} for this job application.
        </p>
      </form>
    );

  return (
    <div
      className="min-h-dvh px-3 py-3 font-[Roboto,Arial,sans-serif] text-[#202124] sm:py-4"
      style={{
        "--t": job?.form.theme ?? "#673ab7",
        background: "color-mix(in srgb, var(--t) 12%, white)",
        colorScheme: "light",
      }}
    >
      <main className="mx-auto max-w-[640px] pb-10">{body}</main>
    </div>
  );
}

function TitleCard({ title, children }) {
  return (
    <div className="overflow-hidden rounded-lg border border-[#dadce0] bg-white">
      <div className="h-2.5 bg-[var(--t)]" />
      <div className="px-6 pt-5 pb-4 text-sm">
        <h1 className="mb-3 text-[32px] leading-tight break-words">{title}</h1>
        {children}
      </div>
    </div>
  );
}

/** The job description document HR attached to the job. */
function JobDocument({ jd }) {
  const link = "rounded px-2 py-1 font-medium text-[var(--t)] hover:bg-black/5";
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 rounded border border-[#dadce0] p-3">
      <FileText className="h-5 w-5 shrink-0 text-[var(--t)]" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">Job description</div>
        <div className="truncate text-xs text-[#70757a]">{jd.name}</div>
      </div>
      {jd.viewUrl && (
        <a className={link} href={jd.viewUrl} target="_blank" rel="noopener noreferrer">
          View
        </a>
      )}
      <a className={link} href={jd.downloadUrl}>
        Download
      </a>
    </div>
  );
}

function JobFacts({ job }) {
  const facts = [
    ["Company", job.company],
    ["Branch", job.branch],
    ["Location", job.location],
    ["Position", job.title],
    ["Job ID", job.code],
    ["Department", job.department],
    ["Job type", job.jobType],
    ["Openings", job.positions],
    ["Experience", job.experience],
    ["Required skills", job.skills?.join(", ")],
    ["Apply by", job.deadline],
  ].filter(([, v]) => v);
  return (
    <>
      {job.description && <p className="mb-4 whitespace-pre-line">{job.description}</p>}
      <dl className="space-y-1">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="inline font-medium">{k}: </dt>
            <dd className="inline break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {job.jd && <JobDocument jd={job.jd} />}
    </>
  );
}

/** One question card; red border and message when its answer is wrong. */
function QCard({ name, label, help, required, error, children, group }) {
  const Label = group ? "div" : "label";
  return (
    <div
      id={`card-${name}`}
      role={group}
      aria-labelledby={group ? `label-${name}` : undefined}
      className={cn(
        "rounded-lg border bg-white p-6 text-sm",
        error ? "border-[#d93025]" : "border-[#dadce0]",
      )}
    >
      <Label
        id={`label-${name}`}
        {...(group ? {} : { htmlFor: `apply-${name}` })}
        className="block text-base break-words"
      >
        {label} {required && <span className="text-[#d93025]">*</span>}
      </Label>
      {help && <p className="mt-1 whitespace-pre-line text-[#70757a]">{help}</p>}
      <div className="mt-4">{children}</div>
      {error && (
        <p className="mt-4 flex items-center gap-2 text-xs text-[#d93025]">
          <AlertCircle className="h-5 w-5 shrink-0" /> {error}
        </p>
      )}
    </div>
  );
}

const SELECT =
  "h-12 w-full rounded border border-[#dadce0] bg-white px-3 text-base outline-none focus:border-[var(--t)] disabled:bg-[#f8f9fa] disabled:text-[#70757a] sm:text-sm";

const LINE =
  "border-0 border-b border-[#dadce0] bg-transparent px-0 py-1.5 text-base sm:text-sm outline-none placeholder:text-[#70757a] focus:border-[var(--t)] focus:shadow-[0_1px_0_0_var(--t)] focus:ring-0";

function TextCard({ name, label, help, required, error, value, onChange, long, ...input }) {
  return (
    <QCard name={name} label={label} help={help} required={required} error={error}>
      <Line
        name={name}
        long={long}
        value={value}
        onChange={(v) => onChange(name, v)}
        error={error}
        {...input}
      />
    </QCard>
  );
}

function Line({ name, long, value, onChange, error, ...input }) {
  const common = {
    id: `apply-${name}`,
    value: value ?? "",
    onChange: (e) => onChange(e.target.value),
    "aria-invalid": Boolean(error),
  };
  const placeholder = input.placeholder ?? "Your answer";
  return long ? (
    <textarea
      rows={2}
      className={cn(LINE, "block w-full resize-y")}
      {...common}
      placeholder={placeholder}
      maxLength={input.maxLength}
      onBlur={input.onBlur}
    />
  ) : (
    <input
      className={cn(LINE, "w-full sm:w-1/2")}
      {...common}
      {...input}
      placeholder={placeholder}
    />
  );
}

function QuestionCard({ q, value, onChange, error }) {
  const id = `apply-${q.id}`;
  const card = { name: q.id, label: q.label, help: q.description, required: q.required, error };

  if (q.type === "choice" || q.type === "checkboxes") {
    const many = q.type === "checkboxes";
    const picked = many ? (value ?? []) : value;
    return (
      <QCard {...card} group={many ? "group" : "radiogroup"}>
        <div className="space-y-3">
          {q.options.map((o, i) => (
            <label key={o} className="flex items-center gap-3">
              <input
                id={i === 0 ? id : undefined}
                type={many ? "checkbox" : "radio"}
                name={id}
                className="h-[18px] w-[18px] shrink-0 accent-[var(--t)]"
                checked={many ? picked.includes(o) : picked === o}
                onChange={(e) =>
                  onChange(
                    many ? (e.target.checked ? [...picked, o] : picked.filter((x) => x !== o)) : o,
                  )
                }
              />
              {o}
            </label>
          ))}
        </div>
        {!many && !q.required && value && <ClearSelection onClick={() => onChange("")} />}
      </QCard>
    );
  }
  if (q.type === "scale")
    return (
      <QCard {...card} group="radiogroup">
        <div className="flex items-end gap-3 overflow-x-auto pb-1">
          {q.minLabel && <span className="shrink-0">{q.minLabel}</span>}
          <div className="flex min-w-max flex-1 justify-around gap-3">
            {scalePoints(q).map((n, i) => (
              <label key={n} className="flex flex-col items-center gap-3">
                {n}
                <input
                  id={i === 0 ? id : undefined}
                  type="radio"
                  name={id}
                  className="h-[18px] w-[18px] accent-[var(--t)]"
                  checked={value === n}
                  onChange={() => onChange(n)}
                />
              </label>
            ))}
          </div>
          {q.maxLabel && <span className="shrink-0">{q.maxLabel}</span>}
        </div>
        {!q.required && value && <ClearSelection onClick={() => onChange("")} />}
      </QCard>
    );
  return (
    <QCard {...card}>
      {q.type === "dropdown" ? (
        <select
          id={id}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          className="h-12 w-full rounded border border-[#dadce0] bg-white px-3 outline-none focus:border-[var(--t)] sm:w-1/2"
        >
          <option value="">Choose</option>
          {q.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <Line
          name={q.id}
          value={value}
          onChange={onChange}
          error={error}
          long={q.type === "paragraph"}
          maxLength={ANSWER_MAX}
          {...(q.type === "number" ? { type: "number", step: "any" } : {})}
          {...(q.type === "date" || q.type === "time" ? { type: q.type } : {})}
        />
      )}
    </QCard>
  );
}

function ClearSelection({ onClick }) {
  return (
    <div className="mt-3 text-right">
      <button
        type="button"
        className="rounded px-2 py-1 text-sm font-medium text-[#5f6368] hover:bg-black/5"
        onClick={onClick}
      >
        Clear selection
      </button>
    </div>
  );
}
