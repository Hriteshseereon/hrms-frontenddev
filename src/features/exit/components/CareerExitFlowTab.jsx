// Master Data → Career & Exit approval flow. Two views: the resignation requests with their three approvals, and
// the flow itself (which role does which step). The server enforces the flow: a resignation is approved step by
// step, the employee goes on notice only after the final approval, and a rejection at any step ends it.
import { LogOut, PackageCheck, Workflow } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { ResignationApprovalRequests } from "@/features/exit/components/ResignationApprovalRequests";
import { FnfSettlements } from "@/features/exit/components/FnfSettlements";
import { careerExitFlowApi } from "@/api/careerExitApi";

export function CareerExitFlowTab() {
  return (
    <Tabs defaultValue="requests" className="space-y-4">
      <TabsList>
        <TabsTrigger value="requests" className="gap-2">
          <LogOut className="h-4 w-4" /> Resignation requests
        </TabsTrigger>
        <TabsTrigger value="fnf" className="gap-2">
          <PackageCheck className="h-4 w-4" /> Full &amp; Final settlements
        </TabsTrigger>
        <TabsTrigger value="flow" className="gap-2">
          <Workflow className="h-4 w-4" /> Approval flow
        </TabsTrigger>
      </TabsList>

      <TabsContent value="requests">
        <ResignationApprovalRequests />
      </TabsContent>

      <TabsContent value="fnf">
        <FnfSettlements />
      </TabsContent>

      <TabsContent value="flow">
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
      </TabsContent>
    </Tabs>
  );
}
