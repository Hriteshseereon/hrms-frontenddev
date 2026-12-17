// Reports > Payment Report: the salary register of one month's payroll. Per employee the attendance, each
// component's rate and earned amount, gross pay, every deduction, loan balance, payment status and net pay, laid out
// like the printed register (each column holds up to five values one under the other). Download as PDF or Excel.
// Data: GET /payroll/reports/payment-register?period=YYYY-MM (&format=pdf | xlsx for the files).
import { useEffect, useState } from "react";
import { Download, Eye, FileText, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { payrollRunApi, detailText } from "@/api/payrollRunApi";

const num = (v) => {
  const n = Number(v ?? 0);
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
};
const days = (v) => Number(v ?? 0).toFixed(2);

// [titles top to bottom, right aligned?, (row) => values top to bottom]
const COLUMNS = [
  [["S.No"], false, (r) => [r.sno]],
  [
    ["Paycode", "Employee Name", "Father Name", "Department", "Designation"],
    false,
    (r) => [r.paycode, r.name, r.father_name, r.department, r.designation],
  ],
  [
    ["Card No.", "ESI No.", "PF No.", "Date of Join", "Bank A/C No."],
    false,
    (r) => [r.card_no, r.esi_no, r.pf_no, r.date_of_join, r.bank_account],
  ],
  [
    ["Present", "Absent", "HLD / Wo", "Leave", "TDW/ADW"],
    true,
    (r) => [
      days(r.present),
      days(r.absent),
      days(r.holidays),
      days(r.leave),
      `${days(r.tdw)}/${days(r.adw)}`,
    ],
  ],
  [
    ["Basic Rate", "HRA Rate", "DA Rate", "Conv. Rate", "Gross Amt"],
    true,
    (r) => [num(r.rate.basic), num(r.rate.hra), num(r.rate.da), num(r.rate.conv), num(r.gross_amt)],
  ],
  [
    ["Basic Earn", "HRA Earn", "DA Earn", "Conv. Earn", ""],
    true,
    (r) => [num(r.earn.basic), num(r.earn.hra), num(r.earn.da), num(r.earn.conv), ""],
  ],
  [
    ["Special Allw", "Medical Allw", "Travel Allow", "Cca", "Other Rate"],
    true,
    (r) => [
      num(r.rate.special),
      num(r.rate.medical),
      num(r.rate.travel),
      num(r.rate.cca),
      num(r.rate.other),
    ],
  ],
  [
    ["Special Allw", "Medical Allw", "Travel Allow", "Cca", "Other Inc."],
    true,
    (r) => [
      num(r.earn.special),
      num(r.earn.medical),
      num(r.earn.travel),
      num(r.earn.cca),
      num(r.earn.other),
    ],
  ],
  [["Gross Pay", "Arrear"], true, (r) => [num(r.gross_pay), num(r.arrear)]],
  [
    ["ESI", "PF", "VPF", "TDS", "Proft. Tax"],
    true,
    (r) => [num(r.ded.esi), num(r.ded.pf), num(r.ded.vpf), num(r.ded.tds), num(r.ded.pt)],
  ],
  [["", "", "", "", "Other Ded"], true, (r) => ["", "", "", "", num(r.ded.other)]],
  [
    ["Advance", "Loan", "Emp Well"],
    true,
    (r) => [num(r.ded.advance), num(r.ded.loan), num(r.ded.welfare)],
  ],
  [
    ["Total Dedc.", "Advance Bal.", "Loan Bal.", "Salary Status"],
    true,
    (r) => [num(r.total_deductions), num(r.advance_balance), num(r.loan_balance), r.salary_status],
  ],
  [["Net Pay"], true, (r) => [num(r.net_pay)]],
  [["Salary / Wages", "Slip Received"], false, () => []],
];

function Stack({ values, bold }) {
  return (
    <div className={`flex flex-col items-start gap-0.5 text-left ${bold ? "font-semibold" : ""}`}>
      {Array.from({ length: Math.max(values.length, 1) }, (_, i) => (
        <span key={i} className="min-h-[16px] whitespace-nowrap">
          {values[i] ?? ""}
        </span>
      ))}
    </div>
  );
}

// The month filter starts on the current month.
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const VALID_MONTH = /^\d{4}-\d{2}$/;

export function SalaryRegisterPanel({ canExport }) {
  // `period` is the month picked in the filter; `shown` the month whose report is on screen. The report is only
  // loaded when "View Report" is clicked, not on every change of the filter.
  const [period, setPeriod] = useState(thisMonth);
  const [shown, setShown] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!shown) return undefined;
    let alive = true;
    setLoading(true);
    setError("");
    payrollRunApi
      .paymentRegister(shown)
      .then((res) => alive && setData(res))
      .catch((e) => alive && setError(detailText(e, "Could not load the salary register.")))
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
    // a different month: the report on screen is not that month's, so it goes until "View Report" is clicked
    if (value !== shown) {
      setShown("");
      setData(null);
      setError("");
    }
  };

  const download = async (format) => {
    setBusy(format);
    try {
      await payrollRunApi.downloadPaymentRegister(shown, format);
    } catch (e) {
      toast.error(detailText(e, "Could not download the salary register."));
    } finally {
      setBusy("");
    }
  };

  const rows = data?.rows ?? [];
  const totals = data?.totals;
  const noRun = data && data.run === null;
  return (
    <div className="space-y-4">
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-end gap-4 p-5">
          <div className="space-y-1.5">
            <Label htmlFor="payment-report-month">Month</Label>
            <Input
              id="payment-report-month"
              type="month"
              className="w-[200px]"
              value={period}
              onChange={(e) => changeMonth(e.target.value)}
            />
          </div>
          <Button onClick={view} disabled={loading || !period}>
            <Eye className="h-4 w-4" /> {loading ? "Loading…" : "View Report"}
          </Button>
          {data?.run && (
            <div className="text-muted-foreground text-sm">Payroll status: {data.run.status}</div>
          )}
        </CardContent>
      </Card>
      {!shown ? (
        <Card className="shadow-card">
          <CardContent className="text-muted-foreground p-10 text-center text-sm">
            Choose a month and click View Report.
          </CardContent>
        </Card>
      ) : (
        <Card className="shadow-card overflow-hidden">
          <CardContent className="relative border-b p-4">
            {/* Report title, centred and stacked like the printed statement */}
            <div className="space-y-1.5 text-center font-bold">
              <div className="text-base uppercase">{data?.company ?? ""}</div>
              {data?.subtitle && <div className="text-sm uppercase">{data.subtitle}</div>}
              <div className="text-sm">
                Salary Pay Statement Report For The Month Of : {data?.month_label ?? shown}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-end gap-2 lg:absolute lg:top-4 lg:right-4 lg:mt-0">
              <Button
                size="sm"
                variant="outline"
                disabled={loading}
                onClick={() => setReload((n) => n + 1)}
                title="Reload"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
              {canExport && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy || !rows.length}
                    onClick={() => download("pdf")}
                  >
                    <FileText className="h-4 w-4" /> {busy === "pdf" ? "Preparing…" : "PDF"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy || !rows.length}
                    onClick={() => download("xlsx")}
                  >
                    <Download className="h-4 w-4" /> {busy === "xlsx" ? "Preparing…" : "Excel"}
                  </Button>
                </>
              )}
            </div>
          </CardContent>
          {error && <p className="text-destructive px-4 py-3 text-sm">{error}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="border-foreground/70 border-y-2">
                <tr className="align-top">
                  {COLUMNS.map(([titles], i) => (
                    <th
                      key={i}
                      className={`border-dotted px-2 py-2 text-left ${i > 1 ? "border-l" : ""}`}
                    >
                      <Stack values={titles} bold />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && !rows.length && (
                  <tr>
                    <td colSpan={COLUMNS.length} className="p-4">
                      <Skeleton className="h-20 w-full" />
                    </td>
                  </tr>
                )}
                {!loading && !rows.length && !error && (
                  <tr>
                    <td
                      colSpan={COLUMNS.length}
                      className="text-muted-foreground p-8 text-center text-sm"
                    >
                      {noRun
                        ? "No submitted payroll for this month."
                        : "No employees on this month's payroll."}
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.paycode + r.sno} className="hover:bg-muted/30 border-b align-top">
                    {COLUMNS.map(([, , get], i) => (
                      <td
                        key={i}
                        className={`border-dotted px-2 py-1.5 ${i > 1 ? "border-l" : ""}`}
                      >
                        <Stack values={get(r)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {totals && rows.length > 0 && (
                <tfoot className="border-foreground/70 border-y-2 font-semibold">
                  <tr>
                    {COLUMNS.map((_, i) => (
                      <td
                        key={i}
                        className={`px-2 py-2 text-left ${i > 1 ? "border-l border-dotted" : ""}`}
                      >
                        {i === 1 ? <span className="block text-left">Total</span> : null}
                        {i === 4 ? num(totals.gross_amt) : null}
                        {i === 8 ? num(totals.gross_pay) : null}
                        {i === 12 ? num(totals.total_deductions) : null}
                        {i === 13 ? num(totals.net_pay) : null}
                      </td>
                    ))}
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

export default SalaryRegisterPanel;
