// Employee warning management (backend: app/modules/warnings/router.py).
// HR: /warnings (Employees > Warnings). Employee: /emp/warnings (own warnings only).
import axios from "./SuperAdmin_axios";
import { saveBlobResponse, blobErrorMessage } from "./employeeApi";

const clean = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== "all"),
  );

const filesForm = (files, extra = {}) => {
  const form = new FormData();
  Object.entries(extra).forEach(([k, v]) => form.append(k, v));
  (files ?? []).forEach((f) => form.append("files", f));
  return form;
};

async function download(url, fallbackName) {
  try {
    const response = await axios.get(url, { responseType: "blob" });
    saveBlobResponse(response, fallbackName);
  } catch (err) {
    throw new Error(await blobErrorMessage(err, "The file could not be downloaded"));
  }
}

/** HR side. */
export const warningApi = {
  meta: async () => (await axios.get("/warnings/meta")).data,
  dashboard: async () => (await axios.get("/warnings/dashboard")).data,
  list: async (params) => (await axios.get("/warnings", { params: clean(params) })).data,
  get: async (id) => (await axios.get(`/warnings/${id}`)).data,
  issue: async (body) => (await axios.post("/warnings", body)).data,
  addEvidence: async (id, files) => (await axios.post(`/warnings/${id}/files`, filesForm(files))).data,
  resendLetter: async (id) => (await axios.post(`/warnings/${id}/send-letter`)).data,
  review: async (id, body) => (await axios.post(`/warnings/${id}/review`, body)).data,
  close: async (id, note) => (await axios.post(`/warnings/${id}/close`, { note })).data,
  escalate: async (id, body) => (await axios.post(`/warnings/${id}/escalate`, body)).data,
  downloadLetter: (id) => download(`/warnings/${id}/letter`, `${id}.pdf`),
  downloadFile: (id, file) => download(`/warnings/${id}/files/${file.id}`, file.file_name),
};

/** Employee portal: My Warnings. */
export const myWarningApi = {
  list: async () => (await axios.get("/emp/warnings")).data,
  get: async (id) => (await axios.get(`/emp/warnings/${id}`)).data,
  acknowledge: async (id, comment) => (await axios.post(`/emp/warnings/${id}/acknowledge`, { comment })).data,
  explain: async (id, explanation, files) =>
    (await axios.post(`/emp/warnings/${id}/explanation`, filesForm(files, { explanation }))).data,
  downloadLetter: (id) => download(`/emp/warnings/${id}/letter`, `${id}.pdf`),
  downloadFile: (id, file) => download(`/emp/warnings/${id}/files/${file.id}`, file.file_name),
};

/** Readable message from a failed request (FastAPI detail string or validation list). */
export function warningError(err) {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail.map((d) => d.msg.replace(/^Value error, /, "")).join("; ");
  if (typeof detail === "string") return detail;
  return err?.message || "Something went wrong";
}
