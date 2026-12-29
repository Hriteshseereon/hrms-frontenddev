// Master Data → Tour approval flow. Two views: the tour requests with their two approvals, and the flow itself
// (which role does which step). The server enforces the flow.
import { Plane, Workflow } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { TourRequests } from "@/features/travel/components/TourRequests";
import { tourFlowApi } from "@/api/tourApi";

export function TourFlowTab() {
  return (
    <Tabs defaultValue="requests" className="space-y-4">
      <TabsList>
        <TabsTrigger value="requests" className="gap-2">
          <Plane className="h-4 w-4" /> Tour requests
        </TabsTrigger>
        <TabsTrigger value="flow" className="gap-2">
          <Workflow className="h-4 w-4" /> Approval flow
        </TabsTrigger>
      </TabsList>

      <TabsContent value="requests">
        <TourRequests />
      </TabsContent>

      <TabsContent value="flow">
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
      </TabsContent>
    </Tabs>
  );
}
