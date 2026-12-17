// Reports > ECR: the bank payment sheet of one month's payroll (the run the Payment Report shows): Sl No, employee
// code, name, bank, IFSC, account number and net amount. Pick the month, click View ECR, download the Excel file
// (the same file as the run's "ECR Format" button).
// Data: GET /payroll/reports/ecr?period=YYYY-MM
import { useEffect, useState } from "react";
import { Download, Eye } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { payrollRunApi, detailText, saveEcrWorkbook } from "@/api/payrollRunApi";

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const VALID_MONTH = /^\d{4}-\d{2}$/;
const money = (v) =>
  Number(v ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function EcrReportPanel({ canExport }) {
  // `period` is the month in the filter; `shown` the month on screen (loaded only when View is clicked)
  const [period, setPeriod] = useState(thisMonth);
  const [shown, setShown] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!shown) return undefined;
    let alive = true;
    setLoading(true);
    setError("");
    payrollRunApi
      .ecrReport(shown)
      .then((res) => alive && setData(res))
      .catch((e) => alive && setError(detailText(e, "Could not load the ECR.")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [shown, reload]);

  const view = () => {
    if (!VALID_MONTH.test(period)) {
      toast.error("Choose a month.");
      return;
    }
    if (period === shown) setReload((n) => n + 1);
    else {
      setData(null);
      setShown(period);
    }
  };

  const changeMonth = (value) => {
    setPeriod(value);
    if (value !== shown) {
      setShown("");
      setData(null);
      setError("");
    }
  };

  const rows = data?.rows ?? [];

  const download = async () => {
    setSaving(true);
    try {
      await saveEcrWorkbook(rows, shown);
    } catch (e) {
      toast.error(detailText(e, "Could not download the ECR."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-end gap-4 p-5">
          <div className="space-y-1.5">
            <Label htmlFor="ecr-report-month">Month</Label>
            <Input
              id="ecr-report-month"
              type="month"
              className="w-[200px]"
              value={period}
              onChange={(e) => changeMonth(e.target.value)}
            />
          </div>
          <Button onClick={view} disabled={loading || !period}>
            <Eye className="h-4 w-4" /> {loading ? "Loading…" : "View ECR"}
          </Button>
          {data?.run && (
            <div className="text-muted-foreground text-sm">Payroll status: {data.run.status}</div>
          )}
        </CardContent>
      </Card>

      {!shown ? (
        <Card className="shadow-card">
          <CardContent className="text-muted-foreground p-10 text-center text-sm">
            Choose a month and click View ECR.
          </CardContent>
        </Card>
      ) : (
        <Card className="shadow-card overflow-hidden">
          <CardContent className="relative border-b p-4">
            <div className="text-center font-bold">ECR Format — {shown}</div>
            {canExport && (
              <div className="mt-3 flex justify-end lg:absolute lg:top-3 lg:right-4 lg:mt-0">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving || !rows.length}
                  onClick={download}
                >
                  <Download className="h-4 w-4" /> {saving ? "Preparing…" : "Excel"}
                </Button>
              </div>
            )}
          </CardContent>
          {error && <p className="text-destructive px-4 py-3 text-sm">{error}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 border-b text-left">
                <tr>
                  <th className="w-16 px-4 py-2.5 font-semibold">Sl No.</th>
                  <th className="px-4 py-2.5 font-semibold">Employee Code</th>
                  <th className="px-4 py-2.5 font-semibold">Employee Name</th>
                  <th className="px-4 py-2.5 font-semibold">Bank Name</th>
                  <th className="px-4 py-2.5 font-semibold">IFSC</th>
                  <th className="px-4 py-2.5 font-semibold">Account No</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Net Amount</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={7} className="p-4">
                      <Skeleton className="h-16 w-full" />
                    </td>
                  </tr>
                )}
                {!loading && !rows.length && !error && (
                  <tr>
                    <td colSpan={7} className="text-muted-foreground p-8 text-center">
                      {data && !data.run
                        ? "No submitted payroll for this month."
                        : "No employees on this month's payroll."}
                    </td>
                  </tr>
                )}
                {!loading &&
                  rows.map((r) => (
                    <tr key={r.employee_id} className="hover:bg-muted/30 border-b">
                      <td className="px-4 py-2">{r.sno}</td>
                      <td className="px-4 py-2 font-medium">{r.employee_code}</td>
                      <td className="px-4 py-2">{r.name}</td>
                      <td className="px-4 py-2">{r.bank_name || "-"}</td>
                      <td className="px-4 py-2">{r.ifsc || "-"}</td>
                      <td className="px-4 py-2">{r.account_no || "-"}</td>
                      <td className="px-4 py-2 text-right">{money(r.net)}</td>
                    </tr>
                  ))}
              </tbody>
              {!loading && rows.length > 0 && (
                <tfoot className="border-t-2 font-semibold">
                  <tr>
                    <td colSpan={6} className="px-4 py-2 text-right">
                      Total
                    </td>
                    <td className="px-4 py-2 text-right">{money(data?.total)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

export default EcrReportPanel;
