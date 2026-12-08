// Integration of the public apply page: the only place that page reads or writes data. No login.
import careersApi, { candidateOfferApi } from "@/api/careersApi";
import { bodyOf, findByApplyLink } from "@/features/recruitment/data/job_posting_adapter";
import {
  CareersError,
  fromApi,
  saveBlob,
  toApplicationFormData,
  toCareerJobs,
  toCareersError,
  toDetailsFormData,
  toMyOffer,
  toOfferError,
} from "@/features/recruitment/data/careers_adapter";
import { hasText } from "@/features/recruitment/data/jd_text";
import { jobPostStore } from "@/features/recruitment/data/recruitment-engine";

/** Job id of an application link. A link without ?job= can be looked up in HR's browser only. */
export const jobIdOfLink = () =>
  new URLSearchParams(window.location.search).get("job") ||
  (findByApplyLink(jobPostStore.get(), window.location)?.id ?? "");

/* ========================================================================== */
/* Career page: the open jobs of a company (public)                           */
/* ========================================================================== */
/** { company, jobs }. Error codes: "not_found" (no such company, or no id in the link), "failed". */
export async function getCareerJobs(companyId) {
  if (!companyId) throw new CareersError("not_found", "This career page is not valid.");
  try {
    return toCareerJobs(bodyOf(await careersApi.listJobs(companyId)));
  } catch (err) {
    const e = toCareersError(err);
    // 422 here is an id that is not a UUID.
    if (e.code === "invalid") e.code = "not_found";
    throw e;
  }
}

/* ========================================================================== */
/* Candidate application form (public)                                        */
/* ========================================================================== */
/** The form of a job. Error codes: "not_found", "closed", "failed". */
export async function getPublicJob(jobId) {
  if (!jobId) throw new CareersError("not_found", "This job link is not valid.");
  try {
    const job = fromApi(bodyOf(await careersApi.getForm(jobId)));
    if (job.jd) {
      job.jd.downloadUrl = careersApi.jdFileUrl(job.id);
      job.jd.viewUrl = job.jd.isPdf ? careersApi.jdFileUrl(job.id, true) : "";
    }
    return job;
  } catch (err) {
    const e = toCareersError(err);
    // 422 here is an id that is not a UUID.
    e.code = { conflict: "closed", invalid: "not_found" }[e.code] ?? e.code;
    throw e;
  }
}

/**
 * The job description document, read for the page: { blocks } is its text (see jd_text.js). A PDF without text, such
 * as a scan, is { url }: an address the page can show it from, which the caller revokes. { failed } otherwise.
 */
export async function getJdContent(job) {
  let data;
  try {
    ({ data } = await careersApi.getJdFile(job.id));
  } catch {
    return { failed: true };
  }
  try {
    const { readJd } = await import("@/features/recruitment/integration/jdDocument");
    const blocks = await readJd(await data.arrayBuffer(), job.jd.isPdf, job.title);
    if (hasText(blocks)) return { blocks };
  } catch {
    // shown as the file itself, below
  }
  if (!job.jd.isPdf) return { failed: true };
  // The type is set here, not taken from the upload: the file can only ever open as a PDF.
  return { url: URL.createObjectURL(new Blob([data], { type: "application/pdf" })) };
}

/** `form`: the standard fields; `answers`: { [question id]: string }. */
export async function applyToJob(job, form, answers, cv) {
  try {
    const body = bodyOf(await careersApi.apply(toApplicationFormData(job, form, answers, cv)));
    return { reference: body?.application_reference ?? "" };
  } catch (err) {
    throw toCareersError(err);
  }
}

/* ========================================================================== */
/* Offer and onboarding details (the candidate's page)                         */
/* ========================================================================== */
async function offerRequest(call) {
  try {
    return toMyOffer((await call()).data);
  } catch (err) {
    throw toOfferError(err);
  }
}

export const getMyOffer = (token) => offerRequest(() => candidateOfferApi.get(token));
export const answerMyOffer = (token, decision, { signature, reason }) =>
  offerRequest(() =>
    candidateOfferApi.respond(token, {
      decision,
      signature: signature?.trim() || null,
      reason: reason?.trim() || null,
    }),
  );
export const saveMyDetails = (token, { values, previous, files }, submit) =>
  offerRequest(() =>
    candidateOfferApi.saveDetails(token, toDetailsFormData(values, previous, files), submit),
  );
export async function downloadMyLetter(token, reference) {
  try {
    saveBlob((await candidateOfferApi.getLetter(token)).data, `Offer-letter-${reference}.pdf`);
  } catch (err) {
    throw toOfferError(err);
  }
}
