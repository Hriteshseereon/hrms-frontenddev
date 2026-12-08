// careersApi.js — public apply page. Endpoints only, no login and no token.
import axios from "axios";

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;
/**
 * A candidate who opens the page through the public tunnel (`python run.py --share`) cannot reach this computer's
 * 127.0.0.1: the API is then asked on the same site, and the dev server's /api proxy passes it to the backend.
 */
function apiBase() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  try {
    const api = new URL(configured);
    if (LOOPBACK.test(api.hostname) && !LOOPBACK.test(window.location.hostname))
      return api.pathname;
  } catch {
    /* a relative base already goes through this site */
  }
  return configured;
}

// A plain client: the shared one attaches the HR token and redirects to sign-in on 401.
const http = axios.create({ baseURL: apiBase(), timeout: 60000 });

/* ========================================================================== */
/* Candidate application form (public)                                        */
/* ========================================================================== */
const BASE = "/recruitment/candidate-applications";

const careersApi = {
  // GET /recruitment/candidate-applications/careers/jobs?company_id= — the open jobs of a company
  listJobs: (companyId) => http.get(`${BASE}/careers/jobs`, { params: { company_id: companyId } }),

  // GET /recruitment/candidate-applications/form/{job_posting_id}
  getForm: (jobId) => http.get(`${BASE}/form/${encodeURIComponent(jobId)}`),

  // GET /recruitment/candidate-applications/form/{job_posting_id}/jd-file — a plain link, opened by the browser
  jdFileUrl: (jobId, inline) =>
    http.getUri({
      url: `${BASE}/form/${encodeURIComponent(jobId)}/jd-file`,
      params: inline ? { inline: true } : undefined,
    }),

  // The same file as bytes: the apply page reads its text
  getJdFile: (jobId) =>
    http.get(`${BASE}/form/${encodeURIComponent(jobId)}/jd-file`, {
      params: { inline: true },
      responseType: "blob",
    }),

  // POST /recruitment/candidate-applications (multipart)
  apply: (formData) => http.post(BASE, formData),
};

/* ========================================================================== */
/* Offer and onboarding details (public: the secret of the e-mailed link)      */
/* ========================================================================== */
const OFFER = "/recruitment/candidate-offer";
const holder = (token) => ({ headers: { "X-Offer-Token": token } });

export const candidateOfferApi = {
  // GET /recruitment/candidate-offer
  get: (token) => http.get(OFFER, holder(token)),

  // GET /recruitment/candidate-offer/letter (PDF)
  getLetter: (token) => http.get(`${OFFER}/letter`, { ...holder(token), responseType: "blob" }),

  // POST /recruitment/candidate-offer/response (accept or decline)
  respond: (token, payload) => http.post(`${OFFER}/response`, payload, holder(token)),

  // POST /recruitment/candidate-offer/details (multipart; submit=false saves a draft)
  saveDetails: (token, formData, submit) =>
    http.post(`${OFFER}/details`, formData, {
      ...holder(token),
      params: { submit },
      timeout: 180000,
    }),
};

export default careersApi;
