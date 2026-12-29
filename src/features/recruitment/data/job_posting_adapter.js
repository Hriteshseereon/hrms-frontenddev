// Adapter between the job posting and application form APIs and the UI: field mapping only, no API calls and no state.
import { copyQuestion, formOf, hasOptions } from "@/features/recruitment/data/application-form";
import { listOf } from "@/features/employees/data/useEmployeeJobOptions";

/** Payload of a response, with or without the { data } envelope. */
export const bodyOf = (res) => res.data?.data ?? res.data;

/** One page of a list response: { items, total }. */
export function pageOf(res) {
  const items = listOf(res);
  return { items, total: res.data?.total ?? res.data?.data?.total ?? null };
}

export function apiErrorText(err, fallback = "Something went wrong. Please try again.") {
  const detail = err?.response?.data?.detail ?? err?.response?.data?.message;
  if (err?.response?.status === 403 && /module not enabled/i.test(String(detail)))
    return "The Recruitment module is not enabled for this company. Ask the Super Admin to enable it.";
  if (Array.isArray(detail))
    return detail
      .map((d) => [d.loc?.filter((x) => x !== "body").join(" "), d.msg].filter(Boolean).join(": "))
      .join("; ");
  if (typeof detail === "string") return detail;
  if (!err?.response) return "Could not reach the server. Please try again.";
  return fallback;
}

/* ------------------------------------ Job posting: API -> UI ------------------------------------ */
const STATUS = { open: "Open", on_hold: "On Hold", closed: "Closed" };
const text = (v) => (v == null ? "" : String(v));

/** API record → row. Only a detail record has skills, grade, summary and JD; a list record keeps the ones known. */
export function toRow(r, known, { companyId, orgId }) {
  const row = {
    ...(known ?? { skills: "", gradeId: "", grade: "", description: "", jdFile: "" }),
    source: "api",
    id: r.id,
    code: r.job_id ?? "",
    title: r.job_title ?? "",
    departmentId: r.department_id ?? "",
    department: r.department_name ?? "",
    jobTypeId: r.job_type_id ?? "",
    jobType: r.job_type ?? "",
    locationId: r.location_id ?? "",
    location: r.location ?? "",
    branchId: r.branch_id ?? "",
    branch: r.branch_name ?? "",
    positions: text(r.number_of_positions),
    priority: r.priority ?? "",
    minExp: text(r.min_experience),
    maxExp: text(r.max_experience),
    minSalary: text(r.min_salary),
    maxSalary: text(r.max_salary),
    deadline: r.application_deadline ?? "",
    status: STATUS[r.status] ?? r.status_label ?? "Open",
    applicantCount: r.applicants_count ?? 0,
    createdOn: text(r.created_at).slice(0, 10),
    updatedAt: text(r.updated_at),
    companyId,
    orgId,
  };
  if (!("required_skills" in r)) return row;
  return {
    ...row,
    skills: r.required_skills_text || (r.required_skills ?? []).join(", "),
    gradeId: r.grade_id ?? "",
    grade: r.grade_code ?? "",
    description: r.job_summary ?? "",
    jdFile: r.jd_file?.file_name ?? "",
    rounds: (r.interview_rounds ?? []).map((x) => ({ id: x.id, name: x.name })),
    roundIds: (r.interview_rounds ?? []).map((x) => x.id),
    companyName: r.company_name ?? "",
    detailOf: row.updatedAt,
  };
}

/* ------------------------------------ Job posting: UI -> API ------------------------------------ */
const EMPTY_FORM = {
  title: "",
  jobTypeId: "",
  departmentId: "",
  branchId: "",
  positions: "",
  priority: "",
  minExp: "",
  maxExp: "",
  minSalary: "",
  maxSalary: "",
  deadline: "",
  skills: "",
  description: "",
  gradeId: "",
  roundIds: [], // sent as "id1,id2", first round first
};
/** Form key → API field. */
const API_FIELD = {
  title: "job_title",
  jobTypeId: "job_type_id",
  departmentId: "department_id",
  positions: "number_of_positions",
  priority: "priority",
  deadline: "application_deadline",
  minExp: "min_experience",
  maxExp: "max_experience",
  skills: "required_skills",
  minSalary: "min_salary",
  maxSalary: "max_salary",
  gradeId: "grade_id",
  description: "job_summary",
  roundIds: "interview_round_ids",
};

export const formOfJob = (job) =>
  Object.fromEntries(Object.entries(EMPTY_FORM).map(([k, v]) => [k, job?.[k] ?? v]));

/** Form -> API fields. Creating: everything filled in. Editing: only what changed (a blank clears the value). */
export function toFields(form, job) {
  const before = formOfJob(job);
  const fields = {};
  for (const [k, name] of Object.entries(API_FIELD)) {
    const value = String(form[k]).trim();
    if (job ? value !== String(before[k]).trim() : value) fields[name] = value;
  }
  return fields;
}

/** ATS score, the ATS screening run and the ATS columns are hidden for now: set to true to show them again. */
export const SHOW_ATS = false;

