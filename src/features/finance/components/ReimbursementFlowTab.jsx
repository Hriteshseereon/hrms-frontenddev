// Master Data → Reimbursement approval flow: which role does which step. The server enforces the flow: a claim is
// approved step by step, it counts as approved only after the final approval, and a rejection at any step ends it.
// The claims themselves are under Payroll & Finance → Reimbursement Requests.
import { Workflow } from "lucide-react";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { reimbursementFlowApi } from "@/api/reimbursementApi";

export function ReimbursementFlowTab() {
  return (
    <RoleFlowEditor
      api={reimbursementFlowApi}
      icon={Workflow}
      title="Reimbursement Approval Flow"
      description="A reimbursement claim is approved in two steps. Give each step to the role that does it; only users with that role can do the step, not admins. After the final approval the claim is approved for payment."
      emptyStepText="No role — nobody can approve"
      name="reimbursement approval flow"
      savedMessage="Reimbursement approval flow saved. Each step can now be done only by its roles."
      noRolesHint="No roles yet. Create roles such as Manager, HR and Finance in Roles & Permissions, then assign the two steps here."
    />
  );
}
