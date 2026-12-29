// Resignation requests: follow the three approval steps and approve / reject / withdraw.
// What the signed-in user may do on each row comes from the server (`actions`).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  LogOut,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { StepTrack, StepTrail } from "@/components/common/ApprovalSteps";
import { careerExitFlowApi, openResignationLetter, resignationApprovalApi } from "@/api/careerExitApi";

const PAGE_SIZE = 20;
const FILTERS = ["All", "Pending", "Approved", "Rejected", "Withdrawn"];
const FINAL_STEP = "final-approval";

export const STATUS_TONE = {
  Pending: "border-gold/30 bg-gold/10 text-gold",
  Approved: "border-primary/30 bg-primary/10 text-primary",
  Rejected: "border-destructive/30 bg-destructive/10 text-destructive",
  Withdrawn: "border-border bg-muted text-muted-foreground",
};

/** The dialog opened by each row action. `run` returns the API call. */
const ACTIONS = {
  approve: {
    title: "Approve",
    button: "Approve",
    done: "approved",
    remarksRequired: true,
    placeholder: "Approval remarks",
    run: (row, remarks, lastDay, mail) =>
      resignationApprovalApi.approve(row.id, {
        step: row.current_step,
        remarks,
        last_working_day: row.current_step === FINAL_STEP ? lastDay || null : null,
        email_subject: mail?.subject,
        email_message: mail?.body,
      }),
  },
  reject: {
    title: "Reject",
    button: "Reject",
    done: "rejected",
    destructive: true,
    remarksRequired: true,
    placeholder: "Reason for rejecting",
    run: (row, remarks, _lastDay, mail) =>
      resignationApprovalApi.reject(row.id, {
        step: row.current_step,
        remarks,
        email_subject: mail?.subject,
        email_message: mail?.body,
      }),
  },
  withdraw: {
    title: "Withdraw",
    button: "Withdraw resignation",
    done: "withdrawn",
    destructive: true,
    run: (row, remarks) => resignationApprovalApi.withdraw(row.id, { remarks }),
  },
};

export const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.userMessage || fallback;
};

export const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

/** Today as yyyy-mm-dd in the viewer's own time zone. */
const today = () => new Date().toLocaleDateString("en-CA");

export function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function ActionDialog({ row, action, onClose, onDone }) {
  const config = ACTIONS[action];
  const isFinal = action === "approve" && row.current_step === FINAL_STEP;
  const requested = row.requested_last_working_day;
  const [remarks, setRemarks] = useState("");
  const [lastDay, setLastDay] = useState(requested < today() ? today() : requested);
  const [saving, setSaving] = useState(false);
  const badDate = isFinal && (!lastDay || lastDay < today());
  // Approve and reject mail the employee: after the remarks the approver sees that mail and may edit it.
  // {subject, body}; null on the remarks step. Withdraw sends no mail.
  const [mail, setMail] = useState(null);
  const sendsMail = action === "approve" || action === "reject";

  const writeMail = () => {
    const approved = action === "approve";
    const step = row.current_step_label.toLowerCase();
    const at = (row.steps ?? []).findIndex((s) => s.key === row.current_step);
    const next = at >= 0 ? row.steps[at + 1]?.label : null;
    const parts = !approved
      ? [
          `I regret to inform you that your resignation request ${row.request_no} has been rejected at the ${step}.`,
          "The request is now closed.",
        ]
      : [
          `I have approved your resignation request ${row.request_no} at the ${step}.`,
          next
            ? `It is now waiting for the ${next.toLowerCase()}.`
            : `This was the final approval. You are now on your notice period, and your last working day is ${formatDate(lastDay)}.`,
        ];
    if (remarks.trim()) parts.push(`Remarks: ${remarks.trim()}`);
    setMail({
      subject: `Resignation request ${row.request_no} ${approved ? "approved" : "rejected"} - ${row.current_step_label}`,
      body: parts.join("\n\n"),
    });
  };

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await config.run(row, remarks.trim() || null, lastDay, mail);
      toast.success(
        action === "approve" && saved.status === "Approved"
          ? `${saved.request_no}: ${saved.status_message}. ${saved.employee.name} is now on notice${
              saved.fnf ? `; Full & Final settlement ${saved.fnf.no} generated` : ""
            }`
          : `${saved.request_no}: ${saved.status_message}`,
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
              ? `This mail goes to ${row.employee.name}. You can edit it before it is sent.`
              : `Resignation of ${row.employee.name}${
                  action !== "withdraw" ? ` — ${row.current_step_label}` : ""
                }`}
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
                rows={9}
                maxLength={5000}
                value={mail.body}
                onChange={(e) => setMail({ ...mail, body: e.target.value })}
              />
            </div>
          </div>
        )}

        {!mail && isFinal && (
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-xs font-medium">
              Last working day <span className="text-destructive">*</span>
            </Label>
            <Input type="date" value={lastDay} min={today()} onChange={(e) => setLastDay(e.target.value)} />
            <p className="text-muted-foreground text-[11px]">
              Requested: {formatDate(requested)}. After this approval the employee goes on notice.
            </p>
          </div>
        )}

        {!mail && sendsMail && row.letter && (
          <p className="text-muted-foreground text-xs">
            Resignation letter:{" "}
            <button
              type="button"
              className="text-primary break-all underline"
              onClick={() =>
                openResignationLetter(row.id).catch(() => toast.error("Could not open the letter."))
              }
            >
              {row.letter.name || "View letter"}
            </button>
          </p>
        )}

        {!mail && (
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-xs font-medium">
              Remarks{config.remarksRequired && <span className="text-destructive">*</span>}
            </Label>
            <Textarea
              rows={3}
              value={remarks}
              maxLength={500}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={config.placeholder ?? "Optional"}
            />
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => (mail ? setMail(null) : onClose())}
            disabled={saving}
          >
            Back
          </Button>
          <Button
            variant={config.destructive ? "destructive" : "default"}
            className={config.destructive ? "" : "bg-gradient-emerald text-white"}
            disabled={
              saving ||
              badDate ||
              (config.remarksRequired && !remarks.trim()) ||
              (mail && (!mail.subject.trim() || !mail.body.trim()))
            }
            onClick={sendsMail && !mail ? writeMail : submit}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mail ? `Send and ${action}` : config.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "View" of one request: read by id when opened; the list's row is shown until the answer arrives. */
export function DetailDialog({ row: listed, load, rolesOf, onClose }) {
  const [fetched, setFetched] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    load(listed.id)
      .then((next) => alive && setFetched(next))
      .catch((e) => alive && setError(errorText(e, "Could not load the request.")));
    return () => {
      alive = false;
    };
  }, [load, listed.id]);
  const row = fetched ?? listed;

  const facts = [
    ["Employee", `${row.employee.name} (${row.employee.code})`],
    ["Designation", row.employee.designation],
    ["Department", row.employee.department],
    ["Reporting manager", row.reporting_manager],
    ["Reason", row.reason],
    ["Note", row.note],
    ["Applied on", formatDate(row.submitted_at)],
    ["Requested last day", formatDate(row.requested_last_working_day)],
    ...(row.final_last_working_day
      ? [["Final last day", formatDate(row.final_last_working_day)]]
      : []),
    [
      "Letter",
      row.letter ? (
        <button
          type="button"
          className="text-primary underline"
          onClick={() =>
            openResignationLetter(row.id).catch(() => toast.error("Could not open the letter."))
          }
        >
          {row.letter.name || "View letter"}
        </button>
      ) : (
        "Not attached"
      ),
    ],
  ];
  // Withdrawal is not an approval step: list it under the steps.
  const withdrawals = row.history.filter((h) => h.action === "withdrawn");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {row.request_no}
            <Badge variant="outline" className={STATUS_TONE[row.status]}>
              {row.status_label}
            </Badge>
          </DialogTitle>
          <DialogDescription>{row.status_message}</DialogDescription>
        </DialogHeader>

        {!fetched && !error && (
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading the latest details…
          </div>
        )}
        {error && <p className="text-destructive text-sm">{error}</p>}

        <dl className="divide-border divide-y text-sm">
          {facts.map(([key, value]) => (
            <div key={key} className="grid grid-cols-3 gap-3 py-2">
              <dt className="text-muted-foreground text-xs tracking-wide uppercase">{key}</dt>
              <dd className="col-span-2 break-words">{value || "—"}</dd>
            </div>
          ))}
        </dl>

        <StepTrail steps={row.steps} rolesOf={rolesOf}>
          {withdrawals.map((h) => (
            <li key={h.at} className="text-muted-foreground pl-9 text-xs">
              Withdrawn by {h.by_name} · {formatDate(h.at)}
              {h.remarks ? ` — “${h.remarks}”` : ""}
            </li>
          ))}
        </StepTrail>
      </DialogContent>
    </Dialog>
  );
}

