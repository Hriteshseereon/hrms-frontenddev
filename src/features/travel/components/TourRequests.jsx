// Tour requests: follow the two approval steps of each tour, approve / reject / cancel it, and ask for a new one.
// Before a request, decision or withdrawal is sent, the person sees the mail that goes with it and may edit it.
// What the signed-in user may do on each row comes from the server (`actions`, `can_request`, `can_apply`).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Plane,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { tourApi, tourFlowApi } from "@/api/tourApi";
import { TourMoneyDialog } from "@/features/travel/components/TourPayments";
import {
  Field,
  MailFields,
  errorText,
  formatAmount,
  formatDate,
  mailIncomplete,
} from "@/features/travel/components/tour-ui";

const PAGE_SIZE = 20;
const FILTERS = ["All", "Pending", "Approved", "Bills submitted", "Paid", "Rejected", "Cancelled"];

const STATUS_TONE = {
  Pending: "border-gold/30 bg-gold/10 text-gold",
  Approved: "border-primary/30 bg-primary/10 text-primary",
  "Bills submitted": "border-gold/30 bg-gold/10 text-gold",
  Paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600",
  Rejected: "border-destructive/30 bg-destructive/10 text-destructive",
  Cancelled: "border-border bg-muted text-muted-foreground",
};

const STEP_STATE = {
  approved: { text: "Approved", tone: STATUS_TONE.Approved, icon: Check },
  rejected: { text: "Rejected", tone: STATUS_TONE.Rejected, icon: X },
  current: { text: "Awaiting", tone: STATUS_TONE.Pending },
  waiting: { text: "Waiting", tone: STATUS_TONE.Cancelled },
  skipped: { text: "Skipped", tone: STATUS_TONE.Cancelled },
};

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
      className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold", state.tone)}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" /> : step.order}
    </span>
  );
}

/** The money buttons of a row, shown when the server says the caller may. */
const MONEY_ACTIONS = [
  ["can_pay_advance", "advance", "Pay advance"],
  ["can_submit_bills", "bills", "Add bills"],
  ["can_settle", "settle", "Settle"],
  ["can_send_back", "sendBack", "Send back"],
];

const openFile = (id, kind, index) =>
  tourApi.openFile(id, kind, index).catch(() => toast.error("Could not open the file."));

function FileLinks({ row, kind, files }) {
  if (!files?.length) return null;
  return (
    <div className="flex flex-col items-start gap-0.5">
      {files.map((f) => (
        <button
          key={f.index}
          type="button"
          className="text-primary text-left break-all underline"
          onClick={() => openFile(row.id, kind, f.index)}
        >
          {f.name}
          {f.amount != null && ` · ${formatAmount(f.amount)}`}
        </button>
      ))}
    </div>
  );
}

const paymentText = (p) => p && [formatDate(p.on), p.method, p.reference, p.by].filter(Boolean).join(" · ");

/** One step in words, naming the flow's role: "Approved by Manager (Asha)", "Awaiting Finance". */
function stepMessage(step) {
  const text = (STEP_STATE[step.state] ?? STEP_STATE.waiting).text;
  if (step.by) return `${text} by ${step.role ? `${step.role} (${step.by})` : step.by}`;
  if (step.state === "current") return `Awaiting ${step.role || "a role to be given this step"}`;
  return step.role ? `${text} · ${step.role}` : text;
}

const ACTIONS = {
  approve: { title: "Approve", button: "Approve", remarksRequired: true, placeholder: "Remarks for approving" },
  reject: {
    title: "Reject",
    button: "Reject",
    destructive: true,
    remarksRequired: true,
    placeholder: "Reason for rejecting",
  },
  cancel: { title: "Cancel", button: "Cancel tour", destructive: true },
};

function decisionMail(row, action, remarks) {
  const no = row.request_no;
  let subject;
  let parts;
  if (action === "cancel") {
    subject = `Tour request ${no} withdrawn - ${row.employee.name}`;
    parts = [`I am writing to withdraw my tour request ${no}.`];
  } else {
    const approved = action === "approve";
    const step = row.current_step_label.toLowerCase();
    const next = row.steps[row.steps.findIndex((s) => s.key === row.current_step) + 1]?.label;
    subject = approved
      ? `Tour request ${no} approved${next ? ` - ${row.current_step_label}` : ""}`
      : `Tour request ${no} rejected - ${row.current_step_label}`;
    parts = approved
      ? [
          `I have approved your tour request ${no} at the ${step}.`,
          next ? `It is now waiting for the ${next.toLowerCase()}.` : "This was the final approval. Your tour is approved.",
        ]
      : [`I regret to inform you that your tour request ${no} has been rejected at the ${step}.`, "The request is now closed."];
  }
  if (remarks.trim()) parts.push(`Remarks: ${remarks.trim()}`);
  if (action === "cancel") parts.push("Kindly treat the request as cancelled.");
  return { subject, body: parts.join("\n\n") };
}