/** Single values -> API fields. */
export const locationField = (id) => ({ location_id: id });
export const jdField = (file) => ({ jd_file: file });
export const removeJdField = () => ({ remove_jd_file: "true" });
export const statusField = (status) => ({ status });
export const titleField = (title) => ({ job_title: title });

export const toFormData = (fields) => {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => v != null && fd.append(k, v));
  return fd;
};

export const branchParams = (branchId) => (branchId ? { branch_id: branchId } : undefined);

/* ------------------------------------ Dropdowns: API -> UI ------------------------------------ */
const isActive = (r) => !r.status || String(r.status).toLowerCase() === "active";

/** Raw lists -> the options of the job form. */
export function toOptions(value, companyId) {
  const ofCompany = (r) => !companyId || !r.company_id || r.company_id === companyId;
  return {
    jobTypes: (value.jobTypes ?? []).filter(isActive),
    departments: (value.departments ?? [])
      .filter(ofCompany)
      .map((d) => ({ id: d.id, name: d.department_name })),
    // Rounds of the master; a round tied to one job (older data) is not offered to others.
    rounds: (value.rounds ?? [])
      .filter((r) => isActive(r) && !r.job_id)
      .map((r) => ({ id: r.id, name: r.name })),
    grades: (value.grades ?? [])
      .filter(isActive)
      .map((g) => ({ id: g.id, name: [g.grade_code, g.band].filter(Boolean).join(" · ") })),
    priorities: (Array.isArray(value.priorities) ? value.priorities : []).map((p) => ({
      id: p.value,
      name: p.label,
    })),
    branches: (value.branches ?? []).filter(isActive).filter(ofCompany),
    locations: (value.locations ?? []).filter(isActive).filter(ofCompany).map(toLocationOption),
  };
}
// The API calls a branch's name `name`; `branch_name` is what the recruitment screens read.
export const branchesOf = (res) =>
  listOf(res, ["items", "results", "branches", "data"]).map((b) => ({
    ...b,
    branch_name: b.name ?? b.branch_name ?? "",
  }));

/* ------------------------------------ Location ------------------------------------ */
/** Job Location master row -> option: "Name · City", the city left out when the name already has it. */
function toLocationOption(r) {
  const name = String(r.name ?? "").trim();
  const city = String(r.city ?? "").trim();
  const withCity = city && !name.toLowerCase().includes(city.toLowerCase());
  return { id: r.id, name: withCity ? `${name} · ${city}` : name, branchId: r.branch_id ?? "" };
}

/* ========================================================================== */
/* Application form of a job post                                             */
/* ========================================================================== */
/** Editor key -> API key of the applicant details. */
export const APPLICANT_FIELD = {
  location: "current_location",
  currentCompany: "current_company",
  education: "highest_education",
  experienceYears: "total_experience",
  noticeDays: "notice_period",
  currentCtc: "current_ctc",
  expectedCtc: "expected_ctc",
  skills: "skills",
  coverNote: "cover_note",
};
const QUESTION_TYPE = { short: "short_answer", choice: "multiple_choice" };
export const typeOf = (apiType) =>
  Object.keys(QUESTION_TYPE).find((k) => QUESTION_TYPE[k] === apiType) ?? "short";

/** Search params for the form of one job posting (a posting has at most one). */
export const formOfJobParams = (jobId) => ({ job_posting_id: jobId, page: 1, page_size: 1 });
export const formIdIn = (rows, jobId) => rows.find((r) => r.job_posting_id === jobId)?.id ?? null;

/** The API has no title, theme or confirmation message: they stay in this browser. */
export const localPart = (form) => ({
  title: form?.title ?? "",
  theme: form?.theme,
  confirmation: form?.confirmation ?? "",
});

/** API record -> editor form. */
export const toForm = (r, local) =>
  formOf({
    ...localPart(local),
    formId: r.id,
    active: r.status !== "inactive",
    description: r.description ?? "",
    fields: Object.fromEntries(
      Object.entries(APPLICANT_FIELD)
        .map(([k, api]) => [k, r.applicant_fields?.[api]])
        .filter(([, v]) => v),
    ),
    questions: [...(r.questions ?? [])]
      .sort((a, b) => a.display_order - b.display_order)
      .map((q) => {
        const options = [...(q.options ?? [])].sort((a, b) => a.display_order - b.display_order);
        return {
          id: q.id,
          label: q.question ?? "",
          description: q.description ?? "",
          type: typeOf(q.question_type),
          required: Boolean(q.is_required),
          options: options.map((o) => o.option_text),
          optionIds: options.map((o) => o.id),
        };
      }),
  });

/** A form kept in this browser only: its questions are new to the server. */
export const toDraft = (saved) =>
  formOf({ ...saved, formId: null, active: true, questions: saved.questions.map(copyQuestion) });

const toApplicantFields = (fields) =>
  Object.fromEntries(Object.entries(APPLICANT_FIELD).map(([k, api]) => [api, fields[k]]));

