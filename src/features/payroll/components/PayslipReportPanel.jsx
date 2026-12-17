// Reports > Payslips: the salary slips of one month's payroll (the run the Payment Report shows). Pick the month,
// click View, then download one employee's slip or all of them in one PDF.
// Data: GET /payroll/reports/payslips?period=YYYY-MM and GET /payroll/reports/payslips/pdf?period=&employee_id=
import { useEffect, useState } from "react";
import { Download, Eye, FileDown, Search } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { payrollRunApi, detailText } from "@/api/payrollRunApi";

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const VALID_MONTH = /^\d{4}-\d{2}$/;
const money = (v) =>
  Number(v ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The error text of a download: a failed blob request carries its JSON body as a Blob. */
async function blobError(e, fallback) {
  const data = e?.response?.data;
  if (data instanceof Blob) {
    try {
      const body = JSON.parse(await data.text());
      if (typeof body?.detail === "string") return body.detail;
    } catch {
      // not JSON: keep the request error
    }
  }
  return detailText(e, fallback);
}

export function PayslipReportPanel() {
  // `period` is the month in the filter; `shown` the month on screen (loaded only when View is clicked)
  const [period, setPeriod] = useState(thisMonth);
  const [shown, setShown] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!shown) return undefined;
    let alive = true;
    setLoading(true);
    setError("");
    payrollRunApi
      .payslipReport(shown)
      .then((res) => alive && setData(res))
      .catch((e) => alive && setError(detailText(e, "Could not load the payslips.")))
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

  const download = async (emp) => {
    const key = emp ? emp.employee_id : "all";
    setBusy(key);
    try {
      await payrollRunApi.downloadPayslipReport(shown, emp?.employee_id, emp?.employee_code);
    } catch (e) {
      toast.error(await blobError(e, "Could not download the payslip."));
    } finally {
      setBusy("");
    }
  };

  const items = data?.items ?? [];
  const q = search.trim().toLowerCase();
  const rows = q
    ? items.filter((r) => `${r.employee_code ?? ""} ${r.name ?? ""}`.toLowerCase().includes(q))
    : items;
  const ready = Boolean(data?.ready);

  return (
    <div className="space-y-4">
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-end gap-4 p-5">
          <div className="space-y-1.5">
            <Label htmlFor="payslip-report-month">Month</Label>
            <Input
              id="payslip-report-month"
              type="month"
              className="w-[200px]"
              value={period}
              onChange={(e) => changeMonth(e.target.value)}
            />
          </div>
          <Button onClick={view} disabled={loading || !period}>
            <Eye className="h-4 w-4" /> {loading ? "Loading…" : "View Payslips"}
          </Button>
          {data?.run && (
            <div className="text-muted-foreground text-sm">Payroll status: {data.run.status}</div>
          )}
        </CardContent>
      </Card>

      {!shown ? (
        <Card className="shadow-card">
          <CardContent className="text-muted-foreground p-10 text-center text-sm">
            Choose a month and click View Payslips.
          </CardContent>
        </Card>
      ) : (
        <Card className="shadow-card overflow-hidden">
          <CardContent className="flex flex-wrap items-center gap-3 border-b p-4">
            <div className="relative w-full sm:w-[300px]">
              <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
              <Input
                className="pl-9"
                placeholder="Search by employee code or name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search employees"
              />
            </div>
            <div className="ml-auto">
              <Button
                size="sm"
                variant="outline"
                disabled={!ready || !items.length || !!busy}
                onClick={() => download(null)}
              >
                <Download className="h-4 w-4" />
                {busy === "all" ? "Preparing…" : "Download all"}
              </Button>
            </div>
          </CardContent>
          {error && <p className="text-destructive px-4 py-3 text-sm">{error}</p>}
          {data?.run && !ready && (
            <p className="bg-muted/40 text-muted-foreground px-4 py-2 text-sm">
              Payslips can be downloaded once this month&apos;s payroll is approved (it is{" "}
              {data.run.status}).
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 border-b text-left">
                <tr>
                  <th className="w-16 px-4 py-2.5 font-semibold">S.No</th>
                  <th className="px-4 py-2.5 font-semibold">Employee Code</th>
                  <th className="px-4 py-2.5 font-semibold">Employee Name</th>
                  <th className="px-4 py-2.5 font-semibold">Department</th>
                  <th className="px-4 py-2.5 font-semibold">Designation</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Net Pay</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Payslip</th>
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
                        : q
                          ? "No employee matches the search."
                          : "No employees on this month's payroll."}
                    </td>
                  </tr>
                )}
                {!loading &&
                  rows.map((emp, i) => (
                    <tr
                      key={emp.employee_id}
                      className="hover:bg-muted/30 border-b last:border-b-0"
                    >
                      <td className="px-4 py-2">{i + 1}</td>
                      <td className="px-4 py-2 font-medium">{emp.employee_code}</td>
                      <td className="px-4 py-2">{emp.name}</td>
                      <td className="px-4 py-2">{emp.department || "-"}</td>
                      <td className="px-4 py-2">{emp.designation || "-"}</td>
                      <td className="px-4 py-2 text-right">{money(emp.net)}</td>
                      <td className="px-4 py-2 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!ready || !!busy}
                          onClick={() => download(emp)}
                          aria-label={`Download payslip of ${emp.name}`}
                        >
                          <FileDown className="h-4 w-4" />
                          {busy === emp.employee_id ? "Preparing…" : "PDF"}
                        </Button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

export default PayslipReportPanel;
