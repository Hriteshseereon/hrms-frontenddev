// Master Data → Asset assign approval flow: which role does which of the three approval steps (/assets/flow),
// and the assignment requests that go through them (/assets/assignment-requests).
// The company comes from the signed-in user (a Super Admin's from X-Company-Id), so no scope is sent here.
import axios from "./SuperAdmin_axios";

const unwrap = (res) => res.data;
const REQUESTS = "/assets/assignment-requests";
const path = (id, action) => `${REQUESTS}/${encodeURIComponent(id)}/${action}`;

export const assetFlowApi = {
  /**
   * { configured, can_edit, my_steps, steps: [{ key, label, order, roles: [{ id, name }] }], roles: [{ id, name, status }] }
   * `steps` are the three approval steps in order: "first-approval", "second-approval", "final-approval".
   */
  get: () => axios.get("/assets/flow").then(unwrap),
  /** `steps`: [{ key, role_ids }]. A step left out keeps its roles. Returns the saved flow. */
  save: (steps) => axios.put("/assets/flow", { steps }).then(unwrap),
};

export const assetAssignmentApi = {
  /** { status?, search?, page?, page_size? } → { items, total, page, page_size, counts, can_request } */
  list: (params) => axios.get(REQUESTS, { params }).then(unwrap),
  /** Dropdowns of the new-request form → { employees, asset_types } */
  options: (search) =>
    axios.get(`${REQUESTS}/options`, { params: search ? { search } : undefined }).then(unwrap),
  create: (payload) => axios.post(REQUESTS, payload).then(unwrap),
  /** My Assets → the signed-in employee's own asset requests (kind "request"), each with its approval steps. */
  mine: () => axios.get(`${REQUESTS}/mine`).then(unwrap),
  /** Asset types an employee can ask for (Master Data → Asset Master) → { asset_types: [{ id, name, category }] } */
  mineTypes: () => axios.get(`${REQUESTS}/mine/types`).then(unwrap),
  /**
   * An employee asks for an asset: { asset_type_id, reason, urgency?, needed_by?, purpose?, project?, duration?,
   * specifications? }. It goes through the same three approval steps as an assignment.
   */
  request: (payload) => axios.post(`${REQUESTS}/mine`, payload).then(unwrap),
  /** `step` is the step being decided; the server answers 409 if the request has moved on. */
  approve: (id, { step, remarks }) =>
    axios.post(path(id, "approve"), { step, remarks }).then(unwrap),
  reject: (id, { step, remarks }) => axios.post(path(id, "reject"), { step, remarks }).then(unwrap),
  cancel: (id, { remarks }) => axios.post(path(id, "cancel"), { remarks }).then(unwrap),
  /** The holder asks to return the asset; it stays assigned until the asset team checks it. */
  requestReturn: (id, { remarks }) =>
    axios.post(path(id, "return-request"), { remarks }).then(unwrap),
  /** The final approver asks the holder to return the asset (the holder then answers with requestReturn). */
  askReturn: (id, { remarks }) => axios.post(path(id, "return-ask"), { remarks }).then(unwrap),
  rejectReturn: (id, { remarks }) =>
    axios.post(path(id, "return-reject"), { remarks }).then(unwrap),
  /** Accept a return, or record one directly. `condition`: "Good" | "Damaged". */
  returnAsset: (id, { remarks, condition }) =>
    axios.post(path(id, "return"), { remarks, condition }).then(unwrap),
  /** The Asset Handover Report (PDF) of an assigned asset. */
  handover: (id) => axios.get(path(id, "handover"), { responseType: "blob" }).then(unwrap),
};

const ASSIGNEES = "/assets/assignees";

/** Pickers of the Add Asset form: department → designation → existing / newly onboarded → employee. */
export const assetAssigneeApi = {
  /** { new_joiner_days, departments: [{ id, name }], asset_types: [...] }; 403 if the user may not assign. */
  options: () => axios.get(`${ASSIGNEES}/options`).then(unwrap),
  designations: (departmentId) =>
    axios
      .get(`${ASSIGNEES}/designations`, { params: { department_id: departmentId } })
      .then(unwrap),
  /** { department_id, joiner: "existing" | "new", designation_id?, search? } → { total, items } */
  employees: (params) => axios.get(`${ASSIGNEES}/employees`, { params }).then(unwrap),
};

const REGISTER = "/assets/register";

/** Asset Lifecycle → Asset Register, shared by everyone in the company. */
export const assetRegisterApi = {
  /** { items, asset_types } */
  list: () => axios.get(REGISTER).then(unwrap),
  /** `{ tag?, serial_number? }` → { tag, serial_number }: why each is already taken, or null. */
  check: (params) => axios.get(`${REGISTER}/check`, { params }).then(unwrap),
  /** My Assets: { items } assigned to the signed-in employee (finally approved, not returned). */
  mine: () => axios.get(`${REGISTER}/mine`).then(unwrap),
  /** With `employee_id` the new asset is also sent for assignment approval. */
  create: (payload) => axios.post(REGISTER, payload).then(unwrap),
  /** Send an in-stock asset for approval: { employee_id, purpose?, expected_return_date?, notes? } */
  assign: (id, payload) =>
    axios.post(`${REGISTER}/${encodeURIComponent(id)}/assign`, payload).then(unwrap),
  retire: (id) => axios.post(`${REGISTER}/${encodeURIComponent(id)}/retire`).then(unwrap),
  /** A damaged asset is fit to use again. */
  repaired: (id) => axios.post(`${REGISTER}/${encodeURIComponent(id)}/repaired`).then(unwrap),
  remove: (id) => axios.delete(`${REGISTER}/${encodeURIComponent(id)}`),
  /** { estimated_cost?, cost?, purchase_date?, vendor?, invoice_no? }: only what is sent changes. */
  update: (id, payload) => axios.patch(`${REGISTER}/${encodeURIComponent(id)}`, payload).then(unwrap),
  /** Attach bills (PDF / image, 5 MB each, 5 per asset). */
  uploadBills: (id, files) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    return axios.post(`${REGISTER}/${encodeURIComponent(id)}/bills`, form).then(unwrap);
  },
  removeBill: (id, index) =>
    axios.delete(`${REGISTER}/${encodeURIComponent(id)}/bills/${index}`).then(unwrap),
  /** Opens a bill in a new tab (read through the API: the storage address is private). */
  openBill: async (id, index) => {
    const tab = window.open("", "_blank"); // opened now, while the click still allows it
    try {
      const res = await axios.get(`${REGISTER}/${encodeURIComponent(id)}/bills/${index}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      throw err;
    }
  },
};

export default assetAssignmentApi;
