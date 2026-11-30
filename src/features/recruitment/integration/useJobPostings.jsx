// Integration of job posts: calls the API, keeps the store and the loading state.
// They are copied into jobPostStore, because the later steps (candidates, ATS, interviews, offers) and the apply page
// still read that store.
import { useEffect } from "react";
import jobPostingApi from "@/api/jobPostingApi";
import { createStore } from "@/lib/store";
import { useSessionStore } from "@/features/auth/data/session-store";
import { activeOrgStore } from "@/features/organization/data/group-data";
import {
  apiErrorText,
  bodyOf,
  branchParams,
  pageOf,
  titleField,
  toFormData,
  toRow,
} from "@/features/recruitment/data/job_posting_adapter";
import {
  applicantStore,
  companyKeyOf,
  jobPostStore,
} from "@/features/recruitment/data/recruitment-engine";

const companyKey = () => companyKeyOf(useSessionStore.getState());
const scope = () => ({ companyId: companyKey(), orgId: activeOrgStore.get() });

/** Every posting of the company (the backend returns at most 100 per page). */
async function listAll() {
  const rows = [];
  for (let page = 1; ; page += 1) {
    const { items, total } = pageOf(await jobPostingApi.getAll({ page, page_size: 100 }));
    rows.push(...items);
    if (!items.length || rows.length >= (total ?? rows.length)) return rows;
  }
}

let mutations = 0;

/** Saves one record into the store and returns its row. */
function keep(record) {
  const known = jobPostStore.get().find((j) => j.id === record.id);
  const row = toRow(record, known, scope());
  jobPostStore.set((l) => (known ? l.map((j) => (j.id === row.id ? row : j)) : [row, ...l]));
  // Applicants carry the title for the later steps.
  if (applicantStore.get().some((a) => a.jobId === row.id && a.jobTitle !== row.title))
    applicantStore.set((l) =>
      l.map((a) => (a.jobId === row.id ? { ...a, jobTitle: row.title } : a)),
    );
  return row;
}

/* ------------------------------------ Loading ------------------------------------ */
const loadStore = createStore({ loading: false, loaded: "", error: "" });
let run = 0;

export async function loadJobPostings() {
  const company = companyKey();
  const mine = ++run;
  const current = () => mine === run && company === companyKey();
  loadStore.set((s) => ({ ...s, loading: true, error: "" }));
  try {
    let records;
    let before;
    do {
      before = mutations;
      records = await listAll();
      if (!current()) return;
    } while (before !== mutations); // a job was saved meanwhile: this list may be from before it
    const known = new Map(jobPostStore.get().map((j) => [j.id, j]));
    const rows = records.map((r) => toRow(r, known.get(r.id), scope()));
    const ids = new Set(rows.map((r) => r.id));
    // Other companies' rows and the old browser-only posts are left alone.
    jobPostStore.set((l) => [
      ...rows,
      ...l.filter((j) => !ids.has(j.id) && !(j.source === "api" && j.companyId === company)),
    ]);
    loadStore.set({ loading: false, loaded: company, error: "" });

    const queue = rows.filter((r) => r.detailOf !== r.updatedAt).map((r) => r.id);
    const worker = async () => {
      while (queue.length && current()) {
        try {
          const record = bodyOf(await jobPostingApi.getById(queue.shift()));
          if (current() && jobPostStore.get().some((j) => j.id === record.id)) keep(record);
        } catch {
          // the row stays usable without its details; the next load tries again
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  } catch (err) {
    if (current())
      loadStore.set({
        loading: false,
        loaded: "",
        error: apiErrorText(err, "Could not load the job posts."),
      });
  }
}

/** Loads the company's job posts when the screen opens. */
export function useJobPostings() {
  const company = useSessionStore(companyKeyOf);
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const state = loadStore.use();
  useEffect(() => {
    if (signedIn) loadJobPostings();
  }, [company, signedIn]);
  const ready = !signedIn || state.loaded === company;
  return { loading: !ready && !state.error, error: state.error };
}

/* ------------------------------------ Changes ------------------------------------ */
export const fetchJob = async (id) => keep(bodyOf(await jobPostingApi.getById(id)));

async function change(call) {
  mutations += 1;
  try {
    return keep(bodyOf(await call()));
  } finally {
    mutations += 1;
  }
}
export const createJob = (fields, branchId) =>
  change(() => jobPostingApi.create(toFormData(fields), branchParams(branchId)));
export const updateJob = (id, fields) => change(() => jobPostingApi.update(id, toFormData(fields)));

/**
 * Moves a job to another branch. `branch_id` is also documented as a filter, so the reply is checked: it runs before
 * the other changes, and they are not sent when the backend did not move the job.
 */
export async function moveJob(job, branchId) {
  const failed = new Error("The server did not change the branch, so nothing was saved.");
  let row;
  try {
    row = await change(() =>
      jobPostingApi.update(job.id, toFormData(titleField(job.title)), branchParams(branchId)),
    );
  } catch (err) {
    // Used as a filter, the job is simply not found in the other branch.
    throw err?.response?.status === 404 ? failed : err;
  }
  if (row.branchId !== branchId) throw failed;
}

/** Re-reads the job first: one that received an application meanwhile is not deleted (the backend would hide it). */
export async function deleteJob(id) {
  const fresh = await fetchJob(id);
  if (hasApplicants(fresh)) return { deleted: false, row: fresh };
  mutations += 1;
  try {
    const res = bodyOf(await jobPostingApi.remove(id));
    jobPostStore.set((l) => l.filter((j) => j.id !== id));
    return { deleted: true, row: fresh, archived: Boolean(res?.soft_deleted) };
  } finally {
    mutations += 1;
  }
}

/** Anyone ever applied: counted by the backend, or saved in this browser until the apply routes exist. */
export const hasApplicants = (job, applicants = applicantStore.get()) =>
  job.applicantCount > 0 || applicants.some((a) => a.jobId === job.id);

export async function downloadJd(job) {
  const { data: blob } = await jobPostingApi.getJdFile(job.id);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = job.jdFile || `${job.code}-JD`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
