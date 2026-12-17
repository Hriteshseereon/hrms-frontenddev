import { useState } from "react";
import { FileBarChart } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useScopedEmployees } from "@/features/employees/components/CasePieces";
import {
  PfYtdStatement,
  YtdSummary,
  EsiYtdStatement,
} from "@/features/payroll/components/YtdReport";
import { ItDeclaration, ItStatement } from "@/features/payroll/components/ItReports";
import { SalaryRegisterPanel } from "@/features/payroll/components/SalaryRegisterPanel";
import { FormXiiiPanel } from "@/features/payroll/components/FormXiiiPanel";
import { PayslipReportPanel } from "@/features/payroll/components/PayslipReportPanel";
import { EcrReportPanel } from "@/features/payroll/components/EcrReportPanel";
import { useScreenAccess, useVisibleTabs } from "@/features/auth/data/module-access";
import { ROLE_NAV } from "@/features/auth/data/auth-session";
import { useSessionStore } from "@/features/auth/data/session-store";

// Sidebar > Reports. "Payment Report" = the month's salary register (roles with the Payment Report screen ticked,
// or payroll staff); "Employee Reports" = one employee's YTD / PF / ESI / IT reports (admins and payroll roles).
function ReportsPage() {
  const role = useSessionStore((s) => s.role);
  const payment = useScreenAccess("payment-report");
  const formXiii = useScreenAccess("form-xiii");
  const payslipReport = useScreenAccess("payslip-report");
  const ecrReport = useScreenAccess("ecr-report");
  const payrollRun = useScreenAccess("payroll-run");
  const payslips = useScreenAccess("payslips");
  const nav = ROLE_NAV[role];
  const payrollStaff =
    nav === "*" ||
    (Array.isArray(nav) && nav.includes("/org/payroll-reports")) ||
    payrollRun.canView ||
    payslips.canView;
  const tabs = useVisibleTabs([
    ...(payment.canView || payrollStaff ? [{ value: "payment" }] : []),
    ...(payslipReport.canView || payrollStaff ? [{ value: "payslips" }] : []),
    ...(ecrReport.canView || payrollStaff ? [{ value: "ecr" }] : []),
    ...(formXiii.canView || payrollStaff ? [{ value: "form-xiii" }] : []),
    ...(payrollStaff ? [{ value: "employee" }] : []),
  ]);
  const [tab, setTab] = useState("payment");
  const current = tabs.pick(tab);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <FileBarChart className="text-primary h-6 w-6" /> Reports
        </h1>
        {/* <p className="text-muted-foreground mt-1 text-sm">
          Pick a month to see its payment report (salary register), or review one employee&apos;s
          payroll reports.
        </p> */}
      </div>
      {!current ? (
        <Card className="shadow-card">
          <CardContent className="text-muted-foreground p-10 text-center text-sm">
            No reports are assigned to your role.
          </CardContent>
        </Card>
      ) : (
        <Tabs value={current} onValueChange={setTab}>
          <TabsList className="flex-wrap">
            {tabs.has("payment") && <TabsTrigger value="payment">Payment Report</TabsTrigger>}
            {tabs.has("payslips") && <TabsTrigger value="payslips">Payslips</TabsTrigger>}
            {tabs.has("ecr") && <TabsTrigger value="ecr">ECR</TabsTrigger>}
            {tabs.has("form-xiii") && <TabsTrigger value="form-xiii">Form XIII</TabsTrigger>}
            {/* {tabs.has("employee") && <TabsTrigger value="employee">Employee Reports</TabsTrigger>} */}
          </TabsList>
          {tabs.has("payment") && (
            <TabsContent value="payment" className="mt-5">
              <SalaryRegisterPanel canExport={payment.can("Export") || payrollStaff} />
            </TabsContent>
          )}
          {tabs.has("payslips") && (
            <TabsContent value="payslips" className="mt-5">
              <PayslipReportPanel />
            </TabsContent>
          )}
          {tabs.has("ecr") && (
            <TabsContent value="ecr" className="mt-5">
              <EcrReportPanel canExport={ecrReport.can("Export") || payrollStaff} />
            </TabsContent>
          )}
          {tabs.has("form-xiii") && (
            <TabsContent value="form-xiii" className="mt-5">
              <FormXiiiPanel />
            </TabsContent>
          )}
          {tabs.has("employee") && (
            <TabsContent value="employee" className="mt-5">
              <PayrollReports />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}

function PayrollReports() {
  // Tenant-scoped, reactive roster (the static EMPLOYEES seed listed every entity's people and missed new hires).
  const SEEREON = useScopedEmployees();
  const [empId, setEmpId] = useState(SEEREON[5]?.id ?? SEEREON[0]?.id ?? "");
  const emp = SEEREON.find((e) => e.id === empId) ?? SEEREON[0];

  if (!emp) {
    return (
      <div className="space-y-6">
        <Card className="shadow-card">
          <CardContent className="text-muted-foreground p-10 text-center text-sm">
            No employees in this organisation yet.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-end gap-4 p-5">
          <div className="w-full min-w-0 space-y-1.5 sm:w-auto">
            <Label htmlFor="emp">Employee</Label>
            <Select value={emp.id} onValueChange={setEmpId}>
              <SelectTrigger id="emp" className="w-full sm:w-[300px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEEREON.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name} · {e.id} · {e.role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="text-muted-foreground text-sm">
            {emp.dept} · {emp.branch} · {emp.status}
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="ytd">
        <TabsList className="flex-wrap">
          <TabsTrigger value="ytd">YTD Report</TabsTrigger>
          <TabsTrigger value="pf">PF YTD Statement</TabsTrigger>
          <TabsTrigger value="esi">ESI YTD Statement</TabsTrigger>
          <TabsTrigger value="its">IT Statement</TabsTrigger>
          <TabsTrigger value="itd">IT Declaration</TabsTrigger>
        </TabsList>
        <TabsContent value="ytd" className="mt-5">
          <YtdSummary emp={emp} />
        </TabsContent>
        <TabsContent value="pf" className="mt-5">
          <PfYtdStatement emp={emp} />
        </TabsContent>
        <TabsContent value="esi" className="mt-5">
          <EsiYtdStatement emp={emp} />
        </TabsContent>
        <TabsContent value="its" className="mt-5">
          <ItStatement emp={emp} />
        </TabsContent>
        <TabsContent value="itd" className="mt-5">
          <ItDeclaration emp={emp} readOnly />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default ReportsPage;
