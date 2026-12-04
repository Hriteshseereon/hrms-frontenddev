// jobFormOptionsApi.js — lists behind the Create / Edit job form. Endpoints only.
// A company without the module answers 403: the form shows it, the screen is not replaced (skipAccessNotice).
import SuperAdmin_axios from "./SuperAdmin_axios";

const get = (url, params) => SuperAdmin_axios.get(url, { params, skipAccessNotice: true });

const jobFormOptionsApi = {
  // GET /recruitment/job-types (page_size up to 200)
  getJobTypes: (params) => get("/recruitment/job-types", params),

  // GET /departments (page_size up to 100)
  getDepartments: (params) => get("/departments", params),

  // GET /pay-grades (page_size up to 100)
  getPayGrades: (params) => get("/pay-grades", params),

  // GET /recruitment/interview-rounds (page_size up to 100)
  getInterviewRounds: (params) => get("/recruitment/interview-rounds", params),

  // GET /branches
  getBranches: () => get("/branches"),

  // GET /super-admin/companies/{id}
  getCompany: (id) => get(`/super-admin/companies/${encodeURIComponent(id)}`),

  // GET /recruitment/job-locations (page_size up to 200)
  getJobLocations: (params) => get("/recruitment/job-locations", params),

  // POST /recruitment/job-locations
  createJobLocation: (payload) =>
    SuperAdmin_axios.post("/recruitment/job-locations", payload, { skipAccessNotice: true }),
};

export default jobFormOptionsApi;
