import { ShieldPlus } from "lucide-react";
import { InsuranceTab } from "@/features/employees/components/InsuranceTab";
import { useScreenActions } from "@/features/auth/data/module-access";

// Reimbursement claims have their own page: Payroll & Finance → Reimbursement Requests.
function OrgClaims() {
  const insuranceAccess = useScreenActions("employee.employee-management.employee-insurance");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ShieldPlus className="text-primary h-6 w-6" /> Claims & Insurance
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Manage the insurance policies assigned to your people. Expense claims are under
          Reimbursement Requests.
        </p>
      </div>

      {insuranceAccess.can("View") ? (
        <InsuranceTab />
      ) : (
        <p className="text-muted-foreground text-sm">
          You do not have access to employee insurance.
        </p>
      )}
    </div>
  );
}

export default OrgClaims;