export function ResignationApprovalRequests() {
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
      const next = await resignationApprovalApi.list({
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
      setError(errorText(e, "Could not load the resignation requests."));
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
    careerExitFlowApi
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
    setActing(null);
    load();
  };

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-10 w-10 place-items-center rounded-xl text-white">
              <LogOut className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">Resignation Requests</div>
              <div className="text-muted-foreground text-xs">
                Each resignation is approved in three steps before the employee goes on notice.
              </div>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
          </Button>
        </div>

        {flow && !flow.configured && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No approval flow is saved yet, so nobody can approve. Give the three steps to roles
            under Master Data › All Workflows › Career & Exit approval flow.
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
              placeholder="Search employee or reason"
              className="pl-8"
            />
          </div>
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {["Request", "Employee", "Resignation", "Approvals"].map((h) => (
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
                    {term || filter !== "All" ? "No requests match." : "No resignation requests yet."}
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-muted/30">
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-mono text-xs">{row.request_no}</div>
                    <div className="text-muted-foreground text-xs">
                      {formatDate(row.submitted_at)}
                    </div>
                    <Badge variant="outline" className={cn("mt-1", STATUS_TONE[row.status])}>
                      {row.status_label}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.employee.name}</div>
                    <div className="text-muted-foreground text-xs">
                      {[row.employee.code, row.employee.department].filter(Boolean).join(" · ")}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{row.reason}</div>
                    <div className="text-muted-foreground text-xs">
                      Last day{" "}
                      {formatDate(row.final_last_working_day || row.requested_last_working_day)}
                      {row.final_last_working_day ? "" : " (requested)"}
                    </div>
                  </td>
                  <td className="p-3">
                    <StepTrack steps={row.steps} />
                    <div className="text-muted-foreground mt-1 max-w-64 text-[11px]">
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
                      {row.actions.can_withdraw && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          title="Withdraw resignation"
                          aria-label={`Withdraw ${row.request_no}`}
                          onClick={() => setActing({ row, action: "withdraw" })}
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

      {acting && <ActionDialog {...acting} onClose={() => setActing(null)} onDone={refresh} />}
      {detail && (
        <DetailDialog
          row={detail}
          load={resignationApprovalApi.get}
          rolesOf={rolesOf}
          onClose={() => setDetail(null)}
        />
      )}
    </Card>
  );
}
