// Master Data → Career & Exit approval flow: which role does which of the three approval steps
// (/career-exit/flow), and the resignations that go through them (/career-exit/resignation-requests).
// The company comes from the signed-in user (a Super Admin's from X-Company-Id), so no scope is sent here.
import axios from "./SuperAdmin_axios";

const unwrap = (res) => res.data;
const REQUESTS = "/career-exit/resignation-requests";
const path = (id, action) => `${REQUESTS}/${encodeURIComponent(id)}/${action}`;

export const careerExitFlowApi = {
  /**
   * { configured, can_edit, my_steps, steps: [{ key, label, order, roles: [{ id, name }] }], roles: [{ id, name, status }] }
   * `steps` are the three approval steps in order: "first-approval", "second-approval", "final-approval".
   */
  get: () => axios.get("/career-exit/flow").then(unwrap),
  /** `steps`: [{ key, role_ids }]. A step left out keeps its roles. Returns the saved flow. */
  save: (steps) => axios.put("/career-exit/flow", { steps }).then(unwrap),
};

export const resignationApprovalApi = {
  /** { status?, search?, page?, page_size? } → { items, total, page, page_size, counts } */
  list: (params) => axios.get(REQUESTS, { params }).then(unwrap),
  /** Resignation & Exit → the signed-in employee's own resignations, each with its approval steps. */
  mine: () => axios.get(`${REQUESTS}/mine`).then(unwrap),
  /**
   * `step` is the step being decided; the server answers 409 if the request has moved on.
   * `last_working_day` is only read on the final approval (the requested date when left out).
   */
  // email_subject / email_message: the mail to the employee, as the approver wrote or edited it.
  approve: (id, { step, remarks, last_working_day, email_subject, email_message }) =>
    axios
      .post(path(id, "approve"), { step, remarks, last_working_day, email_subject, email_message })
      .then(unwrap),
  reject: (id, { step, remarks, email_subject, email_message }) =>
    axios.post(path(id, "reject"), { step, remarks, email_subject, email_message }).then(unwrap),
  // email_subject / email_message: the mail to the first approvers, when the employee wrote it.
  withdraw: (id, { remarks, email_subject, email_message }) =>
    axios.post(path(id, "withdraw"), { remarks, email_subject, email_message }).then(unwrap),
  /** One request, as the list returns it. */
  get: (id) => axios.get(`${REQUESTS}/${id}`).then(unwrap),
};

/**
 * Open the resignation letter in a new tab. The stored address of the file is private (the browser would show an XML
 * error), so the server sends the file and it is shown from a temporary address.
 */
export async function openResignationLetter(id) {
  const tab = window.open("", "_blank"); // opened now, while the click still allows it
  try {
    const res = await axios.get(path(id, "letter"), { responseType: "blob" });
    const url = URL.createObjectURL(res.data);
    if (tab) tab.location.href = url;
    else window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

const DESK = "/career-exit/resignation-approvals";

/** Employee portal → Career & Exit → Resignation Approvals (approve / reject stay on `resignationApprovalApi`). */
export const resignationDeskApi = {
  /** { configured, my_steps, steps: [{ key, label, order, roles: [name] }], tabs: { pending, history, all }, counts } */
  summary: () => axios.get(`${DESK}/summary`).then(unwrap),
  /** { tab: "pending" | "history" | "all", status?, step?, search?, page?, page_size? } → { items, total, page } */
  list: (params) => axios.get(DESK, { params }).then(unwrap),
  /** One request shown on any of the caller's tabs. */
  get: (id) => axios.get(`${DESK}/${id}`).then(unwrap),
  /** "All Requests" with its filters, as a CSV blob. */
  export: (params) => axios.get(`${DESK}/export`, { params, responseType: "blob" }).then(unwrap),
};

export default resignationApprovalApi;
