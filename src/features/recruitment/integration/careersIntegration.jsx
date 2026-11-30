// Integration of the public apply page: the only place that page reads or writes data.
//
// Until the backend routes in docs/CAREERS_API.md exist, both calls run on the browser store, so an application reaches
// HR only in the same browser. Set VITE_CAREERS_API=true once the routes AND the HR screens are on the backend.
import careersApi from "@/api/careersApi";
import { captureFiles } from "@/lib/attachments";
import { answerErrors, formOf } from "@/features/recruitment/data/application-form";
import { bodyOf } from "@/features/recruitment/data/job_posting_adapter";
import {
  CareersError,
  fromApi,
  fromStore,
  isAccepting,
  toApplicant,
  toApplicationFormData,
  toCareersError,
} from "@/features/recruitment/data/careers_adapter";
import {
  addApplicant,
  findDuplicateApplicant,
  jobFormStore,
  jobPostStore,
} from "@/features/recruitment/data/recruitment-engine";

const USE_BACKEND = import.meta.env.VITE_CAREERS_API === "true";

// Jobs made before the backend was connected keep their form on the job itself.
const savedFormOf = (j) => jobFormStore.get()[j.id] ?? j.applicationForm;

export async function getPublicJob(jobId) {
  if (USE_BACKEND) {
    try {
      return fromApi(bodyOf(await careersApi.getJob(jobId)));
    } catch (err) {
      throw toCareersError(err);
    }
  }
  const job = jobPostStore.get().find((j) => j.id === jobId);
  if (!job) throw new CareersError("not_found", "This job link is not valid.");
  return fromStore(job, savedFormOf(job));
}

/** `form`: the standard fields; `answers`: { [question id]: string | string[] }. */
export async function applyToJob(jobId, form, answers, cv) {
  if (USE_BACKEND) {
    try {
      const body = bodyOf(await careersApi.apply(jobId, toApplicationFormData(form, answers, cv)));
      return { reference: body?.reference ?? "" };
    } catch (err) {
      throw toCareersError(err);
    }
  }

  // Re-read: HR may have closed the job after the candidate opened the page.
  const job = jobPostStore.get().find((j) => j.id === jobId);
  if (!job) throw new CareersError("not_found", "This job link is not valid.");
  if (!isAccepting(job))
    throw new CareersError("closed", "This job is no longer accepting applications.");
  if (findDuplicateApplicant(form.email, jobId))
    throw new CareersError("duplicate", "You have already applied for this job with this e-mail.");

  // HR may have changed the form after the candidate opened the page.
  const jobForm = formOf(savedFormOf(job));
  const changed = answerErrors(jobForm, { ...form, skills: form.skills.join(",") }, answers);
  if (Object.keys(changed).length)
    throw new CareersError("form_changed", "This form was updated. Please review your answers.");

  // Attachments are keyed by file name: two candidates uploading "resume.pdf" would overwrite each other.
  const unique = new File([cv], `${job.code || jobId}-${Date.now()}-${cv.name}`, { type: cv.type });
  const [cvFile] = await captureFiles([unique]);
  const row = addApplicant(toApplicant(job, jobForm, form, answers, cvFile), "Candidate");
  return { reference: row.id };
}
