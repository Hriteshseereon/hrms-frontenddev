// Adapter of the public apply page: field mapping only, no API calls and no state.
import { formOf } from "@/features/recruitment/data/application-form";
import { APPLICANT_FIELD, typeOf } from "@/features/recruitment/data/job_posting_adapter";

/** The apply page in this app, used for HR's preview. The link to share comes from the backend (useApplyLink). */
export const careerLink = (jobId) =>
  `${window.location.origin}/careers/${encodeURIComponent(jobId)}`;

export class CareersError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/* ========================================================================== */
/* Candidate application form (public)                                        */
/* ========================================================================== */
const CODE = { 404: "not_found", 409: "conflict", 422: "invalid" };

export function toCareersError(err) {
  const detail = err.response?.data?.detail ?? err.response?.data?.message;
  const text = Array.isArray(detail)
    ? detail.map((d) => d.msg).join(", ")
    : typeof detail === "string"
      ? detail
      : "";
  return new CareersError(
    CODE[err.response?.status] ?? "failed",
    text || "Something went wrong. Please try again.",
  );
}

/** GET form -> the page. Fields missing from the reply are the hidden ones; skills are always required by the API. */
export function fromApi(r) {
  const asked = new Map((r.fields ?? []).map((f) => [f.key, f.required]));
  const mode = (api) => (!asked.has(api) ? "hidden" : asked.get(api) ? "required" : "optional");
  const types = r.cv_formats?.length ? r.cv_formats : ["PDF", "DOCX"];
  return {
    id: r.job_posting_id,
    code: r.job_id ?? "",
    title: r.job_title,
    company: r.company_name ?? "",
    branch: r.branch_name ?? "",
    location: r.location ?? "",
    department: r.department_name ?? "",
    jobType: r.job_type ?? "",
    positions: r.number_of_positions ?? "",
    experience: r.experience ?? "",
    skills: r.required_skills ?? [],
    jd: r.jd_file
      ? { name: r.jd_file.file_name, isPdf: /\.pdf$/i.test(r.jd_file.file_name) }
      : null,
    description: r.job_summary ?? "",
    deadline: r.application_deadline ?? "",
    declaration: r.declaration_text ?? "",
    cvTypes: types.map((t) => `.${t.replace(/^\./, "").toLowerCase()}`),
    cvMaxMb: r.cv_max_size_mb || 10,
    form: formOf({
      description: r.description ?? "",
      fields: {
        ...Object.fromEntries(Object.entries(APPLICANT_FIELD).map(([k, api]) => [k, mode(api)])),
        skills: "required",
      },
      questions: [...(r.questions ?? [])]
        .sort((a, b) => a.display_order - b.display_order)
        .map((q) => ({
          id: q.id,
          label: q.question,
          description: q.description ?? "",
          type: typeOf(q.question_type),
          required: q.is_required,
          options: (q.options ?? []).map((o) => o.option_text),
          optionIds: (q.options ?? []).map((o) => o.id),
        })),
    }),
  };
}

const toAnswer = (q, value) =>
  q.type === "choice"
    ? { question_id: q.id, option_id: q.optionIds[q.options.indexOf(value)] }
    : { question_id: q.id, answer: value.trim() };

/** The page -> POST body. Blank and hidden fields are not sent. `form` and `answers` are already validated. */
export function toApplicationFormData(job, form, answers, cv) {
  const body = new FormData();
  body.append("job_posting_id", job.id);
  body.append("full_name", form.name.trim());
  body.append("email", form.email.trim());
  body.append("mobile_number", form.phone.replace(/[\s-]/g, ""));
  for (const [k, api] of Object.entries(APPLICANT_FIELD)) {
    const value = String(form[k]).trim();
    if (value && job.form.fields[k] !== "hidden") body.append(api, value);
  }
  body.append("declaration", "true");
  const answered = job.form.questions.filter((q) => answers[q.id]?.trim());
  if (answered.length)
    body.append("answers", JSON.stringify(answered.map((q) => toAnswer(q, answers[q.id]))));
  body.append("cv_file", cv);
  return body;
}
