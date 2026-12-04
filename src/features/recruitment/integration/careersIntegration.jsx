// Integration of the public apply page: the only place that page reads or writes data. No login.
import careersApi, { candidateOfferApi } from "@/api/careersApi";
import { bodyOf, findByApplyLink } from "@/features/recruitment/data/job_posting_adapter";
import {
  CareersError,
  fromApi,
  saveBlob,
  toApplicationFormData,
  toCareersError,
  toDetailsFormData,
  toMyOffer,
  toOfferError,
} from "@/features/recruitment/data/careers_adapter";
import { jobPostStore } from "@/features/recruitment/data/recruitment-engine";

/** Job id of an application link. A link without ?job= can be looked up in HR's browser only. */
export const jobIdOfLink = () =>
  new URLSearchParams(window.location.search).get("job") ||
  (findByApplyLink(jobPostStore.get(), window.location)?.id ?? "");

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
