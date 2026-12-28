// Reimbursement requests: follow the three approval steps of each claim, approve / reject / cancel it, and raise a
// new claim. What the signed-in user may do on each row comes from the server (`actions`, `can_request`, `can_claim`).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Paperclip,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { reimbursementApi, reimbursementFlowApi } from "@/api/reimbursementApi";
import { AttachmentsInput } from "@/features/employees/components/CasePieces";

const PAGE_SIZE = 20;
const FILTERS = ["All", "Pending", "Approved", "Paid", "Rejected", "Cancelled"];

const STATUS_TONE = {
  Pending: "border-gold/30 bg-gold/10 text-gold",
  Approved: "border-primary/30 bg-primary/10 text-primary",
  Paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600",
  Rejected: "border-destructive/30 bg-destructive/10 text-destructive",
  Cancelled: "border-border bg-muted text-muted-foreground",
};

/** Look of each approval step: label, colours and icon. */
const STEP_STATE = {
  approved: { text: "Approved", tone: "border-primary/30 bg-primary/10 text-primary", icon: Check },
  rejected: {
    text: "Rejected",
    tone: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: X,
  },
  current: { text: "Awaiting", tone: "border-gold/30 bg-gold/10 text-gold", icon: null },
  waiting: { text: "Waiting", tone: "border-border bg-muted text-muted-foreground", icon: null },
  skipped: { text: "Skipped", tone: "border-border bg-muted text-muted-foreground", icon: null },
};

/** The dialog opened by each row action. `run` returns the API call. */
const ACTIONS = {
  approve: {
    title: "Approve",
    button: "Approve",
    remarksRequired: true,
    placeholder: "Remarks for approving",
    run: (row, remarks, mail) =>
      reimbursementApi.approve(row.id, {
        step: row.current_step,
        remarks,
        email_subject: mail?.subject,
        email_message: mail?.body,
      }),
  },
  reject: {
    title: "Reject",
    button: "Reject",
    destructive: true,
    remarksRequired: true,
    placeholder: "Reason for rejecting",
    run: (row, remarks, mail) =>
      reimbursementApi.reject(row.id, {
        step: row.current_step,
        remarks,
        email_subject: mail?.subject,
        email_message: mail?.body,
      }),
  },
  pay: {
    title: "Mark as paid",
    button: "Mark as paid",
    // the form (date, method, reference, proof of payment) is built by the dialog and passed as `pay`
    run: (row, remarks, mail, pay) => {
      const form = new FormData();
      form.append("paid_on", pay.on);
      form.append("method", pay.method);
      form.append("reference", pay.reference.trim());
      if (remarks) form.append("remarks", remarks);
      if (mail?.subject) form.append("email_subject", mail.subject);
      if (mail?.body) form.append("email_message", mail.body);
      pay.files.forEach((file) => form.append("proofs", file));
      return reimbursementApi.pay(row.id, form);
    },
  },
  cancel: {
    title: "Cancel",
    button: "Cancel claim",
    destructive: true,
    run: (row, remarks, mail) =>
      reimbursementApi.cancel(row.id, {
        remarks,
        email_subject: mail?.subject,
        email_message: mail?.body,
      }),
  },
};

const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.userMessage || fallback;
};

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

const formatAmount = (value) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value ?? 0);

const today = () => new Date().toISOString().slice(0, 10);

function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function StepDot({ step }) {
  const state = STEP_STATE[step.state] ?? STEP_STATE.waiting;
  const Icon = state.icon;
  return (
    <span
      className={cn(
        "grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold",
        state.tone,
      )}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" /> : step.order}
    </span>
  );
}

/** One step in words, naming the flow's role: "Approved by Manager (Asha)", "Awaiting Finance". */
function stepMessage(step) {
  const role = step.role || "a role to be given this step";
  if (step.by)
    return `${(STEP_STATE[step.state] ?? STEP_STATE.waiting).text} by ${step.role ? `${step.role} (${step.by})` : step.by}`;
  if (step.state === "current") return `Awaiting ${role}`;
  const text = (STEP_STATE[step.state] ?? STEP_STATE.waiting).text;
  return step.role ? `${text} · ${step.role}` : text;
}

