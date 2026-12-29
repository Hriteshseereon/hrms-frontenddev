// Public career page of one job, reached from its apply link — no HRMS login.
// Left: the job and the text of the job description document HR uploaded. Right: the application form.
// Always light: it is a standalone page, independent of the workspace theme.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useParams } from "@/lib/router";
import {
  answerErrors,
  ANSWER_MAX,
  EMAIL_MAX,
  emailError,
  FORM_FIELDS,
  groupDigits,
  NAME_MAX,
  PHONE_DIGITS,
  nameError,
  inputChars,
  phoneError,
  scalePoints,
} from "@/features/recruitment/data/application-form";
import {
  applyToJob,
  getJdContent,
  getPublicJob,
  jobIdOfLink,
} from "@/features/recruitment/integration/careersIntegration";
import LocationSelect from "@/features/recruitment/components/LocationSelect";
import CareersShell, {
  BAND_BACKGROUND,
  CareersBand,
} from "@/features/recruitment/components/CareersShell";
import { careersPagePath } from "@/features/recruitment/data/careers_adapter";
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

export default function CareersApplyView() {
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
  // The uploaded job description: { blocks } (its text), { url } (a PDF without text) or { failed }; {} while it loads.
  const [jdView, setJdView] = useState({});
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

  const jdOf = job?.jd ? job.id : "";
  const jdName = job?.jd?.name ?? "";
  const jobRef = useRef(null);
  jobRef.current = job;
  useEffect(() => {
    if (!jdOf) return undefined;
    let live = true;
    let url;
    setJdView({});
    getJdContent(jobRef.current).then((content) => {
      url = content.url;
      if (live) setJdView(content);
      else if (url) URL.revokeObjectURL(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [jdOf, jdName]);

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
  const chooseCv = (file) => {
    if (file) setCv(file);
    clearError("cv");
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
    if (job) document.title = `${job.title}${job.company ? ` · ${job.company} Careers` : ""}`;
  }, [job]);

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
      document.getElementById("apply")?.scrollIntoView({ block: "start" });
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

  let page;
  if (loadError)
    page =
      loadError.code === "not_found" ? (
        <Notice title="This job link is not valid">
          Please check the link or ask the recruiter for a new one.
        </Notice>
      ) : loadError.code === "closed" ? (
        <Notice title="Applications are closed">
          {job ? `${job.title} is` : "This position is"} no longer accepting applications.
        </Notice>
      ) : (
        <Notice title="We could not load this job">{loadError.message}</Notice>
      );
  else if (!job) page = <Notice title="Loading job…" />;
  else
    page = (
      <>
        <Hero job={job} />
        <main className="mx-auto grid max-w-[1320px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:py-8">
          <div className="flex min-w-0 flex-col gap-6">
            <Overview job={job} />
            {job.jd && <JobDocument jd={job.jd} view={jdView} />}
          </div>

          <div id="apply" className="min-w-0 scroll-mt-4">
            {reference !== null ? (
              <Panel>
                <div className="px-6 py-10 text-center sm:px-8">
                  <CheckCircle2 className="mx-auto h-14 w-14 text-[#1e8e3e]" />
                  <h2 className="mt-4 text-xl font-semibold">Application submitted</h2>
                  <p className="mx-auto mt-2 max-w-sm text-sm whitespace-pre-line text-[#55607a]">
                    {job.form.confirmation ||
                      `Thank you for applying for ${job.title}. Our recruitment team will review your application and contact you if your profile is shortlisted.`}
                  </p>
                  {reference && (
                    <p className="mt-5 inline-block rounded-md bg-[#f1f4f8] px-4 py-2 text-sm">
                      Reference number: <span className="font-semibold">{reference}</span>
                    </p>
                  )}
                </div>
              </Panel>
            ) : (
              <Panel>
                <form onSubmit={submit} noValidate>
                  <div className="border-b border-[#e3e7ee] px-6 py-5 sm:px-8">
                    <h2 className="text-xl font-semibold">Apply for this position</h2>
                    <p className="mt-1 text-sm text-[#55607a]">{heading}</p>
                    {job.form.description && (
                      <p className="mt-3 text-sm whitespace-pre-line text-[#55607a]">
                        {job.form.description}
                      </p>
                    )}
                    <p className="mt-3 text-xs text-[#6b7686]">
                      Fields marked <span className="text-[#c62828]">*</span> are required.
                    </p>
                  </div>

                  <div className="space-y-8 px-6 py-6 sm:px-8">
                    <Group title="Personal details">
                      <TextField
                        full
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
                      <TextField
                        name="email"
                        label="Email"
                        required
                        error={errors.email}
                        value={form.email}
                        onChange={set}
                        onBlur={() => check("email")}
                        maxLength={EMAIL_MAX}
                        placeholder="name@example.com"
                        type="email"
                        autoComplete="email"
                      />
                      <TextField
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
                    </Group>

                    {fields.length > 0 && (
                      <Group title="Professional details">
                        {fields.map((f) =>
                          f.place ? (
                            <Field
                              key={f.key}
                              full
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
                                className={boxOf(errors[f.key])}
                                maxLength={f.maxLength}
                              />
                            </Field>
                          ) : (
                            <TextField
                              key={f.key}
                              full={!f.number}
                              name={f.key}
                              label={f.label}
                              help={f.help}
                              long={f.long}
                              required={job.form.fields[f.key] === "required"}
                              error={errors[f.key]}
                              value={f.money ? groupDigits(form[f.key]) : form[f.key]}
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
                      </Group>
                    )}

                    {job.form.questions.length > 0 && (
                      <Group title="Additional questions">
                        {job.form.questions.map((q) => (
                          <Question
                            key={q.id}
                            q={q}
                            value={answers[q.id]}
                            onChange={(v) => answer(q.id, v)}
                            error={errors[q.id]}
                          />
                        ))}
                      </Group>
                    )}

                    <Group title="Resume">
                      <Field
                        full
                        name="cv"
                        label="CV / Resume"
                        help={`${cvFormats(job)}, up to ${job.cvMaxMb} MB.`}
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
                            chooseCv(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                        {cv ? (
                          <div className="flex items-center gap-3 rounded-md border border-[#cdd4df] bg-[#f8fafc] px-3 py-2.5 text-sm">
                            <FileText className="h-5 w-5 shrink-0 text-[var(--t)]" />
                            <span className="min-w-0 flex-1 truncate">{cv.name}</span>
                            <span className="shrink-0 text-xs text-[#6b7686]">
                              {(cv.size / 1024 / 1024).toFixed(2)} MB
                            </span>
                            <button
                              type="button"
                              aria-label="Remove file"
                              className="rounded p-1 hover:bg-black/5"
                              onClick={() => setCv(null)}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className={cn(
                              "flex w-full flex-col items-center gap-1.5 rounded-md border border-dashed px-4 py-6 text-sm hover:bg-[#f8fafc]",
                              errors.cv ? "border-[#c62828]" : "border-[#b6c0cf]",
                            )}
                            onClick={() => fileInput.current?.click()}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              chooseCv(e.dataTransfer.files?.[0]);
                            }}
                          >
                            <Upload className="h-5 w-5 text-[var(--t)]" />
                            <span>
                              <span className="font-medium text-[var(--t)]">Choose a file</span> or
                              drag it here
                            </span>
                          </button>
                        )}
                      </Field>
                    </Group>

                    <Field
                      full
                      name="consent"
                      group="group"
                      label="Declaration"
                      required
                      error={errors.consent}
                    >
                      <label className="flex items-start gap-3 text-sm text-[#3a4558]">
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
                    </Field>
                  </div>

                  <div className="border-t border-[#e3e7ee] px-6 py-5 sm:px-8">
                    {submitError && (
                      <p
                        role="alert"
                        className="mb-4 flex items-start gap-2 rounded-md bg-[#fdecea] px-3 py-2.5 text-sm text-[#c62828]"
                      >
                        <AlertCircle className="mt-px h-5 w-5 shrink-0" /> {submitError}
                      </p>
                    )}
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 rounded-md px-6 py-3 text-sm font-semibold text-white shadow-sm hover:brightness-125 disabled:opacity-60"
                        style={{ background: BAND_BACKGROUND }}
                      >
                        {busy ? "Submitting…" : "Submit application"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="rounded-md px-3 py-3 text-sm font-medium text-[#55607a] hover:bg-black/5"
                        onClick={() => window.confirm("Clear all your answers?") && reset()}
                      >
                        Clear
                      </button>
                    </div>
                    <p className="mt-3 text-xs text-[#6b7686]">
                      Your details are sent to {job.company || "the company"} for this job
                      application only. Never share passwords or bank details in this form.
                    </p>
                  </div>
                </form>
              </Panel>
            )}
          </div>
        </main>
      </>
    );

  // A job opened from the company's career page carries the company, so the candidate can go back to the list.
  const companyId = new URLSearchParams(window.location.search).get("company");
  return (
    <CareersShell
      company={job?.company ?? ""}
      theme={job?.form.theme}
      home={companyId ? careersPagePath(companyId) : undefined}
    >
      {page}
    </CareersShell>
  );
}

/** A message in place of the job: loading, wrong link, closed. */
function Notice({ title, children }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <Panel>
        <div className="px-8 py-10 text-center">
          <h1 className="text-xl font-semibold">{title}</h1>
          {children && <p className="mt-2 text-sm text-[#55607a]">{children}</p>}
        </div>
      </Panel>
    </div>
  );
}

function Panel({ children }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#e3e7ee] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      {children}
    </div>
  );
}

/** The band under the header: the job's name and its key facts. */
function Hero({ job }) {
  const facts = [
    [MapPin, job.location],
    [Briefcase, job.jobType],
    [Clock, job.experience && `Experience: ${job.experience}`],
    [Users, job.positions && `${job.positions} opening${Number(job.positions) === 1 ? "" : "s"}`],
    [CalendarDays, job.deadline && `Apply by ${job.deadline}`],
  ].filter(([, text]) => text);
  return (
    <CareersBand>
      <p className="text-xs font-medium tracking-wide text-white/70 uppercase">
        {["Careers", job.department, job.code].filter(Boolean).join("  /  ")}
      </p>
      <h1 className="mt-2 text-3xl leading-tight font-semibold break-words sm:text-4xl">
        {job.title}
      </h1>
      {(job.company || job.branch) && (
        <p className="mt-2 flex items-center gap-2 text-sm text-white/85">
          <Building2 className="h-4 w-4 shrink-0" />
          {[job.company, job.branch].filter(Boolean).join(" · ")}
        </p>
      )}
      <ul className="mt-5 flex flex-wrap gap-2">
        {facts.map(([Icon, text]) => (
          <li
            key={text}
            className="flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-sm"
          >
            <Icon className="h-4 w-4 shrink-0" /> {text}
          </li>
        ))}
      </ul>
      <a
        href="#apply"
        className="mt-6 inline-block rounded-md bg-white px-5 py-2.5 text-sm font-semibold text-[#0d1b30] hover:bg-white/90 lg:hidden"
      >
        Apply now
      </a>
    </CareersBand>
  );
}

/** About the role: HR's summary, the details of the job and the skills it needs. */
function Overview({ job }) {
  const facts = [
    ["Job ID", job.code],
    ["Department", job.department],
    ["Job type", job.jobType],
    ["Experience", job.experience],
    ["Location", job.location],
    ["Branch", job.branch],
    ["Openings", job.positions],
    ["Apply by", job.deadline],
  ].filter(([, v]) => v);
  return (
    <Panel>
      <div className="px-6 py-6 sm:px-8">
        <h2 className="text-lg font-semibold">About the role</h2>
        {job.description && (
          <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-[#3a4558]">
            {job.description}
          </p>
        )}
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {facts.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs tracking-wide text-[#6b7686] uppercase">{k}</dt>
              <dd className="mt-0.5 text-sm font-medium break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {job.skills?.length > 0 && (
          <div className="mt-6">
            <h3 className="text-xs tracking-wide text-[#6b7686] uppercase">Required skills</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {job.skills.map((s) => (
                <li
                  key={s}
                  className="rounded-full px-3 py-1 text-sm font-medium text-[var(--t)]"
                  style={{ background: "color-mix(in srgb, var(--t) 10%, white)" }}
                >
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}

/**
 * The job description document HR attached to the job, shown as text. A PDF that has no text (a scan) is shown as the
 * file itself, and stays in view beside the form.
 */
function JobDocument({ jd, view }) {
  const action =
    "inline-flex items-center gap-1.5 rounded-md border border-[#cdd4df] px-3 py-1.5 text-sm font-medium hover:bg-[#f3f5f8]";
  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-[#e3e7ee] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]",
        view.url && "h-[75dvh] min-h-[460px] lg:sticky lg:top-4 lg:h-[calc(100dvh-2rem)]",
      )}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-[#e3e7ee] px-6 py-4 sm:px-8">
        <h2 className="min-w-0 flex-1 text-lg font-semibold">Job description</h2>
        {view.url && jd.viewUrl && (
          <a className={action} href={jd.viewUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="h-4 w-4" /> Open
          </a>
        )}
      </div>
      {view.blocks ? (
        <div className="px-6 py-6 sm:px-8">
          {view.blocks.map((b, i) => (
            <JdBlock key={i} block={b} />
          ))}
        </div>
      ) : view.url ? (
        <iframe
          title="Job description"
          src={`${view.url}#view=FitH&toolbar=0&navpanes=0`}
          className="min-h-0 w-full flex-1 border-0 bg-[#e9edf2]"
        />
      ) : (
        <p className="px-6 py-6 text-sm text-[#55607a] sm:px-8">
          {view.failed ? (
            <>
              The job description could not be shown here.{" "}
              <a className="font-medium text-[var(--t)] underline" href={jd.downloadUrl}>
                Download the document
              </a>{" "}
              to read it.
            </>
          ) : (
            "Loading the job description…"
          )}
        </p>
      )}
    </section>
  );
}

/** One block of the job description's text: a heading, a paragraph, a bullet list or a table. */
function JdBlock({ block }) {
  if (block.type === "heading")
    return (
      <h3 className="mt-7 mb-2.5 flex items-center gap-2.5 text-base font-semibold first:mt-0">
        <span className="h-4 w-1 shrink-0 rounded-full bg-[var(--t)]" />
        {block.text}
      </h3>
    );
  if (block.type === "list")
    return (
      <ul className="mt-2 space-y-2">
        {block.items.map((item, i) => (
          <li key={i} className="flex gap-3 text-sm leading-relaxed text-[#3a4558]">
            <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--t)]" />
            <span className="min-w-0 break-words">{item}</span>
          </li>
        ))}
      </ul>
    );
  if (block.type === "table") {
    const width = block.rows[0]?.length ?? 0;
    // Label and value side by side (one or two pairs a row) read best as a list of details.
    if (width === 2 || width === 4) {
      const pairs = block.rows.flatMap((r) => (width === 4 ? [r.slice(0, 2), r.slice(2)] : [r]));
      return (
        <dl className="mt-3 grid grid-cols-1 overflow-hidden rounded-lg border border-[#e3e7ee] first:mt-0 sm:grid-cols-2">
          {pairs
            .filter(([k, v]) => k || v)
            .map(([k, v], i) => (
              <div key={i} className="-mt-px -ml-px border-t border-l border-[#e3e7ee] px-4 py-3">
                <dt className="text-xs tracking-wide text-[#6b7686] uppercase">{k}</dt>
                <dd className="mt-0.5 text-sm font-medium break-words">{v}</dd>
              </div>
            ))}
        </dl>
      );
    }
    return (
      <div className="mt-3 overflow-x-auto rounded-lg border border-[#e3e7ee] first:mt-0">
        <table className="w-full border-collapse text-left text-sm">
          <tbody>
            {block.rows.map((row, i) => (
              <tr
                key={i}
                className={cn(
                  i > 0 && "border-t border-[#e3e7ee]",
                  i === 0 && "bg-[#f6f8fb] font-medium",
                )}
              >
                {row.map((cell, j) => (
                  <td key={j} className="px-4 py-2.5 align-top text-[#3a4558]">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <p className="mt-2.5 text-sm leading-relaxed break-words text-[#3a4558] first:mt-0">
      {block.text}
    </p>
  );
}

/** A titled part of the form; its fields sit two to a row on wide screens. */
function Group({ title, children }) {
  return (
    <div>
      <h3 className="mb-4 border-b border-[#e3e7ee] pb-2 text-xs font-semibold tracking-wide text-[#55607a] uppercase">
        {title}
      </h3>
      <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">{children}</div>
    </div>
  );
}

/** One labelled field, with its message when the answer is wrong. */
function Field({ name, label, help, required, error, children, group, full }) {
  const Label = group ? "div" : "label";
  return (
    <div
      id={`card-${name}`}
      role={group}
      aria-labelledby={group ? `label-${name}` : undefined}
      className={cn("min-w-0", full && "sm:col-span-2")}
    >
      <Label
        id={`label-${name}`}
        {...(group ? {} : { htmlFor: `apply-${name}` })}
        className="block text-[13px] font-medium break-words"
      >
        {label} {required && <span className="text-[#c62828]">*</span>}
      </Label>
      {help && <p className="mt-0.5 text-xs whitespace-pre-line text-[#6b7686]">{help}</p>}
      <div className="mt-1.5">{children}</div>
      {error && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[#c62828]">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      )}
    </div>
  );
}

const BOX =
  // The autofill rules keep Chrome's blue fill off a remembered answer, so every box looks the same.
  "block w-full rounded-md border bg-white px-3 py-2.5 text-base sm:text-sm outline-none placeholder:text-[#8a94a6] focus:border-[var(--t)] focus:ring-0 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--t)_18%,transparent)] [&:-webkit-autofill]:[-webkit-box-shadow:0_0_0_1000px_white_inset] [&:-webkit-autofill]:[-webkit-text-fill-color:#202124]";
const boxOf = (error) => cn(BOX, error ? "border-[#c62828]" : "border-[#cdd4df]");

function TextField({ name, label, help, required, error, value, onChange, long, full, ...input }) {
  return (
    <Field name={name} label={label} help={help} required={required} error={error} full={full}>
      <Box
        name={name}
        long={long}
        value={value}
        onChange={(v) => onChange(name, v)}
        error={error}
        {...input}
      />
    </Field>
  );
}

function Box({ name, long, value, onChange, error, ...input }) {
  const common = {
    id: `apply-${name}`,
    value: value ?? "",
    onChange: (e) => onChange(e.target.value),
    "aria-invalid": Boolean(error),
    className: cn(boxOf(error), long && "resize-y"),
    autoComplete: "off",
  };
  return long ? (
    <textarea
      rows={4}
      {...common}
      placeholder={input.placeholder}
      maxLength={input.maxLength}
      onBlur={input.onBlur}
    />
  ) : (
    <input {...common} {...input} />
  );
}

function Question({ q, value, onChange, error }) {
  const id = `apply-${q.id}`;
  const field = {
    full: true,
    name: q.id,
    label: q.label,
    help: q.description,
    required: q.required,
    error,
  };

  if (q.type === "choice" || q.type === "checkboxes") {
    const many = q.type === "checkboxes";
    const picked = many ? (value ?? []) : value;
    return (
      <Field {...field} group={many ? "group" : "radiogroup"}>
        <div className="space-y-2.5">
          {q.options.map((o, i) => (
            <label key={o} className="flex items-center gap-3 text-sm">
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
      </Field>
    );
  }
  if (q.type === "scale")
    return (
      <Field {...field} group="radiogroup">
        <div className="flex items-end gap-3 overflow-x-auto pb-1 text-sm">
          {q.minLabel && <span className="shrink-0">{q.minLabel}</span>}
          <div className="flex min-w-max flex-1 justify-around gap-3">
            {scalePoints(q).map((n, i) => (
              <label key={n} className="flex flex-col items-center gap-2">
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
      </Field>
    );
  return (
    <Field {...field}>
      {q.type === "dropdown" ? (
        <select
          id={id}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          className={boxOf(error)}
        >
          <option value="">Choose</option>
          {q.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <Box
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
    </Field>
  );
}

function ClearSelection({ onClick }) {
  return (
    <div className="mt-2 text-right">
      <button
        type="button"
        className="rounded px-2 py-1 text-xs font-medium text-[#55607a] hover:bg-black/5"
        onClick={onClick}
      >
        Clear selection
      </button>
    </div>
  );
}
