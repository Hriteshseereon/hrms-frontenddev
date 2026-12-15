// Master Data → Asset assign approval flow. Two views: the assignment requests with their three approvals, and
// the flow itself (which role does which step). The server enforces the flow: a request is approved step by step,
// the asset counts as assigned only after the final approval, and a rejection at any step ends it.
import { PackageCheck, Workflow } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { AssetAssignmentRequests } from "@/features/assets/components/AssetAssignmentRequests";
import { assetFlowApi } from "@/api/assetAssignmentApi";

export function AssetAssignFlowTab() {
  return (
    <Tabs defaultValue="requests" className="space-y-4">
      <TabsList>
        <TabsTrigger value="requests" className="gap-2">
          <PackageCheck className="h-4 w-4" /> Assignment requests
        </TabsTrigger>
        <TabsTrigger value="flow" className="gap-2">
          <Workflow className="h-4 w-4" /> Approval flow
        </TabsTrigger>
      </TabsList>

      <TabsContent value="requests">
        <AssetAssignmentRequests />
      </TabsContent>

      <TabsContent value="flow">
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
      </TabsContent>
    </Tabs>
  );
}
