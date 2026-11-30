// Adapter of the public apply page: field mapping only, no API calls and no state.
import { answerSnapshot, formOf } from "@/features/recruitment/data/application-form";

/** The shareable apply link of a job post. */
export const careerLink = (jobId) =>
  `${window.location.origin}/careers/${encodeURIComponent(jobId)}`;

export const CV_MAX_BYTES = 5 * 1024 * 1024;
export const CV_TYPES = [".pdf", ".doc", ".docx"];

export class CareersError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const num = (v) => (v === "" || v == null ? null : Number(v));
const localToday = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export function toCareersError(err) {
  const status = err.response?.status;
  const detail = err.response?.data?.detail ?? err.response?.data?.message;
  const text = Array.isArray(detail)
    ? detail.map((d) => d.msg).join(", ")
    : typeof detail === "string"
      ? detail
      : "";
  const code =
    { 404: "not_found", 409: "duplicate", 410: "closed", 429: "rate_limited" }[status] ?? "failed";
  return new CareersError(code, text || "Something went wrong. Please try again.");
}

/* ------------------------------------ Job: API / store -> UI ------------------------------------ */
export const fromApi = (j) => ({
  id: j.id,
  code: j.code ?? j.id,
  title: j.title,
  company: j.company_name ?? "",
  department: j.department_name ?? "",
  jobType: j.job_type ?? "",
  location: j.location ?? "",
  positions: j.openings ?? null,
  minExp: j.min_experience ?? null,
  maxExp: j.max_experience ?? null,
  minSalary: j.min_salary ?? null,
  maxSalary: j.max_salary ?? null,
  skills: j.skills ?? [],
  deadline: j.deadline ?? "",
  description: j.description ?? "",
  accepting: Boolean(j.accepting_applications),
  form: formOf(j.application_form),
});

export const isAccepting = (j) =>
  (j.status ?? "Open") === "Open" && (!j.deadline || j.deadline >= localToday());

// Only what a candidate may see — never spread the stored row (it also holds internal fields).
export const fromStore = (j, savedForm) => ({
  id: j.id,
  code: j.code || j.id,
  title: j.title,
  company: j.companyName ?? "",
  department: j.department ?? "",
  jobType: j.jobType ?? "",
  location: j.location ?? "",
  positions: num(j.positions),
  minExp: num(j.minExp),
  maxExp: num(j.maxExp),
  minSalary: num(j.minSalary),
  maxSalary: num(j.maxSalary),
  skills: String(j.skills ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  deadline: j.deadline ?? "",
  description: j.description ?? "",
  accepting: isAccepting(j),
  form: formOf(savedForm),
});

/* ------------------------------------ Application: UI -> API / store ------------------------------------ */
export function toApplicationFormData(form, answers, cv) {
  const body = new FormData();
  const fields = {
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    current_company: form.currentCompany.trim(),
    experience_years: form.experienceYears,
    current_ctc: form.currentCtc,
    expected_ctc: form.expectedCtc,
    notice_days: form.noticeDays,
    education: form.education.trim(),
    location: form.location.trim(),
    cover_note: form.coverNote.trim(),
    consent: "true",
  };
  Object.entries(fields).forEach(([k, v]) => v !== "" && body.append(k, v));
  form.skills.forEach((s) => body.append("skills", s));
  body.append("answers", JSON.stringify(answers));
  body.append("cv", cv);
  return body;
}

/** Applicant record kept in this browser until the apply route exists. */
export const toApplicant = (job, jobForm, form, answers, cvFile) => ({
  jobId: job.id,
  jobTitle: job.title,
  name: form.name.trim(),
  email: form.email.trim(),
  phone: form.phone.trim(),
  source: "Career Portal",
  currentCompany: form.currentCompany.trim(),
  experienceYears: Number(form.experienceYears) || 0,
  currentCtc: Number(form.currentCtc) || 0,
  expectedCtc: Number(form.expectedCtc) || 0,
  noticeDays: Number(form.noticeDays) || 0,
  skills: form.skills,
  education: form.education.trim(),
  location: form.location.trim(),
  coverNote: form.coverNote.trim(),
  cvFile,
  answers: answerSnapshot(jobForm, answers),
  selfApplied: true,
});
