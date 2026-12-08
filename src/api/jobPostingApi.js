// jobPostingApi.js — Recruitment › Job Posts, Application Forms and Application Link. Endpoints only; field mapping is in
// job_posting_adapter.js.
import SuperAdmin_axios from "./SuperAdmin_axios";

const BASE = "/recruitment/job-postings";
const one = (id) => `${BASE}/${encodeURIComponent(id)}`;

// The screen shows a refusal (module off, no permission) itself instead of being replaced by the access notice.
const OPTS = { skipAccessNotice: true };

/* ========================================================================== */
/* Job Posts                                                                  */
/* ========================================================================== */
const jobPostingApi = {
  // GET /recruitment/job-postings
  getAll: (params) => SuperAdmin_axios.get(BASE, { ...OPTS, params }),

  // GET /recruitment/job-postings/{id}
  getById: (id) => SuperAdmin_axios.get(one(id), OPTS),

  // POST /recruitment/job-postings (multipart; branch_id in the query)
  create: (formData, params) => SuperAdmin_axios.post(BASE, formData, { ...OPTS, params }),

  // PUT /recruitment/job-postings/{id} (multipart; branch_id in the query)
  update: (id, formData, params) => SuperAdmin_axios.put(one(id), formData, { ...OPTS, params }),

  // DELETE /recruitment/job-postings/{id}
  remove: (id) => SuperAdmin_axios.delete(one(id), OPTS),

  // GET /recruitment/job-postings/next-job-id (what a posting with this title would get; nothing is reserved)
  getNextJobId: (params) => SuperAdmin_axios.get(`${BASE}/next-job-id`, { ...OPTS, params }),

  // GET /recruitment/job-postings/priorities
  getPriorities: () => SuperAdmin_axios.get(`${BASE}/priorities`, OPTS),

  // GET /recruitment/job-postings/{id}/jd-file
  getJdFile: (id) => SuperAdmin_axios.get(`${one(id)}/jd-file`, { ...OPTS, responseType: "blob" }),
};

/* ========================================================================== */
/* Application Forms (the apply form of a job post)                           */
/* ========================================================================== */
const FORMS = "/recruitment/application-forms";
const form = (id) => `${FORMS}/${encodeURIComponent(id)}`;

export const applicationFormApi = {
  // GET /recruitment/application-forms (job_posting_id, page, page_size …)
  getAll: (params) => SuperAdmin_axios.get(FORMS, { ...OPTS, params }),

  // GET /recruitment/application-forms/{form_id}
  getById: (id) => SuperAdmin_axios.get(form(id), OPTS),

  // POST /recruitment/application-forms
  create: (payload) => SuperAdmin_axios.post(FORMS, payload, OPTS),

  // PUT /recruitment/application-forms/{form_id}
  update: (id, payload) => SuperAdmin_axios.put(form(id), payload, OPTS),

  // DELETE /recruitment/application-forms/{form_id}/questions/{question_id}
  removeQuestion: (id, questionId) =>
    SuperAdmin_axios.delete(`${form(id)}/questions/${encodeURIComponent(questionId)}`, OPTS),
};

/* ========================================================================== */
/* Application link of a job post                                             */
/* ========================================================================== */
export const applicationLinkApi = {
  // GET /recruitment/job-postings/{id}/application-link
  get: (jobId) => SuperAdmin_axios.get(`${one(jobId)}/application-link`, OPTS),
};

/* ========================================================================== */
/* Candidates applied (applications of a job post)                            */
/* ========================================================================== */
const APPLICATIONS = "/recruitment/candidate-applications";
const application = (id) => `${APPLICATIONS}/${encodeURIComponent(id)}`;

export const candidateApplicationApi = {
  // GET /recruitment/candidate-applications (page, page_size, sort_by, sort_order …)
  getAll: (params) => SuperAdmin_axios.get(APPLICATIONS, { ...OPTS, params }),

  // GET /recruitment/candidate-applications/{application_id}
  getById: (id) => SuperAdmin_axios.get(application(id), OPTS),

  // GET /recruitment/candidate-applications/{application_id}/cv
  getCv: (id) => SuperAdmin_axios.get(`${application(id)}/cv`, { ...OPTS, responseType: "blob" }),

  // POST /recruitment/candidate-applications/shortlisting/run (scores only, changes nothing)
  runShortlisting: (payload) =>
    SuperAdmin_axios.post(`${APPLICATIONS}/shortlisting/run`, payload, OPTS),

  // PATCH /recruitment/candidate-applications/{application_id}/shortlist (Pass screening)
  shortlist: (id, payload) => SuperAdmin_axios.patch(`${application(id)}/shortlist`, payload, OPTS),

  // POST /recruitment/candidate-applications/{application_id}/interviews (face to face; e-mails everyone)
  scheduleInterview: (id, payload) =>
    SuperAdmin_axios.post(`${application(id)}/interviews`, payload, OPTS),

  // GET .../{application_id}/interviews/{interview_id}/parameters (assessment parameters of the round)
  getRoundParameters: (id, interviewId) =>
    SuperAdmin_axios.get(
      `${application(id)}/interviews/${encodeURIComponent(interviewId)}/parameters`,
      OPTS,
    ),

  // POST .../{application_id}/interviews/{interview_id}/result (pass / hold / reject)
  recordResult: (id, interviewId, payload) =>
    SuperAdmin_axios.post(
      `${application(id)}/interviews/${encodeURIComponent(interviewId)}/result`,
      payload,
      OPTS,
    ),

  // PATCH /recruitment/candidate-applications/{application_id}/reject
  reject: (id, payload) => SuperAdmin_axios.patch(`${application(id)}/reject`, payload, OPTS),

  /* ---------------------------- Offer letter and onboarding details ---------------------------- */
  // GET .../{application_id}/offer (404 until an offer is made)
  getOffer: (id) => SuperAdmin_axios.get(`${application(id)}/offer`, OPTS),

  // POST .../{application_id}/offer (creates or revises it; e-mails the letter and the secret link)
  sendOffer: (id, payload) => SuperAdmin_axios.post(`${application(id)}/offer`, payload, OPTS),

  // POST .../{application_id}/offer/preview (the letter as it would be sent, PDF; nothing is saved or e-mailed)
  previewOffer: (id, payload) =>
    SuperAdmin_axios.post(`${application(id)}/offer/preview`, payload, {
      ...OPTS,
      responseType: "blob",
    }),

  // POST .../{application_id}/offer/resend (a new link; the old one stops working)
  resendOffer: (id) => SuperAdmin_axios.post(`${application(id)}/offer/resend`, null, OPTS),

  // POST .../{application_id}/offer/review (verify, or request changes)
  reviewOffer: (id, payload) =>
    SuperAdmin_axios.post(`${application(id)}/offer/review`, payload, OPTS),

  // GET .../{application_id}/offer/letter (PDF)
  getOfferLetter: (id) =>
    SuperAdmin_axios.get(`${application(id)}/offer/letter`, { ...OPTS, responseType: "blob" }),

  // GET .../{application_id}/offer/documents/{doc_key}
  // POST .../{application_id}/offer/onboarded (after the employee is created: status Onboarded, link closed)
  markOnboarded: (id, employeeId) =>
    SuperAdmin_axios.post(`${application(id)}/offer/onboarded`, { employee_id: employeeId }, OPTS),

  getOfferDocument: (id, key) =>
    SuperAdmin_axios.get(`${application(id)}/offer/documents/${encodeURIComponent(key)}`, {
      ...OPTS,
      responseType: "blob",
    }),
};

export default jobPostingApi;