function ActionDialog({ row, action, mine, onClose, onDone }) {
  const config = ACTIONS[action];
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [mail, setMail] = useState(null); // null on the remarks step
  const deciding = action !== "cancel";
  const sendsMail = deciding || mine;

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await tourApi[action](row.id, {
        ...(deciding && { step: row.current_step }),
        remarks: remarks.trim() || null,
        email_subject: mail?.subject,
        email_message: mail?.body,
      });
      toast.success(`${saved.request_no}: ${saved.status_message}`);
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
              ? `This mail goes to ${deciding ? row.employee.name : "the first approvers"}. You can edit it before it is sent.`
              : `${row.destination} · ${formatAmount(row.estimated_cost)} for ${row.employee.name}`}
          </DialogDescription>
        </DialogHeader>
        {mail ? (
          <MailFields mail={mail} onChange={setMail} />
        ) : (
          <Field label="Remarks" required={config.remarksRequired}>
            <Textarea
              rows={3}
              maxLength={500}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={config.placeholder ?? "Optional"}
            />
          </Field>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => (mail ? setMail(null) : onClose())}>
            Back
          </Button>
          <Button
            variant={config.destructive ? "destructive" : "default"}
            className={config.destructive ? "" : "bg-gradient-emerald text-white"}
            disabled={saving || (config.remarksRequired && !remarks.trim()) || mailIncomplete(mail)}
            onClick={sendsMail && !mail ? () => setMail(decisionMail(row, action, remarks)) : submit}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mail ? `Send and ${action === "cancel" ? "withdraw" : action}` : config.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const EMPTY_FORM = {
  employee_id: "",
  purpose: "",
  destination: "",
  start_date: "",
  end_date: "",
  mode: "Road",
  estimated_cost: "",
  advance_requested: "",
  client: "",
  project: "",
  itinerary: "",
};

/** Ask for a tour: HR for an employee, or an employee for themself (then the mail to the approvers is shown). */
function NewTourDialog({ forOthers, onClose, onDone }) {
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [mail, setMail] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

  useEffect(() => {
    let alive = true;
    tourApi
      .options()
      .then((next) => alive && setOptions(next))
      .catch((e) => alive && toast.error(errorText(e, "Could not load the tour form.")));
    return () => {
      alive = false;
    };
  }, []);

  const cost = Number(form.estimated_cost) || 0;
  const advance = Number(form.advance_requested) || 0;
  const datesBad = !!form.start_date && !!form.end_date && form.end_date < form.start_date;
  const advanceBad = advance < 0 || (cost > 0 && advance > cost);
  const valid =
    form.purpose.trim() &&
    form.destination.trim() &&
    form.start_date &&
    form.end_date &&
    !datesBad &&
    cost > 0 &&
    !advanceBad &&
    (!forOthers || form.employee_id);

  const writeMail = () => {
    const trip = [
      `Destination: ${form.destination.trim()}`,
      `Dates: ${formatDate(form.start_date)} to ${formatDate(form.end_date)}`,
      `Purpose: ${form.purpose.trim()}`,
      `Estimated cost: ${formatAmount(cost)}`,
      ...(advance ? [`Advance requested: ${formatAmount(advance)}`] : []),
    ].join("\n");
    setMail({
      subject: `Tour request - ${form.destination.trim()}`,
      body: ["I am writing to request approval for a business tour.", trip, "Kindly review my request."].join("\n\n"),
    });
  };

  const submit = async () => {
    setSaving(true);
    try {
      const body = {
        purpose: form.purpose.trim(),
        destination: form.destination.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
        mode: form.mode,
        estimated_cost: cost,
        advance_requested: advance,
        client: form.client.trim() || null,
        project: form.project.trim() || null,
        itinerary: form.itinerary.trim() || null,
      };
      const saved = forOthers
        ? await tourApi.create({ ...body, employee_id: form.employee_id })
        : await tourApi.apply({ ...body, email_subject: mail?.subject, email_message: mail?.body });
      toast.success(`${saved.request_no} raised — ${saved.status_message}`);
      onDone();
    } catch (e) {
      toast.error(errorText(e, "Could not raise the tour."));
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
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{mail ? "Send your request" : "New tour request"}</DialogTitle>
          <DialogDescription>
            {mail
              ? "This mail goes to your first approvers. You can edit it before it is sent."
              : "It goes through the two approval steps."}
          </DialogDescription>
        </DialogHeader>
        {mail ? (
          <MailFields mail={mail} onChange={setMail} />
        ) : !options ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {forOthers && (
              <Field label="Employee" required className="sm:col-span-2">
                {pick(
                  "employee_id",
                  options.employees.map((e) => ({ value: e.id, label: `${e.name} (${e.code})` })),
                )}
              </Field>
            )}
            <Field label="Purpose" required className="sm:col-span-2">
              <Textarea rows={2} maxLength={500} value={form.purpose} onChange={set("purpose")} />
            </Field>
            <Field label="Destination" required>
              <Input maxLength={200} value={form.destination} onChange={set("destination")} />
            </Field>
            <Field label="Mode of travel" required>
              {pick("mode", options.modes.map((m) => ({ value: m, label: m })))}
            </Field>
            <Field label="Start date" required>
              <Input type="date" value={form.start_date} onChange={set("start_date")} />
            </Field>
            <Field label="End date" required hint={datesBad ? "Cannot be before the start date" : undefined}>
              <Input type="date" min={form.start_date} value={form.end_date} onChange={set("end_date")} />
            </Field>
            <Field label="Estimated cost (₹)" required>
              <Input type="number" min="0" step="0.01" value={form.estimated_cost} onChange={set("estimated_cost")} />
            </Field>
            <Field label="Advance needed (₹)" hint={advanceBad ? "Cannot be more than the estimated cost" : "Optional"}>
              <Input type="number" min="0" step="0.01" value={form.advance_requested} onChange={set("advance_requested")} />
            </Field>
            <Field label="Client">
              <Input maxLength={150} value={form.client} onChange={set("client")} />
            </Field>
            <Field label="Project">
              <Input maxLength={150} value={form.project} onChange={set("project")} />
            </Field>
            <Field label="Itinerary" className="sm:col-span-2">
              <Textarea rows={2} maxLength={2000} value={form.itinerary} onChange={set("itinerary")} />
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
            onClick={!forOthers && !mail ? writeMail : submit}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mail ? "Send and submit" : "Submit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailDialog({ row, onClose }) {
  const facts = [
    ["Status", row.status_message],
    ["Employee", `${row.employee.name} (${row.employee.code})`],
    ["Purpose", row.purpose],
    ["Destination", row.destination],
    ["Dates", `${formatDate(row.start_date)} to ${formatDate(row.end_date)}`],
    ["Mode", row.mode],
    ["Estimated cost", formatAmount(row.estimated_cost)],
    ["Advance asked", row.advance_requested ? formatAmount(row.advance_requested) : null],
    ["Client", row.client],
    ["Project", row.project],
    ["Itinerary", row.itinerary],
    ["Actual cost", row.actual_cost != null ? formatAmount(row.actual_cost) : null],
    ["Bills", row.bills?.length ? <FileLinks row={row} kind="bills" files={row.bills} /> : null],
    ["Bill note", row.bill_note],
    ["Advance paid", row.advance ? `${formatAmount(row.advance.amount)} · ${paymentText(row.advance)}` : null],
    ["Advance proof", row.advance ? <FileLinks row={row} kind="advance" files={row.advance.proofs} /> : null],
    [
      "Settlement",
      row.settlement
        ? `${formatAmount(Math.abs(row.settlement.amount))} ${row.settlement.amount < 0 ? "returned by employee" : "paid"} · ${paymentText(row.settlement)}`
        : null,
    ],
    [
      "Settlement proof",
      row.settlement?.proofs?.length ? (
        <FileLinks row={row} kind="settlement" files={row.settlement.proofs} />
      ) : null,
    ],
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
              {row.status}
            </Badge>
          </DialogTitle>
          <DialogDescription>Tour request</DialogDescription>
        </DialogHeader>
        <dl className="divide-border divide-y text-sm">
          {facts.map(([key, value]) => (
            <div key={key} className="grid grid-cols-3 gap-3 py-2">
              <dt className="text-muted-foreground text-xs tracking-wide uppercase">{key}</dt>
              <dd className="col-span-2 break-words whitespace-pre-wrap">{value || "—"}</dd>
            </div>
          ))}
        </dl>
        {row.actions.can_download_slip && (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => tourApi.openSlip(row.id).catch(() => toast.error("Could not open the slip."))}
          >
            <Download className="h-4 w-4" /> Download settlement slip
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
                {step.remarks && <div className="whitespace-pre-wrap">{step.remarks}</div>}
              </div>
            </li>
          ))}
          {cancelled && (
            <li className="text-muted-foreground pl-9 text-xs">
              Cancelled by {cancelled.by_name} · {formatDate(cancelled.at)}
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
 * @param {boolean} [props.mine] only the signed-in employee's own tours (the employee portal); otherwise every tour
 *   the caller may see, with approve / reject on the steps the caller's roles do
 * @param {boolean} [props.hideNew] no "New tour" button (the employee's approvals list)
 */
export function TourRequests({ mine = false, hideNew = false }) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [flow, setFlow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState(null); // { row, action }
  const [detail, setDetail] = useState(null);
  const [money, setMoney] = useState(null); // { row, action }
  const [creating, setCreating] = useState(false);
  const term = useDebounced(search.trim());
  const latest = useRef(0); // only the newest list request may update the table

  const load = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const next = await tourApi.list({
        status: filter === "All" ? undefined : filter,
        mine: mine || undefined,
        search: term || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      if (call !== latest.current) return;
      setData(next);
      setError("");
      if (!next.items.length && page > 1) setPage(page - 1);
    } catch (e) {
      if (call !== latest.current) return;
      setData(null);
      setError(errorText(e, "Could not load the tour requests."));
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [filter, term, page, mine]);

  useEffect(() => {
    load();
  }, [load]);

  // Warns when no flow is saved. The list works without it.
  useEffect(() => {
    if (mine) return undefined;
    let alive = true;
    tourFlowApi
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
  const canNew = !hideNew && Boolean(mine ? data?.can_apply : data?.can_request || data?.can_apply);

  const refresh = () => {
    setActing(null);
    setMoney(null);
    setCreating(false);
    load();
  };

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-10 w-10 place-items-center rounded-xl text-white">
              <Plane className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">{mine ? "My Tour Requests" : "Tour Requests"}</div>
              <div className="text-muted-foreground text-xs">Each tour is approved in two steps.</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
            {canNew && (
              <Button size="sm" className="bg-gradient-emerald text-white" onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" /> New tour
              </Button>
            )}
          </div>
        </div>

        {flow && !flow.configured && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No approval flow is saved yet, so nobody can approve. Give the two steps to roles under Master Data › All
            Workflows › Tour approval flow.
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
                {data && <span className="text-xs opacity-70">{name === "All" ? allCount : (counts[name] ?? 0)}</span>}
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
              placeholder="Search employee or destination"
              className="pl-8"
            />
          </div>
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {["Request", "Employee", "Tour", "Approvals"].map((h) => (
                  <th key={h} className="p-3 text-left">
                    {h}
                  </th>
                ))}
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {loading && !data && (
                <tr>
                  <td colSpan={5} className="p-3">
                    <Skeleton className="h-8 w-full" />
                  </td>
                </tr>
              )}
              {!loading && data && !rows.length && (
                <tr>
                  <td colSpan={5} className="text-muted-foreground p-8 text-center">
                    {term || filter !== "All" ? "No requests match." : "No tour requests yet."}
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-muted/30">
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-mono text-xs">{row.request_no}</div>
                    <div className="text-muted-foreground text-xs">{formatDate(row.created_at)}</div>
                    <Badge variant="outline" className={cn("mt-1", STATUS_TONE[row.status])}>
                      {row.status}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.employee.name}</div>
                    <div className="text-muted-foreground text-xs">{row.employee.code}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.destination}</div>
                    <div className="text-muted-foreground text-xs">
                      {formatDate(row.start_date)} → {formatDate(row.end_date)} · {formatAmount(row.estimated_cost)}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      {row.steps.map((step) => (
                        <span key={step.key} title={`${step.label}: ${stepMessage(step)}`}>
                          <StepDot step={step} />
                        </span>
                      ))}
                    </div>
                    <div className="text-muted-foreground mt-1 text-[11px]">{row.status_message}</div>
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
                      {MONEY_ACTIONS.filter(([flag]) => row.actions[flag]).map(([, action, label]) => (
                        <Button
                          key={action}
                          size="sm"
                          variant="outline"
                          className="whitespace-nowrap"
                          onClick={() => setMoney({ row, action })}
                        >
                          {label}
                        </Button>
                      ))}
                      {row.actions.can_cancel && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          title="Cancel tour"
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
      {money && <TourMoneyDialog {...money} onClose={() => setMoney(null)} onDone={refresh} />}
      {detail && <DetailDialog row={detail} onClose={() => setDetail(null)} />}
      {creating && (
        <NewTourDialog
          forOthers={!mine && Boolean(data?.can_request)}
          onClose={() => setCreating(false)}
          onDone={refresh}
        />
      )}
    </Card>
  );
}
