// Master Data → Reimbursement approval flow: which role does which of the three approval steps
// (/reimbursements/flow), and the reimbursement claims that go through them (/reimbursements/requests).
// The company comes from the signed-in user (a Super Admin's from X-Company-Id), so no scope is sent here.
import axios from "./SuperAdmin_axios";

const unwrap = (res) => res.data;
const REQUESTS = "/reimbursements/requests";
const path = (id, action) => `${REQUESTS}/${encodeURIComponent(id)}/${action}`;

export const reimbursementFlowApi = {
  /**
   * { configured, can_edit, my_steps, steps: [{ key, label, order, roles: [{ id, name }] }], roles: [{ id, name, status }] }
   * `steps` are the three approval steps in order: "first-approval", "second-approval", "final-approval".
   */
  get: () => axios.get("/reimbursements/flow").then(unwrap),
  /** `steps`: [{ key, role_ids }]. A step left out keeps its roles. Returns the saved flow. */
  save: (steps) => axios.put("/reimbursements/flow", { steps }).then(unwrap),
};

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

export const reimbursementApi = {
  /** { status?, search?, page?, page_size? } → { items, total, page, page_size, counts, can_request, can_claim } */
  list: (params) => axios.get(REQUESTS, { params }).then(unwrap),
  /** Dropdowns of the claim form → { claim_types, categories, employees } (employees only for who may raise for others) */
  options: (search) =>
    axios.get(`${REQUESTS}/options`, { params: search ? { search } : undefined }).then(unwrap),
  /** The signed-in employee's own claims, each with its approval steps → { items } */
  mine: () => axios.get(`${REQUESTS}/mine`).then(unwrap),
  /**
   * An employee claims a reimbursement: { claim_type, category, amount, expense_date, description, bill_no?,
   * document_url?, email_subject?, email_message? }. It goes through the three approval steps; the first approvers
   * get the mail (the employee's edited text, or a default draft).
   */
  claim: (payload) => axios.post(`${REQUESTS}/mine`, payload).then(unwrap),
  /**
   * Same as `claim` but with the real proof files: `form` is a FormData with amount, expense_date, description,
   * payment_mode, email_subject, email_message and one or more `proofs` files (at least one). The files are mailed to
   * the first approvers and can be opened from the claim by the employee and the approvers.
   */
  claimWithFiles: (form) => axios.post(`${REQUESTS}/mine/upload`, form).then(unwrap),
  /** Opens a proof file of a claim in a new tab (read through the API: the storage address is private). */
  openProof: async (id, index) => {
    const tab = window.open("", "_blank"); // opened now, while the click still allows it
    try {
      const res = await axios.get(`${REQUESTS}/${encodeURIComponent(id)}/proofs/${index}`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      throw err;
    }
  },
  /**
   * The final approver records the payment of an approved claim. `form` is a FormData: paid_on, method, reference,
   * remarks, email_subject, email_message and one or more `proofs` files (proof of payment, required). The claim
   * becomes Paid; the employee gets the mail with the proof and can download the slip.
   */
  pay: (id, form) => axios.post(path(id, "pay"), form).then(unwrap),
  /** Opens a proof-of-payment file of a paid claim in a new tab. */
  openPaymentProof: (id, index) => openBlob(`${REQUESTS}/${encodeURIComponent(id)}/payment-proofs/${index}`),
  /** Opens the reimbursement slip (PDF) of a paid claim in a new tab. */
  openSlip: (id) => openBlob(`${REQUESTS}/${encodeURIComponent(id)}/slip`),
  /** Raise a claim for an employee: the same body plus `employee_id`. */
  create: (payload) => axios.post(REQUESTS, payload).then(unwrap),
  /**
   * `step` is the step being decided; the server answers 409 if the claim has moved on. `email_subject` /
   * `email_message` is the mail the approver edited on the pop-up (it goes to the employee); omitted = default text.
   */
  approve: (id, { step, remarks, email_subject, email_message }) =>
    axios.post(path(id, "approve"), { step, remarks, email_subject, email_message }).then(unwrap),
  reject: (id, { step, remarks, email_subject, email_message }) =>
    axios.post(path(id, "reject"), { step, remarks, email_subject, email_message }).then(unwrap),
  /** The employee's own withdrawal also mails the first approvers (`email_subject` / `email_message`). */
  cancel: (id, { remarks, email_subject, email_message }) =>
    axios.post(path(id, "cancel"), { remarks, email_subject, email_message }).then(unwrap),
};

export default reimbursementApi;
