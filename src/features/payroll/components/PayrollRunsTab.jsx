// Payroll runs on the real API: the server calculates, checks and approves; this screen only shows its numbers
// and offers the actions the permissions / next_action allow.
import Link from "@/lib/router";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { payrollRunApi, detailText } from "@/api/payrollRunApi";
import { useScreenActions } from "@/features/auth/data/module-access";
import { FLOW_STEP, usePayrollFlow } from "@/features/payroll/data/payroll-flow";

const STATUS_TONE = {
  Draft: "bg-muted text-muted-foreground border-border",
  "Checks Failed": "bg-red-100 text-red-700 border-red-300",
  "Checks Passed": "bg-emerald-100 text-emerald-700 border-emerald-300",
  "Pending Approval": "bg-amber-100 text-amber-700 border-amber-300",
  Approved: "bg-blue-100 text-blue-700 border-blue-300",
  Processed: "bg-indigo-100 text-indigo-700 border-indigo-300",
  Paid: "bg-emerald-100 text-emerald-800 border-emerald-400",
  Rejected: "bg-red-100 text-red-700 border-red-300",
};
const SEVERITY_TONE = {
  error: "bg-red-100 text-red-700 border-red-300",
  warning: "bg-amber-100 text-amber-700 border-amber-300",
  info: "bg-blue-100 text-blue-700 border-blue-300",
};
const EDITABLE = ["Draft", "Checks Failed", "Checks Passed"];

const normalizeHeader = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

function paymentRecordRows(response, status) {
  const rows = Array.isArray(response)
    ? response
    : response?.payment_records ?? response?.records ?? response?.items ?? response?.results ?? response?.rows ?? response?.employees ?? response?.data ?? [];
  return (Array.isArray(rows) ? rows : []).map((record) => {
    const employee = record.employee ?? record;
    return {
      ...record,
      employeeCode: record.employee_code ?? record.employeeCode ?? employee.employee_code ?? employee.code ?? "",
      employeeName: record.employee_name ?? record.employeeName ?? employee.employee_name ?? employee.name ?? "",
      net: record.net ?? record.net_pay ?? record.amount ?? record.paid_amount ?? record.payment_amount,
      bankAccount: record.bank_account ?? record.account_no ?? record.bank?.account_no ?? record.bank?.account_number ?? "",
      ifsc: record.ifsc ?? record.ifsc_code ?? record.bank?.ifsc ?? record.bank?.ifsc_code ?? "",
      status: String(record.status ?? record.payment_status ?? status).toLowerCase() === "paid" ? "Paid" : "Unpaid",
    };
  });
}

async function parsePaymentStatusExcel(file) {
  if (!file || !/\.xlsx?$/i.test(file.name)) throw new Error("Choose an Excel file (.xlsx or .xls).");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  if (!workbook.SheetNames.length) throw new Error("The workbook has no worksheets.");

  const records = [];
  workbook.SheetNames.forEach((sheetName) => {
    const sheetStatus = /unpaid/i.test(sheetName) ? "Unpaid" : /paid/i.test(sheetName) ? "Paid" : "";
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });
    rows.forEach((source) => {
      const row = Object.fromEntries(Object.entries(source).map(([key, value]) => [normalizeHeader(key), value]));
      const pick = (...keys) => keys.map(normalizeHeader).map((key) => row[key]).find((value) => value !== undefined && value !== "");
      const employeeCode = pick("Employee Code", "Emp Code", "Employee ID", "Code");
      const employeeName = pick("Employee Name", "Employee", "Name");
      if (!employeeCode && !employeeName) return;

      const rawStatus = pick("Payment Status", "Paid Status", "Paid/Unpaid", "Status", "Payment");
      const paymentReference = pick("UTR", "Payment Reference", "Transaction ID", "Reference");
      let status = sheetStatus;
      if (rawStatus !== undefined) {
        const value = String(rawStatus).trim().toLowerCase();
        if (/unpaid|pending|failed|reject|^no$|^false$/.test(value)) status = "Unpaid";
        else if (/paid|success|complete|settled|^yes$|^true$/.test(value)) status = "Paid";
        else throw new Error(`Unrecognized payment status "${rawStatus}" for ${employeeCode || employeeName}.`);
      } else if (!status && paymentReference !== undefined) {
        status = String(paymentReference).trim() ? "Paid" : "Unpaid";
      }
      if (!status) {
        throw new Error("Add a Payment Status column, use Paid and Unpaid worksheet names, or include a UTR/Payment Reference column.");
      }
      records.push({
        employeeCode: String(employeeCode ?? "").trim(),
        employeeName: String(employeeName ?? "").trim(),
        net: pick("Net", "Net Pay", "Amount", "Paid Amount"),
        bankAccount: pick("Bank Account", "Account Number", "Account No", "Account No."),
        ifsc: pick("IFSC", "IFSC Code"),
        status,
      });
    });
  });
  if (!records.length) throw new Error("No employee payment rows were found in the workbook.");
  return records;
}

const money = (n) =>
  n === null || n === undefined
    ? "—"
    : `₹ ${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const compactMoney = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  const value = Number(n);
  const magnitude = Math.abs(value);
  const [scale, suffix] = magnitude >= 10_000_000 ? [10_000_000, "Cr"] : magnitude >= 100_000 ? [100_000, "L"] : magnitude >= 1_000 ? [1_000, "K"] : [1, ""];
  return suffix
    ? `₹${(value / scale).toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${suffix}`
    : money(value);
};
const uploadedMoney = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const amount = typeof value === "number" ? value : Number(String(value).replace(/[₹,\s]/g, ""));
  return Number.isFinite(amount) ? money(amount) : String(value);
};
const when = (v) => {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.valueOf()) ? String(v) : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};
const currentPeriod = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const lastDayOf = (period) => {
  const [y, m] = period.split("-").map(Number);
  return `${period}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

function StatusBadge({ status }) {
  return (
    <Badge variant="outline" className={cn("font-medium", STATUS_TONE[status])}>
      {status}
    </Badge>
  );
}

/** Asks for a (required or optional) text: remarks, a note, a payment reference. */
function PromptDialog({ title, label, required, confirmLabel = "Confirm", onConfirm, onClose }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await onConfirm(text.trim());
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <label className="text-sm font-medium">
          {label}
          {required && <span className="text-destructive"> *</span>}
        </label>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} autoFocus />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || (required && !text.trim())}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One employee's salary working. With `canEdit` (the run is not submitted yet) "Edit" lets payroll add an amount
 * to, or deduct one from, this employee's salary for the month; the server recalculates and the net pay updates.
 */