const toQuestionOptions = (q) =>
  q.options.map((text, i) => ({
    option_text: text,
    ...(q.optionIds?.[i] ? { id: q.optionIds[i] } : {}),
  }));

const toNewQuestion = (q, order) => ({
  question: q.label,
  description: q.description || null,
  question_type: QUESTION_TYPE[q.type],
  ...(hasOptions(q.type) ? { options: q.options.map((text) => ({ option_text: text })) } : {}),
  is_required: q.required,
  display_order: order,
});

/** Editor form -> body of POST. */
export const toFormCreate = (jobId, form) => ({
  job_posting_id: jobId,
  description: form.description || null,
  applicant_fields: toApplicantFields(form.fields),
  questions: form.questions.map((q, i) => toNewQuestion(q, i + 1)),
});

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Editor form -> body of PUT: only what differs from `saved` (the form as the server has it), or null when nothing does.
 * Questions are never removed by PUT; they are deleted with their own call.
 */
export function toFormUpdate(form, saved) {
  const body = {};
  if (form.description !== saved.description) body.description = form.description;
  if (form.active !== saved.active) body.status = form.active ? "Active" : "Inactive";

  const fields = Object.entries(APPLICANT_FIELD).filter(
    ([k]) => form.fields[k] !== saved.fields[k],
  );
  if (fields.length)
    body.applicant_fields = Object.fromEntries(fields.map(([k, api]) => [api, form.fields[k]]));

  const questions = form.questions.flatMap((q, i) => {
    const at = saved.questions.findIndex((s) => s.id === q.id);
    if (at < 0) return [toNewQuestion(q, i + 1)];
    const old = saved.questions[at];
    const diff = {};
    if (q.label !== old.label) diff.question = q.label;
    if (q.description !== old.description) diff.description = q.description;
    if (q.required !== old.required) diff.is_required = q.required;
    if (q.type !== old.type) diff.question_type = QUESTION_TYPE[q.type];
    const optionsChanged =
      !sameList(q.options, old.options) || !sameList(q.optionIds ?? [], old.optionIds ?? []);
    if (optionsChanged || q.type !== old.type)
      diff.options = hasOptions(q.type) ? toQuestionOptions(q) : [];
    if (at !== i) diff.display_order = i + 1;
    return Object.keys(diff).length ? [{ id: q.id, ...diff }] : [];
  });
  if (questions.length) body.questions = questions;
  return Object.keys(body).length ? body : null;
}

/* ========================================================================== */
/* Application link of a job post                                             */
/* ========================================================================== */
/** API record -> the link, or "" when it is not a usable web address. */
export function toApplyLink(r) {
  try {
    const { protocol, href } = new URL(r?.application_link);
    return protocol === "https:" || protocol === "http:" ? href : "";
  } catch {
    return "";
  }
}

/**
 * The link HR shares: the backend's path on this site. Its domain is made from the branch or company name and can be a
 * stranger's website. The job id is added because JOB-001 alone does not identify a job.
 */
export function toShareLink(applyLink, jobId) {
  const given = new URL(applyLink);
  // `python run.py --share`: the backend's link is the public tunnel to this computer, which opens from anywhere.
  const url = given.hostname.endsWith(".trycloudflare.com")
    ? given
    : new URL(given.pathname, window.location.origin);
  url.searchParams.set("job", jobId);
  return url.href;
}

/** The career page link of a job -> the link of its form in the Google Forms style (the same job, the other page). */
export const toFormLink = (shareLink) => shareLink.replace("/careers/apply/", "/careers/form/");

/**
 * The job an application link (/careers/apply/<job-title>/JOB-001) belongs to, or null. Two companies can have the same
 * path, so the domain decides between them.
 */
export function findByApplyLink(jobs, { hostname, pathname }) {
  const path = pathname.replace(/\/+$/, "");
  const found = jobs
    .filter((j) => j.applyLink)
    .map((j) => ({ job: j, url: new URL(j.applyLink) }))
    .filter(({ url }) => url.pathname === path);
  const match = found.find(({ url }) => url.hostname === hostname);
  return (match ?? (found.length === 1 ? found[0] : null))?.job ?? null;
}

/* ========================================================================== */
/* Candidates applied (applications of a job post)                            */
/* ========================================================================== */
/** Search params of one page. Oldest first: an application arriving between two pages cannot shift the next page. */
export const applicationPageParams = (page) => ({
  page,
  page_size: 100,
  sort_by: "applied_date",
  sort_order: "asc",
});

const localDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return text(iso).slice(0, 10);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** Numbers a candidate may leave blank: row key -> API key of the details. */
const OPTIONAL_NUMBER = {
  experienceYears: "total_experience",
  noticeDays: "notice_period",
  currentCtc: "current_ctc",
  expectedCtc: "expected_ctc",
};

/** API status of an interview -> [status, result] as the interview screens show them. */
const INTERVIEW_STATUS = {
  scheduled: ["Scheduled"],
  hold: ["On hold", "Hold"],
  passed: ["Completed", "Passed"],
  rejected: ["Completed", "Rejected"],
};

