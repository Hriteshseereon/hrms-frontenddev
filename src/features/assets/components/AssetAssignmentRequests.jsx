// Asset assignment requests: follow its three approval steps, approve / reject / cancel it, and check
// or record the asset's return. What the signed-in user may do on each row comes from the server (`actions`, `can_request`).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  Undo2,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { assetAssignmentApi, assetFlowApi } from "@/api/assetAssignmentApi";
import { HandoverButton } from "@/features/assets/components/AssignAssetFields";

const PAGE_SIZE = 20;
const RETURNS = "Return requests";
const FILTERS = ["All", "Pending", "Approved", "Rejected", "Cancelled", RETURNS];

const STATUS_TONE = {
  Pending: "border-gold/30 bg-gold/10 text-gold",
  Approved: "border-primary/30 bg-primary/10 text-primary",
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
  cancelled: { text: "Cancelled", tone: "border-border bg-muted text-muted-foreground", icon: Ban },
  current: { text: "Awaiting", tone: "border-gold/30 bg-gold/10 text-gold", icon: null },
  waiting: { text: "Waiting", tone: "border-border bg-muted text-muted-foreground", icon: null },
};

/** The dialog opened by each row action. `run` returns the API call. */
const ACTIONS = {
  approve: {
    title: "Approve",
    button: "Approve",
    done: "approved",
    remarksRequired: true,
    placeholder: "Remarks for approving",
    run: (row, remarks) => assetAssignmentApi.approve(row.id, { step: row.current_step, remarks }),
  },
  reject: {
    title: "Reject",
    button: "Reject",
    done: "rejected",
    destructive: true,
    remarksRequired: true,
    placeholder: "Reason for rejecting",
    run: (row, remarks) => assetAssignmentApi.reject(row.id, { step: row.current_step, remarks }),
  },
  cancel: {
    title: "Cancel",
    button: "Cancel request",
    done: "cancelled",
    destructive: true,
    run: (row, remarks) => assetAssignmentApi.cancel(row.id, { remarks }),
  },
  askReturn: {
    title: "Ask the employee to return",
    button: "Ask to return",
    done: "return asked for",
    remarksRequired: true,
    placeholder: "e.g. project over, replacement issued",
    run: (row, remarks) => assetAssignmentApi.askReturn(row.id, { remarks }),
  },
  return: {
    title: "Verify the return of",
    button: "Accept return",
    done: "returned",
    checksCondition: true,
    run: (row, remarks, condition) =>
      assetAssignmentApi.returnAsset(row.id, { remarks, condition }),
  },
  rejectReturn: {
    title: "Reject return of",
    button: "Reject return",
    done: "return rejected",
    destructive: true,
    remarksRequired: true,
    placeholder: "e.g. asset not received, charger missing",
    run: (row, remarks) => assetAssignmentApi.rejectReturn(row.id, { remarks }),
  },
};

const RETURN_EVENTS = {
  return_requested: "Returned by the employee",
  return_asked: "Asked to return",
  return_rejected: "Return rejected",
  returned: "Return recorded",
};

const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.userMessage || fallback;
};

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function StepDot({ step, className }) {
  const state = STEP_STATE[step.state] ?? STEP_STATE.waiting;
  const Icon = state.icon;
  return (
    <span
      className={cn(
        "grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold",
        state.tone,
        className,
      )}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" /> : step.order}
    </span>
  );
}

/** One step in words, naming the flow's role: "Approved by HOD (Asha)", "Awaiting IT Manager". */
function stepMessage(step) {
  const role = step.role || "a role to be given this step";
  if (step.by)
    return `${(STEP_STATE[step.state] ?? STEP_STATE.waiting).text} by ${step.role ? `${step.role} (${step.by})` : step.by}`;
  if (step.state === "current") return `Awaiting ${role}`;
  const text = (STEP_STATE[step.state] ?? STEP_STATE.waiting).text;
  return step.role ? `${text} · ${step.role}` : text;
}

/** The three steps of a request in one line. */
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

