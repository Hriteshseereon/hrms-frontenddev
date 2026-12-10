// Master Data → Leave approval flow: which role does which of the two approval steps of a leave request.
// The flow is saved through /leave/flow; from the first save on, the server lets a step be done only by the roles
// it was given to (and admins), and Leave Applications shows each step's Approve / Reject buttons to them.
// A request is approved only after both steps; a rejection at either step ends it.
import { CalendarCheck } from "lucide-react";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { leaveFlowApi } from "@/api/leaveFlowApi";
import { setLeaveFlow } from "@/features/leave/data/leave-flow";

export function LeaveFlowTab() {
  return (
    <RoleFlowEditor
      api={leaveFlowApi}
      onApply={setLeaveFlow}
      icon={CalendarCheck}
      title="Leave Approval Flow"
      description="A leave request is approved in two steps. Give each step to the role that does it; only that role can do the step."
      name="leave approval flow"
      savedMessage="Leave approval flow saved. Each step can now be done only by its roles."
      noRolesHint="No roles yet. Create roles such as Manager and HR in Roles & Permissions, then assign the two steps here."
    />
  );
}
