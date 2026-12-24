// Employee portal — Reimbursements. The employee says why they are claiming, enters the amount and attaches proof
// (bills / receipts / any supporting file), then tracks the request through approval. Approved requests show as
// "Approved" here; payment is made separately and never appears on the payslip. A reporting manager also sees
// "Team approvals" for the Manager stage.
import { useMemo, useState } from "react";
import { Receipt, Plus, Eye, Clock, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import {
  reimbursementStore,
  addReimbursement,
  CLAIM_PAYMENT_MODES,
  approveClaim,
  rejectClaim,
  withdrawClaim,
  isReportingManagerOf,
} from "@/features/finance/data/claims-data";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import { Field, SectionTitle, AttachmentsInput } from "@/features/employees/components/CasePieces";
import { ClaimDetailDialog, ClaimStepper, claimBadge } from "@/features/finance/components/ClaimDetail";

const pad = (n) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const titleFrom = (reason) => {
  const t = reason.trim().replace(/\s+/g, " ");
  return t.length > 60 ? `${t.slice(0, 57)}…` : t;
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

function ClaimTable({ rows, empty, onOpen, showEmployee }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
          <tr>
            <th className="p-3 text-left">Reason</th>
            {showEmployee && <th className="p-3 text-left">Employee</th>}
            <th className="p-3 text-left">Submitted</th>
            <th className="p-3 text-right">Amount</th>
            <th className="p-3 text-left">Status</th>
            {!showEmployee && <th className="p-3 text-left">Progress</th>}
            <th className="p-3" />
          </tr>
        </thead>
        <tbody className="divide-border divide-y">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/30 cursor-pointer align-top" onClick={() => onOpen(r.id)}>
              <td className="max-w-sm p-3 font-medium">
                <div className="line-clamp-2">{r.purpose || r.name}</div>
                <div className="text-muted-foreground text-xs font-normal">
                  {r.id} · {r.attachments?.length ?? (r.document ? 1 : 0)} proof file(s)
                </div>
              </td>
              {showEmployee && <td className="p-3">{r.employee}</td>}
              <td className="text-muted-foreground p-3 whitespace-nowrap">
                {r.submittedOn?.slice(0, 10) ?? r.date}
              </td>
              <td className="p-3 text-right font-semibold tabular-nums">{inr(r.amount)}</td>
              <td className="p-3">
                <Badge variant="outline" className={claimBadge(r.status)}>
                  {r.status === "Submitted" ? `Pending · ${r.currentStage}` : r.status}
                </Badge>
                {r.status === "Rejected" && r.remarks && (
                  <div className="text-muted-foreground mt-1 max-w-48 text-xs">{r.remarks}</div>
                )}
              </td>
              {!showEmployee && (
                <td className="p-3">
                  <ClaimStepper claim={r} />
                </td>
              )}
              <td className="p-3">
                <Eye className="text-muted-foreground h-4 w-4" />
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="text-muted-foreground p-10 text-center">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function EmpReimbursements() {
  const me = useCurrentEmployee();
  const profile = getEmployeeProfile(me.id);
  const user = useCurrentUser();
  const all = reimbursementStore.use();
  const mine = useMemo(() => all.filter((r) => r.empId === me.id), [all, me.id]);
  // Manager stage: claims of my direct reports awaiting my approval.
  const teamQueue = useMemo(
    () =>
      all.filter(
        (r) =>
          r.empId !== me.id &&
          r.currentStage === "Manager" &&
          r.status !== "Rejected" &&
          isReportingManagerOf({ id: me.id, name: me.name }, r.empId),
      ),
    [all, me.id, me.name],
  );
  const [openId, setOpenId] = useState(null);
  const [teamId, setTeamId] = useState(null);
  const viewing = mine.find((r) => r.id === openId) ?? null;
  const teamClaim = teamQueue.find((r) => r.id === teamId) ?? null;

  const pending = mine.filter((r) => r.status === "Submitted");
  const approved = mine.filter((r) => r.status === "Approved" || r.status === "Paid");
  const rejected = mine.filter((r) => r.status === "Rejected");
  const sum = (l) => l.reduce((s, r) => s + r.amount, 0);

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [paymentMode, setPaymentMode] = useState(CLAIM_PAYMENT_MODES[0]);
  const [proofs, setProofs] = useState([]);
  const [declaration, setDeclaration] = useState(false);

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
  }

  function submit() {
    const d = new Date();
    addReimbursement({
      empId: me.id,
      employee: me.name,
      name: titleFrom(reason),
      type: "Expense Claim",
      amount: total,
      date: expenseDate,
      document: proofs[0] ?? "",
      description: "",
      purpose: reason.trim(),
      periodFrom: expenseDate,
      periodTo: expenseDate,
      paymentMode,
      items: [],
      attachments: proofs,
      submittedOn: `${today()} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
      department: me.dept,
      designation: me.role,
      branch: me.branch,
      bankAccount: payTo,
      declaration,
    });
    toast.success(`Reimbursement of ${inr(total)} submitted — sent to your manager`);
    setOpen(false);
    reset();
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
              <DialogTitle>Request a reimbursement</DialogTitle>
              <DialogDescription>
                Your manager and the approvers see the reason, amount and the files you attach.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <SectionTitle n={1} title="Reason" sub="In your own words" />
              <Field
                label="What is this reimbursement for?"
                required
                hint="e.g. Cab and lunch during the Chennai client visit on 12 Dec."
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
              <AttachmentsInput
                value={proofs}
                onChange={setProofs}
                label="Bills / receipts / any supporting document"
                hint="Add one or more files: bills, receipts, tickets, approval mails…"
              />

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
              {formError && <span className="text-destructive mr-auto self-center text-xs">{formError}</span>}
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button disabled={!valid} className="bg-gradient-emerald text-white" onClick={submit}>
                Submit · {inr(total)}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat icon={Clock} label="Pending approval" value={inr(sum(pending))} sub={`${pending.length} request(s)`} tone="bg-gold/10 text-gold" />
        <Stat icon={CheckCircle2} label="Approved" value={inr(sum(approved))} sub={`${approved.length} request(s)`} tone="bg-primary/10 text-primary" />
        <Stat icon={XCircle} label="Rejected" value={inr(sum(rejected))} sub={`${rejected.length} request(s)`} tone="bg-destructive/10 text-destructive" />
      </div>

      <Tabs defaultValue="mine">
        <TabsList>
          <TabsTrigger value="mine">My requests ({mine.length})</TabsTrigger>
          {teamQueue.length > 0 && (
            <TabsTrigger value="team">Team approvals ({teamQueue.length})</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="mine" className="pt-4">
          <Card className="shadow-card overflow-hidden">
            <ClaimTable rows={mine} onOpen={setOpenId} empty="You haven't raised any reimbursements yet." />
          </Card>
        </TabsContent>
        {teamQueue.length > 0 && (
          <TabsContent value="team" className="pt-4">
            <Card className="shadow-card overflow-hidden">
              <ClaimTable rows={teamQueue} onOpen={setTeamId} showEmployee empty="Nothing waiting for you." />
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {viewing && (
        <ClaimDetailDialog
          claim={viewing}
          onClose={() => setOpenId(null)}
          onWithdraw={
            viewing.currentStage === "Manager" && viewing.status === "Submitted"
              ? () => {
                  if (withdrawClaim(viewing.id, me.id)) {
                    toast.success("Reimbursement withdrawn");
                    setOpenId(null);
                  }
                }
              : undefined
          }
        />
      )}
      {teamClaim && (
        <ClaimDetailDialog
          claim={teamClaim}
          canAction
          onClose={() => setTeamId(null)}
          onApprove={(rem) => {
            if (!approveClaim(teamClaim.id, user.name, rem || "Approved", user.id))
              return void toast.error("This claim can no longer be approved by you.");
            toast.success(`${teamClaim.id} approved — sent to HR`);
            setTeamId(null);
          }}
          onReject={(why) => {
            if (rejectClaim(teamClaim.id, user.name, why, user.id)) {
              toast.success(`${teamClaim.id} rejected — ${teamClaim.employee} has been informed`);
              setTeamId(null);
            }
          }}
        />
      )}
    </div>
  );
}

export default EmpReimbursements;
