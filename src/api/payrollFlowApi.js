// Payroll flow (Master Data → Payroll flow): which role does which step of the monthly payroll. /payroll/flow
import axios from "./SuperAdmin_axios";

const unwrap = (res) => res.data;

export const payrollFlowApi = {
  /**
   * { configured, can_edit, my_steps, steps: [{ key, label, order, roles: [{ id, name }] }], roles: [{ id, name, status }] }
   * `my_steps` are the steps the signed-in user may do; null while the company has not saved its flow.
   */
  get: () => axios.get("/payroll/flow").then(unwrap),
  /** `steps`: [{ key, role_ids }]. A step left out keeps its roles. Returns the saved flow. */
  save: (steps) => axios.put("/payroll/flow", { steps }).then(unwrap),
};

export default payrollFlowApi;
