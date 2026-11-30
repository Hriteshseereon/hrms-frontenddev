// careersApi.js — public apply page. Endpoints only, no login and no token.
import axios from "axios";

// A plain client: the shared one attaches the HR token and redirects to sign-in on 401.
const http = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL, timeout: 60000 });

const BASE = "/public/jobs";

const careersApi = {
  // GET /public/jobs/{id}
  getJob: (id) => http.get(`${BASE}/${encodeURIComponent(id)}`),

  // POST /public/jobs/{id}/applications (multipart)
  apply: (id, formData) => http.post(`${BASE}/${encodeURIComponent(id)}/applications`, formData),
};

export default careersApi;
