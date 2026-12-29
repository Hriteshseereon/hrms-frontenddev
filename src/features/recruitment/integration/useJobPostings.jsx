// Integration of job posts and their application forms: calls the API, keeps the store and the loading state.
// They are copied into jobPostStore, because the later steps (candidates, ATS, interviews, offers) and the apply page
// still read that store.
import { useCallback, useEffect, useRef, useState } from "react";
import jobPostingApi, {
  applicationFormApi,
  applicationLinkApi,
  candidateApplicationApi,
} from "@/api/jobPostingApi";
import jobFormOptionsApi from "@/api/jobFormOptionsApi";
import designationApi from "@/api/designationApi";
import { getSalaryConfigurations } from "@/api/salaryConfigurationApi";
import { formOf } from "@/features/recruitment/data/application-form";
import { createStore } from "@/lib/store";
import { careerLink, saveBlob } from "@/features/recruitment/data/careers_adapter";
import { useSessionStore } from "@/features/auth/data/session-store";
import { activeOrgStore } from "@/features/organization/data/group-data";
import {
  apiErrorText,
  applicationPageParams,
  bodyOf,
  branchParams,
  branchesOf,
  formIdIn,
  formOfJobParams,
  localPart,
  pageOf,
  titleField,
  toApplicantRow,
  toApplyLink,
  toAts,
  toDecidedRow,
  toMailResult,
  toRejectBody,
  toResultBody,
  toRoundParameter,
  toDraft,
  toForm,
  toFormCreate,
  toFormData,
  toFormUpdate,
  toInterviewBody,
  toRow,
  toFormLink,
  toShareLink,
  toShortlistBody,
  toShortlistingBody,
  toDesignation,
  toGrade,
  toOffer,
  toOfferBody,
  toReviewBody,
  toOnboardingPrefill,
} from "@/features/recruitment/data/job_posting_adapter";
import {
  applicantStore,
  companyKeyOf,
  jobFormStore,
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

    const queue = rows.filter((r) => r.detailOf !== r.updatedAt || !r.rounds).map((r) => r.id);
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

/* ========================================================================== */
/* Application form of a job post                                             */
/* ========================================================================== */
// Loads the form, saves it (POST the first time, PUT after) and deletes questions. A copy stays in jobFormStore,
// which also holds what the API cannot store yet (title, theme, confirmation message).

const cachedForm = (jobId) => jobFormStore.get()[jobId];
const cacheForm = (jobId, form) => jobFormStore.set((all) => ({ ...all, [jobId]: form }));

async function fetchForm(jobId) {
  const { items } = pageOf(await applicationFormApi.getAll(formOfJobParams(jobId)));
  const formId = formIdIn(items, jobId);
  if (!formId) return null;
  return toForm(bodyOf(await applicationFormApi.getById(formId)), cachedForm(jobId));
}

/**
 * { status: "loading" | "ready" | "error", error, initial, draft, save, removeQuestion, reload }
 * `initial` is the form to edit; `draft` is true when it exists in this browser only.
 */
export function useApplicationForm(jobId) {
  const [state, setState] = useState({ status: "loading" });
  // The form as the server has it: what a save is compared with. null = not created yet.
  const saved = useRef(null);
  const attempt = useRef(0);

  const load = useCallback(async () => {
    const mine = ++attempt.current;
    setState({ status: "loading" });
    try {
      const form = await fetchForm(jobId);
      if (mine !== attempt.current) return;
      saved.current = form;
      if (form) cacheForm(jobId, form);
      const local = cachedForm(jobId);
      setState({
        status: "ready",
        initial: form ?? (local ? toDraft(local) : formOf(null)),
        draft: !form && Boolean(local),
      });
    } catch (err) {
      if (mine === attempt.current)
        setState({ status: "error", error: apiErrorText(err, "Could not load the form.") });
    }
  }, [jobId]);

  useEffect(() => {
    load();
    return () => {
      attempt.current += 1;
    };
  }, [load]);

  /** Returns the form as the server saved it. Throws an Error with a readable message. */
  async function save(form) {
    try {
      let next;
      if (!saved.current) {
        next = toForm(bodyOf(await applicationFormApi.create(toFormCreate(jobId, form))), form);
      } else {
        const body = toFormUpdate(form, saved.current);
        next = body
          ? toForm(bodyOf(await applicationFormApi.update(saved.current.formId, body)), form)
          : { ...saved.current, ...localPart(form) };
      }
      saved.current = next;
      cacheForm(jobId, next);
      return next;
    } catch (err) {
      if (!saved.current && err?.response?.status === 409)
        throw new Error(
          "This job's form was already saved by someone else. Refresh the page to edit it.",
        );
      throw new Error(apiErrorText(err, "The form could not be saved."));
    }
  }

  /** Deletes a question. One never saved exists only in the editor, so there is nothing to call. */
  async function removeQuestion(questionId) {
    if (!isSavedQuestion(questionId)) return { archived: false };
    let archived = false;
    try {
      const res = bodyOf(await applicationFormApi.removeQuestion(saved.current.formId, questionId));
      archived = Boolean(res?.soft_deleted);
    } catch (err) {
      // Already deleted by someone else: the result is the one asked for.
      if (err?.response?.status !== 404)
        throw new Error(apiErrorText(err, "The question could not be deleted."));
    }
    saved.current = {
      ...saved.current,
      questions: saved.current.questions.filter((q) => q.id !== questionId),
    };
    cacheForm(jobId, saved.current);
    return { archived };
  }

  const isSavedQuestion = (id) => Boolean(saved.current?.questions.some((q) => q.id === id));

  return { ...state, save, removeQuestion, isSavedQuestion, reload: load };
}

/* ========================================================================== */
/* Application link of a job post                                             */
/* ========================================================================== */
// The backend builds it from the branch (or company), the title and the Job ID, so it is asked for each time: editing
// the job can change it. The last one is kept on the row for the apply page.

/** The page "Open apply page" shows: the job's page on the career portal. */
export const applyPageOf = (job) => careerLink(job.id);

async function fetchApplyLink(jobId) {
  let link;
  try {
    link = toApplyLink(bodyOf(await applicationLinkApi.get(jobId)));
  } catch (err) {
    throw new Error(apiErrorText(err, "Could not get the apply link."));
  }
  if (!link) throw new Error("The server did not return a valid apply link.");
  if (jobPostStore.get().some((j) => j.id === jobId && j.applyLink !== link))
    jobPostStore.set((l) => l.map((j) => (j.id === jobId ? { ...j, applyLink: link } : j)));
  return toShareLink(link, jobId);
}

/**
 * Copies the job's apply link: its career page, or with `form` its form in the Google Forms style. Throws an Error with
 * a readable message.
 */
export async function copyApplyLink(jobId, form = false) {
  const link = fetchApplyLink(jobId).then((l) => (form ? toFormLink(l) : l));
  const copied = window.ClipboardItem
    ? // Given the pending link, the browser still counts this as part of the click (Safari refuses a later write).
      navigator.clipboard?.write([
        new ClipboardItem({
          "text/plain": link.then((text) => new Blob([text], { type: "text/plain" })),
        }),
      ])
    : link.then((text) => navigator.clipboard.writeText(text));
  // The link's own error says more than the clipboard's, so it is reported first.
  const [got, wrote] = await Promise.allSettled([link, copied]);
  if (got.status === "rejected") throw got.reason;
  if (wrote.status === "rejected" || !navigator.clipboard)
    throw new Error("Could not copy the link");
}

/** { link, error } of a job shown on the screen. */
export function useApplyLink(job) {
  const [state, setState] = useState({ link: "", error: "" });
  useEffect(() => {
    let live = true;
    setState({ link: "", error: "" });
    fetchApplyLink(job.id).then(
      (link) => live && setState({ link, error: "" }),
      (err) => live && setState({ link: "", error: err.message }),
    );
    return () => {
      live = false;
    };
  }, [job.id, job.updatedAt]);
  return state;
}

/* ========================================================================== */
/* Candidates applied (applications of a job post)                            */
/* ========================================================================== */
// Copied into applicantStore, which the later steps (shortlisting, interviews, offers) and the reports read.

const candidateLoad = createStore({ loaded: "", error: "" });
let candidateRun = null; // { company, promise } of the load in progress
let decisions = 0; // moves when a stage is being changed: what was read meanwhile may be from before it

async function listApplications() {
  const rows = new Map();
  for (let page = 1; ; page += 1) {
    const { items, total } = pageOf(
      await candidateApplicationApi.getAll(applicationPageParams(page)),
    );
    items.forEach((r) => rows.set(r.id, r));
    if (!items.length || page * 100 >= (total ?? 0)) return [...rows.values()].reverse();
  }
}

async function readCandidates(company) {
  const current = () => company === companyKey();
  try {
    let records;
    let before;
    do {
      before = decisions;
      records = await listApplications();
      if (!current()) return;
    } while (before !== decisions);
    applicantStore.set((l) => {
      const known = new Map(l.map((a) => [a.id, a]));
      const rows = records.map((r) => toApplicantRow(r, known.get(r.id), company));
      const ids = new Set(rows.map((r) => r.id));
      // Candidates added by HR and other companies' rows are left alone.
      return [...rows, ...l.filter((a) => !ids.has(a.id) && !(a.api && a.companyId === company))];
    });
    candidateLoad.set({ loaded: company, error: "" });

    const ids = new Set(records.map((r) => r.id));
    const queue = applicantStore
      .get()
      .filter(
        (a) =>
          ids.has(a.id) &&
          (!a.detailed || (a.serverStage === "Rejected" && a.detailStage !== "Rejected")),
      )
      .map((a) => a.id);
    const worker = async () => {
      while (queue.length && current()) {
        try {
          await fetchCandidate(queue.shift());
        } catch {
          // the row stays usable without its details; the next load tries again
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  } catch (err) {
    if (current())
      candidateLoad.set({ loaded: "", error: apiErrorText(err, "Could not load the candidates.") });
  }
}

/** Screens opening together share one load. */
export function loadCandidates() {
  const company = companyKey();
  if (candidateRun?.company !== company) {
    const mine = { company };
    candidateRun = mine;
    mine.promise = readCandidates(company).finally(() => {
      if (candidateRun === mine) candidateRun = null;
    });
  }
  return candidateRun.promise;
}

/** Loads the company's candidates when the screen opens, and again when the user comes back to this tab. */
export function useLoadCandidates() {
  const company = useSessionStore(companyKeyOf);
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const state = candidateLoad.use();
  useEffect(() => {
    if (!signedIn) return undefined;
    loadCandidates();
    const onShow = () => document.visibilityState === "visible" && loadCandidates();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [company, signedIn]);
  const ready = !signedIn || state.loaded === company;
  return { loading: !ready && !state.error, error: state.error };
}

/** Full record of one candidate, with the answers. */
async function fetchCandidate(id) {
  const company = companyKey();
  let record;
  let before;
  do {
    before = decisions;
    record = bodyOf(await candidateApplicationApi.getById(id));
  } while (before !== decisions);
  if (company === companyKey())
    applicantStore.set((l) => l.map((a) => (a.id === id ? toApplicantRow(record, a, company) : a)));
}

/**
 * Reads one candidate's full record (GET candidate-applications/{id}) while their details are shown, so the answers
 * and interview results are the backend's current ones. `id` null = nothing is open. { loading, error } is returned.
 */
export function useCandidateDetails(id) {
  const [state, setState] = useState({ loading: false });
  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    setState({ loading: true });
    fetchCandidate(id).then(
      () => live && setState({ loading: false }),
      (err) =>
        live &&
        setState({ loading: false, error: apiErrorText(err, "Could not load the details.") }),
    );
    return () => {
      live = false;
    };
  }, [id]);
  return state;
}

/** { url, isPdf, error } of a candidate's CV, read while it is shown. Also refreshes the candidate's details. */
export function useCandidateCv(a) {
  const [state, setState] = useState({});
  useEffect(() => {
    let live = true;
    let url;
    setState({});
    fetchCandidate(a.id).catch(() => {}); // the row already shows what is known
    candidateApplicationApi.getCv(a.id).then(
      ({ data }) => {
        if (!live) return;
        // The type comes from the name, not from the uploaded file: it must never open as a web page.
        const isPdf = /\.pdf$/i.test(a.cvFile);
        url = URL.createObjectURL(
          new Blob([data], { type: isPdf ? "application/pdf" : "application/octet-stream" }),
        );
        setState({ url, isPdf });
      },
      (err) => live && setState({ error: apiErrorText(err, "Could not load the CV.") }),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [a.id, a.cvFile]);
  return state;
}

/** Shortlist or Reject on the backend. Throws an Error with a readable message. */
async function decide(id, call, by, fallback, remark) {
  const company = companyKey();
  decisions += 1;
  try {
    const record = bodyOf(await call(id));
    if (company === companyKey())
      applicantStore.set((l) =>
        l.map((a) => (a.id === id ? toDecidedRow(record, a, company, by, remark) : a)),
      );
    return record;
  } catch (err) {
    // Someone else changed or removed it: show how it is now.
    if ([404, 409].includes(err?.response?.status)) loadCandidates();
    throw new Error(apiErrorText(err, fallback));
  } finally {
    decisions += 1;
  }
}
/** Pass screening. With `mail`, the backend e-mails the candidate. Returns { queued, to } of that e-mail. */
export const shortlistCandidate = async (id, by, mail) =>
  toMailResult(
    await decide(
      id,
      (applicationId) => candidateApplicationApi.shortlist(applicationId, toShortlistBody(mail)),
      by,
      "The candidate could not be moved to Screening.",
    ),
  );
/** With `mail`, the backend e-mails the candidate. Returns { queued, to } of that e-mail. */
export const rejectCandidate = async (id, by, remark, mail) =>
  toMailResult(
    await decide(
      id,
      (applicationId) => candidateApplicationApi.reject(applicationId, toRejectBody(remark, mail)),
      by,
      "The candidate could not be rejected.",
      remark,
    ),
  );

/**
 * Scores the applications of one job, or of every job when `jobId` is null. Returns
 * { cutoff, evaluated, ids } where `ids` are the candidates at or above the cut-off.
 */
export async function runShortlisting(jobId, cutoff) {
  const company = companyKey();
  let result;
  try {
    result = bodyOf(
      await candidateApplicationApi.runShortlisting(toShortlistingBody(cutoff, jobId)),
    );
  } catch (err) {
    throw new Error(apiErrorText(err, "Shortlisting could not be run."));
  }
  const scored = new Map(result.items.map((r) => [r.id, r]));
  if (company === companyKey())
    applicantStore.set((l) => {
      const known = new Set(l.map((a) => a.id));
      const rows = l.map((a) => {
        if (!a.api || a.companyId !== company || (jobId && a.jobId !== jobId)) return a;
        const r = scored.get(a.id);
        if (r) return { ...a, ats: toAts(r, result.cut_off_score) };
        // Not returned, so it is below the cut-off. An older score that says otherwise is out of date.
        return { ...a, ats: a.ats?.score < result.cut_off_score ? a.ats : undefined };
      });
      // Applied since the list was read.
      const added = result.items
        .filter((r) => !known.has(r.id))
        .map((r) => ({
          ...toApplicantRow(r, undefined, company),
          ats: toAts(r, result.cut_off_score),
        }));
      return [...added, ...rows];
    });
  return { cutoff: result.cut_off_score, evaluated: result.evaluated, ids: [...scored.keys()] };
}

/** Schedules (or reschedules) the next round; the server e-mails the candidate and the interviewers. */
export async function scheduleCandidateInterview(id, form, by) {
  const company = companyKey();
  decisions += 1;
  try {
    const record = bodyOf(
      await candidateApplicationApi.scheduleInterview(id, toInterviewBody(form)),
    );
    if (company === companyKey())
      applicantStore.set((l) =>
        l.map((a) => {
          if (a.id !== id) return a;
          const row = toApplicantRow(record, a, company);
          const entry = {
            at: new Date().toISOString().slice(0, 10),
            by,
            action: `${row.currentRound} ${form.reschedule ? "rescheduled" : "scheduled"} for ${form.date} ${form.time}`,
          };
          return { ...row, history: [...row.history, entry] };
        }),
      );
    return { interviewers: record.emailed_interviewers ?? [], candidate: record.emailed_candidate };
  } catch (err) {
    if ([404, 409].includes(err?.response?.status)) loadCandidates();
    throw new Error(apiErrorText(err, "The interview could not be scheduled."));
  } finally {
    decisions += 1;
  }
}

/* ========================================================================== */
/* Interview results                                                          */
/* ========================================================================== */
/** The assessment parameters of one interview's round. Throws an Error with a readable message. */
export async function fetchRoundParameters(id, interviewId) {
  try {
    const body = bodyOf(await candidateApplicationApi.getRoundParameters(id, interviewId));
    return body.items.map(toRoundParameter);
  } catch (err) {
    throw new Error(apiErrorText(err, "Could not load the assessment parameters."));
  }
}

const RESULT_TEXT = { pass: "passed", hold: "put on hold", reject: "rejected" };

/** Saves HR's result of an interview. Returns what the server did: { stage, queued, interviewers }. */
export async function recordInterviewResult(id, interview, form, by) {
  const company = companyKey();
  decisions += 1;
  try {
    const record = bodyOf(
      await candidateApplicationApi.recordResult(id, interview.id, toResultBody(form)),
    );
    if (company === companyKey())
      applicantStore.set((l) =>
        l.map((a) => {
          if (a.id !== id) return a;
          const row = toApplicantRow(record, a, company);
          const entry = {
            at: new Date().toISOString().slice(0, 10),
            by,
            action: `${interview.round} ${RESULT_TEXT[form.outcome]}${form.next ? ", next round scheduled" : ""}`,
          };
          return { ...row, history: [...row.history, entry] };
        }),
      );
    return {
      stage: record.status,
      queued: record.email_queued,
      interviewers: record.emailed_interviewers ?? [],
    };
  } catch (err) {
    if ([404, 409].includes(err?.response?.status)) loadCandidates();
    throw new Error(apiErrorText(err, "The result could not be saved."));
  } finally {
    decisions += 1;
  }
}

/* ========================================================================== */
/* Offer letter and the candidate's onboarding details                        */
/* ========================================================================== */
const OFFER_ACTION = {
  send: "Offer letter sent",
  resend: "New offer link sent",
  verify: "Onboarding details verified",
  request_changes: "Changes requested in the onboarding details",
  onboarded: "Onboarded as an employee",
};

/** The offer of one candidate; null while there is none. */
export function useOffer(id) {
  const [state, setState] = useState({ loading: true, offer: null, error: "" });
  const [run, setRun] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    candidateApplicationApi.getOffer(id).then(
      (res) => live && setState({ loading: false, offer: toOffer(bodyOf(res)), error: "" }),
      (err) => {
        if (!live) return;
        const none = err?.response?.status === 404 && /no offer/i.test(apiErrorText(err));
        setState({
          loading: false,
          offer: null,
          error: none ? "" : apiErrorText(err, "Could not load the offer."),
        });
      },
    );
    return () => {
      live = false;
    };
  }, [id, run]);
  const setOffer = useCallback((offer) => setState({ loading: false, offer, error: "" }), []);
  return { ...state, setOffer, reload: () => setRun((n) => n + 1) };
}

/** An offer action on the server, then the candidate's row with the stage it now has. */
async function offerCall(id, action, by, call, fallback) {
  const company = companyKey();
  decisions += 1;
  try {
    const offer = toOffer(bodyOf(await call()));
    if (company === companyKey())
      applicantStore.set((l) =>
        l.map((a) =>
          a.id !== id
            ? a
            : {
                ...a,
                stage: offer.stage,
                serverStage: offer.stage,
                rejectedReason: offer.stage === "Rejected" ? a.rejectedReason : undefined,
                history: [
                  ...a.history,
                  { at: new Date().toISOString().slice(0, 10), by, action: OFFER_ACTION[action] },
                ],
              },
        ),
      );
    return offer;
  } catch (err) {
    if ([404, 409].includes(err?.response?.status)) loadCandidates();
    throw new Error(apiErrorText(err, fallback));
  } finally {
    decisions += 1;
  }
}

export const sendCandidateOffer = (id, form, by) =>
  offerCall(
    id,
    "send",
    by,
    () => candidateApplicationApi.sendOffer(id, toOfferBody(form)),
    "The offer could not be sent.",
  );
/** The letter as it would be sent: a PDF blob URL to show, nothing is saved or e-mailed. The caller revokes the URL. */
export async function previewCandidateOffer(id, form) {
  try {
    const { data } = await candidateApplicationApi.previewOffer(id, toOfferBody(form));
    return URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
  } catch (err) {
    // An error answer of a blob request is a blob too: read the message out of it.
    let error = err;
    try {
      const body = JSON.parse(await err.response.data.text());
      error = { response: { ...err.response, data: body } };
    } catch {
      /* not JSON: keep the original error */
    }
    throw new Error(apiErrorText(error, "The preview could not be made."));
  }
}

/** Active designations of the company that belong to a department (onboarding needs the pair). */
async function listDesignations(search) {
  const { scopeCompanyId, companyId } = useSessionStore.getState();
  const company = scopeCompanyId || companyId;
  const res = await designationApi.getDesignations({
    page_size: 200,
    is_active: true,
    ...(company ? { company_id: company } : {}),
    ...(search ? { search } : {}),
  });
  return pageOf(res)
    .items.map(toDesignation)
    .filter((d) => d.departmentId);
}

/** What an offer was made for, as ids. An offer made before designations were picked has only the name: it is
 *  matched exactly, and left open when nothing (or more than one) matches. */
async function offeredPost(offer) {
  if (offer.designation_id && offer.department_id)
    return { designationId: offer.designation_id, departmentId: offer.department_id };
  const name = String(offer.designation ?? "").trim().toLowerCase();
  if (!name) return null;
  const found = (await listDesignations(offer.designation).catch(() => [])).filter(
    (d) => d.name.trim().toLowerCase() === name,
  );
  return found.length === 1
    ? { designationId: found[0].id, departmentId: found[0].departmentId }
    : null;
}

/** What an offer is chosen from: the company's active pay grades (with their CTC range), salary structures and branches. */
export function useOfferOptions(companyId) {
  const [state, setState] = useState({
    loading: true,
    departments: [],
    designations: [],
    grades: [],
    structures: [],
    branches: [],
    error: "",
  });
  useEffect(() => {
    let live = true;
    Promise.allSettled([
      jobFormOptionsApi.getPayGrades({ page_size: 100, status: "Active" }),
      getSalaryConfigurations({ page_size: 100, is_active: true }),
      jobFormOptionsApi.getBranches(),
      listDesignations(),
      jobFormOptionsApi.getDepartments({ page_size: 100 }),
    ]).then(([grades, structures, branches, designations, departments]) => {
      if (!live) return;
      const active = (r) => !r.status || String(r.status).toLowerCase() === "active";
      setState({
        loading: false,
        designations: designations.status === "fulfilled" ? designations.value : [],
        departments:
          departments.status === "fulfilled"
            ? pageOf(departments.value)
                .items.filter(
                  (d) =>
                    d.is_active !== false &&
                    (!companyId || !d.company_id || d.company_id === companyId),
                )
                .map((d) => ({ id: d.id, name: d.department_name }))
            : [],
        grades: grades.status === "fulfilled" ? pageOf(grades.value).items.filter(active).map(toGrade) : [],
        structures:
          structures.status === "fulfilled"
            ? pageOf(structures.value)
                .items.filter((r) => r.is_active !== false)
                .map((r) => ({ id: r.id, name: r.name, grade: r.grade_code }))
            : [],
        branches:
          branches.status === "fulfilled"
            ? branchesOf(branches.value).filter(
                (b) => active(b) && (!companyId || !b.company_id || b.company_id === companyId),
              )
            : [],
        error:
          [grades, structures, designations, departments].some((r) => r.status === "rejected")
            ? "The departments, designations, pay grades or salary structures could not be loaded."
            : "",
      });
    });
    return () => {
      live = false;
    };
  }, [companyId]);
  return state;
}

export const resendOfferLink = (id, by) =>
  offerCall(
    id,
    "resend",
    by,
    () => candidateApplicationApi.resendOffer(id),
    "A new link could not be sent.",
  );
export const reviewOfferDetails = (id, { action, note, rejected, sendEmail }, by) =>
  offerCall(
    id,
    action,
    by,
    () => candidateApplicationApi.reviewOffer(id, toReviewBody(action, note, rejected, sendEmail)),
    "The check could not be saved.",
  );

/** Opens a file of the offer: `key` is a document, or null for the offer letter. */
export async function openOfferFile(id, key, name) {
  let data;
  try {
    ({ data } = await (key
      ? candidateApplicationApi.getOfferDocument(id, key)
      : candidateApplicationApi.getOfferLetter(id)));
  } catch (err) {
    throw new Error(apiErrorText(err, "The file could not be opened."));
  }
  // Saved, not opened: what a candidate uploaded must never run as a page of this site.
  saveBlob(data, name);
}

/* ========================================================================== */
/* Onboarding: a verified candidate fills the employee onboarding form         */
/* ========================================================================== */
/**
 * Reads the verified candidate and downloads their documents. Returns { name, documents, prefill } for the form.
 * Throws an Error with a readable message; nothing is half filled.
 */
export async function fetchOnboarding(id) {
  try {
    const offer = bodyOf(await candidateApplicationApi.getOffer(id));
    if (offer.status === "onboarded") throw new Error("This candidate is already onboarded.");
    if (offer.status !== "verified")
      throw new Error("Verify the candidate's details in Recruitment before onboarding.");
    // Created earlier, but "Onboarded" was never saved: only that is left to do.
    const made = offer.existing_employee;
    if (made)
      return {
        name: offer.candidate_name,
        existing: { id: made.id, code: made.employee_code, name: made.name },
      };
    const application = bodyOf(await candidateApplicationApi.getById(id));
    // A job that was removed since only means the company is not pre-chosen.
    const job = await jobPostingApi.getById(application.job_posting_id).then(bodyOf, () => null);
    const documents = await Promise.all(
      offer.documents.map(async (d) => {
        const { data } = await candidateApplicationApi.getOfferDocument(id, d.doc_key);
        return {
          key: d.doc_key,
          file: new File([data], d.file_name, { type: d.content_type || data.type }),
        };
      }),
    );
    // Without the branch list the job post's branch is filled in, and HR can change it.
    const branches = await jobFormOptionsApi.getBranches().then(branchesOf, () => []);
    return {
      name: offer.candidate_name,
      documents: documents.length,
      prefill: toOnboardingPrefill(offer, job, documents, await offeredPost(offer), branches),
    };
  } catch (err) {
    if (!err.isAxiosError && err.message) throw err;
    throw new Error(apiErrorText(err, "The candidate's details could not be loaded."));
  }
}

/** Tells recruitment that the candidate is now this employee. */
export const markCandidateOnboarded = (id, employeeId, by) =>
  offerCall(
    id,
    "onboarded",
    by,
    () => candidateApplicationApi.markOnboarded(id, employeeId),
    "The recruitment status could not be updated.",
  );
