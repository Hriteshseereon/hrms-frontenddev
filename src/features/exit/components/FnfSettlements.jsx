// Career & Exit → Full & Final settlements. The final approval of a resignation generates one: the money lines and the
// asset return checklist. The roles of the final approval step work it (what the user may do comes from `actions`).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { fnfApi } from "@/api/careerExitApi";
import {
  errorText,
  formatDate,
  useDebounced,
} from "@/features/exit/components/ResignationApprovalRequests";

const PAGE_SIZE = 20;
const FILTERS = ["All", "Draft", "Settled"];
const ASSET_STATES = ["Pending", "Returned", "Damaged", "Lost"];

export const inr = (value) =>
  `₹${Number(value ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_TONE = {
  Draft: "border-gold/30 bg-gold/10 text-gold",
  Settled: "border-primary/30 bg-primary/10 text-primary",
};
const ASSET_TONE = {
  Pending: "border-gold/30 bg-gold/10 text-gold",
  Returned: "border-primary/30 bg-primary/10 text-primary",
  Damaged: "border-orange-300 bg-orange-50 text-orange-700",
  Lost: "border-destructive/30 bg-destructive/10 text-destructive",
};

const accounted = (assets) => assets.total - assets.pending;

/** "2 of 3 assets accounted for" with the pending ones highlighted. */
function AssetProgress({ assets }) {
  if (!assets.total)
    return <span className="text-muted-foreground text-xs">No assets to return</span>;
  return (
    <span className="text-xs">
      {accounted(assets)} of {assets.total} accounted for
      {assets.pending > 0 && (
        <span className="text-gold ml-1 font-medium">· {assets.pending} pending</span>
      )}
    </span>
  );
}

// ----------------------------------------------------------------------------- the form
const toDraft = (rows) =>
  rows.map((r) => ({
    key: r.key ?? null,
    saved: true, // came from the server: removing it has to be saved there
    label: r.label,
    amount: String(r.amount),
    note: r.note ?? "",
  }));

const toBody = (rows) =>
  rows.map((r) => ({
    key: r.key,
    label: r.label.trim(),
    amount: Number(r.amount || 0),
    note: r.note.trim() || null,
  }));

/** Earnings or deductions: automatic lines keep their name, other lines can be renamed and removed. */
// `onRemove(row, index)`: when given it handles the trash button (a saved line is removed on the server).
function LinesTable({ title, rows, onChange, editable, extra, onRemove }) {
  const set = (i, patch) => onChange(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">{title}</h4>
        {editable && rows.length < 30 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => onChange([...rows, { key: null, label: "", amount: "", note: "" }])}
          >
            <Plus className="h-4 w-4" /> Add line
          </Button>
        )}
      </div>
      <div className="divide-border divide-y rounded-lg border">
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-12 items-start gap-2 p-2">
            <div className="col-span-12 sm:col-span-4">
              <Input
                value={row.label}
                disabled={!editable || !!row.key}
                maxLength={100}
                placeholder="Name"
                aria-label={`${title} name`}
                onChange={(e) => set(i, { label: e.target.value })}
              />
            </div>
            <div className="col-span-5 sm:col-span-2">
              <Input
                value={row.amount}
                disabled={!editable}
                inputMode="decimal"
                placeholder="0.00"
                aria-label={`${title} amount`}
                onChange={(e) =>
                  /^\d{0,9}(\.\d{0,2})?$/.test(e.target.value) && set(i, { amount: e.target.value })
                }
              />
            </div>
            <div className="col-span-6 sm:col-span-5">
              <Input
                value={row.note}
                disabled={!editable}
                maxLength={200}
                placeholder="Note"
                aria-label={`${title} note`}
                onChange={(e) => set(i, { note: e.target.value })}
              />
            </div>
            <div className="col-span-1 flex justify-end">
              {editable && !row.key && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-9 w-9"
                  aria-label="Remove line"
                  onClick={() =>
                    onRemove ? onRemove(row, i) : onChange(rows.filter((_, n) => n !== i))
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
        {extra}
        {!rows.length && !extra && (
          <div className="text-muted-foreground p-3 text-sm">Nothing added.</div>
        )}
      </div>
    </div>
  );
}

/** One asset of the return checklist. */
function AssetRow({ asset, editable, onSave }) {
  const [state, setState] = useState(asset.status);
  const [remarks, setRemarks] = useState(asset.remarks ?? "");
  const [condition, setCondition] = useState(asset.condition_on_return ?? "");
  const [recovery, setRecovery] = useState(String(asset.recovery_amount ?? 0));
  const [saving, setSaving] = useState(false);
  const charge = state === "Damaged" || state === "Lost";
  const changed =
    state !== asset.status ||
    (state !== "Pending" &&
      (remarks !== (asset.remarks ?? "") ||
        condition !== (asset.condition_on_return ?? "") ||
        (charge && Number(recovery || 0) !== Number(asset.recovery_amount ?? 0))));
  const valid = state === "Pending" ? state !== asset.status : !charge || remarks.trim().length > 0;
  const locked = asset.status === "Returned" || asset.status === "Damaged";

  const save = async () => {
    setSaving(true);
    try {
      await onSave(asset.id, {
        status: state,
        condition_on_return: state === "Pending" ? null : condition.trim() || null,
        recovery_amount: charge ? Number(recovery || 0) : 0,
        remarks: state === "Pending" ? null : remarks.trim() || null,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium">
            {asset.name || asset.asset_type}{" "}
            <span className="text-muted-foreground font-mono text-xs">{asset.tag}</span>
          </div>
          <div className="text-muted-foreground text-xs">
            {[
              asset.asset_type,
              asset.serial_number && `S/N ${asset.serial_number}`,
              asset.assigned_on && `issued ${formatDate(asset.assigned_on)}`,
              asset.condition_at_issue && `${asset.condition_at_issue} when issued`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        <Badge variant="outline" className={ASSET_TONE[asset.status]}>
          {asset.status}
        </Badge>
      </div>

      {editable ? (
        <>
          <div className="flex flex-wrap gap-1" role="group" aria-label={`Status of ${asset.tag}`}>
            {ASSET_STATES.map((name) => (
              <Button
                key={name}
                size="sm"
                variant={state === name ? "default" : "outline"}
                aria-pressed={state === name}
                disabled={locked && !["Returned", "Damaged"].includes(name)}
                onClick={() => setState(name)}
              >
                {name}
              </Button>
            ))}
          </div>
          {state !== "Pending" && (
            <div className="grid gap-2 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <Input
                  value={condition}
                  maxLength={100}
                  placeholder="Condition on return"
                  aria-label="Condition on return"
                  disabled={state === "Lost"}
                  onChange={(e) => setCondition(e.target.value)}
                />
              </div>
              <div className={charge ? "sm:col-span-5" : "sm:col-span-9"}>
                <Input
                  value={remarks}
                  maxLength={300}
                  placeholder={charge ? `What happened to it? (required)` : "Remarks (optional)"}
                  aria-label="Asset remarks"
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </div>
              {charge && (
                <div className="sm:col-span-4">
                  <Input
                    value={recovery}
                    inputMode="decimal"
                    placeholder="Amount to recover (₹)"
                    aria-label="Amount to recover"
                    onChange={(e) =>
                      /^\d{0,9}(\.\d{0,2})?$/.test(e.target.value) && setRecovery(e.target.value)
                    }
                  />
                </div>
              )}
            </div>
          )}
          {changed && (
            <Button size="sm" disabled={!valid || saving} onClick={save}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}{" "}
              Save
            </Button>
          )}
        </>
      ) : (
        asset.status !== "Pending" && (
          <div className="text-muted-foreground text-xs">
            {[
              asset.condition_on_return,
              asset.remarks,
              asset.recovery_amount > 0 && `Recovery ${inr(asset.recovery_amount)}`,
              asset.checked_by && `by ${asset.checked_by}`,
              asset.checked_at && formatDate(asset.checked_at),
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        )
      )}
    </div>
  );
}

function FnfForm({ id, onClose, onChanged }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [earnings, setEarnings] = useState([]);
  const [deductions, setDeductions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(new Date().toLocaleDateString("en-CA"));
  const [remarks, setRemarks] = useState("");
  // A settled form is read-only until the pencil is pressed; Save amounts or Cancel ends the editing.
  // A draft is always open for editing.
  const [editing, setEditing] = useState(false);
  // The mail to the employee, as a draft the approver may edit before it is sent: {kind: "settle" | "revise", subject, body}.
  const [mail, setMail] = useState(null);

  const take = useCallback((next) => {
    setForm(next);
    setEarnings(toDraft(next.earnings));
    setDeductions(toDraft(next.deductions));
  }, []);

  useEffect(() => {
    let alive = true;
    fnfApi
      .get(id)
      .then((next) => alive && take(next))
      .catch((e) => alive && setError(errorText(e, "Could not load the settlement.")));
    return () => {
      alive = false;
    };
  }, [id, take]);

  const run = async (call, message) => {
    setSaving(true);
    try {
      const next = await call();
      take(next);
      onChanged();
      if (message) toast.success(message);
      return next;
    } catch (e) {
      toast.error(errorText(e, "Could not save."));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const dirty = useMemo(
    () =>
      !!form &&
      (JSON.stringify(toBody(earnings)) !== JSON.stringify(toBody(toDraft(form.earnings))) ||
        JSON.stringify(toBody(deductions)) !== JSON.stringify(toBody(toDraft(form.deductions)))),
    [form, earnings, deductions],
  );
  const lineProblem = [...earnings, ...deductions].some((r) => !r.label.trim());


  // the figures as the form shows them now, before saving
  const sum = (rows) => rows.reduce((n, r) => n + Number(r.amount || 0), 0);
  const recovery = form?.totals.asset_recovery ?? 0;
  const net = sum(earnings) - sum(deductions) - recovery;

  // The draft of the statement mail, from the figures on the screen now (the backend uses the same words by default).
  const draftMail = (kind, earned = earnings) => {
    const revised = kind === "revise";
    const payable = sum(earned) - sum(deductions) - recovery;
    // a line with no amount (such as the hidden Leave encashment at 0) is left out of the mail
    const named = (rows) =>
      rows
        .filter((r) => r.label.trim() && Number(r.amount) > 0)
        .map((r) => `${r.label.trim()}: ${inr(Number(r.amount))}`);
    const taken = [
      ...named(deductions),
      ...(recovery > 0 ? [`Asset recovery: ${inr(recovery)}`] : []),
    ];
    const parts = [
      revised
        ? `I have revised the amounts of your Full & Final Settlement ${form.no}. The updated statement is below.`
        : `Your Full & Final Settlement ${form.no} has been settled. The statement is below.`,
      `Last working day: ${formatDate(form.last_working_day)}`,
      `Earnings\n${named(earned).join("\n") || "None"}\nTotal earnings: ${inr(sum(earned))}`,
    ];
    if (taken.length)
      parts.push(`Deductions\n${taken.join("\n")}\nTotal deductions: ${inr(sum(deductions) + recovery)}`);
    parts.push(
      `${payable >= 0 ? "Net payable to you" : "Recoverable from you"}: ${inr(Math.abs(payable))}`,
    );
    if (!revised && reference.trim())
      parts.push(
        `Payment reference: ${reference.trim()}${paidOn ? `\nPayment date: ${formatDate(paidOn)}` : ""}`,
      );
    return {
      kind,
      subject: `Full & Final Settlement ${form.no} - ${revised ? "revised" : "settled"}`,
      body: parts.join("\n\n"),
    };
  };

  // Back from the mail popup: a line that was being deleted comes back.
  const closeMail = () => {
    if (mail?.undo) setEarnings(mail.undo);
    setMail(null);
  };

  // The line the trash button was pressed on, waiting for "Delete" in the confirm popup.
  const [removing, setRemoving] = useState(null);

  // Delete confirmed. A line not saved yet only leaves the screen. A saved one is removed on the server: at once on a
  // draft; on a settled form through the mail draft, as the employee is told ("Send and save" calls the API).
  const removeLine = async () => {
    const row = removing;
    const left = earnings.filter((r) => r !== row);
    setRemoving(null);
    if (!row.saved) {
      setEarnings(left);
      return;
    }
    if (!open) {
      setEarnings(left);
      setMail({ ...draftMail("revise", left), undo: earnings });
      return;
    }
    await run(
      () =>
        fnfApi.saveLines(form.id, {
          earnings: toBody(left.filter((r) => r.label.trim())),
          deductions: toBody(deductions.filter((r) => r.label.trim())),
        }),
      "Line deleted",
    );
  };

  const sendMail = async () => {
    const note = { email_subject: mail.subject.trim(), email_message: mail.body.trim() };
    const saved =
      mail.kind === "settle"
        ? await run(
            () =>
              fnfApi.settle(form.id, {
                payment_reference: reference.trim(),
                payment_date: paidOn || null,
                remarks: remarks.trim() || null,
                ...note,
              }),
            `${form.no} settled and the employee mailed`,
          )
        : await run(
            () =>
              fnfApi.saveLines(form.id, {
                earnings: toBody(earnings.filter((r) => r.label.trim())),
                deductions: toBody(deductions.filter((r) => r.label.trim())),
                ...note,
              }),
            "Amounts saved and the employee mailed",
          );
    if (saved) {
      setMail(null);
      setEditing(false);
    }
  };

  const open = form?.status === "Draft";
  const canEdit = !!form?.actions.can_edit;
  const canAmounts = !!form?.actions.can_edit_amounts;
  const editSettled = !open && canAmounts && editing; // correcting the amounts of a settled form
  const changing = (open && canEdit) || editSettled; // the amounts can be changed now

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Full &amp; Final Settlement {form?.no}
            {form && (
              <Badge variant="outline" className={STATUS_TONE[form.status]}>
                {form.status}
              </Badge>
            )}
            {!open && canAmounts && !editing && (
              <Button
                size="icon"
                variant="outline"
                className="ml-auto mr-8 h-8 w-8"
                title="Edit amounts"
                aria-label="Edit amounts"
                onClick={() => setEditing(true)}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            )}
            {editSettled && (
              <Badge variant="outline" className="border-gold/30 bg-gold/10 text-gold ml-auto mr-8">
                Editing
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {form
              ? `Resignation ${form.request_no} · generated ${formatDate(form.generated_on)} after the final approval${form.generated_by.role ? ` by ${form.generated_by.role}` : ""}`
              : "Loading…"}
          </DialogDescription>
        </DialogHeader>

        {error && <p className="text-destructive text-sm">{error}</p>}
        {!form && !error && <Skeleton className="h-64 w-full" />}

        {form && (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
              {[
                ["Employee", `${form.employee.name} (${form.employee.code})`],
                ["Designation", form.employee.designation],
                ["Department", form.employee.department],
                ["Date of joining", form.employee.joined_on && formatDate(form.employee.joined_on)],
                ["Reason", form.resignation.reason],
                ["Requested last day", formatDate(form.resignation.requested_last_working_day)],
                ["Final last working day", formatDate(form.last_working_day)],
                [
                  "Notice period",
                  form.resignation.notice_period_days != null
                    ? `${form.resignation.notice_period_days} days`
                    : null,
                ],
              ].map(([key, value]) => (
                <div key={key}>
                  <dt className="text-muted-foreground text-xs tracking-wide uppercase">{key}</dt>
                  <dd className="break-words">{value || "—"}</dd>
                </div>
              ))}
            </dl>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-semibold">
                  <PackageCheck className="text-primary h-5 w-5" /> Asset return checklist
                </h3>
                <AssetProgress
                  assets={form.assets.reduce(
                    (n, a) => ({
                      ...n,
                      total: n.total + 1,
                      pending: n.pending + (a.status === "Pending" ? 1 : 0),
                    }),
                    { total: 0, pending: 0 },
                  )}
                />
              </div>
              {form.assets.length ? (
                <div className="divide-border divide-y rounded-lg border">
                  {form.assets.map((asset) => (
                    <AssetRow
                      key={`${asset.id}-${asset.status}-${asset.checked_at}`}
                      asset={asset}
                      editable={open && canEdit}
                      onSave={(itemId, body) =>
                        run(
                          () => fnfApi.markAsset(form.id, itemId, body),
                          "Asset checklist updated",
                        )
                      }
                    />
                  ))}
                </div>
              ) : (
                <div className="text-muted-foreground flex items-center gap-2 rounded-lg border p-3 text-sm">
                  <Check className="text-primary h-4 w-4" /> No company assets are assigned to this
                  employee, so there is nothing to return.
                </div>
              )}
            </section>

            <section className="space-y-4">
              {/* The "Leave encashment" line is hidden for now; it stays in the data and is saved as it is. */}
              <LinesTable
                title="Earnings"
                rows={earnings.filter((r) => r.key !== "leave")}
                onRemove={setRemoving}
                onChange={(next) => setEarnings([...next, ...earnings.filter((r) => r.key === "leave")])}
                editable={changing}
              />
              {/* The Deductions section is hidden for now (its lines stay in the data and are saved as they are).
              <LinesTable
                title="Deductions"
                rows={deductions}
                onChange={setDeductions}
                editable={open && canEdit}
                extra={
                  recovery > 0 && (
                    <div className="flex items-center justify-between gap-2 p-3 text-sm">
                      <span>
                        Asset recovery
                        <span className="text-muted-foreground ml-2 text-xs">
                          from the damaged or lost assets above
                        </span>
                      </span>
                      <span className="font-medium">{inr(recovery)}</span>
                    </div>
                  )
                }
              />
              */}
              {changing && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={!dirty || lineProblem || saving}
                    onClick={async () => {
                      if (editSettled) {
                        setMail(draftMail("revise")); // the employee is told: show the mail first
                        return;
                      }
                      const saved = await run(
                        () =>
                          fnfApi.saveLines(form.id, {
                            earnings: toBody(earnings),
                            deductions: toBody(deductions),
                          }),
                        "Settlement saved",
                      );
                      if (saved) setEditing(false);
                    }}
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}{" "}
                    Save amounts
                  </Button>
                  {open && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      title="Work the automatic lines out again and add assets issued since"
                      onClick={() => run(() => fnfApi.recalculate(form.id), "Recalculated")}
                    >
                      <RefreshCw className="h-4 w-4" /> Recalculate
                    </Button>
                  )}
                  {editSettled && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => {
                        take(form); // drop the unsaved changes
                        setEditing(false);
                      }}
                    >
                      Cancel
                    </Button>
                  )}
                  {lineProblem && (
                    <span className="text-destructive self-center text-xs">
                      Every line needs a name.
                    </span>
                  )}
                </div>
              )}
            </section>

            <section
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4",
                net >= 0
                  ? "border-primary/30 bg-primary/5"
                  : "border-destructive/30 bg-destructive/5",
              )}
            >
              <dl className="grid grid-cols-3 gap-6 text-sm">
                <div>
                  <dt className="text-muted-foreground text-xs">Earnings</dt>
                  <dd className="font-medium">{inr(sum(earnings))}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-xs">Deductions</dt>
                  <dd className="font-medium">{inr(sum(deductions))}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-xs">Asset recovery</dt>
                  <dd className="font-medium">{inr(recovery)}</dd>
                </div>
              </dl>
              <div className="text-right">
                <div className="text-muted-foreground text-xs">
                  {net >= 0 ? "Net payable to employee" : "Recoverable from employee"}
                </div>
                <div className="text-2xl font-bold">{inr(Math.abs(net))}</div>
                {dirty && <div className="text-muted-foreground text-[11px]">Not saved yet</div>}
              </div>
            </section>

            {open && form.actions.can_settle && (
              <section className="space-y-3 rounded-lg border p-4">
                <h3 className="font-semibold">Settle</h3>
                <p className="text-muted-foreground text-xs">
                  The employee&apos;s access (login and sessions) ends on the last working day,{" "}
                  {formatDate(form.last_working_day)}, once this is settled. If that day has already
                  come, it ends as soon as you settle.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-xs font-medium">
                      Payment reference <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={reference}
                      maxLength={100}
                      placeholder="UTR / cheque no."
                      onChange={(e) => setReference(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-xs font-medium">
                      Payment date
                    </Label>
                    <Input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 sm:col-span-3">
                    <Label className="text-muted-foreground text-xs font-medium">Remarks</Label>
                    <Textarea
                      rows={2}
                      value={remarks}
                      maxLength={500}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                </div>
                {(form.actions.settle_blocked || dirty || editing) && (
                  <p className="text-gold text-xs">
                    {form.actions.settle_blocked ? `${form.actions.settle_blocked}. ` : ""}
                    {dirty ? "Save the amounts first." : editing ? "Save or cancel your editing first." : ""}
                  </p>
                )}
                <Button
                  className="bg-gradient-emerald text-white"
                  disabled={saving || dirty || editing || !reference.trim() || !!form.actions.settle_blocked}
                  onClick={() => setMail(draftMail("settle"))}
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />} Settle Full &amp; Final
                </Button>
              </section>
            )}

            {form.settled && (
              <section className="border-primary/30 bg-primary/5 rounded-lg border p-4 text-sm">
                <div className="font-semibold">
                  Settled on {formatDate(form.settled.at)} by {form.settled.by}
                </div>
                <div className="text-muted-foreground mt-1">
                  Payment {form.settled.payment_reference}
                  {form.settled.payment_date
                    ? ` · paid ${formatDate(form.settled.payment_date)}`
                    : ""}
                  {form.settled.remarks ? ` · “${form.settled.remarks}”` : ""}
                </div>
              </section>
            )}

            <section>
              <h3 className="mb-2 text-sm font-semibold">History</h3>
              <ol className="text-muted-foreground space-y-1 text-xs">
                {[...form.history].reverse().map((h, i) => (
                  <li key={i}>
                    {formatDate(h.at)} ·{" "}
                    <span className="text-foreground capitalize">{h.action}</span> by {h.by_name}
                    {h.detail ? ` — ${h.detail}` : ""}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </DialogContent>

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this line?</DialogTitle>
            <DialogDescription>
              {removing?.label.trim() || "Unnamed line"}
              {Number(removing?.amount) > 0 ? ` — ${inr(Number(removing.amount))}` : ""} will be removed
              from the settlement.
              {removing?.saved && !open ? " You will see the mail to the employee before it is saved." : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={removeLine}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!mail} onOpenChange={(o) => !o && !saving && closeMail()}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {mail?.kind === "settle" ? "Mail the settlement" : "Mail the revised settlement"}
            </DialogTitle>
            <DialogDescription>
              This mail goes to {form?.employee.name}. You can edit it before it is sent.
            </DialogDescription>
          </DialogHeader>
          {mail && (
            <div className="space-y-3">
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
                  rows={12}
                  maxLength={5000}
                  value={mail.body}
                  onChange={(e) => setMail({ ...mail, body: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={closeMail}>
              Back
            </Button>
            <Button
              className="bg-gradient-emerald text-white"
              disabled={saving || !mail?.subject.trim() || !mail?.body.trim()}
              onClick={sendMail}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {mail?.kind === "settle" ? "Send and settle" : "Send and save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}

// ----------------------------------------------------------------------------- the list
/** The settlements the signed-in user may read; the eye opens the form. */
export function FnfSettlements({ onChanged = () => {}, version = 0 }) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const term = useDebounced(search.trim());
  const latest = useRef(0);

  const load = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const next = await fnfApi.list({
        status: filter === "All" ? undefined : filter,
        search: term || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      if (call !== latest.current) return;
      setData(next);
      setError("");
    } catch (e) {
      if (call !== latest.current) return;
      setData(null);
      setError(errorText(e, "Could not load the settlements."));
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [filter, term, page]);

  useEffect(() => {
    load();
  }, [load, version]);

  const rows = data?.items ?? [];
  const counts = data?.counts ?? {};
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-4 p-4 md:p-6">
        <p className="text-muted-foreground text-sm">
          Each resignation that gets its final approval comes here as a Full &amp; Final settlement,
          with the assets the employee still holds to be returned.
        </p>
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
                    {name === "All"
                      ? Object.values(counts).reduce((s, n) => s + n, 0)
                      : (counts[name] ?? 0)}
                  </span>
                )}
              </Button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-4 w-4" />
            <Input
              value={search}
              maxLength={100}
              placeholder="Search employee or request no."
              aria-label="Search settlements"
              className="pl-8"
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {["Settlement", "Employee", "Last working day", "Asset return", "Net amount"].map(
                  (h) => (
                    <th key={h} className="p-3 text-left">
                      {h}
                    </th>
                  ),
                )}
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {loading &&
                !data &&
                Array.from({ length: 3 }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="p-3">
                      <Skeleton className="h-8 w-full" />
                    </td>
                  </tr>
                ))}
              {!loading && data && !rows.length && (
                <tr>
                  <td colSpan={6} className="text-muted-foreground p-8 text-center">
                    {term || filter !== "All"
                      ? "No settlements match."
                      : "No Full & Final settlements yet."}
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-muted/30">
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-mono text-xs">{row.no}</div>
                    <div className="text-muted-foreground text-xs">{row.request_no}</div>
                    <Badge variant="outline" className={cn("mt-1", STATUS_TONE[row.status])}>
                      {row.status}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.employee.name}</div>
                    <div className="text-muted-foreground text-xs">
                      {[row.employee.code, row.employee.department].filter(Boolean).join(" · ")}
                    </div>
                  </td>
                  <td className="p-3 whitespace-nowrap">{formatDate(row.last_working_day)}</td>
                  <td className="p-3">
                    <AssetProgress assets={row.assets} />
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {inr(Math.abs(row.net_payable))}
                    <div className="text-muted-foreground text-xs">
                      {row.net_payable >= 0 ? "payable" : "recoverable"}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        title="Open the Full & Final settlement form"
                        aria-label={`Open the F&F form of ${row.no}`}
                        onClick={() => setOpenId(row.id)}
                      >
                        <FileText className="h-4 w-4" /> F&F Form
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

      {openId && (
        <FnfForm
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={() => {
            load();
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

// ----------------------------------------------------------------------------- the employee's own
/** The employee's own settlement: what to return, and the figures once it is settled. */
export function MyFnfCard() {
  const [item, setItem] = useState(undefined);
  useEffect(() => {
    fnfApi
      .mine()
      .then((res) => setItem(res.item))
      .catch(() => setItem(null));
  }, []);
  if (!item) return null;
  const settled = item.status === "Settled";
  return (
    <Card className="shadow-card">
      <CardContent className="space-y-4 p-4 text-sm md:p-6">
        <div className="flex flex-wrap items-center gap-2 font-semibold">
          <PackageCheck className="text-primary h-4 w-4" /> Full &amp; Final Settlement · {item.no}
          <Badge variant="outline" className={STATUS_TONE[item.status]}>
            {item.status}
          </Badge>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="font-medium">Assets to return</h4>
            <AssetProgress
              assets={{
                total: item.assets.length,
                pending: item.assets.filter((a) => a.status === "Pending").length,
              }}
            />
          </div>
          {item.assets.length ? (
            <div className="divide-border divide-y rounded-lg border">
              {item.assets.map((asset) => (
                <div
                  key={asset.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3"
                >
                  <div>
                    <div className="font-medium">
                      {asset.name || asset.asset_type}{" "}
                      <span className="text-muted-foreground font-mono text-xs">{asset.tag}</span>
                    </div>
                    <div className="text-muted-foreground text-xs">{asset.asset_type}</div>
                  </div>
                  <Badge variant="outline" className={ASSET_TONE[asset.status]}>
                    {asset.status === "Pending" ? "To be returned" : asset.status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">
              You hold no company assets, so there is nothing to return.
            </p>
          )}
        </div>
        {settled && item.totals ? (
          <div className="border-primary/30 bg-primary/5 rounded-lg border p-3">
            <div className="font-semibold">
              {item.totals.net_payable >= 0
                ? "Net amount paid to you"
                : "Amount recovered from you"}
              : {inr(Math.abs(item.totals.net_payable))}
            </div>
            <div className="text-muted-foreground mt-1 text-xs">
              Earnings {inr(item.totals.earnings)} · Deductions {inr(item.totals.total_deductions)}{" "}
              · Payment {item.settled?.payment_reference}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">
            Your settlement amount is shown here once the company has settled it.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
