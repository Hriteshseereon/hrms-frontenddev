// Adapter between the job posting API and the UI: field mapping only, no API calls and no state.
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
