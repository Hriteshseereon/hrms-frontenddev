// Master Data → Career & Exit approval flow: which role does which step. The server enforces the flow: a resignation
// is approved step by step, the employee goes on notice only after the final approval, and a rejection at any step
// ends it. The requests and settlements are under People → Resignation Requests / Full & Final Settlements.
import { Workflow } from "lucide-react";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { careerExitFlowApi } from "@/api/careerExitApi";

export function CareerExitFlowTab() {
  return (
    <RoleFlowEditor
      api={careerExitFlowApi}
      icon={Workflow}
      title="Career & Exit Approval Flow"
      description="A resignation is approved in three steps. Give each step to the role that does it; only users with that role can do the step, not admins. After the final approval, the role of the final step receives the employee's Full & Final settlement form, with the asset return checklist."
      emptyStepText="No role — nobody can approve"
      name="career & exit approval flow"
      savedMessage="Career & Exit approval flow saved. Each step can now be done only by its roles."
      noRolesHint="No roles yet. Create roles such as Manager, HR and Unit Head in Roles & Permissions, then assign the three steps here."
    />
  );
}
