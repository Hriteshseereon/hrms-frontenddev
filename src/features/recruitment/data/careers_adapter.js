// Adapter of the public apply page: field mapping only, no API calls and no state.
import { formOf } from "@/features/recruitment/data/application-form";
import { cleanInput, liveInputError } from "@/features/employees/data/onboardingInputRules";
import { APPLICANT_FIELD, typeOf } from "@/features/recruitment/data/job_posting_adapter";

/** The apply page in this app, used for HR's preview. The link to share comes from the backend (useApplyLink). */
export const careerLink = (jobId) =>
  `${window.location.origin}/careers/${encodeURIComponent(jobId)}`;

/** The company's career page: its open jobs, each leading to its apply page. */
export const careersPagePath = (companyId) => `/careers?company=${encodeURIComponent(companyId)}`;

const slugOf = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "job";

/** The apply page of a job listed on the career page, named after the job; `company` leads back to the list. */
export const jobPagePath = (job, companyId) =>
  `/careers/apply/${slugOf(job.title)}/${encodeURIComponent(job.code || "job")}` +
  `?job=${encodeURIComponent(job.id)}&company=${encodeURIComponent(companyId)}`;

/** GET careers/jobs -> the career page. */
export const toCareerJobs = (r) => ({
  company: r.company_name ?? "",
  jobs: (r.items ?? []).map((j) => ({
    id: j.job_posting_id,
    code: j.job_id ?? "",
    title: j.job_title,
    summary: j.job_summary ?? "",
    deadline: j.application_deadline ?? "",
    postedOn: j.posted_on ?? "",
    branch: j.branch_name ?? "",
    location: j.location ?? "",
    department: j.department_name ?? "",
    jobType: j.job_type ?? "",
    positions: j.number_of_positions ?? "",
    experience: j.experience ?? "",
    skills: j.required_skills ?? [],
  })),
});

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

/* ========================================================================== */
/* Offer and onboarding details (the candidate's page)                         */
/* ========================================================================== */
/** Hands a file to the browser as a download; it is never opened as a page of this site. */
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const pick = (...values) => values.map((v) => (Array.isArray(v) ? v : [v, v]));

const amount = (v) => v.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");

