import { Receipt, ShieldPlus } from "lucide-react";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { ScrollTabsList } from "@/components/common/ScrollTabs";
import { InsuranceTab } from "@/features/employees/components/InsuranceTab";
import { ReimbursementRequests } from "@/features/finance/components/ReimbursementRequests";
import { useScreenActions } from "@/features/auth/data/module-access";

function OrgClaims() {
  // Either screen opens the claims: "Claims & Insurance" (Payroll) or "Reimbursement Claims" (Reimbursement module).
  const payrollClaims = useScreenActions("payroll.claims.reimbursements");
  const moduleClaims = useScreenActions("reimbursement.reimbursement.reimbursement-claims");
  const claimAccess = { can: (action) => payrollClaims.can(action) || moduleClaims.can(action) };
  const insuranceAccess = useScreenActions("employee.employee-management.employee-insurance");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Receipt className="text-primary h-6 w-6" /> Claims & Reimbursements
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Follow employee expense claims through the company's reimbursement approval flow and manage
          the insurance policies assigned to your people. Each step is approved or rejected, with
          remarks, by the role it was given to under Master Data.
        </p>
      </div>

      <Tabs defaultValue={claimAccess.can("View") ? "claims" : "insurance"}>
        <ScrollTabsList>
          {claimAccess.can("View") && (
            <TabsTrigger value="claims">
              <Receipt className="h-4 w-4" /> Reimbursement Claims
            </TabsTrigger>
          )}
          {insuranceAccess.can("View") && (
            <TabsTrigger value="insurance">
              <ShieldPlus className="h-4 w-4" /> Employee Insurance
            </TabsTrigger>
          )}
        </ScrollTabsList>

        {claimAccess.can("View") && (
          <TabsContent value="claims" className="pt-4">
            <ReimbursementRequests />
          </TabsContent>
        )}

        {insuranceAccess.can("View") && (
          <TabsContent value="insurance" className="pt-4">
            <InsuranceTab />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export default OrgClaims;