function LineDrawer({ runId, employeeId, onClose, canEdit = false, onRunChanged }) {
  const [line, setLine] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ kind: "earning", label: "", amount: "" });
  useEffect(() => {
    let alive = true;
    payrollRunApi
      .line(runId, employeeId)
      .then((l) => alive && setLine(l))
      .catch((e) => alive && setError(detailText(e)));
    return () => {
      alive = false;
    };
  }, [runId, employeeId]);

  // Every change returns the recalculated run: hand it to the run screen and reload this employee's working.
  const change = async (request, okMessage) => {
    setSaving(true);
    try {
      const next = await request();
      onRunChanged?.(next);
      setLine(await payrollRunApi.line(runId, employeeId));
      toast.success(okMessage);
      return true;
    } catch (e) {
      toast.error(detailText(e));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const amount = Number(form.amount);
  const canAdd = form.label.trim() && Number.isFinite(amount) && amount > 0;
  const addAmount = async () => {
    const done = await change(
      () => payrollRunApi.addAdjustment(runId, employeeId, { kind: form.kind, label: form.label.trim(), amount }),
      form.kind === "earning" ? "Inclusion saved — added to the salary" : "Exclusion saved — deducted from the salary",
    );
    if (done) setForm({ kind: form.kind, label: "", amount: "" });
  };

  const Rows = ({ items }) =>
    (items ?? []).length ? (
      items.map((i, idx) => (
        <div key={`${i.label}-${idx}`} className="flex justify-between py-1 text-sm">
          <span>{i.label}</span>
          <span className="tabular-nums">{money(i.amount)}</span>
        </div>
      ))
    ) : (
      <div className="text-muted-foreground py-1 text-sm">—</div>
    );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{line ? `${line.employee_name} · ${line.employee_code}` : "Payslip working"}</DialogTitle>
        </DialogHeader>
        {error && <p className="text-destructive text-sm">{error}</p>}
        {!line && !error && <Skeleton className="h-40 w-full" />}
        {line && (
          <div className="space-y-4">
            <div className="text-muted-foreground text-xs">
              {[line.department, line.branch_name].filter(Boolean).join(" · ")}
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {Object.entries(line.attendance ?? {})
                .filter(([k]) => k !== "overtime_hours")
                .map(([k, v]) => (
                <Badge key={k} variant="outline">
                  {k.replaceAll("_", " ")} · {v}
                </Badge>
              ))}
            </div>
            {line.salary_structure && (
              /* how Master Data → Salary configuration turns this employee's CTC into the month's pay */
              <div className="border-border rounded-md border p-3 text-sm">
                <div className="text-xs font-semibold uppercase">
                  Salary configuration · {line.salary_structure.grade_code} —{" "}
                  {line.salary_structure.name}
                </div>
                <div className="flex justify-between py-1 font-semibold">
                  <span>Annual CTC</span>
                  <span className="tabular-nums">{money(line.salary_structure.annual_ctc)}</span>
                </div>
                <div className="flex justify-between py-1 font-semibold">
                  <span>Monthly CTC</span>
                  <span className="tabular-nums">
                    {money(Number(line.salary_structure.annual_ctc ?? 0) / 12)}
                  </span>
                </div>
                <div className="text-muted-foreground text-xs">
                  Exclusions of the employee configuration (taken off the monthly CTC)
                </div>
                {(line.salary_structure.employer ?? []).length === 0 && (
                  <div className="text-muted-foreground py-1">—</div>
                )}
                {(line.salary_structure.employer ?? []).map((c) => (
                  <div key={c.label} className="flex justify-between py-1">
                    <span>
                      {c.label}
                      <span className="text-muted-foreground ml-2 text-xs">{c.section}</span>
                    </span>
                    <span className="tabular-nums">
                      {c.section === "Exclusion" ? "− " : "+ "}
                      {money(Number(c.annual_amount ?? 0) / 12)}
                    </span>
                  </div>
                ))}
                <div className="border-border flex justify-between border-t py-1 font-semibold">
                  <span>Gross salary / month</span>
                  <span className="tabular-nums">
                    {money(line.salary_structure.employee_ctc_monthly)}
                  </span>
                </div>
                <div className="text-muted-foreground text-xs">
                  This monthly gross is split into the inclusions of the employee configuration:
                  the earnings below and its exclusions are deducted. Full-month net pay{" "}
                  <b className="text-foreground">{money(line.salary_structure.monthly_net)}</b>, before
                  loss of pay and other deductions.
                </div>
              </div>
            )}
            {canEdit && (
              <div className="border-border space-y-3 rounded-md border p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs font-semibold uppercase">Salary Adjustments</div>
                  {!editing && (
                    <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                  )}
                </div>
                {(line.adjustment_items ?? []).length === 0 && !editing && (
                  <div className="text-muted-foreground text-sm">No inclusion or exclusion added.</div>
                )}
                {(line.adjustment_items ?? []).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      {item.label}
                      <span className="text-muted-foreground ml-2 text-xs">
                        {item.kind === "earning" ? "Inclusion" : "Exclusion"}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {item.kind === "earning" ? "+" : "−"} {money(item.amount)}
                      {editing && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={saving}
                          aria-label={`Remove ${item.label}`}
                          onClick={() => change(() => payrollRunApi.removeAdjustment(runId, item.id), "Amount removed")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </span>
                  </div>
                ))}
                {editing && (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs">
                      <span className="text-muted-foreground block font-medium">Type</span>
                      <Select value={form.kind} onValueChange={(kind) => setForm({ ...form, kind })}>
                        <SelectTrigger className="h-9 w-[130px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="earning">Inclusion</SelectItem>
                          <SelectItem value="deduction">Exclusion</SelectItem>
                        </SelectContent>
                      </Select>
                    </label>
                    <label className="min-w-[140px] flex-1 text-xs">
                      <span className="text-muted-foreground block font-medium">Reason</span>
                      <Input
                        className="h-9"
                        value={form.label}
                        maxLength={150}
                        placeholder={form.kind === "earning" ? "e.g. Bonus" : "e.g. Advance recovery"}
                        onChange={(e) => setForm({ ...form, label: e.target.value })}
                      />
                    </label>
                    <label className="text-xs">
                      <span className="text-muted-foreground block font-medium">Amount (₹)</span>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        className="h-9 w-[120px]"
                        value={form.amount}
                        onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      />
                    </label>
                    <Button size="sm" className="h-9" disabled={saving || !canAdd} onClick={addAmount}>
                      Save
                    </Button>
                  </div>
                )}
              </div>
            )}
            {line.net_salary != null && (line.structure_deduction_items ?? []).length > 0 ? (
              /* the month starts from the onboarding net salary: its deductions (EPF, EPS…) were already
                 taken there, so payroll only takes loss of pay and the month's own deductions off it */
              <>
                <div>
                  <div className="text-xs font-semibold uppercase">Net salary (from onboarding)</div>
                  <div className="text-muted-foreground flex justify-between py-1 text-sm">
                    <span>Gross</span>
                    <span className="tabular-nums">{money(line.earned_gross)}</span>
                  </div>
                  {line.structure_deduction_items.map((d, idx) => (
                    <div key={`${d.label}-${idx}`} className="text-muted-foreground flex justify-between py-1 text-sm">
                      <span>{d.label} · already deducted at onboarding</span>
                      <span className="tabular-nums">− {money(d.amount)}</span>
                    </div>
                  ))}
                  <div className="border-border flex justify-between border-t py-1 text-sm font-semibold">
                    <span>Net salary</span>
                    <span className="tabular-nums">{money(line.net_salary)}</span>
                  </div>
                  {Number(line.additions) > 0 && (
                    <div className="flex justify-between py-1 text-sm">
                      <span>Additions (overtime, inclusions)</span>
                      <span className="tabular-nums">+ {money(line.additions)}</span>
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase">Deducted this month</div>
                  <Rows items={line.payroll_deductions} />
                  <div className="border-border flex justify-between border-t py-1 text-sm font-semibold">
                    <span>Total</span>
                    <span className="tabular-nums">{money(line.payroll_deductions_total)}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-xs font-semibold uppercase">Earnings</div>
                  <Rows items={line.earnings} />
                  <div className="border-border flex justify-between border-t py-1 text-sm font-semibold">
                    <span>Gross</span>
                    <span className="tabular-nums">{money(line.gross ?? line.earned_gross)}</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase">Deductions</div>
                  <Rows items={line.deductions} />
                  <div className="border-border flex justify-between border-t py-1 text-sm font-semibold">
                    <span>Total deductions</span>
                    <span className="tabular-nums">{money(line.total_deductions)}</span>
                  </div>
                </div>
              </>
            )}
            <div className="bg-muted/50 flex justify-between rounded-md p-3 text-sm font-bold">
              <span>Net pay</span>
              <span className="tabular-nums">{money(line.net)}</span>
            </div>
            <div className="text-muted-foreground text-xs">
              Employer cost {money(line.employer_cost)} · Bank {line.bank?.bank_name ?? "—"}{" "}
              {line.bank?.account_no ?? ""} {line.bank?.ifsc ?? ""}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Stepper({ run, showDecisionMessages = false, financeNote = null }) {
  const levels = run.approval_levels ?? [];
  if (!levels.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {levels.map((lv, i) => {
        const a = (run.approvals ?? []).find((x) => x.level_no === lv.level_no);
        const current = run.status === "Pending Approval" && run.next_action?.level_no === lv.level_no;
        const remarks = a?.remarks ?? a?.remark ?? a?.comment;
        return (
          <div key={lv.level_no} className="flex items-center gap-2">
            {i > 0 && <span className="bg-border h-px w-6" />}
            <div
              className={cn(
                "rounded-md border px-2.5 py-1.5",
                a?.decision === "approve" && "border-emerald-300 bg-emerald-50 text-emerald-700",
                a?.decision === "reject" && "border-red-300 bg-red-50 text-red-700",
                current && "border-amber-300 bg-amber-50 text-amber-700",
              )}
            >
              <div className="font-semibold">
                {lv.level_no}. {lv.name}
              </div>
              {(showDecisionMessages || !a) && (
                <div className="text-[11px]">
                  {a
                    ? `${a.decision === "approve" ? "Approved" : "Rejected"} by ${a.by}`
                    : current
                      ? "Waiting"
                      : "Pending"}
                </div>
              )}
              {showDecisionMessages && remarks && (
                <div className="mt-1 max-w-56 whitespace-normal border-t border-current/15 pt-1 text-[11px]">
                  {remarks}
                </div>
              )}
              {/* the "salary processed" note sits in the same box, under the approval remark */}
              {financeNote && i === levels.length - 1 && (
                <div className="mt-1 max-w-56 whitespace-normal border-t border-current/15 pt-1 text-[11px]">
                  <div className="font-semibold">Salary processed{financeNote.by ? ` by ${financeNote.by}` : ""}</div>
                  {financeNote.remark}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The step of the payroll flow a run is waiting at (null once it is paid: every step is done). */
function currentFlowStep(run) {
  const s = run.status;
  if (s === "Paid") return null;
  if (s === "Pending Approval") return FLOW_STEP.APPROVAL;
  if (s === "Approved") return FLOW_STEP.PAYROLL_PROCESS;
  if (s === "Processed") return run.salary_processed ? FLOW_STEP.SALARY_SLIP : FLOW_STEP.PAYROLL_PROCESS;
  return FLOW_STEP.PAYROLL_CREATE; // Draft, checks, or rejected and to be run again
}

/** The company's payroll flow (Master Data → Payroll flow) with this run's position in it and who does each step. */
function FlowProgress({ run, flow }) {
  if (!flow.steps.length) return null;
  const current = currentFlowStep(run);
  const currentIndex = current ? flow.steps.findIndex((step) => step.key === current) : flow.steps.length;
  return (
    <div className="flex flex-wrap items-stretch gap-1.5">
      {flow.steps.map((step, i) => {
        const done = i < currentIndex;
        const active = i === currentIndex;
        const roles = step.roles.map((role) => role.name).join(", ");
        return (
          <Fragment key={step.key}>
            {i > 0 && <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0 self-center" />}
            <div
              className={cn(
                "min-w-[130px] flex-1 rounded-md border px-2.5 py-1.5 text-xs",
                done && "border-emerald-300 bg-emerald-50 text-emerald-700",
                active && "border-amber-300 bg-amber-50 text-amber-800",
                !done && !active && "text-muted-foreground",
              )}
            >
              <div className="flex items-center gap-1 font-semibold">
                {done && <Check className="h-3.5 w-3.5" />}
                {step.order}. {step.label}
              </div>
              <div className="text-[11px]">
                {roles || "Admin"}
                {active && flow.mySteps && (flow.mySteps.includes(step.key) ? " · your turn" : " · waiting")}
              </div>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

function RunDetail({ runId, onBack, onChanged }) {
  const payrollAccess = useScreenActions("payroll.finance.payroll-run");
  const flow = usePayrollFlow();
  const [run, setRun] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("register");
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [paidRows, setPaidRows] = useState([]);
  const [unpaidRows, setUnpaidRows] = useState([]);
  const [paymentRowsLoading, setPaymentRowsLoading] = useState(false);
  const [paymentRowsError, setPaymentRowsError] = useState("");
  const [uploadingPayments, setUploadingPayments] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [prompt, setPrompt] = useState(null);
  const [lineId, setLineId] = useState(null);
  const [downloadingSlipId, setDownloadingSlipId] = useState("");
  const [publishedRunId, setPublishedRunId] = useState("");
  const paymentFileInput = useRef(null);

  const load = useCallback(
    async (params) => {
      try {
        setRun(await payrollRunApi.get(runId, params));
        setError("");
      } catch (e) {
        setError(detailText(e));
      }
    },
    [runId],
  );

  // Register search / state filter only narrow `lines`; refetch (debounced) when they change.
  useEffect(() => {
    const t = setTimeout(() => load({ q, state }), 250);
    return () => clearTimeout(t);
  }, [load, q, state]);

  const slipsPublished = Boolean(
    run?.payslips_published_at || run?.payslips_published || publishedRunId === run?.id,
  );
  const slipsAvailable = run?.status === "Paid" || slipsPublished;
  const canUploadPayments = payrollAccess.can("Bulk Upload");
  const registerLines = run?.lines ?? [];
  const totalPages = Math.max(1, Math.ceil(registerLines.length / limit));
  const pageLines = registerLines.slice((page - 1) * limit, page * limit);

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const loadPaymentRecords = useCallback(async () => {
    if (!run?.id || !run?.period) return;
    setPaymentRowsLoading(true);
    setPaymentRowsError("");
    try {
      const [paid, unpaid] = await Promise.all([
        payrollRunApi.paymentRecords(run.id, run.period, "paid"),
        payrollRunApi.paymentRecords(run.id, run.period, "unpaid"),
      ]);
      setPaidRows(paymentRecordRows(paid, "paid"));
      setUnpaidRows(paymentRecordRows(unpaid, "unpaid"));
    } catch (e) {
      setPaidRows([]);
      setUnpaidRows([]);
      setPaymentRowsError(detailText(e, "Could not load payment records."));
    } finally {
      setPaymentRowsLoading(false);
    }
  }, [run?.id, run?.period]);

  useEffect(() => {
    loadPaymentRecords();
  }, [loadPaymentRecords]);

  const uploadPaymentWorkbook = async (file) => {
    if (!file) return;
    setUploadingPayments(true);
    try {
      const result = await payrollRunApi.uploadPaymentAdvice(run.id, run.period, file);
      if (!result?.success || result.errors?.length) {
        const details = (result.errors ?? []).slice(0, 3).map((item) => {
          const row = item.row ? `Row ${item.row}${item.employee_code ? ` (${item.employee_code})` : ""}: ` : "";
          return `${row}${item.error}`;
        });
        const remaining = (result.errors?.length ?? 0) - details.length;
        throw new Error(
          details.length
            ? `${details.join("; ")}${remaining > 0 ? `; and ${remaining} more error(s)` : ""}`
            : "The payment advice could not be processed.",
        );
      }

      setView("paid");
      await load({ q, state });
      await loadPaymentRecords();
      onChanged();
      const employeeCount = result.paid_employees ?? result.validated_rows ?? 0;
      const transactionCount = result.transaction_count ?? 0;
      toast.success(
        `Payment advice uploaded for ${employeeCount} employee(s) across ${transactionCount} transaction(s).`,
      );
    } catch (e) {
      toast.error(detailText(e, "Could not upload the payment workbook."));
    } finally {
      setUploadingPayments(false);
      if (paymentFileInput.current) paymentFileInput.current.value = "";
    }
  };
  const downloadEmployeePayslip = async (line) => {
    if (!run?.id || !line.employee_id) {
      toast.error("The payroll run or employee ID is missing for this payslip.");
      return;
    }
    setDownloadingSlipId(String(line.employee_id));
    try {
      const blob = await payrollRunApi.payslipPdf(run.id, line.employee_id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `payslip-${line.employee_code || line.employee_id}-${run.period}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(detailText(e, `Could not download payslip for ${line.employee_name}.`));
    } finally {
      setDownloadingSlipId("");
    }
  };

  /** Runs an action; its response is the refreshed run. A 409 means the state moved: show it and reload. */
  const act = async (fn, okMessage) => {
    setBusy(true);
    try {
      const next = await fn();
      if (next?.id) setRun((cur) => ({ ...cur, ...next, lines: next.lines ?? cur?.lines }));
      else await load({ q, state });
      if (okMessage) toast.success(okMessage);
      onChanged();
    } catch (e) {
      toast.error(detailText(e));
      if (e?.response?.status === 409) await load({ q, state });
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const quiet = (fn, msg) => act(fn, msg).catch(() => {});

  if (error)
    return (
      <div className="space-y-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        <p className="text-destructive text-sm">{error}</p>
      </div>
    );
  if (!run) return <Skeleton className="h-64 w-full" />;

  const s = run.status;
  // Each button belongs to a step of the payroll flow (Master Data → Payroll flow): the flow says who may do it,
  // whatever the role is called. Until the company saves a flow, the action ticked on the Payroll screen of the
  // role decides, as before.
  const canEditPayroll = flow.can(FLOW_STEP.PAYROLL_CREATE, payrollAccess.can("Edit"));
  const canApproveP = flow.can(FLOW_STEP.APPROVAL, payrollAccess.can("Approve"));
  const canRejectPayroll = flow.can(FLOW_STEP.APPROVAL, payrollAccess.can("Reject"));
  const canReopen = flow.can(FLOW_STEP.PAYROLL_CREATE, payrollAccess.can("Reopen"));
  const canProcess = flow.can(FLOW_STEP.PAYROLL_PROCESS, payrollAccess.can("Process"));
  // Only without a saved flow: the processing side confirms the salary is processed before the slips are generated
  const canSalaryProcessed = flow.can(FLOW_STEP.PAYROLL_PROCESS, payrollAccess.can("Salary Processed"));
  const canMarkPaid = flow.can(FLOW_STEP.SALARY_SLIP, payrollAccess.can("Mark as Paid"));
  const canPublishPayslips = flow.can(FLOW_STEP.SALARY_SLIP, payrollAccess.can("Publish"));
  const next = run.next_action ?? {};
  // The step the run is waiting at, and whether it is the signed-in user's to do; otherwise the screen says
  // which role it is waiting for (by the flow's own role names).
  const waitingStep = currentFlowStep(run);
  const myTurn = {
    [FLOW_STEP.PAYROLL_CREATE]: s === "Rejected" ? canReopen : canEditPayroll,
    [FLOW_STEP.APPROVAL]: Boolean(next.can_act) && (canApproveP || canRejectPayroll),
    [FLOW_STEP.PAYROLL_PROCESS]: s === "Approved" ? canProcess : canSalaryProcessed,
    [FLOW_STEP.SALARY_SLIP]: canMarkPaid,
  }[waitingStep];
  const waitingFor = waitingStep && !myTurn
    ? `Waiting for ${flow.rolesOf(waitingStep) || "the role assigned to this step"}${flow.labelOf(waitingStep) ? ` — ${flow.labelOf(waitingStep)}` : ""}`
    : "";
  const slipRoles = flow.rolesOf(FLOW_STEP.SALARY_SLIP);
  // Checks that already passed are not run again (that would drop the overrides); otherwise they run first and
  // the run is submitted only when none of them blocks it.
  const submitForApproval = () =>
    quiet(async () => {
      if (s !== "Checks Passed") {
        const checked = await payrollRunApi.runChecks(run.id);
        if (checked?.status !== "Checks Passed") {
          if (checked?.id) setRun((cur) => ({ ...cur, ...checked, lines: checked.lines ?? cur?.lines }));
          setView("checks");
          throw new Error("Payroll has issues to resolve before it can be submitted for approval.");
        }
      }
      return payrollRunApi.submit(run.id);
    }, "Submitted for approval");
  const t = run.totals ?? {};
  // The history entry written when the salary is confirmed processed (latest one); shown inside the approval box.
  const financeNote = (run.history ?? []).filter((h) => h.action === "Salary processed").at(-1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        <h2 className="text-lg font-bold">Payroll {run.period}</h2>
        <StatusBadge status={s} />
        <span className="text-muted-foreground text-xs">
          Pay date {run.pay_date} · prepared by {run.prepared_by?.name ?? "—"}
        </span>
      </div>

      <FlowProgress run={run} flow={flow} />

      {!run.attendance_locked && (
        <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Lock className="h-4 w-4" /> Attendance for {run.period} is not locked. Lock it in Attendance → Payroll
          Attendance Lock before continuing.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {/* One button: the checks run behind it, so there is no separate "Run checks" step */}
        {canEditPayroll && EDITABLE.includes(s) && (
          <Button size="sm" disabled={busy} onClick={submitForApproval}>
            <Send className="h-4 w-4" /> Submit for approval
          </Button>
        )}
        {s === "Pending Approval" && next.can_act && (
          <>
            {canApproveP && <Button
              size="sm"
              disabled={busy}
              onClick={() =>
                setPrompt({
                  title: "Approve payroll run",
                  label: "Reason for approval",
                  required: true,
                  confirmLabel: "Approve",
                  run: (text) => act(() => payrollRunApi.decide(run.id, "approve", text), "Payroll approved"),
                })
              }
            >
              <Check className="h-4 w-4" /> Approve
            </Button>}
            {canRejectPayroll && <Button
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() =>
                setPrompt({
                  title: "Reject payroll run",
                  label: "Reason for rejection",
                  required: true,
                  confirmLabel: "Reject",
                  run: (text) => act(() => payrollRunApi.decide(run.id, "reject", text), "Run rejected"),
                })
              }
            >
              <X className="h-4 w-4" /> Reject
            </Button>}
          </>
        )}
        {canProcess && s === "Approved" && (
          <Button size="sm" disabled={busy} onClick={() => quiet(() => payrollRunApi.process(run.id), "Payroll processed")}>
            <Check className="h-4 w-4" /> Process payroll
          </Button>
        )}
        {/* Without a saved flow: confirm the salary is processed (the note shows in History) */}
        {canSalaryProcessed && s === "Processed" && !run.salary_processed && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              setPrompt({
                title: "Process Salary",
                label: slipRoles ? `Note for ${slipRoles}` : "Note",
                required: true,
                confirmLabel: "Confirm",
                run: (text) => act(() => payrollRunApi.salaryProcessed(run.id, text), "Salary processed — the payslips can now be generated"),
              })
            }
          >
            <Send className="h-4 w-4" /> Process Salary
          </Button>
        )}
        {/* not this user's step: say which role the run is waiting for */}
        {waitingFor && <span className="text-muted-foreground self-center text-xs">{waitingFor}</span>}
        {/* Salary slip step: mark paid — this generates every employee's salary slip */}
        {canMarkPaid && s === "Processed" && run.salary_processed && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              setPrompt({
                title: "Payslip Generate",
                label: "Payment reference (optional)",
                required: false,
                confirmLabel: "Payslip Generate",
                run: (text) => act(() => payrollRunApi.pay(run.id, text), "Payslips generated — run marked as paid"),
              })
            }
          >
            <Check className="h-4 w-4" /> Payslip Generate
          </Button>
        )}
        {/* Rejected by an approver: run it again (reopen + fresh checks), then it can be submitted once more */}
        {canReopen && s === "Rejected" && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              quiet(async () => {
                await payrollRunApi.reopen(run.id);
                return payrollRunApi.runChecks(run.id);
              }, "Payroll run again — review it and submit for approval")
            }
          >
            <RotateCcw className="h-4 w-4" /> Run payroll again
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {canUploadPayments && ["Processed", "Paid"].includes(s) && (
            <>
              <input
                ref={paymentFileInput}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={(event) => uploadPaymentWorkbook(event.target.files?.[0])}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={uploadingPayments}
                onClick={() => paymentFileInput.current?.click()}
                title="Excel needs a Payment Status column, Paid and Unpaid sheets, or a UTR/Payment Reference column."
              >
                <Upload className="h-4 w-4" /> {uploadingPayments ? "Reading Excel…" : "Upload Bank UTR"}
              </Button>
            </>
          )}
          {canPublishPayslips && s === "Paid" && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || slipsPublished}
              onClick={() =>
                quiet(
                  async () => {
                    const blob = await payrollRunApi.publishPayslips(run.id);
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `salary-slips-${run.period}.pdf`;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                    URL.revokeObjectURL(url);
                    setPublishedRunId(run.id);
                    return blob;
                  },
                  "Salary slips generated and downloaded",
                )
              }
            >
              <Download className="h-4 w-4" />
              {slipsPublished ? "Salary slips generated" : "Generate salary slips"}
            </Button>
          )}
          {/* the approval box, once the run is submitted: before that nothing is pending with an approver */}
          {!EDITABLE.includes(s) && (
            <Stepper run={run} showDecisionMessages financeNote={financeNote} />
          )}
          {["Processed", "Paid"].includes(s) && payrollAccess.can("Export") && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => payrollRunApi.downloadRegister(run.id, run.period).catch((e) => toast.error(detailText(e)))}
            >
              <Download className="h-4 w-4" /> ECR Format
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Employees", t.employees],
          ["Net salary", t.net_salary ?? t.gross],
          ["Deductions", t.payroll_deductions ?? t.deductions],
          ["Net pay", t.net],
        ].map(([label, value]) => (
          <Card key={label} className="shadow-card">
            <CardContent className="p-3">
              <div className="text-muted-foreground text-xs">{label}</div>
              {label === "Employees" ? (
                <div className="text-sm font-bold tabular-nums">{value ?? "—"}</div>
              ) : (
                <>
                  <div className="truncate text-sm font-bold tabular-nums" title={money(value)}>
                    {compactMoney(value)}
                  </div>
                  <div className="text-muted-foreground truncate text-[10px] tabular-nums" title={money(value)}>
                    {money(value)}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs value={view} onValueChange={setView}>
        <TabsList>
          <TabsTrigger value="register">Employee ({registerLines.length})</TabsTrigger>
          {canUploadPayments && ["Processed", "Paid"].includes(s) && (
            <>
              <TabsTrigger value="paid">Paid ({paidRows.length})</TabsTrigger>
              <TabsTrigger value="unpaid">Unpaid ({unpaidRows.length})</TabsTrigger>
            </>
          )}
          {/* shown only while something blocks the run */}
          {(run.checks ?? []).some((c) => c.severity === "error" && c.status === "open") && (
            <TabsTrigger value="checks">
              Issues ({(run.checks ?? []).filter((c) => c.severity === "error" && c.status === "open").length})
            </TabsTrigger>
          )}
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
      </Tabs>

      {(view === "paid" || view === "unpaid") && (
        <Card className="shadow-card overflow-hidden">
          <CardContent className="flex items-center justify-between gap-3 border-b p-3">
            <div className="text-sm font-semibold">{view === "paid" ? "Paid employees" : "Unpaid employees"}</div>
            <div className="text-muted-foreground text-xs">{view === "paid" ? paidRows.length : unpaidRows.length} rows for {run.period}</div>
          </CardContent>
          {paymentRowsError && <p className="text-destructive px-4 py-3 text-sm">{paymentRowsError}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs uppercase">
                <tr>
                  <th className="p-3 text-left">Employee Code</th>
                  <th className="p-3 text-left">Employee Name</th>
                  <th className="p-3 text-right">Net</th>
                  <th className="p-3 text-left">Bank Account</th>
                  <th className="p-3 text-left">IFSC</th>
                  <th className="p-3 text-left">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {paymentRowsLoading ? (
                  <tr>
                    <td colSpan={6} className="text-muted-foreground p-8 text-center">Loading payment records…</td>
                  </tr>
                ) : (view === "paid" ? paidRows : unpaidRows).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-muted-foreground p-8 text-center">
                      No {view} payment records found for {run.period}.
                    </td>
                  </tr>
                ) : (
                  (view === "paid" ? paidRows : unpaidRows).map((row, index) => (
                    <tr key={`${row.employeeCode}-${index}`}>
                      <td className="p-3">{row.employeeCode || "—"}</td>
                      <td className="p-3">{row.employeeName || "—"}</td>
                      <td className="p-3 text-right tabular-nums">{uploadedMoney(row.net)}</td>
                      <td className="p-3">{row.bankAccount || "—"}</td>
                      <td className="p-3">{row.ifsc || "—"}</td>
                      <td className="p-3">
                        <Badge variant="outline" className={row.status === "Paid" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-amber-300 bg-amber-50 text-amber-700"}>
                          {row.status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {view === "register" && (
        <Card className="shadow-card overflow-hidden">
          <CardContent className="flex flex-wrap items-center gap-3 border-b p-3">
            <div className="border-border bg-muted/40 flex min-w-[220px] items-center gap-2 rounded-lg border px-3 py-1.5">
              <Search className="text-muted-foreground h-4 w-4" />
              <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search name or code…" className="h-6 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0" />
            </div>
          </CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                <tr>
                  <th className="p-3 text-left">Employee</th>
                  <th className="p-3 text-left">Dept</th>
                  <th className="p-3 text-left">Type</th>
                  <th className="p-3 text-right">Paid days</th>
                  <th className="p-3 text-right">LOP</th>
                  <th className="p-3 text-right">Net salary</th>
                  <th className="p-3 text-right">Deductions</th>
                  <th className="p-3 text-right">Net</th>
                  <th className="p-3 text-right">Action</th>
                  <th className="p-3 text-right">Payslip</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {registerLines.length === 0 && (
                  <tr>
                    <td colSpan={10} className="text-muted-foreground p-8 text-center">
                      No rows to show.
                    </td>
                  </tr>
                )}
                {pageLines.map((l) => (
                  <tr key={l.employee_id} className="hover:bg-muted/40 cursor-pointer" onClick={() => setLineId(l.employee_id)}>
                    <td className="p-3">
                      <div className="font-medium">{l.employee_name}</div>
                      <div className="text-muted-foreground text-xs">{l.employee_code}</div>
                    </td>
                    <td className="text-muted-foreground p-3">{l.department ?? "—"}</td>
                    <td className="text-muted-foreground p-3">{l.wage_type ?? "—"}</td>
                    <td className="p-3 text-right tabular-nums">{l.paid_days ?? l.lop?.payable_days ?? "—"}</td>
                    <td className="p-3 text-right tabular-nums">{l.lop?.days ?? 0}</td>
                    {/* onboarding net salary (gross less its EPF / EPS…) and what this month takes off it */}
                    <td className="p-3 text-right tabular-nums">{money(l.net_salary ?? l.earned_gross)}</td>
                    <td className="p-3 text-right tabular-nums">
                      {money(l.payroll_deductions_total ?? l.total_deductions)}
                    </td>
                    <td className="p-3 text-right font-semibold tabular-nums">{money(l.net)}</td>
                    <td className="p-3 text-right" onClick={(event) => event.stopPropagation()}>
                      <Button size="sm" variant="outline" onClick={() => setLineId(l.employee_id)}>
                        <Eye className="h-3.5 w-3.5" /> View
                      </Button>
                    </td>
                    <td className="p-3 text-right" onClick={(event) => event.stopPropagation()}>
                      {slipsAvailable ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={Boolean(downloadingSlipId)}
                          onClick={() => downloadEmployeePayslip(l)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          {downloadingSlipId === String(l.employee_id) ? "Preparing…" : "PDF"}
                        </Button>
                      ) : (
                        <span className="text-muted-foreground text-xs">Not published</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-4 py-3 text-xs">
            <div className="text-muted-foreground">
              Showing <span className="font-medium text-foreground">{registerLines.length ? (page - 1) * limit + 1 : 0}</span> to{" "}
              <span className="font-medium text-foreground">{Math.min(page * limit, registerLines.length)}</span> of{" "}
              <span className="font-medium text-foreground">{registerLines.length}</span> employees
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Rows per page:</span>
                <Select value={String(limit)} onValueChange={(value) => { setLimit(Number(value)); setPage(1); }}>
                  <SelectTrigger className="h-7 w-[68px] text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[10, 20, 50, 100].map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} aria-label="Previous page">
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="px-2 font-medium">Page {page} of {totalPages}</span>
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} aria-label="Next page">
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {view === "checks" && (
        <Card className="shadow-card">
          <CardContent className="divide-border divide-y p-0">
            {(run.checks ?? []).length === 0 && (
              <div className="text-muted-foreground p-6 text-sm">
                {s === "Draft" ? "Run checks to validate this payroll." : "No checks raised."}
              </div>
            )}
            {(run.checks ?? []).map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <Badge variant="outline" className={SEVERITY_TONE[c.severity]}>
                  {c.code}
                </Badge>
                <div className="min-w-[200px] flex-1">
                  <div>{c.message}</div>
                  <div className="text-muted-foreground text-xs">
                    {c.employee_name ?? "Whole run"} · {c.status}
                    {c.resolution_note ? ` · ${c.resolution_note}` : ""}
                  </div>
                </div>
                {c.code === "DAILY-RATE-MISSING" && c.employee_id && (
                  <Link href={`/org/employees?id=${encodeURIComponent(c.employee_id)}`} className="text-primary text-xs font-medium hover:underline">
                    Set the daily rate
                  </Link>
                )}
                {canEditPayroll && EDITABLE.includes(s) && ["open", "escalated"].includes(c.status) && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => quiet(() => payrollRunApi.resolveCheck(run.id, c.id, { action: "fix", note: "" }), "Marked as fixed")}>
                      Fixed
                    </Button>
                    {c.code !== "ATT-LOCK" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          setPrompt({
                            title: `Override ${c.code}`,
                            label: "Note (required)",
                            required: true,
                            confirmLabel: "Override",
                            run: (text) => act(() => payrollRunApi.resolveCheck(run.id, c.id, { action: "override", note: text }), "Check overridden"),
                          })
                        }
                      >
                        Override
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        setPrompt({
                          title: `Escalate ${c.code}`,
                          label: "Note",
                          confirmLabel: "Escalate",
                          run: (text) => act(() => payrollRunApi.escalateCheck(run.id, c.id, text ? { note: text } : {}), "Check escalated"),
                        })
                      }
                    >
                      Escalate
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {view === "history" && (
        <Card className="shadow-card">
          <CardContent className="divide-border divide-y p-0 text-sm">
            {(run.history ?? []).length === 0 && <div className="text-muted-foreground p-6">No activity yet.</div>}
            {(run.history ?? []).filter((h) => h.action !== "Checks Passed").map((h, i) => (
              <div key={i} className="flex flex-wrap gap-x-4 p-3">
                <span className="text-muted-foreground w-44 text-xs">{when(h.at)}</span>
                <span className="font-medium">{h.action}</span>
                <span className="text-muted-foreground">{h.by}</span>
                {h.remark && <span>— {h.remark}</span>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {run.processed_at && (
        <p className="text-muted-foreground text-xs">
          Processed {when(run.processed_at)} by {run.processed_by?.name ?? "—"}
          {run.paid_at ? ` · Paid ${when(run.paid_at)} · ref ${run.payment_reference ?? "—"}` : ""}
        </p>
      )}

      {prompt && (
        <PromptDialog
          title={prompt.title}
          label={prompt.label}
          required={prompt.required}
          confirmLabel={prompt.confirmLabel}
          onConfirm={(text) => prompt.run(text).catch(() => {})}
          onClose={() => setPrompt(null)}
        />
      )}
      {lineId && (
        <LineDrawer
          runId={run.id}
          employeeId={lineId}
          onClose={() => setLineId(null)}
          canEdit={canEditPayroll && EDITABLE.includes(s)}
          onRunChanged={(next) => {
            if (next?.id) setRun((cur) => ({ ...cur, ...next, lines: next.lines ?? cur?.lines }));
          }}
        />
      )}
    </div>
  );
}

export function PayrollRunsTab() {
  const payrollAccess = useScreenActions("payroll.finance.payroll-run");
  const flow = usePayrollFlow();
  const canCreatePayroll = flow.can(FLOW_STEP.PAYROLL_CREATE, payrollAccess.can("Create"));
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState("");
  const [defaultPeriodLoaded, setDefaultPeriodLoaded] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [version, setVersion] = useState(0);
  const [create, setCreate] = useState({ period: currentPeriod(), pay_date: lastDayOf(currentPeriod()) });
  const [creating, setCreating] = useState(false);


  useEffect(() => {
    let alive = true;
    setLoading(true);
    payrollRunApi
      .list({ status, period, page, limit: 20 })
      .then((d) => {
        if (!alive) return;
        setData(d);
        if (!defaultPeriodLoaded) {
          const latestPeriod = (d?.items ?? [])
            .map((item) => item.period)
            .filter((value) => /^\d{4}-\d{2}$/.test(value ?? ""))
            .sort()
            .at(-1);
          setDefaultPeriodLoaded(true);
          if (!period && latestPeriod) setPeriod(latestPeriod);
        }
      })
      .catch((e) => {
        if (!alive) return;
        setData({ items: [], total: 0 });
        setDefaultPeriodLoaded(true);
        toast.error(detailText(e));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [status, period, page, version, defaultPeriodLoaded]);

  const createRun = async () => {
    setCreating(true);
    try {
      const existing = await payrollRunApi.list({ period: create.period, page: 1, limit: 20 });
      const existingRun = (existing?.items ?? []).find((item) => item.period === create.period);
      if (existingRun) {
        setSelected(existingRun.id);
        toast.info(`Payroll for ${existingRun.period} already exists. Opened the existing run.`);
        return;
      }
      const run = await payrollRunApi.create(create);
      toast.success(`Payroll run for ${run.period} created`);
      setVersion((v) => v + 1);
      setSelected(run.id);
    } catch (e) {
      toast.error(detailText(e));
    } finally {
      setCreating(false);
    }
  };

  const totalPages = useMemo(() => Math.max(1, Math.ceil((data?.total ?? 0) / 20)), [data]);

  if (selected)
    return (
      <RunDetail
        runId={selected}
        onBack={() => {
          setSelected(null);
          setVersion((v) => v + 1);
        }}
        onChanged={() => {}}
      />
    );

  return (
    <div className="space-y-5">
      {canCreatePayroll && (
        <Card className="shadow-card">
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <label className="text-xs">
              <span className="text-muted-foreground block font-medium">Period</span>
              <Input
                type="month"
                className="h-9 w-[200px]"
                value={create.period}
                onChange={(e) => e.target.value && setCreate({ period: e.target.value, pay_date: lastDayOf(e.target.value) })}
              />
            </label>
            <label className="text-xs">
              <span className="text-muted-foreground block font-medium">Pay date</span>
              <Input type="date" className="h-9 w-[160px]" value={create.pay_date} onChange={(e) => setCreate({ ...create, pay_date: e.target.value })} />
            </label>
            {data?.items?.some((item) => item.period === create.period) ? (
              <span className="text-muted-foreground pb-2 text-xs">
                Payroll for this month already exists. Open it from the list below.
              </span>
            ) : (
              <Button onClick={createRun} disabled={creating || !create.period || !create.pay_date}>
                <Plus className="h-4 w-4" /> Create payroll run
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="shadow-card overflow-hidden">
        <CardContent className="flex flex-wrap items-center gap-3 border-b p-3">
          <select value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className="border-input bg-background h-9 rounded-md border px-2 text-sm">
            <option value="">All statuses</option>
            {Object.keys(STATUS_TONE).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <Input type="month" className="h-9 w-[200px]" value={period} onChange={(e) => (setPeriod(e.target.value), setPage(1))} aria-label="Period" />
          {(status || period) && (
            <Button variant="ghost" size="sm" onClick={() => (setStatus(""), setPeriod(""), setPage(1))}>
              Clear
            </Button>
          )}
        </CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                <th className="p-3 text-left">Period</th>
                <th className="p-3 text-left">Pay date</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-right">Employees</th>
                <th className="p-3 text-right">Gross</th>
                <th className="p-3 text-right">Net</th>
                <th className="p-3 text-left">Prepared by</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {loading &&
                Array.from({ length: 4 }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="p-3">
                      <Skeleton className="h-6 w-full" />
                    </td>
                  </tr>
                ))}
              {!loading && !(data?.items ?? []).length && (
                <tr>
                  <td colSpan={7} className="text-muted-foreground p-8 text-center">
                    No payroll runs yet.{canCreatePayroll ? " Lock the month's attendance, then create one above." : ""}
                  </td>
                </tr>
              )}
              {!loading &&
                (data?.items ?? []).map((r) => (
                  <tr key={r.id} className="hover:bg-muted/40 cursor-pointer" onClick={() => setSelected(r.id)}>
                    <td className="p-3 font-medium">{r.period}</td>
                    <td className="text-muted-foreground p-3">{r.pay_date}</td>
                    <td className="p-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="p-3 text-right tabular-nums">{r.employees}</td>
                    <td className="p-3 text-right tabular-nums">{money(r.gross)}</td>
                    <td className="p-3 text-right font-semibold tabular-nums">{money(r.net)}</td>
                    <td className="text-muted-foreground p-3">{r.prepared_by?.name ?? "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t p-3 text-xs">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Prev
            </Button>
            <span>
              Page {page} of {totalPages}
            </span>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
