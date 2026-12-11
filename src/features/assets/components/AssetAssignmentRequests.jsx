// Asset assignment requests: raise one, follow its three approval steps, approve / reject / cancel it, and record
// the asset's return. What the signed-in user may do on each row comes from the server (`actions`, `can_request`).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Loader2,
  Minus,
  PackageCheck,
  Plus,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { assetAssignmentApi, assetFlowApi } from "@/api/assetAssignmentApi";

const PAGE_SIZE = 20;
const FILTERS = ["All", "Pending", "Approved", "Rejected", "Cancelled"];

const STATUS_TONE = {
  Pending: "border-gold/30 bg-gold/10 text-gold",
  Approved: "border-primary/30 bg-primary/10 text-primary",
  Rejected: "border-destructive/30 bg-destructive/10 text-destructive",
  Cancelled: "border-border bg-muted text-muted-foreground",
};

const STEP_STATE = {
  approved: { icon: Check, text: "Approved", tone: "border-primary bg-primary text-white" },
  rejected: { icon: X, text: "Rejected", tone: "border-destructive bg-destructive text-white" },
  current: { icon: Clock, text: "Waiting for approval", tone: "border-gold bg-gold/10 text-gold" },
  waiting: { icon: null, text: "Not reached yet", tone: "border-border text-muted-foreground" },
  skipped: { icon: Minus, text: "Not needed", tone: "border-border text-muted-foreground" },
};

