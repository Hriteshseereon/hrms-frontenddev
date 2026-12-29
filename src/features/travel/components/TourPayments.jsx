// Money of an approved tour: the advance (final approver), the bills (employee), then the settlement or sending the
// bills back (final approver). Each shows the mail that goes with it, which may be edited before sending.
import { useState } from "react";
import { Loader2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { tourApi } from "@/api/tourApi";
import {
  Field,
  MailFields,
  errorText,
  formatAmount,
  mailIncomplete,
} from "@/features/travel/components/tour-ui";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const TITLES = {
  advance: "Pay advance",
  bills: "Submit bills",
  sendBack: "Send bills back",
  settle: "Settle tour",
};

/** The chosen files. */
function Files({ files, onChange }) {
  return (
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
            onChange([...files, ...added.filter((f) => !files.some((p) => p.name === f.name && p.size === f.size))]);
            e.currentTarget.value = "";
          }}
        />
      </label>
      {files.map((f) => (
        <span
          key={`${f.name}-${f.size}`}
          className="border-border inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
        >
          {f.name}
          <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((x) => x !== f))}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

/** One line per bill: the file and what it cost. */
function BillRows({ bills, onChange }) {
  const total = bills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  return (
    <div className="space-y-2">
      <Files
        files={bills.map((b) => b.file)}
        // keep the amounts already typed when a file is added or removed
        onChange={(files) => onChange(files.map((file) => bills.find((b) => b.file === file) ?? { file, amount: "" }))}
      />
      {bills.map((bill, i) => (
        <div key={`${bill.file.name}-${bill.file.size}`} className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-xs" title={bill.file.name}>
            {bill.file.name}
          </span>
          <Input
            type="number"
            min="0"
            step="0.01"
            className="w-36"
            placeholder="Amount (₹)"
            aria-label={`Amount of ${bill.file.name}`}
            value={bill.amount}
            onChange={(e) => onChange(bills.map((b, at) => (at === i ? { ...b, amount: e.target.value } : b)))}
          />
        </div>
      ))}
      {bills.length > 0 && (
        <div className="border-border flex justify-between border-t pt-2 text-sm font-semibold">
          <span>Actual cost of the tour</span>
          <span>{formatAmount(total)}</span>
        </div>
      )}
    </div>
  );
}

export function TourMoneyDialog({ row, action, onClose, onDone }) {
  const advancePaid = row.advance?.amount ?? 0;
  const balance = (row.actual_cost ?? 0) - advancePaid;
  const paying = action === "advance" || (action === "settle" && balance !== 0);
  const [amount, setAmount] = useState(String(row.advance_requested || ""));
  const [bills, setBills] = useState([]); // [{ file, amount }]
  const actual = bills.reduce((sum, b) => sum + Math.round((Number(b.amount) || 0) * 100), 0) / 100;
  const [paidOn, setPaidOn] = useState(today());
  const [method, setMethod] = useState("Bank transfer");
  const [reference, setReference] = useState("");
  const [remarks, setRemarks] = useState("");
  const [files, setFiles] = useState([]);
  const [mail, setMail] = useState(null);
  const [saving, setSaving] = useState(false);

  const valid =
    (!paying || (paidOn && paidOn <= today() && reference.trim() && files.length > 0)) &&
    (action !== "advance" || (Number(amount) > 0 && Number(amount) <= row.estimated_cost)) &&
    (action !== "bills" || (bills.length > 0 && bills.length <= 10 && bills.every((b) => Number(b.amount) > 0))) &&
    (action !== "sendBack" || remarks.trim());

  const writeMail = () => {
    const no = row.request_no;
    const paid = `Method: ${method}\nReference: ${reference.trim()}`;
    let subject;
    let parts;
    if (action === "advance") {
      subject = `Tour ${no}: advance paid`;
      parts = [
        `An advance of ${formatAmount(Number(amount))} has been paid for your tour ${no} to ${row.destination}.`,
        paid,
        "After the tour, submit your actual cost and bills in the employee portal.",
      ];
    } else if (action === "bills") {
      subject = `Tour ${no} bills - ${row.employee.name}`;
      parts = [
        `I am submitting the bills of my tour ${no} to ${row.destination}.`,
        `Actual cost: ${formatAmount(actual)}\nAdvance received: ${formatAmount(advancePaid)}`,
        "Kindly check them and settle the tour.",
      ];
    } else if (action === "sendBack") {
      subject = `Tour ${no}: bills sent back`;
      parts = [
        `I have sent back the bills of your tour ${no}.`,
        `Reason: ${remarks.trim()}`,
        "Kindly correct them and submit them again.",
      ];
    } else {
      subject = `Tour ${no} settled`;
      parts = [
        `Your tour ${no} to ${row.destination} has been settled.`,
        `Actual cost: ${formatAmount(row.actual_cost)}\n${
          balance > 0
            ? `${formatAmount(balance)} has been paid to you.`
            : balance < 0
              ? `${formatAmount(-balance)} of the advance has been recorded as returned by you.`
              : "The advance covered the cost exactly, so nothing more is due."
        }`,
        ...(balance ? [paid] : []),
        "Your settlement slip is attached.",
      ];
    }
    setMail({ subject, body: parts.join("\n\n") });
  };

  const send = () => {
    if (action === "sendBack")
      return tourApi.sendBack(row.id, {
        remarks: remarks.trim(),
        email_subject: mail.subject,
        email_message: mail.body,
      });
    const form = new FormData();
    form.append("email_subject", mail.subject);
    form.append("email_message", mail.body);
    if (action === "bills") {
      if (remarks.trim()) form.append("note", remarks.trim());
      bills.forEach((b) => {
        form.append("bills", b.file);
        form.append("amounts", Number(b.amount).toFixed(2));
      });
      return tourApi.submitBills(row.id, form);
    }
    if (action === "advance") form.append("amount", amount);
    if (paying) {
      form.append("paid_on", paidOn);
      form.append("method", method);
      form.append("reference", reference.trim());
      files.forEach((f) => form.append("proofs", f));
    }
    if (remarks.trim()) form.append("remarks", remarks.trim());
    return action === "advance" ? tourApi.payAdvance(row.id, form) : tourApi.settle(row.id, form);
  };

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await send();
      toast.success(`${saved.request_no}: ${saved.status_message}`);
      onDone();
    } catch (e) {
      toast.error(errorText(e, "Could not save."));
      if ([404, 409].includes(e?.response?.status)) onDone();
      else setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {TITLES[action]} · {row.request_no}
          </DialogTitle>
          <DialogDescription>
            {mail
              ? `This mail goes to ${action === "bills" ? "the final approvers" : row.employee.name}. You can edit it before it is sent.`
              : `${row.destination} · ${row.employee.name} · estimate ${formatAmount(row.estimated_cost)}`}
          </DialogDescription>
        </DialogHeader>

        {mail ? (
          <MailFields mail={mail} onChange={setMail} />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {action === "settle" && (
              <div className="border-border bg-muted/30 rounded-lg border p-3 text-sm sm:col-span-2">
                Actual cost {formatAmount(row.actual_cost)} − advance {formatAmount(advancePaid)} ={" "}
                <b>
                  {balance < 0
                    ? `${formatAmount(-balance)} to be returned by the employee`
                    : `${formatAmount(balance)} to pay`}
                </b>
              </div>
            )}
            {action === "advance" && (
              <Field label="Advance amount (₹)" required hint={`Asked: ${formatAmount(row.advance_requested)}`}>
                <Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            )}
            {action === "bills" && (
              <Field
                label="Bills, with the amount of each"
                required
                hint="Tickets, hotel, food and other receipts. Up to 10 files, 10 MB each."
                className="sm:col-span-2"
              >
                <BillRows bills={bills} onChange={setBills} />
              </Field>
            )}
            {paying && (
              <>
                <Field label="Paid on" required>
                  <Input type="date" max={today()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
                </Field>
                <Field label="Payment method" required>
                  <Select value={method} onValueChange={setMethod}>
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
                <Field label="Proof of payment" required className="sm:col-span-2">
                  <Files files={files} onChange={setFiles} />
                </Field>
              </>
            )}
            <Field
              label={action === "bills" ? "Note" : "Remarks"}
              required={action === "sendBack"}
              className="sm:col-span-2"
            >
              <Textarea rows={2} maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </Field>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => (mail ? setMail(null) : onClose())}>
            Back
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            disabled={saving || !valid || mailIncomplete(mail)}
            onClick={mail ? submit : writeMail}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mail ? "Send and save" : "Continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