const OUTCOME_TEXT = { pass: "Passed", hold: "Hold", reject: "Rejected" };

/** One saved evaluation of an interview. */
const toEvaluation = (r) => ({
  result: OUTCOME_TEXT[r.outcome] ?? r.outcome,
  feedback: r.feedback,
  percent: r.percent,
  marks: r.scores.map((s) => ({
    name: s.name,
    score: s.score,
    max: s.max_score,
    weight: s.weight,
  })),
  scoreText: r.scores.map((s) => `${s.name} ${s.score}/${s.max_score}`).join(", "),
  completedOn: localDate(r.evaluated_at),
  completedBy: r.evaluated_by,
});

/** API interview -> the row the interview screens show. */
const toInterview = (i) => {
  const [status, result] = INTERVIEW_STATUS[i.status] ?? ["Scheduled"];
  return {
    id: i.id,
    roundId: i.round_id,
    round: i.round_name,
    roundNumber: i.round_number,
    totalRounds: i.total_rounds,
    type: `Round ${i.round_number} of ${i.total_rounds}`,
    mode: "In-person",
    date: i.date,
    time: i.time,
    venue: i.place,
    link: "",
    panel: (i.interviewer_emails ?? []).join(", "),
    instructions: i.instructions ?? "",
    status,
    ...(i.result && status !== "Scheduled" ? toEvaluation(i.result) : {}),
    result: status === "Scheduled" ? undefined : result,
    earlier: (i.earlier ?? []).map(toEvaluation),
  };
};

function interviewsOf(list, known) {
  const interviews = (list ?? []).map(toInterview);
  const cleared = interviews.filter((i) => i.result === "Passed").at(-1);
  return {
    interviews,
    currentRound: interviews.at(-1)?.round ?? known?.currentRound ?? "",
    ...(cleared ? { finalisedOn: cleared.completedOn, finalisedBy: cleared.completedBy } : {}),
  };
}

/** The interview of a candidate that still waits for a pass or reject. */
export const openInterview = (a) =>
  a.interviews?.find((i) => i.roundId && (i.status === "Scheduled" || i.status === "On hold"));

/** The job's first round the candidate has not passed; `except` counts as passed too. */
export function nextRoundOf(rounds, interviews, except) {
  const done = new Set(interviews.filter((i) => i.result === "Passed").map((i) => i.roundId));
  return rounds.find((r) => r.id !== except && !done.has(r.id));
}

