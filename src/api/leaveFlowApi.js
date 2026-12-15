// Leave flow (Master Data → Leave approval flow): which role does which of the two approval steps. /leave/flow
// Same contract as the payroll flow (/payroll/flow, see payrollFlowApi.js).
import axios from "./SuperAdmin_axios";

const unwrap = (res) => res.data;

export const leaveFlowApi = {
  /**
   * { configured, can_edit, my_steps, steps: [{ key, label, order, roles: [{ id, name }] }], roles: [{ id, name, status }] }
   * `steps` are the two approval steps in order: "first-approval" then "final-approval".
   * `my_steps` are the steps the signed-in user may do; null while the company has not saved its flow.
   */
  get: () => axios.get("/leave/flow").then(unwrap),
  /** `steps`: [{ key, role_ids }]. A step left out keeps its roles. Returns the saved flow. */
  save: (steps) => axios.put("/leave/flow", { steps }).then(unwrap),
};

export default leaveFlowApi;
