// jobPostingApi.js — Recruitment › Job Posts. Endpoints only; field mapping is in job_posting_adapter.js.
import SuperAdmin_axios from "./SuperAdmin_axios";

const BASE = "/recruitment/job-postings";
const one = (id) => `${BASE}/${encodeURIComponent(id)}`;

// The screen shows a refusal (module off, no permission) itself instead of being replaced by the access notice.
const OPTS = { skipAccessNotice: true };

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

  // GET /recruitment/job-postings/priorities
  getPriorities: () => SuperAdmin_axios.get(`${BASE}/priorities`, OPTS),

  // GET /recruitment/job-postings/{id}/jd-file
  getJdFile: (id) => SuperAdmin_axios.get(`${one(id)}/jd-file`, { ...OPTS, responseType: "blob" }),
};

export default jobPostingApi;
