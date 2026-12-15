// Employee portal → Career & Exit → Resignation Approvals. One tab per screen of the role permission page
// (Pending Approvals, Approval History, All Requests); the server says which of them the signed-in user holds.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Eye,
  Hourglass,
  ListChecks,
  PackageCheck,
  Loader2,
  RefreshCw,
  Search,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { StepTrack } from "@/components/common/ApprovalSteps";
import { resignationDeskApi } from "@/api/careerExitApi";
import {
  ActionDialog,
  DetailDialog,
  STATUS_TONE,
  errorText,
  formatDate,
  useDebounced,
} from "@/features/exit/components/ResignationApprovalRequests";
import { FnfSettlements } from "@/features/exit/components/FnfSettlements";

const PAGE_SIZE = 20;
const STATUSES = ["Pending", "Approved", "Rejected", "Withdrawn"];

const TABS = [
  { value: "pending", label: "Pending Approvals", count: "pending", empty: "Nothing is waiting for your approval." },
  { value: "history", label: "Approval History", empty: "You have not approved or rejected a resignation yet." },
  { value: "all", label: "All Requests", count: "all", empty: "No resignation requests yet." },
  { value: "fnf", label: "Full & Final", count: "fnf" },
];

const STATS = [
  { tab: "pending", count: "pending", label: "Waiting for you", icon: Hourglass, tone: "bg-gold/10 text-gold" },
  { tab: "history", count: "approved_by_me", label: "Approved by you", icon: ThumbsUp, tone: "bg-primary/10 text-primary" },
  { tab: "history", count: "rejected_by_me", label: "Rejected by you", icon: ThumbsDown, tone: "bg-destructive/10 text-destructive" },
  { tab: "all", count: "all", label: "All requests", icon: ListChecks, tone: "bg-muted text-foreground" },
  { tab: "fnf", count: "fnf", label: "Full & Final to settle", icon: PackageCheck, tone: "bg-primary/10 text-primary" },
];

const selectClass = "border-input bg-background h-9 rounded-md border px-2 text-sm";

