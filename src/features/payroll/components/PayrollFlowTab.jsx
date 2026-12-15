// Master Data → Payroll flow: which role does which step of the monthly payroll.
// The flow is saved through /payroll/flow; from the first save on, the server lets a step be done only by the
// roles it was given to (and admins), and the Attendance and Payroll screens show each step's buttons to them.
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { payrollFlowApi } from "@/api/payrollFlowApi";
import { setPayrollFlow } from "@/features/payroll/data/payroll-flow";

export function PayrollFlowTab() {
  return (
    <RoleFlowEditor
      api={payrollFlowApi}
      onApply={setPayrollFlow}
      title="Payroll Flow"
      description="Give each step of the monthly payroll to the role that does it. Only that role can do the step."
      name="payroll flow"
      savedMessage="Payroll flow saved. Each step can now be done only by its roles."
      noRolesHint="No roles yet. Create roles such as HR and Finance in Roles & Permissions, then assign the steps here."
    />
  );
}
