// careersApi.js — public apply page. Endpoints only, no login and no token.
import axios from "axios";

// A plain client: the shared one attaches the HR token and redirects to sign-in on 401.
const http = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL, timeout: 60000 });

/* ========================================================================== */
/* Candidate application form (public)                                        */
/* ========================================================================== */
const BASE = "/recruitment/candidate-applications";

const careersApi = {
  // GET /recruitment/candidate-applications/form/{job_posting_id}
  getForm: (jobId) => http.get(`${BASE}/form/${encodeURIComponent(jobId)}`),

  // GET /recruitment/candidate-applications/form/{job_posting_id}/jd-file — a plain link, opened by the browser
  jdFileUrl: (jobId, inline) =>
    http.getUri({
      url: `${BASE}/form/${encodeURIComponent(jobId)}/jd-file`,
      params: inline ? { inline: true } : undefined,
    }),

  // POST /recruitment/candidate-applications (multipart)
  apply: (formData) => http.post(BASE, formData),
};

export default careersApi;