async function download(params) {
  const blob = await resignationDeskApi.export(params);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `resignation-requests-${new Date().toLocaleDateString("en-CA")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** The three steps of the company's flow with who does each; the caller's own steps are highlighted. */
function FlowStrip({ summary }) {
  return (
    <Card className="shadow-card">
      <CardContent className="grid gap-3 p-4 md:grid-cols-3">
        {summary.steps.map((step) => {
          const mine = summary.my_steps.includes(step.key);
          return (
            <div key={step.key} className={cn("rounded-lg border p-3", mine && "border-primary bg-primary/5")}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium">
                  {step.order}. {step.label}
                </div>
                {mine && <Badge>Your step</Badge>}
              </div>
              <div className="text-muted-foreground mt-1 text-xs">{step.roles.join(", ") || "No role assigned"}</div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Filters, table and paging of one tab. `version` changes whenever the data has to be read again. */
function RequestsTab({ tab, summary, version, onChanged }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [step, setStep] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [acting, setActing] = useState(null); // { row, action }
  const [detail, setDetail] = useState(null);
  const term = useDebounced(search.trim());
  const latest = useRef(0); // only the newest list request may update the table

  const load = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const next = await resignationDeskApi.list({
        tab: tab.value,
        status: status || undefined,
        step: step || undefined,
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
  }, [tab.value, status, step, term, page]);

  useEffect(() => {
    load();
  }, [load, version]);

  const rows = data?.items ?? [];
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const isHistory = tab.value === "history";
  const columns = ["Request", "Employee", "Resignation", "Approvals", ...(isHistory ? ["Your decision"] : [])];
  const rolesOf = (key) => summary.steps.find((s) => s.key === key)?.roles.join(", ") ?? "";

  const filterBy = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      await download({ status: status || undefined, search: term || undefined });
    } catch (e) {
      toast.error(errorText(e, "Could not export."));
    } finally {
      setExporting(false);
    }
  };

  const done = () => {
    setActing(null);
    onChanged();
  };

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-4 w-4" />
            <Input
              value={search}
              onChange={filterBy(setSearch)}
              maxLength={100}
              placeholder="Search employee, reason or request no."
              aria-label="Search resignation requests"
              className="pl-8"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tab.value === "pending" && summary.my_steps.length > 1 && (
              <select aria-label="Step" className={selectClass} value={step} onChange={filterBy(setStep)}>
                <option value="">All my steps</option>
                {summary.steps
                  .filter((s) => summary.my_steps.includes(s.key))
                  .map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
              </select>
            )}
            {tab.value !== "pending" && (
              <select aria-label="Status" className={selectClass} value={status} onChange={filterBy(setStatus)}>
                <option value="">All statuses</option>
                {STATUSES.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
            {tab.value === "all" && summary.tabs.all.export && (
              <Button size="sm" variant="outline" onClick={exportCsv} disabled={exporting || !data?.total}>
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                Export
              </Button>
            )}
          </div>
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {columns.map((name) => (
                  <th key={name} className="p-3 text-left">
                    {name}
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
                    <td colSpan={columns.length + 1} className="p-3">
                      <Skeleton className="h-8 w-full" />
                    </td>
                  </tr>
                ))}
              {!loading && data && !rows.length && (
                <tr>
                  <td colSpan={columns.length + 1} className="text-muted-foreground p-8 text-center">
                    {term || status || step ? "No requests match." : tab.empty}
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-muted/30">
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-mono text-xs">{row.request_no}</div>
                    <div className="text-muted-foreground text-xs">{formatDate(row.submitted_at)}</div>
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
                      Last day {formatDate(row.final_last_working_day || row.requested_last_working_day)}
                      {row.final_last_working_day ? "" : " (requested)"}
                    </div>
                  </td>
                  <td className="p-3">
                    <StepTrack steps={row.steps} />
                    <div className="text-muted-foreground mt-1 max-w-64 text-[11px]">
                      {row.status_message}
                    </div>
                  </td>
                  {isHistory && (
                    <td className="p-3">
                      {row.my_decision && (
                        <>
                          <div
                            className={cn(
                              "font-medium capitalize",
                              row.my_decision.action === "rejected" ? "text-destructive" : "text-primary",
                            )}
                          >
                            {row.my_decision.action}
                          </div>
                          <div className="text-muted-foreground text-xs">
                            {row.steps.find((s) => s.key === row.my_decision.step)?.label} ·{" "}
                            {formatDate(row.my_decision.at)}
                          </div>
                          {row.my_decision.remarks && (
                            <div className="max-w-56 truncate text-xs" title={row.my_decision.remarks}>
                              “{row.my_decision.remarks}”
                            </div>
                          )}
                        </>
                      )}
                    </td>
                  )}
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

      {acting && <ActionDialog {...acting} onClose={() => setActing(null)} onDone={done} />}
      {detail && (
        <DetailDialog
          row={detail}
          load={resignationDeskApi.get}
          rolesOf={rolesOf}
          onClose={() => setDetail(null)}
        />
      )}
    </Card>
  );
}

function ResignationApprovalsView() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("pending");
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    resignationDeskApi
      .summary()
      .then((next) => {
        if (!alive) return;
        setSummary(next);
        setError("");
      })
      .catch((e) => {
        if (!alive) return;
        setSummary(null);
        setError(errorText(e, "Could not load the resignation approvals."));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [version]);

  const reload = () => setVersion((v) => v + 1);
  const visible = summary ? TABS.filter((t) => summary.tabs[t.value].view) : [];
  const active = visible.some((t) => t.value === tab) ? tab : visible[0]?.value;
  const stats = summary ? STATS.filter((s) => summary.tabs[s.tab].view) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <ClipboardCheck className="text-primary h-6 w-6" /> Resignation Approvals
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Review resignations at your approval step. The employee goes on notice after the final approval.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={reload} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      {error && (
        <Card>
          <CardContent className="text-destructive p-5 text-sm">{error}</CardContent>
        </Card>
      )}
      {!summary && !error && <Skeleton className="h-40 w-full" />}

      {summary && (
        <>
          {!summary.configured && (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              No approval flow is saved yet, so nobody can approve. Ask your administrator to set it in Master Data →
              Career &amp; Exit Approval Flow.
            </div>
          )}

          <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-3">
            {stats.map(({ tab: target, count, label, icon: Icon, tone }) => (
              <button key={count} type="button" className="text-left" onClick={() => setTab(target)}>
                <Card className="shadow-card hover:border-primary/40 transition">
                  <CardContent className="flex items-center gap-3 p-4">
                    <span className={cn("grid h-10 w-10 place-items-center rounded-xl", tone)}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span>
                      <span className="block text-2xl font-bold">{summary.counts[count] ?? 0}</span>
                      <span className="text-muted-foreground text-xs">{label}</span>
                    </span>
                  </CardContent>
                </Card>
              </button>
            ))}
          </div>

          <FlowStrip summary={summary} />

          <Tabs value={active} onValueChange={setTab} className="space-y-4">
            <TabsList>
              {visible.map((t) => (
                <TabsTrigger key={t.value} value={t.value} className="gap-2">
                  {t.label}
                  {t.count && <span className="text-xs opacity-70">{summary.counts[t.count] ?? 0}</span>}
                </TabsTrigger>
              ))}
            </TabsList>
            {visible.map((t) => (
              <TabsContent key={t.value} value={t.value}>
                {t.value === "fnf" ? (
                  <FnfSettlements version={version} onChanged={reload} />
                ) : (
                  <RequestsTab tab={t} summary={summary} version={version} onChanged={reload} />
                )}
              </TabsContent>
            ))}
          </Tabs>
        </>
      )}
    </div>
  );
}

export default ResignationApprovalsView;
