// Master Data → Reimbursement approval flow. Two views: the reimbursement claims with their three approvals, and
// the flow itself (which role does which step). The server enforces the flow: a claim is approved step by step,
// it counts as approved only after the final approval, and a rejection at any step ends it.
import { Receipt, Workflow } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RoleFlowEditor } from "@/components/common/RoleFlowEditor";
import { ReimbursementRequests } from "@/features/finance/components/ReimbursementRequests";
import { reimbursementFlowApi } from "@/api/reimbursementApi";

export function ReimbursementFlowTab() {
  return (
    <Tabs defaultValue="requests" className="space-y-4">
      <TabsList>
        <TabsTrigger value="requests" className="gap-2">
          <Receipt className="h-4 w-4" /> Reimbursement requests
        </TabsTrigger>
        <TabsTrigger value="flow" className="gap-2">
          <Workflow className="h-4 w-4" /> Approval flow
        </TabsTrigger>
      </TabsList>

      <TabsContent value="requests">
        <ReimbursementRequests />
      </TabsContent>

      <TabsContent value="flow">
        <RoleFlowEditor
          api={reimbursementFlowApi}
          icon={Workflow}
          title="Reimbursement Approval Flow"
          description="A reimbursement claim is approved in three steps. Give each step to the role that does it; only users with that role can do the step, not admins. After the final approval the claim is approved for payment."
          emptyStepText="No role — nobody can approve"
          name="reimbursement approval flow"
          savedMessage="Reimbursement approval flow saved. Each step can now be done only by its roles."
          noRolesHint="No roles yet. Create roles such as Manager, HR and Finance in Roles & Permissions, then assign the three steps here."
        />
      </TabsContent>
    </Tabs>
  );
}
