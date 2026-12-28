// Master Data → Regularisation approval flow: which role does which of the two approval steps of an attendance
// regularisation request (a missed punch-out, a punch outside the office, a day with no punch).
// The flow is saved through /attendance/regularisation-flow; from the first save on, every new request follows it:
// a step can be done only by the roles it was given to (for the branches their role covers) and by admins, and the
// approvals list shows each step's Approve / Reject to them. A request is approved only after both steps; a
// rejection at either step ends it. Until the flow is saved, the reporting manager approves (then HR, if set).
import { ClipboardCheck } from "lucide-react";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { regularisationFlowApi } from "@/api/regularisationFlowApi";

export function RegularisationFlowTab() {
  return (
    <RoleFlowEditor
      api={regularisationFlowApi}
      icon={ClipboardCheck}
      title="Regularisation Approval Flow"
      description="A regularisation request is approved in two steps. Give each step to the role that does it; only that role can do the step. Until you save, the reporting manager approves."
      name="regularisation approval flow"
      savedMessage="Regularisation approval flow saved. New requests now follow it."
      noRolesHint="No roles yet. Create roles such as Team Lead and HR in Roles & Permissions, then assign the two steps here."
    />
  );
}