function ActionDialog({ row, action, onClose, onDone }) {
  const config = ACTIONS[action];
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [condition, setCondition] = useState("Good");
  const deciding = action === "approve" || action === "reject";

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await config.run(row, remarks.trim() || null, condition);
      toast.success(
        action === "approve" && saved.status === "Pending"
          ? `${saved.request_no}: ${saved.status_message}`
          : action === "approve"
            ? `${saved.request_no}: ${saved.status_message} — asset assigned to ${saved.employee.name}`
            : action === "reject"
              ? `${saved.request_no}: ${saved.status_message}`
              : `${saved.request_no} ${config.done}`,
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {config.title} {row.request_no}
          </DialogTitle>
          <DialogDescription>
            {assetLabel(row)} for {row.employee.name}
            {deciding ? ` — ${row.current_step_label}` : ""}
          </DialogDescription>
        </DialogHeader>

        {row.return_status === "requested" && row.return_note && (
          <p className="bg-muted/40 rounded-md border p-2 text-sm">
            <span className="text-muted-foreground">Employee's reason: </span>
            {row.return_note}
          </p>
        )}

        {config.checksCondition && (
          <Field
            label="Condition of the asset"
            required
            hint={
              condition === "Damaged"
                ? "It cannot be assigned again until it is marked repaired."
                : "It goes back to stock."
            }
          >
            <div className="flex gap-2">
              {["Good", "Damaged"].map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={condition === value ? "default" : "outline"}
                  aria-pressed={condition === value}
                  onClick={() => setCondition(value)}
                >
                  {value}
                </Button>
              ))}
            </div>
          </Field>
        )}

        <Field label="Remarks" required={config.remarksRequired}>
          <Textarea
            rows={3}
            value={remarks}
            maxLength={500}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={config.placeholder ?? "Optional"}
          />
        </Field>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Back
          </Button>
          <Button
            variant={config.destructive ? "destructive" : "default"}
            className={config.destructive ? "" : "bg-gradient-emerald text-white"}
            disabled={saving || (config.remarksRequired && !remarks.trim())}
            onClick={submit}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {config.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// An employee's own request for an asset of a type has no tag or name yet.
const isAsk = (row) => row.kind === "request";
const assetLabel = (row) =>
  isAsk(row) ? `${row.asset_type} requested` : `${row.asset_tag} · ${row.asset_name}`;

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
    ["Asset", assetLabel(row)],
    ["Type", row.asset_type],
    ...(isAsk(row)
      ? [
          ["Urgency", row.urgency],
          ["Needed by", row.needed_by ? formatDate(row.needed_by) : null],
          ["Duration", row.duration],
          ...(row.project ? [["Project", row.project]] : []),
          ["Preferred specifications", row.specifications],
          ["Purpose", row.purpose],
          ["Reason", row.notes],
        ]
      : [
          ["Serial number", row.serial_number],
          ["Purpose", row.purpose],
          [
            "Return by",
            row.expected_return_date ? formatDate(row.expected_return_date) : "Until separation",
          ],
          ...(row.notes ? [["Notes", row.notes]] : []),
        ]),
    ["Remarks", remarks],
    ["Requested", `${row.requested_by_name} · ${formatDate(row.created_at)}`],
    ...(row.returned_on ? [["Returned", formatDate(row.returned_on)]] : []),
  ];
  // Cancellation and return are not approval steps: list them under the steps.
  const others = row.history.filter((h) => h.action === "cancelled" || h.action in RETURN_EVENTS);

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
          <DialogDescription>Asset assignment request</DialogDescription>
        </DialogHeader>

        <dl className="divide-border divide-y text-sm">
          {facts.map(([key, value]) => (
            <div key={key} className="grid grid-cols-3 gap-3 py-2">
              <dt className="text-muted-foreground text-xs tracking-wide uppercase">{key}</dt>
              <dd className="col-span-2 break-words">{value || "—"}</dd>
            </div>
          ))}
        </dl>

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
          {others.map((h) => (
            <li key={h.at} className="text-muted-foreground pl-9 text-xs">
              {RETURN_EVENTS[h.action] ?? (row.withdrawn ? "Withdrawn" : "Cancelled")}{" "}
              by {h.by_name} · {formatDate(h.at)}
              {h.remarks ? ` — “${h.remarks}”` : ""}
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

export function AssetAssignmentRequests() {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [flow, setFlow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState(null); // { row, action }
  const [detail, setDetail] = useState(null);
  const term = useDebounced(search.trim());
  const latest = useRef(0); // only the newest list request may update the table

  const load = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const next = await assetAssignmentApi.list({
        status: filter === "All" || filter === RETURNS ? undefined : filter,
        returns: filter === RETURNS || undefined,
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
      setError(errorText(e, "Could not load the assignment requests."));
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [filter, term, page]);

  useEffect(() => {
    load();
  }, [load]);

  // Warns when no flow is saved. The list works without it.
  useEffect(() => {
    let alive = true;
    assetFlowApi
      .get()
      .then((next) => alive && setFlow(next))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const rows = data?.items ?? [];
  const counts = data?.counts ?? {};
  const allCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  const refresh = () => {
    setActing(null);
    load();
  };

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-10 w-10 place-items-center rounded-xl text-white">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">Asset Assignment Requests</div>
              <div className="text-muted-foreground text-xs">
                Each assignment is approved in three steps before the asset is handed over.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
          </div>
        </div>

        {flow && !flow.configured && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No approval flow is saved yet, so nobody can approve. Give the three steps to roles
            under Master Data › All Workflows › Asset assign approval flow.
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
                    {name === "All"
                      ? allCount
                      : name === RETURNS
                        ? (data.return_requests ?? 0)
                        : (counts[name] ?? 0)}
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
              placeholder="Search employee or asset"
              className="pl-8"
            />
          </div>
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {["Request", "Employee", "Asset", "Approvals"].map((h) => (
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
                      : "No asset assignment requests yet."}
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
                      {row.returned_on ? "Returned" : row.withdrawn ? "Withdrawn" : row.status}
                    </Badge>
                    {row.return_status === "requested" && (
                      <div className="text-gold mt-1 text-xs font-medium">Returned — to verify</div>
                    )}
                    {row.return_status === "asked" && (
                      <div className="text-gold mt-1 text-xs font-medium">
                        Waiting for the employee to return
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.employee.name}</div>
                    <div className="text-muted-foreground text-xs">{row.employee.code}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">
                      {isAsk(row) ? `${row.asset_type} requested` : row.asset_name}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      {isAsk(row)
                        ? `${row.urgency ?? "Normal"} urgency · raised by the employee`
                        : `${row.asset_tag} · ${row.asset_type}`}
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
                      {row.actions.can_return && row.return_status === "requested" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActing({ row, action: "return" })}
                        >
                          <Undo2 className="h-4 w-4" /> Verify return
                        </Button>
                      )}
                      {row.actions.can_return && !row.return_status?.match(/^(requested|asked)$/) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActing({ row, action: "askReturn" })}
                        >
                          <Undo2 className="h-4 w-4" /> Ask to return
                        </Button>
                      )}
                      {row.actions.can_return && row.return_status === "requested" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setActing({ row, action: "rejectReturn" })}
                        >
                          <X className="h-4 w-4" /> Reject return
                        </Button>
                      )}
                      {row.actions.can_cancel && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          title="Cancel request"
                          aria-label={`Cancel ${row.request_no}`}
                          onClick={() => setActing({ row, action: "cancel" })}
                        >
                          <Ban className="h-4 w-4" />
                        </Button>
                      )}
                      {row.status === "Approved" && !isAsk(row) && (
                        <HandoverButton requestId={row.id} tag={row.asset_tag} />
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

      {acting && <ActionDialog {...acting} onClose={() => setActing(null)} onDone={refresh} />}
      {detail && <DetailDialog row={detail} onClose={() => setDetail(null)} />}
    </Card>
  );
}