/** Date, time, place and interviewers of a schedule form -> API fields. */
const slotBody = (f) => ({
  interview_date: f.date,
  interview_time: f.time,
  place: f.place.trim(),
  interviewer_emails: splitEmails(f.interviewers),
  instructions: f.instructions.trim() || null,
});
/** Schedule dialog -> body of the interview route. */
export const toInterviewBody = (f) => ({
  interview_round_id: f.roundId,
  ...slotBody(f),
  reschedule: f.reschedule,
});
export const splitEmails = (value) => [
  ...new Set(
    String(value)
      .split(/[,;\s]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  ),
];

/** API record -> applicant row. A record without answers keeps the details already known. The stage is the backend's. */
export function toApplicantRow(r, known, companyId) {
  const name = r.full_name ?? r.candidate_name ?? "";
  const stage = r.status;
  const row = {
    noticeDays: 0,
    currentCtc: 0,
    expectedCtc: 0,
    currentCompany: "",
    location: "",
    coverNote: "",
    answers: [],
    interviews: [],
    currentRound: "",
    history: [
      {
        at: localDate(r.submitted_at ?? r.applied_date),
        by: "Candidate",
        action: "Applied via Career Portal",
      },
    ],
    ...known,
    api: true,
    selfApplied: true,
    id: r.id,
    code: r.application_reference,
    companyId,
    jobId: r.job_posting_id,
    jobTitle: r.job_title ?? "",
    name,
    email: r.email ?? "",
    phone: r.mobile_number ?? "",
    source: "Career Portal",
    skills: r.skills ?? [],
    experienceYears: Number(r.total_experience ?? r.experience) || 0,
    education: r.highest_education ?? r.education ?? "",
    cvFile: r.cv?.file_name ?? "",
    appliedOn: localDate(r.submitted_at ?? r.applied_date),
    stage,
    serverStage: r.status,
    // The list and the details leave `interviews` out when there is none.
    ...("interviews" in r || "answers" in r ? interviewsOf(r.interviews, known) : {}),
    // Left over from before these were the backend's: a score worked out here, or a decision it does not have.
    ats: known?.ats?.server ? known.ats : undefined,
    shortlist: stage === "Applied" ? undefined : known?.shortlist,
    rejectedReason: stage === "Rejected" ? known?.rejectedReason : undefined,
  };
  if (!("answers" in r)) return row;
  return {
    ...row,
    // Only the details carry the remark, so they are read again once a candidate is rejected.
    ...(stage === "Rejected" && r.rejection_remarks ? { rejectedReason: r.rejection_remarks } : {}),
    detailStage: r.status,
    ...Object.fromEntries(
      Object.entries(OPTIONAL_NUMBER).map(([k, api]) => [k, Number(r[api]) || 0]),
    ),
    blank: Object.keys(OPTIONAL_NUMBER).filter((k) => r[OPTIONAL_NUMBER[k]] == null),
    currentCompany: r.current_company ?? "",
    location: r.current_location ?? "",
    coverNote: r.cover_note ?? "",
    answers: [...r.answers]
      .sort((a, b) => a.display_order - b.display_order)
      .filter((x) => x.answer)
      .map((x) => ({ id: x.id, question: x.question, answer: [x.answer] })),
    detailed: true,
  };
}

/** Reply of Shortlist / Reject -> row, noting who did it and when. */
export function toDecidedRow(r, known, companyId, by, remark) {
  const row = toApplicantRow(r, known, companyId);
  const on = localDate(new Date().toISOString());
  const shortlisted = r.status === "Shortlisted";
  const note = r.remarks || remark;
  return {
    ...row,
    ...(shortlisted ? { shortlist: { by, how: "Manual", on } } : {}),
    ...(note ? { rejectedReason: note } : {}),
    history: [
      ...row.history,
      {
        at: on,
        by,
        action: [shortlisted ? "Moved to Screening" : "Rejected", note].filter(Boolean).join(" — "),
      },
    ],
  };
}

/**
 * The one mailbox candidate e-mails go out from: "app" = the company Outlook mailbox (Microsoft 365), "gmail" = the
 * Gmail SMTP mailbox. The server must have that mailbox set up in its .env (MS_* for Outlook, EMAIL_* for Gmail).
 */
export const MAIL_VIA = "app";

/** `mail` ({ subject, message, via }) is given when the backend should e-mail the candidate. */
const mailBody = (mail) => ({
  send_email: true,
  subject: mail.subject.trim(),
  message: mail.message.trim(),
  email_provider: mail.via === "gmail" ? "gmail" : "outlook",
});
export const toRejectBody = (remark, mail) => ({
  remarks: remark,
  ...(mail ? mailBody(mail) : {}),
});
export const toShortlistBody = (mail) => (mail ? mailBody(mail) : null);

/** Reply of Pass screening / Reject -> what happened to the e-mail. */
export const toMailResult = (r) => ({ queued: r.email_queued === true, to: r.email_to ?? "" });

export const toShortlistingBody = (cutoff, jobId) => ({
  cut_off_score: cutoff,
  ...(jobId ? { job_posting_id: jobId } : {}),
});

/** One scored application -> the score shown on its row. */
export function toAts(r, cutoff) {
  const matched = r.matched_skills ?? [];
  const missing = r.missing_skills ?? [];
  const asked = matched.length + missing.length;
  return {
    server: true,
    score: r.ats_score,
    remarks: asked ? `${matched.length} of ${asked} required skills` : `At or above ${cutoff}`,
    reasons: [
      matched.length && `Skills matched: ${matched.join(", ")}`,
      missing.length && `Skills missing: ${missing.join(", ")}`,
      r.experience != null && `Experience: ${r.experience} yrs`,
    ].filter(Boolean),
    ranAt: localDate(new Date().toISOString()),
  };
}

/* ========================================================================== */
/* Candidate e-mail (a draft that HR sends)                                   */
/* ========================================================================== */
/** The ready-written e-mail of a decision. The rejection remark is internal and is never part of it. */
export function toDecisionMail({ name, jobTitle, code }, { company, sender }, shortlisted) {
  const position = `the ${jobTitle} position${company ? ` at ${company}` : ""}`;
  const middle = shortlisted
    ? [
        `Thank you for applying for ${position}${code ? ` (reference ${code})` : ""}.`,
        "We are pleased to inform you that, after a careful review of your application, your profile has been shortlisted for the next stage of our selection process.",
        "Our Talent Acquisition team will shortly share the interview schedule and related details with you. In the meantime, we request you to keep an eye on your inbox and keep an updated copy of your resume ready.",
        "We appreciate your interest in building your career with us and wish you the very best.",
      ]
    : [
        `Thank you for your interest in ${position}${code ? ` (reference ${code})` : ""} and for the time and effort you invested in the application process.`,
        "After careful consideration of your profile against the requirements of the role, we regret to inform you that you have not been shortlisted for this position.",
        "This decision does not diminish your skills and achievements. We received a number of strong applications, and we will keep your profile on record for suitable opportunities in the future.",
        "We sincerely appreciate your interest in joining us and wish you every success in your career.",
      ];
  return {
    subject: shortlisted
      ? `Application Shortlisted - ${jobTitle}${company ? ` | ${company}` : ""}`
      : `Application Status - ${jobTitle}${company ? ` | ${company}` : ""}`,
    message: [
      `Dear ${name},`,
      ...middle,
      ["Best regards,", sender, "Talent Acquisition Team", company]
        .filter(Boolean)
        .join("\n"),
    ].join("\n\n"),
  };
}

/** Link that opens the e-mail ready to send, in Gmail or in the computer's mail app. */
export function toMailLink(via, to, { subject, message }) {
  if (via === "gmail")
    return `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body: message })}`;
  // Everything is encoded, so an address cannot add recipients or other fields.
  const address = encodeURIComponent(to).replace(/%40/g, "@");
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message.replace(/\n/g, "\r\n"))}`;
}

/* ========================================================================== */
/* Interview results                                                          */
/* ========================================================================== */
/**
 * Where an online candidate stands in the job's rounds, or null outside them:
 * { label, detail, next } with `next` the round waiting to be scheduled.
 */
export function interviewProgress(a, rounds = []) {
  if (!a.api || a.stage !== "Interviewing" || !a.interviews?.length) return null;
  const open = openInterview(a);
  if (open) {
    const over = new Date(`${open.date}T${open.time}:00+05:30`) <= new Date();
    const state = open.status === "On hold" ? "on hold" : over ? "awaiting result" : "scheduled";
    return {
      label: `Round ${open.roundNumber} ${state}`,
      detail: `${open.round} · ${open.date} ${open.time}`,
    };
  }
  const cleared = a.interviews.filter((i) => i.result === "Passed").at(-1);
  const next = nextRoundOf(rounds, a.interviews);
  const number = next ? rounds.indexOf(next) + 1 : (cleared?.roundNumber ?? 0) + 1;
  return {
    label: `Round ${number} to schedule`,
    detail: [cleared && `${cleared.round} cleared`, next && `next: ${next.name}`]
      .filter(Boolean)
      .join(" · "),
    next: next?.name,
  };
}

/** Every round of a candidate's job with its interview (null while not scheduled), in order. */
export function roundsReport(a, rounds = []) {
  const done = a.interviews.map((i) => ({ key: i.id, number: i.roundNumber, name: i.round, i }));
  const scheduled = new Set(a.interviews.map((i) => i.roundId));
  const waiting =
    a.stage === "Interviewing"
      ? rounds
          .map((r, n) => ({ key: r.id, number: n + 1, name: r.name, i: null }))
          .filter((r) => !scheduled.has(r.key))
      : [];
  const percents = a.interviews.map((i) => i.percent).filter((v) => v != null);
  return {
    rows: [...done, ...waiting],
    average: percents.length
      ? Math.round(percents.reduce((t, v) => t + v, 0) / percents.length)
      : null,
  };
}

export const toRoundParameter = (r) => ({
  id: r.id,
  name: r.name,
  description: r.description ?? "",
  weight: Number(r.weight),
  max: r.max_score,
  mandatory: r.mandatory,
});

/** Weighted score of what is ticked so far, 0-100, or null. The server works out the saved one. */
export function scorePercent(parameters, scores) {
  const scored = parameters.filter((p) => scores[p.id]);
  const weight = scored.reduce((t, p) => t + p.weight, 0);
  if (!weight) return null;
  return Math.round(
    (scored.reduce((t, p) => t + (scores[p.id] / p.max) * p.weight, 0) / weight) * 100,
  );
}

/** Evaluation form -> body. `next` schedules the following round; `mail` e-mails a rejection. */
export const toResultBody = (f) => ({
  outcome: f.outcome,
  feedback: f.feedback.trim(),
  scores: Object.entries(f.scores).map(([parameter_id, score]) => ({ parameter_id, score })),
  ...(f.next ? { next_interview: slotBody(f.next) } : {}),
  ...(f.mail ? mailBody(f.mail) : {}),
});

/* ------------------------------------ Offer letter and onboarding details ------------------------------------ */
export const OFFER_STATUS = {
  sent: "Waiting for the candidate's answer",
  accepted: "Accepted — the candidate is filling in the details",
  declined: "Declined by the candidate",
  submitted: "Details submitted — please check them",
  changes_requested: "Changes requested from the candidate",
  verified: "Details verified",
  onboarded: "Onboarded as an employee",
};

/** The remark the server stores when a candidate declines; HR may then make a new offer. */
export const declinedOffer = (a) =>
  Boolean(a.api && a.stage === "Rejected" && /^Offer declined/.test(a.rejectedReason ?? ""));

/** The applicant has an offer, or is ready for one. */
export const hasOffer = (a) =>
  Boolean(a.api && (["Offered", "Onboarding", "Onboarded"].includes(a.stage) || declinedOffer(a)));

const inrPlain = (n) => `₹ ${Number(n).toLocaleString("en-IN")}`;

/** Master data pay grade row -> { code, band, min, max }, the CTC range an offer must lie in. */
export const toDesignation = (d) => ({
  id: d.id,
  name: d.designation_name ?? "",
  departmentId: d.department_id ?? "",
  department: d.department_name ?? "",
});

export const toGrade = (g) => ({
  code: g.grade_code,
  band: g.band ?? "",
  min: Number(g.minimum_ctc),
  max: Number(g.maximum_ctc),
});

export const isoDay = (daysAhead = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return localDate(d.toISOString());
};

export const toOffer = (r) => ({
  status: r.status,
  stage: r.stage,
  designation: r.designation,
  designationId: r.designation_id ?? "",
  departmentId: r.department_id ?? "",
  company: r.company_name,
  ctc: r.annual_ctc,
  grade: r.grade_code ?? "",
  structure: r.salary_structure_name ?? "",
  breakup: r.salary_breakup ?? [],
  joining: r.joining_date,
  location: r.work_location,
  validUntil: r.valid_until,
  email: r.candidate_email,
  sentOn: localDate(r.sent_at),
  respondedOn: r.responded_at ? localDate(r.responded_at) : "",
  signature: r.signature ?? "",
  declineReason: r.decline_reason ?? "",
  submittedOn: r.details_submitted_at ? localDate(r.details_submitted_at) : "",
  reviewNote: r.review_note ?? "",
  verifiedOn: r.verified_at ? localDate(r.verified_at) : "",
  verifiedBy: r.verified_by ?? "",
  // Every box of the candidate's form, blank ones too, so HR sees what was left empty.
  fields: Object.entries(r.field_labels).map(([key, label]) => ({
    key,
    label,
    value: String(r.fields[key] ?? ""),
  })),
  previous: r.previous_employments,
  educations: r.educations ?? [],
  documents: r.documents.map((d) => ({
    key: d.doc_key,
    label: d.label,
    file: d.file_name,
    status: d.status,
    note: d.note ?? "",
  })),
  missing: r.missing,
});

/** The offer form: from the offer already made, else from the job and the application. */
export const offerForm = (a, job, companyName, offer) =>
  offer
    ? {
        designation: offer.designation,
        departmentId: offer.departmentId || (job?.departmentId ?? ""),
        designationId: offer.designationId,
        company: offer.company,
        grade: offer.grade,
        structureId: "",
        ctc: String(offer.ctc),
        joining: offer.joining,
        location: offer.location,
        validUntil: offer.validUntil,
      }
    : {
        designation: job?.title ?? a.jobTitle,
        departmentId: job?.departmentId ?? "",
        designationId: "",
        company: companyName ?? "",
        grade: job?.grade ?? "",
        structureId: "",
        ctc: a.expectedCtc ? String(a.expectedCtc) : "",
        joining: isoDay(30),
        location: job?.branch || job?.location || "",
        validUntil: isoDay(7),
      };

/** The first problem of each box of the offer form (the server checks the same). */
export function offerErrors(f, grade) {
  const e = {};
  for (const key of ["company", "location"]) if (f[key].trim().length < 2) e[key] = "Required";
  if (!f.departmentId) e.departmentId = "Select the department";
  if (!f.designationId) e.designationId = "Select the designation";
  if (!f.grade) e.grade = "Select the pay grade";
  if (!f.structureId) e.structureId = "Select the salary structure";
  // The grade's range comes first: an amount far above it gets the range message, not a format one.
  if (!(Number(f.ctc) > 0)) e.ctc = "Enter the yearly amount in rupees";
  else if (grade && (Number(f.ctc) < grade.min || Number(f.ctc) > grade.max))
    e.ctc = `For ${grade.code} the annual CTC must be between ${inrPlain(grade.min)} and ${inrPlain(grade.max)}`;
  else if (!/^\d{1,12}(\.\d{1,2})?$/.test(f.ctc.trim())) e.ctc = "Enter the yearly amount in rupees";
  if (!f.validUntil) e.validUntil = "Required";
  else if (f.validUntil < isoDay()) e.validUntil = "Cannot be in the past";
  else if (f.validUntil > isoDay(90)) e.validUntil = "At most 90 days from today";
  if (!f.joining) e.joining = "Required";
  else if (f.joining < isoDay()) e.joining = "Cannot be in the past";
  else if (f.joining > isoDay(365)) e.joining = "At most a year from today";
  else if (f.validUntil && f.joining < f.validUntil)
    e.joining = "Cannot be before the last day to answer";
  return e;
}

export const toOfferBody = (f) => ({
  designation_id: f.designationId,
  grade_code: f.grade,
  salary_structure_id: f.structureId,
  annual_ctc: f.ctc.trim(),
  joining_date: f.joining,
  work_location: f.location.trim(),
  valid_until: f.validUntil,
});

/** `rejected` is { documentKey: what is wrong } of the documents to upload again. */
export const toReviewBody = (action, note, rejected = {}, sendEmail = true) => ({
  action,
  note: note?.trim() || null,
  documents: Object.entries(rejected).map(([doc_key, text]) => ({ doc_key, note: text.trim() })),
  send_email: sendEmail,
});

/* ------------------------------------ Verified candidate -> employee onboarding form ------------------------------------ */
/** Box of the employee onboarding form -> field the candidate sent. */
const EMPLOYEE_BOX = {
  firstName: "first_name",
  lastName: "last_name",
  dob: "date_of_birth",
  religion: "religion",
  fatherSpouse: "father_spouse_name",
  placeOfBirth: "place_of_birth",
  identificationMark: "identification_mark",
  personalEmail: "personal_email",
  phone: "phone",
  whatsapp: "whatsapp_number",
  emergencyName: "emergency_contact_name",
  emergencyPhone: "emergency_contact_phone",
  emergencyRelation: "emergency_contact_relationship",
  currentAddress: "current_address",
  permanentAddress: "permanent_address",
  linkedin: "linkedin_url",
  github: "github_url",
  twitter: "twitter_url",
  website: "website_url",
  qualification: "qualification",
  institution: "institution",
  yearOfPassing: "year_of_passing",
  eduScore: "education_score",
  aadhaar: "aadhaar_number",
  pan: "pan_number",
  drivingLicence: "driving_license_number",
  passport: "passport_number",
  uan: "uan_number",
  esiNo: "esic_number",
  pfMemberId: "pf_member_id",
  nominee: "nominee_name",
  serviceBook: "service_book_number",
  familyDetails: "family_details",
  bankHolder: "bank_account_holder_name",
  bankName: "bank_name",
  accountNo: "bank_account_number",
  accountNo2: "bank_account_number",
  ifsc: "ifsc_code",
  bankBranch: "bank_branch",
};
/** Dropdowns of the form: left unset when the candidate chose nothing. */
const EMPLOYEE_CHOICE = {
  gender: "gender",
  maritalStatus: "marital_status",
  bloodGroup: "blood_group",
  nationality: "nationality",
  pensionScheme: "pension_scheme",
  accountType: "bank_account_type",
  payMode: "payment_mode",
};

/**
 * What the employee onboarding form starts with: the candidate's details, the joining date and CTC of the offer and
 * the job's company / branch. `documents` is [{ key, file }]; previous employments are numbered 1, 2, … as the form does.
 */
/** Boxes the onboarding form wants to start with a capital letter. */
const CAPITAL_FIRST = [
  "firstName",
  "lastName",
  "religion",
  "fatherSpouse",
  "placeOfBirth",
  "emergencyName",
  "emergencyRelation",
  "qualification",
  "institution",
  "nominee",
  "bankHolder",
  "bankName",
  "bankBranch",
];
const capitalFirst = (v) => v.replace(/^\p{L}/u, (letter) => letter.toUpperCase());

export function toOnboardingPrefill(offer, job, documents, post, branches = []) {
  const sent = offer.fields ?? {};
  const previous = offer.previous_employments ?? [];
  const position = new Map(previous.map((p, i) => [`prev${p.index}`, `prev${i + 1}`]));
  const init = {
    ...Object.fromEntries(Object.entries(EMPLOYEE_BOX).map(([box, k]) => [box, text(sent[k])])),
    ...Object.fromEntries(
      Object.entries(EMPLOYEE_CHOICE).map(([box, k]) => [box, sent[k] ? text(sent[k]) : undefined]),
    ),
    doj: offer.joining_date ?? "",
    // The offered designation: the form shows it and does not let it be changed.
    departmentId: post?.departmentId ?? "",
    designationId: post?.designationId ?? "",
    lockedDesignation: Boolean(post),
    ctc: offer.annual_ctc ? String(Math.round(offer.annual_ctc)) : "",
    experience: previous.map((p) => ({
      company: capitalFirst(text(p.company)),
      role: capitalFirst(text(p.role)),
      from: text(p.from),
      to: text(p.to),
      ctc: text(p.ctc),
      reason: capitalFirst(text(p.reason)),
    })),
  };
  CAPITAL_FIRST.filter((box) => init[box]).forEach((box) => {
    init[box] = capitalFirst(init[box]);
  });
  // The main education first, then the ones the candidate added.
  init.education = [sent, ...(offer.educations ?? [])]
    .map((e) => ({
      qualification: capitalFirst(text(e.qualification)),
      institution: capitalFirst(text(e.institution)),
      year: text(e.year_of_passing),
      score: text(e.education_score),
    }))
    .filter((e) => Object.values(e).some(Boolean));
  // The employee form takes no certificate per education: those of the added ones stay with the offer.
  const files = Object.fromEntries(
    documents.filter(({ key }) => !/^edu\d/.test(key)).map(({ key, file }) => {
      const [block, ...rest] = key.split("_");
      return [position.has(block) ? `${position.get(block)}_${rest.join("_")}` : key, file];
    }),
  );
  const companyId = job?.company_id ?? "";
  // The offer may be for another branch than the job post's: its work location is then that branch's name.
  const offered = branches.find(
    (b) => b.branch_name === offer.work_location && (!b.company_id || b.company_id === companyId),
  );
  // The offered branch: the form shows it and does not let it be changed.
  init.lockedBranch = Boolean(offered);
  return { init, files, companyId, branchId: offered?.id ?? job?.branch_id ?? "" };
}