/** The dialog opened by each row action. `run` returns the API call. */
const ACTIONS = {
  approve: {
    title: "Approve",
    button: "Approve",
    done: "approved",
    run: (row, remarks) => assetAssignmentApi.approve(row.id, { step: row.current_step, remarks }),
  },
  reject: {
    title: "Reject",
    button: "Reject",
    done: "rejected",
    destructive: true,
    remarksRequired: true,
    run: (row, remarks) => assetAssignmentApi.reject(row.id, { step: row.current_step, remarks }),
  },
  cancel: {
    title: "Cancel",
    button: "Cancel request",
    done: "cancelled",
    destructive: true,
    run: (row, remarks) => assetAssignmentApi.cancel(row.id, { remarks }),
  },
  return: {
    title: "Record return of",
    button: "Mark returned",
    done: "marked as returned",
    run: (row, remarks) => assetAssignmentApi.returnAsset(row.id, { remarks }),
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
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

/** yyyy-mm-dd in local time, `days` from today (for date inputs). */
const isoDay = (days = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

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

/** The three steps of a request in one line. */
function StepTrack({ steps }) {
  return (
    <div className="flex items-center">
      {steps.map((step, i) => (
        <div key={step.key} className="flex items-center">
          {i > 0 && <span className="bg-border h-px w-3" />}
          <span
            title={`${step.label}: ${(STEP_STATE[step.state] ?? STEP_STATE.waiting).text}${
              step.by ? ` by ${step.by}` : ""
            }`}
          >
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

const EMPTY_FORM = {
  asset_type_id: "",
  asset_name: "",
  asset_tag: "",
  serial_number: "",
  purpose: "",
  expected_return_date: "",
  notes: "",
};

function NewRequestDialog({ onClose, onCreated }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [employee, setEmployee] = useState(null);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const term = useDebounced(search.trim());

  useEffect(() => {
    let alive = true;
    assetAssignmentApi
      .options(term)
      .then((next) => {
        if (!alive) return;
        setOptions(next);
        setLoadError("");
      })
      .catch((e) => alive && setLoadError(errorText(e, "Could not load employees and assets.")));
    return () => {
      alive = false;
    };
  }, [term]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const input = (key) => (e) => set(key)(e.target.value);

  const found = options?.employees ?? [];
  // The chosen employee stays selectable while the search narrows the list to others.
  const employees =
    employee && !found.some((e) => e.id === employee.id) ? [employee, ...found] : found;
  const types = options?.asset_types ?? [];
  const type = types.find((t) => t.id === form.asset_type_id);

  const chooseType = (id) => {
    const days = types.find((t) => t.id === id)?.default_return_period_days;
    setForm((f) => ({ ...f, asset_type_id: id, expected_return_date: days ? isoDay(days) : "" }));
  };

  const valid =
    employee &&
    type &&
    form.asset_name.trim() &&
    form.asset_tag.trim() &&
    (!type.serial_number_required || form.serial_number.trim());

  const submit = async () => {
    setSaving(true);
    try {
      const created = await assetAssignmentApi.create({
        ...form,
        employee_id: employee.id,
        expected_return_date: form.expected_return_date || null,
      });
      toast.success(`${created.request_no} sent for first approval`);
      onCreated();
    } catch (e) {
      toast.error(errorText(e, "Could not send the request."));
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Assign asset</DialogTitle>
          <DialogDescription>
            The asset is assigned to the employee only after all three approvals.
          </DialogDescription>
        </DialogHeader>

        {loadError && <p className="text-destructive text-sm">{loadError}</p>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Find employee">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or employee code"
            />
          </Field>
          <Field label="Assign to" required>
            <Select
              value={employee?.id ?? ""}
              onValueChange={(id) => setEmployee(employees.find((e) => e.id === id) ?? null)}
            >
              <SelectTrigger>
                <SelectValue placeholder={options ? "Select employee" : "Loading..."} />
              </SelectTrigger>
              <SelectContent>
                {employees.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name} · {e.code}
                    {e.department ? ` · ${e.department}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field
            label="Asset type"
            required
            hint={options && !types.length ? "Add an asset type in Asset master first." : undefined}
          >
            <Select value={form.asset_type_id} onValueChange={chooseType}>
              <SelectTrigger>
                <SelectValue placeholder="Select asset type" />
              </SelectTrigger>
              <SelectContent>
                {types.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} · {t.category}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Asset name / model" required>
            <Input
              value={form.asset_name}
              onChange={input("asset_name")}
              maxLength={150}
              placeholder="e.g. Lenovo ThinkPad T14"
            />
          </Field>
          <Field label="Asset tag" required>
            <Input
              value={form.asset_tag}
              onChange={input("asset_tag")}
              maxLength={50}
              placeholder="e.g. LT-0042"
            />
          </Field>
          <Field label="Serial number" required={type?.serial_number_required}>
            <Input value={form.serial_number} onChange={input("serial_number")} maxLength={100} />
          </Field>
          <Field label="Purpose">
            <Input
              value={form.purpose}
              onChange={input("purpose")}
              maxLength={200}
              placeholder="e.g. New joiner kit"
            />
          </Field>
          <Field label="Expected return date" hint="Leave blank to keep until separation.">
            <Input
              type="date"
              min={isoDay()}
              value={form.expected_return_date}
              onChange={input("expected_return_date")}
            />
          </Field>
          <Field label="Remarks" className="sm:col-span-2">
            <Textarea rows={2} value={form.notes} onChange={input("notes")} maxLength={1000} />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            disabled={!valid || saving}
            onClick={submit}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Send for approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ActionDialog({ row, action, onClose, onDone }) {
  const config = ACTIONS[action];
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const deciding = action === "approve" || action === "reject";

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await config.run(row, remarks.trim() || null);
      toast.success(
        action === "approve" && saved.status === "Pending"
          ? `${saved.request_no} approved and sent for ${saved.current_step_label.toLowerCase()}`
          : action === "approve"
            ? `${saved.request_no} approved — asset assigned to ${saved.employee.name}`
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
            {row.asset_tag} · {row.asset_name} for {row.employee.name}
            {deciding ? ` — ${row.current_step_label}` : ""}
          </DialogDescription>
        </DialogHeader>

        <Field label="Remarks" required={config.remarksRequired}>
          <Textarea
            rows={3}
            value={remarks}
            maxLength={500}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={config.remarksRequired ? "Reason for rejecting" : "Optional"}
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

function DetailDialog({ row, rolesOf, onClose }) {
  const facts = [
    ["Employee", `${row.employee.name} (${row.employee.code})`],
    ["Asset", `${row.asset_tag} · ${row.asset_name}`],
    ["Type", row.asset_type],
    ["Serial number", row.serial_number],
    ["Purpose", row.purpose],
    [
      "Return by",
      row.expected_return_date ? formatDate(row.expected_return_date) : "Until separation",
    ],
    ["Remarks", row.notes],
    ["Requested", `${row.requested_by_name} · ${formatDate(row.created_at)}`],
    ...(row.returned_on ? [["Returned", formatDate(row.returned_on)]] : []),
  ];
  // Cancellation and return are not approval steps: list them under the steps.
  const others = row.history.filter((h) => h.action === "cancelled" || h.action === "returned");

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
                  {step.by
                    ? `${STEP_STATE[step.state].text} by ${step.by} · ${formatDate(step.at)}`
                    : step.state === "current"
                      ? `Waiting for ${rolesOf(step.key) || "a role to be given this step"}`
                      : STEP_STATE[step.state].text}
                </div>
                {step.remarks && <div className="mt-0.5 text-xs break-words">“{step.remarks}”</div>}
              </div>
            </li>
          ))}
          {others.map((h) => (
            <li key={h.at} className="text-muted-foreground pl-9 text-xs">
              {h.action === "cancelled" ? "Cancelled" : "Return recorded"} by {h.by_name} ·{" "}
              {formatDate(h.at)}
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
  const [creating, setCreating] = useState(false);
  const [acting, setActing] = useState(null); // { row, action }
  const [detail, setDetail] = useState(null);
  const term = useDebounced(search.trim());
  const latest = useRef(0); // only the newest list request may update the table

  const load = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const next = await assetAssignmentApi.list({
        status: filter === "All" ? undefined : filter,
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

  // Who each step is waiting for. The list works without it.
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

  const rolesOf = (key) =>
    (flow?.steps.find((s) => s.key === key)?.roles ?? []).map((r) => r.name).join(", ");

  const rows = data?.items ?? [];
  const counts = data?.counts ?? {};
  const allCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  const refresh = () => {
    setCreating(false);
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
            {data?.can_request && (
              <Button
                size="sm"
                className="bg-gradient-emerald text-white"
                onClick={() => setCreating(true)}
              >
                <Plus className="h-4 w-4" /> Assign asset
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
                      {row.returned_on ? "Returned" : row.status}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.employee.name}</div>
                    <div className="text-muted-foreground text-xs">{row.employee.code}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.asset_name}</div>
                    <div className="text-muted-foreground text-xs">
                      {row.asset_tag} · {row.asset_type}
                    </div>
                  </td>
                  <td className="p-3">
                    <StepTrack steps={row.steps} />
                    {row.current_step && (
                      <div className="text-muted-foreground mt-1 text-[11px]">
                        {row.current_step_label}: {rolesOf(row.current_step) || "no role"}
                      </div>
                    )}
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
                      {row.actions.can_return && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActing({ row, action: "return" })}
                        >
                          <Undo2 className="h-4 w-4" /> Return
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

      {creating && <NewRequestDialog onClose={() => setCreating(false)} onCreated={refresh} />}
      {acting && <ActionDialog {...acting} onClose={() => setActing(null)} onDone={refresh} />}
      {detail && <DetailDialog row={detail} rolesOf={rolesOf} onClose={() => setDetail(null)} />}
    </Card>
  );
}
