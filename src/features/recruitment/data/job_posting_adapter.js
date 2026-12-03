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
    company: value.company ?? null,
  };
}
export const branchesOf = (res) => listOf(res, ["items", "results", "branches", "data"]);

/* ------------------------------------ Location ------------------------------------ */
/** "Street, City, State, PIN". The street box often repeats the city or state, so each part is kept once. */
function addressText(r) {
  const seen = new Set();
  return [r?.address, r?.city, r?.state, r?.pincode]
    .flatMap((part) => String(part ?? "").split(","))
    .map((part) => part.trim())
    .filter((part) => {
      const key = part.toLowerCase();
      if (!part || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(", ");
}

/** Where the job is: the chosen branch's address, or the company's when no branch is chosen. Null when it has none. */
export function jobLocation({ company, branches }, branchId) {
  const source = branchId ? branches.find((b) => b.id === branchId) : company;
  const name = addressText(source);
  return name ? { id: `address:${source.id}`, name, source } : null;
}

const same = (a, b) =>
  String(a ?? "")
    .trim()
    .toLowerCase() === b.trim().toLowerCase();
const locationName = (name) => name.slice(0, 150);

/** The Job Location named like the address, if there is one. */
export const findLocation = (rows, name) =>
  rows.find((l) => same(l.name, locationName(name)) && isActive(l)) ?? null;

/** Address -> body of a new Job Location. */
export const toLocationPayload = ({ name, source }) => ({
  name: locationName(name),
  address: String(source.address ?? "").slice(0, 500),
  city: source.city || source.state || name.split(",")[0].slice(0, 100),
  state: source.state ?? "",
  country: source.country || "India",
  postal_code: source.pincode ?? "",
  remote_work: "No",
  status: "Active",
});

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
  const url = new URL(new URL(applyLink).pathname, window.location.origin);
  url.searchParams.set("job", jobId);
  return url.href;
}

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

/** Interviews, offers and onboarding have no routes yet: a stage reached there is only in this browser. */
const isBrowserStage = (a) =>
  ["Interviewing", "Finalised", "Offered", "Onboarding"].includes(a.stage) ||
  (a.stage === "Rejected" && Boolean(a.interviews?.length || a.offerId));

/** API interview -> the row the interview screens show. */
const toInterview = (i) => ({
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
  interviewers: i.interviewer_emails ?? [],
  instructions: i.instructions ?? "",
  status: "Scheduled",
});

function interviewsOf(list, known) {
  const interviews = (list ?? []).map(toInterview);
  return { interviews, currentRound: interviews.at(-1)?.round ?? known?.currentRound ?? "" };
}

/** Schedule dialog -> body of the interview route. */
export const toInterviewBody = (f) => ({
  interview_round_id: f.roundId,
  interview_date: f.date,
  interview_time: f.time,
  place: f.place.trim(),
  interviewer_emails: splitEmails(f.interviewers),
  instructions: f.instructions.trim() || null,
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

/**
 * API record -> applicant row. A record without answers keeps the details already known. The stage is the backend's,
 * except for a later step taken in this browser while the backend's stage has not changed.
 */
export function toApplicantRow(r, known, companyId) {
  const name = r.full_name ?? r.candidate_name ?? "";
  const keepStage = Boolean(known && known.serverStage === r.status && isBrowserStage(known));
  const stage = keepStage ? known.stage : r.status;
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
        action: [shortlisted ? "Passed screening" : "Rejected", note].filter(Boolean).join(" — "),
      },
    ],
  };
}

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
        "We are pleased to inform you that you have passed the screening of your application. Our HR team will share your interview schedule with you.",
      ]
    : [
        `Thank you for your interest in ${position}${code ? ` (reference ${code})` : ""} and for the time you spent applying.`,
        "After careful review, we have decided not to move forward with your application. We wish you the very best in your job search.",
      ];
  return {
    subject: shortlisted
      ? `You have passed screening for ${jobTitle}`
      : `Update on your application for ${jobTitle}`,
    message: [
      `Dear ${name},`,
      ...middle,
      ["Best regards,", sender, company].filter(Boolean).join("\n"),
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
