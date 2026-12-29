// Master Data → Tour approval flow: which role does which of the two approval steps (/tours/flow), and the tour
// requests that go through them (/tours/requests).
// The company comes from the signed-in user (a Super Admin's from X-Company-Id), so no scope is sent here.
import axios from "./SuperAdmin_axios";

const unwrap = (res) => res.data;
const REQUESTS = "/tours/requests";
const path = (id, action) => `${REQUESTS}/${encodeURIComponent(id)}/${action}`;

/** Reads a file through the API (the storage address is private) and opens it in a new tab. */
async function openBlob(url) {
  const tab = window.open("", "_blank"); // opened now, while the click still allows it
  try {
    const res = await axios.get(url, { responseType: "blob" });
    const href = URL.createObjectURL(res.data);
    if (tab) tab.location.href = href;
    else window.open(href, "_blank");
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

export const tourFlowApi = {
  /** { configured, can_edit, my_steps, steps: [{ key, label, order, roles }], roles } */
  get: () => axios.get("/tours/flow").then(unwrap),
  /** `steps`: [{ key, role_ids }]. A step left out keeps its roles. Returns the saved flow. */
  save: (steps) => axios.put("/tours/flow", { steps }).then(unwrap),
};

export const tourApi = {
  /** { status?, search?, page?, page_size?, mine? } → { items, total, counts, can_request, can_apply } */
  list: (params) => axios.get(REQUESTS, { params }).then(unwrap),
  /** → { modes, employees } (employees only for who may raise a tour for others) */
  options: () => axios.get(`${REQUESTS}/options`).then(unwrap),
  /**
   * The signed-in employee asks for a tour: { purpose, destination, start_date, end_date, mode, estimated_cost,
   * advance_requested?, client?, project?, itinerary?, email_subject?, email_message? }.
   */
  apply: (payload) => axios.post(`${REQUESTS}/mine`, payload).then(unwrap),
  /** HR raises a tour for an employee: the same body plus `employee_id`. */
  create: (payload) => axios.post(REQUESTS, payload).then(unwrap),
  /** `step` is the step being decided; the server answers 409 if the tour has moved on. */
  approve: (id, body) => axios.post(path(id, "approve"), body).then(unwrap),
  reject: (id, body) => axios.post(path(id, "reject"), body).then(unwrap),
  cancel: (id, body) => axios.post(path(id, "cancel"), body).then(unwrap),
  /** FormData: amount, paid_on, method, reference, remarks?, email_*, proofs (final approver). */
  payAdvance: (id, form) => axios.post(path(id, "advance"), form).then(unwrap),
  /** FormData: bills and one `amounts` per bill (same order), note?, email_* (the employee, or HR for them). */
  submitBills: (id, form) => axios.post(path(id, "bills"), form).then(unwrap),
  /** { remarks, email_subject?, email_message? } */
  sendBack: (id, body) => axios.post(path(id, "send-back"), body).then(unwrap),
  /** FormData: paid_on, method, reference, proofs (not needed when the advance equals the cost), remarks?, email_*. */
  settle: (id, form) => axios.post(path(id, "settle"), form).then(unwrap),
  /** `kind`: "bills" | "advance" | "settlement". */
  openFile: (id, kind, index) => openBlob(path(id, `files/${kind}/${index}`)),
  openSlip: (id) => openBlob(path(id, "slip")),
};

export default tourApi;
