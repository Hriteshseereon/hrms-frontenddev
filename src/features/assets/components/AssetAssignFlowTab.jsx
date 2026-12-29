// Master Data → Asset assign approval flow: which role does which step. The server enforces the flow: a request is
// approved step by step, the asset counts as assigned only after the final approval, and a rejection at any step ends
// it. The requests themselves are under Work & Assets → Assignment Requests.
import { Workflow } from "lucide-react";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { assetFlowApi } from "@/api/assetAssignmentApi";

export function AssetAssignFlowTab() {
  return (
    <RoleFlowEditor
      api={assetFlowApi}
      icon={Workflow}
      title="Asset Assign Approval Flow"
      description="An asset assignment is approved in three steps. Give each step to the role that does it; only users with that role can do the step, not admins."
      emptyStepText="No role — nobody can approve"
      name="asset assign approval flow"
      savedMessage="Asset assign approval flow saved. Each step can now be done only by its roles."
      noRolesHint="No roles yet. Create roles such as Manager, IT and Finance in Roles & Permissions, then assign the three steps here."
    />
  );
}