/** The latest date of birth of an 18 year old. */
export const latestBirthDate = () => {
  const d = new Date();
  return `${d.getFullYear() - 18}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/*
 * The rules are those of the employee onboarding form (onboardingInputRules), so that what a candidate sends is accepted
 * there as it is. The onboarding form names its boxes differently from the API:
 */
const ONBOARDING_BOX = {
  first_name: "firstName",
  last_name: "lastName",
  date_of_birth: "dob",
  nationality: "nationality",
  religion: "religion",
  father_spouse_name: "fatherSpouse",
  place_of_birth: "placeOfBirth",
  personal_email: "personalEmail",
  phone: "phone",
  whatsapp_number: "whatsapp",
  emergency_contact_name: "emergencyName",
  emergency_contact_phone: "emergencyPhone",
  emergency_contact_relationship: "emergencyRelation",
  linkedin_url: "linkedin",
  github_url: "github",
  twitter_url: "twitter",
  website_url: "website",
  qualification: "edu1_qualification",
  institution: "edu1_institution",
  year_of_passing: "edu1_year",
  education_score: "edu1_score",
  aadhaar_number: "aadhaar",
  pan_number: "pan",
  driving_license_number: "drivingLicence",
  passport_number: "passport",
  uan_number: "uan",
  esic_number: "esiNo",
  pf_member_id: "pfMemberId",
  nominee_name: "nominee",
  bank_account_holder_name: "bankHolder",
  bank_name: "bankName",
  bank_account_number: "accountNo",
  bank_account_number_again: "accountNo2",
  ifsc_code: "ifsc",
  bank_branch: "bankBranch",
};
/** These are only checked, never rewritten while typed. */
const CHECK_ONLY = new Set(["date_of_birth", "linkedin_url", "github_url", "twitter_url", "website_url"]);

/** The keyboard a phone shows. */
export const FIELD_RULES = {
  ...Object.fromEntries(
    ["phone", "whatsapp_number", "emergency_contact_phone"].map((n) => [n, { mode: "tel" }]),
  ),
  ...Object.fromEntries(
    [
      "year_of_passing",
      "aadhaar_number",
      "uan_number",
      "esic_number",
      "bank_account_number",
      "bank_account_number_again",
    ].map((n) => [n, { mode: "numeric" }]),
  ),
};

/** Why a filled box is wrong, or "". An empty box is the business of "required". */
export function fieldProblem(name, value) {
  const text = value.trim();
  if (!text || name === "bank_account_number_again") return ""; // the form compares the two numbers itself
  if (name === "date_of_birth")
    return text <= latestBirthDate() && text >= "1900" ? "" : "You must be at least 18 years old";
  const box = ONBOARDING_BOX[name];
  return (box && liveInputError({ name: box, value: text }, true)) || "";
}

/** The value as the box holds it: capital first letter, only the characters it takes. */
export const typed = (name, value) =>
  ONBOARDING_BOX[name] && !CHECK_ONLY.has(name) ? cleanInput(ONBOARDING_BOX[name], value) : value;

/** What to say when a character just typed was not accepted, or "". */
export const droppedProblem = (name, raw) =>
  (ONBOARDING_BOX[name] &&
    !CHECK_ONLY.has(name) &&
    liveInputError({ name: ONBOARDING_BOX[name], value: raw })) ||
  "";

/** Company, role and reason start with a capital letter, as in onboarding. */
export const typedPrevious = (key, value) =>
  key === "ctc"
    ? amount(value)
    : ["company", "role", "reason"].includes(key)
      ? cleanInput(`prev1_${key}`, value)
      : value;

/** { key: problem } of one previous employment. */
export function previousProblems(row) {
  const found = {};
  const month = new Date().toISOString().slice(0, 7);
  if (!row.company.trim()) found.company = "Enter the company name, or remove";
  else if (!row.role.trim()) found.role = "Enter your role";
  if (row.from && row.from > month) found.from = "Cannot be in the future";
  if (row.to && row.to > month) found.to = "Cannot be in the future";
  else if (row.from && row.to && row.to < row.from) found.to = "Cannot be before the start";
  if (row.ctc.trim() && !/^\d{1,12}(\.\d{1,2})?$/.test(row.ctc.trim()))
    found.ctc = "Enter an amount";
  return found;
}

/** The sections of the details form; names are the API's (those of the employee onboarding form). */
export const DETAIL_SECTIONS = [
  {
    title: "Basic information",
    fields: [
      { name: "first_name" },
      { name: "last_name" },
      { name: "date_of_birth", type: "date" },
      { name: "gender", options: pick("Male", "Female", "Other", "Prefer not to say") },
      {
        name: "marital_status",
        options: pick(
          ["single", "Single"],
          ["married", "Married"],
          ["divorced", "Divorced"],
          ["widowed", "Widowed"],
        ),
      },
      { name: "blood_group", options: pick("A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-") },
      { name: "nationality" },
      { name: "religion" },
      { name: "father_spouse_name", max: 100 },
      { name: "place_of_birth", max: 100 },
      { name: "identification_mark", max: 200 },
    ],
  },
  {
    title: "Contact",
    fields: [
      { name: "personal_email", type: "email" },
      { name: "phone", type: "tel" },
      { name: "whatsapp_number", type: "tel" },
      { name: "emergency_contact_name", max: 100 },
      { name: "emergency_contact_phone", type: "tel" },
      { name: "emergency_contact_relationship", max: 50 },
    ],
  },
  {
    title: "Address",
    fields: [
      { name: "current_address", type: "area", max: 500 },
      { name: "permanent_address", type: "area", max: 500 },
    ],
  },
  {
    title: "Social profiles",
    fields: [
      { name: "linkedin_url" },
      { name: "github_url" },
      { name: "twitter_url" },
      { name: "website_url" },
    ],
  },
  {
    title: "Education",
    fields: [
      { name: "qualification", max: 120 },
      { name: "institution", max: 120 },
      { name: "year_of_passing", type: "number" },
      { name: "education_score", max: 20 },
    ],
  },
  {
    title: "Government IDs",
    fields: [
      { name: "aadhaar_number", hint: "12 digits", max: 14 },
      { name: "pan_number", hint: "ABCDE1234F", max: 10, upper: true },
      { name: "driving_license_number", max: 30, upper: true },
      { name: "passport_number", hint: "A1234567", max: 8, upper: true },
      { name: "uan_number", max: 20 },
      { name: "esic_number", max: 20 },
      { name: "pf_member_id", max: 30 },
    ],
  },
  {
    title: "Nomination",
    fields: [
      { name: "nominee_name", max: 100 },
      { name: "pension_scheme", options: pick("EPS", "NPS") },
      { name: "service_book_number", max: 30 },
      { name: "family_details", type: "area", max: 500 },
    ],
  },
  {
    title: "Salary account",
    fields: [
      { name: "bank_account_holder_name", max: 100 },
      { name: "bank_name", max: 150 },
      { name: "bank_account_number", hint: "6 to 18 digits", max: 18 },
      { name: "bank_account_number_again", label: "Re-enter account number", max: 18 },
      { name: "ifsc_code", hint: "ABCD0123456", max: 11, upper: true },
      { name: "bank_branch", max: 120 },
      {
        name: "bank_account_type",
        options: pick(["savings", "Savings"], ["current", "Current"], ["salary", "Salary"]),
      },
      { name: "payment_mode", options: pick("NEFT", "IMPS", "RTGS", "UPI", "Cheque") },
    ],
  },
];
const DETAIL_NAMES = DETAIL_SECTIONS.flatMap((s) => s.fields.map((f) => f.name)).filter(
  (name) => name !== "bank_account_number_again",
);

export const PREVIOUS_FIELDS = [
  ["company", "Company name"],
  ["role", "Role / designation"],
  ["from", "From", "month"],
  ["to", "To", "month"],
  ["ctc", "Annual CTC"],
  ["reason", "Reason for leaving"],
];
export const PREVIOUS_DOCUMENTS = [
  ["relieving_letter", "Relieving letter"],
  ["experience_letter", "Experience letter"],
  ["payslip_1", "Payslip 1"],
  ["payslip_2", "Payslip 2"],
  ["payslip_3", "Payslip 3"],
  ["form16", "Form 16"],
];
export const MAX_PREVIOUS = 5;

/** Educations added after the first one: [field of the API, label]. */
export const EDUCATION_FIELDS = [
  ["qualification", "Qualification"],
  ["institution", "Institution"],
  ["year_of_passing", "Year of passing"],
  ["education_score", "Score / grade"],
];
export const MAX_EDUCATIONS = 4;

/** { key: problem } of one added education. */
export function educationProblems(row) {
  const found = {};
  EDUCATION_FIELDS.forEach(([key]) => {
    const problem = fieldProblem(key, row[key]);
    if (problem) found[key] = problem;
  });
  if (!row.qualification.trim()) found.qualification = "Enter the qualification, or remove";
  return found;
}

export const IMAGE_DOCUMENTS = ["photo", "e_signature"];
export const acceptOf = (key) =>
  IMAGE_DOCUMENTS.includes(key) ? ".jpg,.jpeg,.png,.webp" : ".pdf,.jpg,.jpeg,.png";

/** Why a chosen file cannot be uploaded, or "". The server checks the content too. */
export function fileProblem(key, file) {
  const image = IMAGE_DOCUMENTS.includes(key);
  const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!acceptOf(key).split(",").includes(ext))
    return image ? "Choose a jpg, png or webp image" : "Choose a pdf, jpg or png file";
  if (!file.size) return "The file is empty";
  if (file.size > (image ? 2 : 5) * 1024 * 1024)
    return `The file must be ${image ? 2 : 5} MB or smaller`;
  return "";
}

export const toMyOffer = (r) => ({
  status: r.status,
  name: r.candidate_name,
  reference: r.reference,
  jobTitle: r.job_title,
  company: r.company_name,
  designation: r.designation,
  role: r.role,
  ctc: r.annual_ctc,
  joining: r.joining_date,
  location: r.work_location,
  validUntil: r.valid_until,
  signature: r.signature ?? "",
  reviewNote: r.review_note ?? "",
  canRespond: r.can_respond,
  canEdit: r.can_edit,
  fields: r.fields,
  masked: r.masked,
  labels: r.field_labels,
  required: r.required_fields,
  previous: r.previous_employments,
  educations: r.educations ?? [],
  documentLabels: r.document_labels,
  requiredDocuments: r.required_documents,
  documents: Object.fromEntries(
    r.documents.map((d) => [
      d.doc_key,
      { file: d.file_name, status: d.status, note: d.note ?? "" },
    ]),
  ),
  message: r.message ?? "",
});

export const toDetailValues = (offer) => ({
  ...Object.fromEntries(DETAIL_NAMES.map((n) => [n, typed(n, String(offer.fields[n] ?? ""))])),
  bank_account_number_again: "",
});
export const toPreviousRows = (offer) =>
  offer.previous.map((p) => ({
    index: p.index,
    ...Object.fromEntries(PREVIOUS_FIELDS.map(([k]) => [k, String(p[k] ?? "")])),
  }));

export const toEducationRows = (offer) =>
  offer.educations.map((e) => ({
    index: e.index,
    ...Object.fromEntries(EDUCATION_FIELDS.map(([k]) => [k, String(e[k] ?? "")])),
  }));

/** The multipart body of Save / Submit: every box, the previous employments and the newly chosen files. */
export function toDetailsFormData(values, previous, educations, files) {
  const fd = new FormData();
  // A box left empty clears the saved value, except for the hidden numbers, which are then kept.
  const SPACED = ["aadhaar_number", "uan_number"];
  DETAIL_NAMES.forEach((name) =>
    fd.append(name, SPACED.includes(name) ? values[name].replace(/\s+/g, "") : values[name].trim()),
  );
  fd.append("previous_employments_sent", "true");
  previous.forEach((row) =>
    PREVIOUS_FIELDS.forEach(([k]) => fd.append(`prev${row.index}_${k}`, row[k].trim())),
  );
  fd.append("educations_sent", "true");
  educations.forEach((row) =>
    EDUCATION_FIELDS.forEach(([k]) => fd.append(`edu${row.index}_${k}`, row[k].trim())),
  );
  const kept = new Set([
    ...previous.map((row) => `prev${row.index}`),
    ...educations.map((row) => `edu${row.index}`),
  ]);
  Object.entries(files)
    .filter(([key, file]) => file && (!/^(prev|edu)\d/.test(key) || kept.has(key.split("_")[0])))
    .forEach(([key, file]) => fd.append(key, file));
  return fd;
}

/** { field: message } of a refusal, and the text to show. */
export function toOfferError(err) {
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  const fields = Array.isArray(detail)
    ? Object.fromEntries(detail.map((d) => [d.loc?.at(-1), d.msg]))
    : {};
  const message = Array.isArray(detail)
    ? "Please correct the marked entries."
    : typeof detail === "string"
      ? detail
      : err?.response
        ? "Something went wrong. Please try again."
        : "Could not reach the server. Please try again.";
  return Object.assign(new Error(message), { fields, gone: status === 404 || status === 410 });
}