/** The three steps of a claim in one line. */
function StepTrack({ steps }) {
  return (
    <div className="flex items-center">
      {steps.map((step, i) => (
        <div key={step.key} className="flex items-center">
          {i > 0 && <span className="bg-border h-px w-3" />}
          <span title={`${step.label}: ${stepMessage(step)}`}>
            <StepDot step={step} />
          </span>
        </div>
      ))}
    </div>
  );
}

function Field({ label, required, hint, className, children }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-muted-foreground text-xs font-medium">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {hint && <p className="text-muted-foreground text-[11px]">{hint}</p>}
    </div>
  );
}

function ActionDialog({ row, action, mine, onClose, onDone }) {
  const config = ACTIONS[action];
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const deciding = action === "approve" || action === "reject";
  // Approve and reject mail the employee; the employee's own withdrawal mails the first approvers. After the remarks
  // the person sees that mail and may edit it. {subject, body}; null on the remarks step.
  const [mail, setMail] = useState(null);
  const paying = action === "pay";
  const sendsMail = deciding || paying || (action === "cancel" && mine);
  const mailTo = action === "cancel" ? "the first approvers" : row.employee.name;
  // payment details (final approver): when, how, the reference and the proof of payment (required)
  const [payOn, setPayOn] = useState(today());
  const [payMethod, setPayMethod] = useState("Bank transfer");
  const [reference, setReference] = useState("");
  const [payFiles, setPayFiles] = useState([]);
  const payOk = !paying || (payOn && payOn <= today() && reference.trim() && payFiles.length > 0);

  const writeMail = () => {
    let subject;
    let parts;
    if (paying) {
      subject = `Reimbursement claim ${row.request_no} paid`;
      parts = [
        `Your reimbursement claim ${row.request_no} of ${formatAmount(row.amount)} has been paid.`,
        `Paid on: ${formatDate(payOn)}\nMethod: ${payMethod}\nReference: ${reference.trim()}`,
        "The proof of payment and your reimbursement slip are attached. You can also open both in the employee portal.",
      ];
      if (remarks.trim()) parts.push(`Remarks: ${remarks.trim()}`);
    } else if (action === "cancel") {
      subject = `Reimbursement claim ${row.request_no} withdrawn - ${row.employee.name}`;
      parts = [`I am writing to withdraw my reimbursement claim ${row.request_no}.`];
      if (remarks.trim()) parts.push(`Remarks: ${remarks.trim()}`);
      parts.push("Kindly treat the claim as cancelled. No further action is needed on it.");
    } else {
      const approved = action === "approve";
      const step = row.current_step_label.toLowerCase();
      const at = (row.steps ?? []).findIndex((s) => s.key === row.current_step);
      const next = at >= 0 ? row.steps[at + 1]?.label : null;
      subject = approved
        ? `Reimbursement claim ${row.request_no} approved${next ? ` - ${row.current_step_label}` : ""}`
        : `Reimbursement claim ${row.request_no} rejected - ${row.current_step_label}`;
      parts = approved
        ? [
            `I have approved your reimbursement claim ${row.request_no} at the ${step}.`,
            next
              ? `It is now waiting for the ${next.toLowerCase()}.`
              : "This was the final approval. Your claim is approved and will be paid to you separately.",
          ]
        : [
            `I regret to inform you that your reimbursement claim ${row.request_no} has been rejected at the ${step}.`,
            "The claim is now closed.",
          ];
      if (remarks.trim()) parts.push(`Remarks: ${remarks.trim()}`);
    }
    setMail({ subject, body: parts.join("\n\n") });
  };

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await config.run(row, remarks.trim() || null, mail, {
        on: payOn,
        method: payMethod,
        reference,
        files: payFiles,
      });
      toast.success(
        deciding
          ? `${saved.request_no}: ${saved.status_message}`
          : paying
            ? `${saved.request_no} marked as paid — the employee can download the slip`
            : `${saved.request_no} cancelled`,
      );
      onDone();
    } catch (e) {
      toast.error(errorText(e, "Could not save."));
      // 404 / 409: someone else already acted on it, so show the real state.
      if ([404, 409].includes(e?.response?.status)) onDone();
      else setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className={mail ? "sm:max-w-xl" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>
            {config.title} {row.request_no}
          </DialogTitle>
          <DialogDescription>
            {mail
              ? `This mail goes to ${mailTo}. You can edit it before it is sent.`
              : `${row.category} · ${formatAmount(row.amount)} for ${row.employee.name}${
                  deciding ? ` — ${row.current_step_label}` : ""
                }`}
          </DialogDescription>
        </DialogHeader>

        {mail && (
          <div className="space-y-3">
            <Field label="Subject" required>
              <Input
                maxLength={300}
                value={mail.subject}
                onChange={(e) => setMail({ ...mail, subject: e.target.value })}
              />
            </Field>
            <Field label="Message" required>
              <Textarea
                rows={9}
                maxLength={5000}
                value={mail.body}
                onChange={(e) => setMail({ ...mail, body: e.target.value })}
              />
            </Field>
          </div>
        )}

        {!mail && paying && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Paid on" required>
              <Input type="date" max={today()} value={payOn} onChange={(e) => setPayOn(e.target.value)} />
            </Field>
            <Field label="Payment method" required>
              <Select value={payMethod} onValueChange={setPayMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["Bank transfer", "Cash", "Petty cash"].map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Reference (UTR / cheque / voucher no.)" required className="sm:col-span-2">
              <Input maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Field
              label="Proof of payment"
              required
              hint="Bank screenshot, transfer receipt or voucher. The employee gets it with the mail."
              className="sm:col-span-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <label className="border-border hover:bg-muted inline-flex cursor-pointer items-center gap-1 rounded-md border border-dashed px-3 py-1.5 text-xs">
                  <Paperclip className="h-3.5 w-3.5" /> Add file
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    onChange={(e) => {
                      const added = Array.from(e.target.files ?? []);
                      setPayFiles((prev) => [
                        ...prev,
                        ...added.filter((f) => !prev.some((p) => p.name === f.name && p.size === f.size)),
                      ]);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
                {payFiles.map((f) => (
                  <span
                    key={`${f.name}-${f.size}`}
                    className="border-border inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                  >
                    {f.name}
                    <button type="button" onClick={() => setPayFiles((prev) => prev.filter((x) => x !== f))}>
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </Field>
          </div>
        )}

        {!mail && (
          <Field label="Remarks" required={config.remarksRequired}>
            <Textarea
              rows={3}
              value={remarks}
              maxLength={500}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={config.placeholder ?? "Optional"}
            />
          </Field>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => (mail ? setMail(null) : onClose())} disabled={saving}>
            Back
          </Button>
          <Button
            variant={config.destructive ? "destructive" : "default"}
            className={config.destructive ? "" : "bg-gradient-emerald text-white"}
            disabled={
              saving ||
              (config.remarksRequired && !remarks.trim()) ||
              !payOk ||
              (mail && (!mail.subject.trim() || !mail.body.trim()))
            }
            onClick={sendsMail && !mail ? writeMail : submit}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mail
              ? `Send and ${action === "cancel" ? "withdraw" : paying ? "mark as paid" : action}`
              : config.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const EMPTY_FORM = {
  employee_id: "",
  claim_type: "Expense Claim",
  category: "",
  amount: "",
  expense_date: "",
  bill_no: "",
  description: "",
  attachments: [],
  declaration: false,
};

/** Raise a claim: for an employee (who may raise for others) or for oneself. */
function NewClaimDialog({ canRaiseForOthers, onClose, onDone }) {
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    let alive = true;
    reimbursementApi
      .options()
      .then((next) => alive && setOptions(next))
      .catch((e) => alive && toast.error(errorText(e, "Could not load the claim form.")));
    return () => {
      alive = false;
    };
  }, []);

  const amount = Number(form.amount);
  const valid =
    form.category &&
    form.expense_date &&
    form.description.trim() &&
    amount > 0 &&
    form.declaration &&
    (!canRaiseForOthers || form.employee_id);

  const submit = async () => {
    setSaving(true);
    try {
      const body = {
        claim_type: form.claim_type,
        category: form.category,
        amount,
        expense_date: form.expense_date,
        description: form.description.trim(),
        bill_no: form.bill_no.trim() || null,
        attachments: form.attachments,
      };
      const saved = canRaiseForOthers
        ? await reimbursementApi.create({ ...body, employee_id: form.employee_id })
        : await reimbursementApi.claim(body);
      toast.success(`${saved.request_no} raised — ${saved.status_message}`);
      onDone();
    } catch (e) {
      toast.error(errorText(e, "Could not raise the claim."));
      setSaving(false);
    }
  };

  const pick = (key, items) => (
    <Select value={form[key]} onValueChange={set(key)}>
      <SelectTrigger>
        <SelectValue placeholder="Select" />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New reimbursement claim</DialogTitle>
          <DialogDescription>
            It goes through the three approval steps before it is approved for payment.
          </DialogDescription>
        </DialogHeader>

        {!options ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {canRaiseForOthers && (
              <Field label="Employee" required className="sm:col-span-2">
                {pick(
                  "employee_id",
                  options.employees.map((e) => ({
                    value: e.id,
                    label: `${e.name} (${e.code})`,
                  })),
                )}
              </Field>
            )}
            <Field label="Claim type" required>
              {pick(
                "claim_type",
                options.claim_types.map((v) => ({ value: v, label: v })),
              )}
            </Field>
            <Field label="Category" required>
              {pick(
                "category",
                options.categories.map((v) => ({ value: v, label: v })),
              )}
            </Field>
            <Field label="Amount (₹)" required>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => set("amount")(e.target.value)}
              />
            </Field>
            <Field label="Expense date" required>
              <Input
                type="date"
                max={today()}
                value={form.expense_date}
                onChange={(e) => set("expense_date")(e.target.value)}
              />
            </Field>
            <Field label="Bill number" className="sm:col-span-2">
              <Input
                maxLength={60}
                value={form.bill_no}
                onChange={(e) => set("bill_no")(e.target.value)}
                placeholder="Optional"
              />
            </Field>
            <Field label="Description" required className="sm:col-span-2">
              <Textarea
                rows={3}
                maxLength={1000}
                value={form.description}
                onChange={(e) => set("description")(e.target.value)}
                placeholder="What was the expense for?"
              />
            </Field>
            <div className="sm:col-span-2">
              <AttachmentsInput
                value={form.attachments}
                onChange={set("attachments")}
                label="Bills / receipts"
                hint="Optional · file names are recorded with the claim"
              />
            </div>
            <label className="border-border bg-muted/30 flex items-start gap-2 rounded-lg border p-3 text-xs sm:col-span-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={form.declaration}
                onChange={(e) => set("declaration")(e.target.checked)}
              />
              <span>
                I declare that the proof is genuine, the expense was incurred for official purposes,
                and it has not been claimed elsewhere.
              </span>
            </label>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Back
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            disabled={saving || !options || !valid}
            onClick={submit}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit claim
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailDialog({ row, onClose }) {
  // What each approver typed when approving or rejecting, under the step it belongs to.
  const decided = row.steps.filter((step) => step.remarks);
  const remarks = decided.length ? (
    <ul className="space-y-1.5">
      {decided.map((step) => (
        <li key={step.key}>
          <div className="text-muted-foreground text-xs">
            {step.label} · {stepMessage(step)}
          </div>
          <div className="whitespace-pre-wrap">{step.remarks}</div>
        </li>
      ))}
    </ul>
  ) : null;
  const facts = [
    ["Status", row.status_message],
    ["Employee", `${row.employee.name} (${row.employee.code})`],
    ["Claim type", row.claim_type],
    ["Category", row.category],
    ["Amount", formatAmount(row.amount)],
    ["Expense date", formatDate(row.expense_date)],
    ["Bill number", row.bill_no],
    [
      "Proof files",
      row.proofs?.length ? (
        <div className="flex flex-col items-start gap-0.5">
          {row.proofs.map((p) => (
            <button
              key={p.index}
              type="button"
              className="text-primary break-all text-left underline"
              onClick={() =>
                reimbursementApi.openProof(row.id, p.index).catch(() => toast.error("Could not open the file."))
              }
            >
              {p.name}
            </button>
          ))}
        </div>
      ) : row.attachments?.length ? (
        row.attachments.join(", ")
      ) : null,
    ],
    ["Description", row.description],
    ["Paid on", row.paid ? `${formatDate(row.paid.on)} · ${row.paid.method}` : null],
    ["Payment reference", row.paid?.reference],
    ["Paid by", row.paid?.by],
    [
      "Proof of payment",
      row.paid?.proofs?.length ? (
        <div className="flex flex-col items-start gap-0.5">
          {row.paid.proofs.map((p) => (
            <button
              key={p.index}
              type="button"
              className="text-primary break-all text-left underline"
              onClick={() =>
                reimbursementApi
                  .openPaymentProof(row.id, p.index)
                  .catch(() => toast.error("Could not open the file."))
              }
            >
              {p.name}
            </button>
          ))}
        </div>
      ) : null,
    ],
    ["Remarks", remarks],
    ["Raised", `${row.requested_by_name} · ${formatDate(row.created_at)}`],
  ];
  const cancelled = row.history.find((h) => h.action === "cancelled");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {row.request_no}
            <Badge variant="outline" className={STATUS_TONE[row.status]}>
              {row.withdrawn ? "Withdrawn" : row.status}
            </Badge>
          </DialogTitle>
          <DialogDescription>Reimbursement claim</DialogDescription>
        </DialogHeader>

        <dl className="divide-border divide-y text-sm">
          {facts.map(([key, value]) => (
            <div key={key} className="grid grid-cols-3 gap-3 py-2">
              <dt className="text-muted-foreground text-xs tracking-wide uppercase">{key}</dt>
              <dd className="col-span-2 break-words whitespace-pre-wrap">{value || "—"}</dd>
            </div>
          ))}
        </dl>

        {row.actions?.can_download_slip && (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => reimbursementApi.openSlip(row.id).catch(() => toast.error("Could not open the slip."))}
          >
            <Download className="h-4 w-4" /> Download reimbursement slip
          </Button>
        )}

        <ol className="space-y-3">
          {row.steps.map((step) => (
            <li key={step.key} className="flex gap-3">
              <StepDot step={step} />
              <div className="min-w-0 text-sm">
                <div className="font-medium">{step.label}</div>
                <div className="text-muted-foreground text-xs">
                  {stepMessage(step)}
                  {step.by ? ` · ${formatDate(step.at)}` : ""}
                </div>
              </div>
            </li>
          ))}
          {cancelled && (
            <li className="text-muted-foreground pl-9 text-xs">
              {row.withdrawn ? "Withdrawn" : "Cancelled"} by {cancelled.by_name} ·{" "}
              {formatDate(cancelled.at)}
              {cancelled.remarks ? ` — “${cancelled.remarks}”` : ""}
            </li>
          )}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

/**
 * @param {object} props
 * @param {boolean} [props.hideNew] the page has its own form for raising a claim
 * @param {number} [props.reloadKey] change it to reload the list
 * @param {boolean} [props.mine] only the signed-in employee's own claims (the employee portal); otherwise every claim the
 *   caller may see, with approve / reject on the steps the caller's roles do
 */
export function ReimbursementRequests({ mine = false, hideNew = false, reloadKey = 0 }) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [flow, setFlow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState(null); // { row, action }
  const [detail, setDetail] = useState(null);
  const [creating, setCreating] = useState(false);
  const term = useDebounced(search.trim());
  const latest = useRef(0); // only the newest list request may update the table

  const load = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const next = await reimbursementApi.list({
        status: filter === "All" ? undefined : filter,
        mine: mine || undefined,
        search: term || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      if (call !== latest.current) return;
      setData(next);
      setError("");
      // The last row of a page was decided away: step back instead of showing an empty page.
      if (!next.items.length && page > 1) setPage(page - 1);
    } catch (e) {
      if (call !== latest.current) return;
      setData(null);
      setError(errorText(e, "Could not load the reimbursement requests."));
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [filter, term, page, mine]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  // Warns when no flow is saved. The list works without it.
  useEffect(() => {
    if (mine) return undefined;
    let alive = true;
    reimbursementFlowApi
      .get()
      .then((next) => alive && setFlow(next))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [mine]);

  const rows = data?.items ?? [];
  const counts = data?.counts ?? {};
  const allCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const canNew = hideNew ? false : mine ? Boolean(data?.can_claim) : Boolean(data?.can_request || data?.can_claim);

  const refresh = () => {
    setActing(null);
    setCreating(false);
    load();
  };

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-10 w-10 place-items-center rounded-xl text-white">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">{mine ? "My Reimbursements" : "Reimbursement Requests"}</div>
              <div className="text-muted-foreground text-xs">
                Each claim is approved in three steps before it is approved for payment.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
            {canNew && (
              <Button
                size="sm"
                className="bg-gradient-emerald text-white"
                onClick={() => setCreating(true)}
              >
                <Plus className="h-4 w-4" /> New claim
              </Button>
            )}
          </div>
        </div>

        {flow && !flow.configured && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No approval flow is saved yet, so nobody can approve. Give the three steps to roles
            under “Approval flow”.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((name) => (
              <Button
                key={name}
                size="sm"
                variant={filter === name ? "default" : "outline"}
                aria-pressed={filter === name}
                onClick={() => {
                  setFilter(name);
                  setPage(1);
                }}
              >
                {name}
                {data && (
                  <span className="text-xs opacity-70">
                    {name === "All" ? allCount : (counts[name] ?? 0)}
                  </span>
                )}
              </Button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-4 w-4" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              maxLength={100}
              placeholder="Search employee, category or bill"
              className="pl-8"
            />
          </div>
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {["Request", "Employee", "Claim", "Approvals"].map((h) => (
                  <th key={h} className="p-3 text-left">
                    {h}
                  </th>
                ))}
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {loading &&
                !data &&
                Array.from({ length: 3 }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={5} className="p-3">
                      <Skeleton className="h-8 w-full" />
                    </td>
                  </tr>
                ))}
              {!loading && data && !rows.length && (
                <tr>
                  <td colSpan={5} className="text-muted-foreground p-8 text-center">
                    {term || filter !== "All"
                      ? "No requests match."
                      : "No reimbursement requests yet."}
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-muted/30">
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-mono text-xs">{row.request_no}</div>
                    <div className="text-muted-foreground text-xs">
                      {formatDate(row.created_at)}
                    </div>
                    <Badge variant="outline" className={cn("mt-1", STATUS_TONE[row.status])}>
                      {row.withdrawn ? "Withdrawn" : row.status}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.employee.name}</div>
                    <div className="text-muted-foreground text-xs">{row.employee.code}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{formatAmount(row.amount)}</div>
                    <div className="text-muted-foreground text-xs">
                      {row.category} · {formatDate(row.expense_date)}
                    </div>
                  </td>
                  <td className="p-3">
                    <StepTrack steps={row.steps} />
                    <div className="text-muted-foreground mt-1 text-[11px]">
                      {row.status_message}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-1">
                      {row.actions.can_approve && (
                        <Button
                          size="sm"
                          className="bg-gradient-emerald text-white"
                          onClick={() => setActing({ row, action: "approve" })}
                        >
                          <Check className="h-4 w-4" /> Approve
                        </Button>
                      )}
                      {row.actions.can_reject && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setActing({ row, action: "reject" })}
                        >
                          <X className="h-4 w-4" /> Reject
                        </Button>
                      )}
                      {row.actions.can_pay && (
                        <Button
                          size="sm"
                          className="bg-gradient-emerald text-white"
                          onClick={() => setActing({ row, action: "pay" })}
                        >
                          <Check className="h-4 w-4" /> Mark as paid
                        </Button>
                      )}
                      {row.actions.can_download_slip && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          title="Download reimbursement slip"
                          aria-label={`Slip ${row.request_no}`}
                          onClick={() =>
                            reimbursementApi.openSlip(row.id).catch(() => toast.error("Could not open the slip."))
                          }
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                      )}
                      {row.actions.can_cancel && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          title="Cancel claim"
                          aria-label={`Cancel ${row.request_no}`}
                          onClick={() => setActing({ row, action: "cancel" })}
                        >
                          <Ban className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        title="View"
                        aria-label={`View ${row.request_no}`}
                        onClick={() => setDetail(row)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="text-muted-foreground flex items-center justify-end gap-2 text-xs">
            Page {page} of {pages}
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8"
              aria-label="Previous page"
              disabled={page <= 1 || loading}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8"
              aria-label="Next page"
              disabled={page >= pages || loading}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </CardContent>

      {acting && <ActionDialog {...acting} mine={mine} onClose={() => setActing(null)} onDone={refresh} />}
      {detail && <DetailDialog row={detail} onClose={() => setDetail(null)} />}
      {creating && (
        <NewClaimDialog
          canRaiseForOthers={!mine && Boolean(data?.can_request)}
          onClose={() => setCreating(false)}
          onDone={refresh}
        />
      )}
    </Card>
  );
}
