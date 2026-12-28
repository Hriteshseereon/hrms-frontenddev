// Employee portal — Reimbursements. The employee says why they are claiming, enters the amount and attaches proof
// (bills / receipts / any supporting file), then tracks the request through approval. Approved requests show as
// "Approved" here; payment is made separately and never appears on the payslip. A reporting manager also sees
// "Team approvals" for the Manager stage.
import { useCallback, useEffect, useState } from "react";
import { Receipt, Plus, Clock, CheckCircle2, XCircle, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useCurrentEmployee } from "@/features/auth/data/emp-session";
import { getEmployeeProfile } from "@/features/employees/data/employee-directory";
import { inr } from "@/lib/store";
import { CLAIM_PAYMENT_MODES } from "@/features/finance/data/claims-data";
import { reimbursementApi, reimbursementFlowApi } from "@/api/reimbursementApi";
import { ReimbursementRequests } from "@/features/finance/components/ReimbursementRequests";
import { Label } from "@/components/ui/label";
import { Field, SectionTitle } from "@/features/employees/components/CasePieces";

const pad = (n) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function Stat({ icon: Icon, label, value, sub, tone }) {
  return (
    <Card className="shadow-card">
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`grid h-10 w-10 place-items-center rounded-lg ${tone}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-muted-foreground text-xs">{label}</div>
          <div className="text-lg font-bold tabular-nums">{value}</div>
          <div className="text-muted-foreground text-[11px]">{sub}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function EmpReimbursements() {
  const me = useCurrentEmployee();
  const profile = getEmployeeProfile(me.id);
  // Claims go through the company's reimbursement approval flow (Master Data → Reimbursement approval flow).
  const [mine, setMine] = useState([]);
  const [mySteps, setMySteps] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const loadMine = useCallback(() => {
    reimbursementApi
      .mine()
      .then((next) => setMine(next.items))
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadMine();
  }, [loadMine, reloadKey]);
  useEffect(() => {
    let alive = true;
    reimbursementFlowApi
      .get()
      .then((flow) => alive && setMySteps(flow.my_steps ?? []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const pending = mine.filter((r) => r.status === "Pending");
  const approved = mine.filter((r) => r.status === "Approved");
  const paid = mine.filter((r) => r.status === "Paid");
  const rejected = mine.filter((r) => r.status === "Rejected");
  const sum = (l) => l.reduce((s, r) => s + r.amount, 0);

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [paymentMode, setPaymentMode] = useState(CLAIM_PAYMENT_MODES[0]);
  const [proofs, setProofs] = useState([]);
  const [declaration, setDeclaration] = useState(false);
  // After the form the employee sees the mail the first approvers will get, written in their own words, and may edit
  // it: {subject, body}; null while filling the form.
  const [mail, setMail] = useState(null);

  const bank = profile?.payroll?.bank;
  const payTo = bank ? `${bank.bankName} · ${bank.accountNo} · ${bank.ifsc}` : "Bank account on record";
  const total = Number(amount) || 0;
  const dateOk = !!expenseDate && expenseDate <= today();
  const reasonOk = reason.trim().length >= 10;
  const valid = reasonOk && total > 0 && dateOk && proofs.length > 0 && declaration;
  const formError =
    expenseDate && !dateOk
      ? "Expense date cannot be in the future."
      : reasonOk && total > 0 && proofs.length === 0
        ? "Attach at least one bill or receipt as proof."
        : "";

  function reset() {
    setReason("");
    setAmount("");
    setExpenseDate("");
    setPaymentMode(CLAIM_PAYMENT_MODES[0]);
    setProofs([]);
    setDeclaration(false);
    setMail(null);
  }

  function writeMail() {
    const parts = [
      `I am writing to claim reimbursement of ${inr(total)} for an expense I paid for myself.`,
      `Reason: ${reason.trim()}\nExpense date: ${new Date(expenseDate).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })}\nPreferred payment: ${paymentMode}`,
      "Kindly review my claim and let me know if you need anything more from me.",
    ];
    setMail({
      subject: `Reimbursement claim - ${me.name ?? "Employee"} (${inr(total)})`,
      body: parts.join("\n\n"),
    });
  }

  async function submit() {
    setSubmitting(true);
    try {
      // the real files go with the request: the first approvers get them on the mail and can open them on the claim
      const form = new FormData();
      form.append("amount", String(total));
      form.append("expense_date", expenseDate);
      form.append("description", reason.trim());
      form.append("payment_mode", paymentMode);
      if (mail?.subject) form.append("email_subject", mail.subject);
      if (mail?.body) form.append("email_message", mail.body);
      proofs.forEach((file) => form.append("proofs", file));
      const saved = await reimbursementApi.claimWithFiles(form);
      toast.success(`Reimbursement of ${inr(total)} submitted — ${saved.status_message}`);
      setOpen(false);
      reset();
      setReloadKey((k) => k + 1);
    } catch (e) {
      const detail = e?.response?.data?.detail;
      toast.error(
        typeof detail === "string" ? detail : (detail?.[0]?.msg ?? "Could not submit the reimbursement."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Receipt className="text-primary h-6 w-6" /> Reimbursements
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Tell us what you spent on and attach the proof. Once approved it shows here as Approved
            and is paid to you separately — it does not appear on your payslip.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="bg-gradient-emerald shadow-premium text-white">
              <Plus className="h-4 w-4" /> New Reimbursement
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>{mail ? "Send your request" : "Request a reimbursement"}</DialogTitle>
              <DialogDescription>
                {mail
                  ? "This mail goes to your first approvers. You can edit it before it is sent."
                  : "Your manager and the approvers see the reason, amount and the files you attach."}
              </DialogDescription>
            </DialogHeader>
            {mail && (
              <div className="space-y-3 py-1">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs font-medium">
                    Subject <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    maxLength={300}
                    value={mail.subject}
                    onChange={(e) => setMail({ ...mail, subject: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs font-medium">
                    Message <span className="text-destructive">*</span>
                  </Label>
                  <Textarea
                    rows={9}
                    maxLength={5000}
                    value={mail.body}
                    onChange={(e) => setMail({ ...mail, body: e.target.value })}
                  />
                </div>
              </div>
            )}
            <div className={mail ? "hidden" : "space-y-4 py-1"}>
              <SectionTitle n={1} title="Reason" sub="In your own words" />
              <Field
                label="What is this reimbursement for?"
                required
                hint={`Write at least 10 characters (${reason.trim().length}/10)`}
              >
                <Textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain why you incurred this expense and who asked for it"
                />
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Total amount (₹)" required>
                  <Input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
                </Field>
                <Field label="Expense date" required>
                  <Input type="date" max={today()} value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
                </Field>
              </div>

              <SectionTitle n={2} title="Proof" sub="Required — approvers check these before approving" />
              <Field
                label="Bills / receipts / any supporting document"
                required
                hint="Add one or more files (up to 10, 10 MB each). The approvers get them with your mail."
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
                        setProofs((prev) => [
                          ...prev,
                          ...added.filter((f) => !prev.some((p) => p.name === f.name && p.size === f.size)),
                        ]);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                  {proofs.map((f) => (
                    <span
                      key={`${f.name}-${f.size}`}
                      className="border-border inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                    >
                      {f.name}
                      <button type="button" onClick={() => setProofs((prev) => prev.filter((x) => x !== f))}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </Field>

              <SectionTitle n={3} title="Payment" sub="How you would like to receive it" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Payment method">
                  <Select value={paymentMode} onValueChange={setPaymentMode}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CLAIM_PAYMENT_MODES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Pay to">
                  <Input readOnly className="bg-muted/40" value={payTo} />
                </Field>
              </div>

              <label className="border-border bg-muted/30 flex items-start gap-2 rounded-lg border p-3 text-xs">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={declaration}
                  onChange={(e) => setDeclaration(e.target.checked)}
                />
                <span>
                  I declare that the attached proof is genuine, the expense was incurred for official
                  purposes, and it has not been claimed elsewhere.
                </span>
              </label>
            </div>
            <DialogFooter>
              {!mail && formError && <span className="text-destructive mr-auto self-center text-xs">{formError}</span>}
              <Button
                variant="outline"
                disabled={submitting}
                onClick={() => (mail ? setMail(null) : setOpen(false))}
              >
                {mail ? "Back" : "Cancel"}
              </Button>
              <Button
                disabled={
                  !valid ||
                  submitting ||
                  (mail && (!mail.subject.trim() || !mail.body.trim()))
                }
                className="bg-gradient-emerald text-white"
                onClick={mail ? submit : writeMail}
              >
                {mail ? "Send and submit" : `Submit · ${inr(total)}`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Stat icon={Clock} label="Pending approval" value={inr(sum(pending))} sub={`${pending.length} request(s)`} tone="bg-gold/10 text-gold" />
        <Stat icon={CheckCircle2} label="Approved" value={inr(sum(approved))} sub={`${approved.length} request(s) · payment pending`} tone="bg-primary/10 text-primary" />
        <Stat icon={CheckCircle2} label="Paid" value={inr(sum(paid))} sub={`${paid.length} request(s) · slip available`} tone="bg-emerald-500/10 text-emerald-600" />
        <Stat icon={XCircle} label="Rejected" value={inr(sum(rejected))} sub={`${rejected.length} request(s)`} tone="bg-destructive/10 text-destructive" />
      </div>

      <Tabs defaultValue="mine">
        <TabsList>
          <TabsTrigger value="mine">My requests ({mine.length})</TabsTrigger>
          {mySteps.length > 0 && <TabsTrigger value="team">Approvals</TabsTrigger>}
        </TabsList>
        <TabsContent value="mine" className="pt-4">
          <ReimbursementRequests mine hideNew reloadKey={reloadKey} />
        </TabsContent>
        {mySteps.length > 0 && (
          <TabsContent value="team" className="pt-4">
            <ReimbursementRequests reloadKey={reloadKey} hideNew />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export default EmpReimbursements;
