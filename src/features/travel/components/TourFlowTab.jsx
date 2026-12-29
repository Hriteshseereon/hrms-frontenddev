// Master Data → All Workflows → Tour approval flow: which role does which of the two steps. The server enforces
// the flow. The tour requests themselves are under Time & Leave → Tours & Travel (/org/tours).
import { Workflow } from "lucide-react";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { tourFlowApi } from "@/api/tourApi";

export function TourFlowTab() {
  return (
    <RoleFlowEditor
      api={tourFlowApi}
      icon={Workflow}
      title="Tour Approval Flow"
      description="A tour is approved in two steps. Give each step to the role that does it; only users with that role can do the step, not admins."
      emptyStepText="No role — nobody can approve"
      name="tour approval flow"
      savedMessage="Tour approval flow saved. Each step can now be done only by its roles."
      noRolesHint="No roles yet. Create roles such as Manager, HR and Finance in Roles & Permissions, then assign the two steps here."
    />
  );
}
