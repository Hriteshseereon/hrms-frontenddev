// Employee self-service: My Leave (/emp/leave). Server data only.
//   GET /leave/balances/me, GET /leave-requests (all pages), GET /leave-requests/leave-types,
//   GET /leave-requests/clubbing, GET /attendance/holiday-calendars, GET /leave/flow,
//   and for approvers GET /leave-approvals + /hr-leave-approvals (the Team approvals tab).
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plane,
  Plus,
  RefreshCw,
  Search,
  ArrowRight,
  Inbox,
  CalendarCheck2,
  Hourglass,
  CheckCircle2,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  listMyLeaveRequests,
  loadEmployeeLeaveTypes,
  loadMyClubbing,
} from "@/features/leave/data/leaveRequestAdapter";
import { listLeaveApprovals } from "@/features/leave/data/leaveApprovalAdapter";
import {
  FRESH_HOLIDAYS,
  loadEmployeeHolidays,
} from "@/features/organization/data/employeeHolidayAdapter";
import { balanceLines, buildBalances, useLeaveFlow } from "@/features/leave/data/my-leave-data";
import { leaveApi } from "@/api/leaveApi";
import { ApplyLeaveForm } from "@/features/leave/components/ApplyLeaveForm";
import {
  RequestRow,
  RequestDetail,
  WithdrawDialog,
  ApprovalRoute,
  ComingUp,
} from "@/features/leave/components/MyLeaveParts";
import { TeamApprovals } from "@/features/leave/components/TeamApprovals";
import {
  Panel,
  Ring,
  StatTile,
  FilterChips,
  EmptyNote,
  LEAVE_STATUS,
  StatusPill,
  daysText,
  errorText,
  fmtRange,
} from "@/features/leave/components/emp-kit";

const round = (n) => (Number.isInteger(n) ? n : Number(n).toFixed(1));

function BalanceCard({ b }) {
  if (b.unpaid) {
    return (
      <div className="border-border bg-background flex items-center gap-4 rounded-2xl border p-4">
        <div className="bg-muted text-muted-foreground grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full text-xs font-bold">
          {b.code}
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{b.name}</div>
          <div className="text-muted-foreground text-xs">Unpaid · no balance needed</div>
        </div>
      </div>
    );
  }
  const empty = b.available <= 0;
  return (
    <div className="border-border bg-background flex items-center gap-4 rounded-2xl border p-4">
      <Ring ratio={b.entitled ? b.available / b.entitled : 0} size={72}>
        <div
          className={`text-xl leading-none font-extrabold tabular-nums ${empty ? "text-destructive" : ""}`}
        >
          {round(b.available)}
        </div>
        <div className="text-muted-foreground mt-0.5 text-[10px] font-semibold">
          {b.entitled ? `of ${round(b.entitled)}` : "left"}
        </div>
      </Ring>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-start justify-between gap-2">
          <span className="truncate text-sm font-semibold">{b.name}</span>
          {b.code && (
            <span className="text-muted-foreground text-[10.5px] font-bold">{b.code}</span>
          )}
        </div>
        <div className="text-[13px]">
          <span className="font-bold tabular-nums">{round(b.available)}</span>
          <span className="text-muted-foreground"> days left</span>
        </div>
        <div className="text-muted-foreground text-xs">
          {round(b.used)} used · {round(b.pending)} on hold
        </div>
      </div>
    </div>
  );
}

function ClubbingStrip({ clubbing, requests = [], onOpen }) {
  // the clubbed leave already taken or waiting for approval, newest first
  const clubbed = requests
    .filter((r) => r.clubParts && (r.status === "Pending" || r.status === "Approved"))
    .sort((a, b) => String(b.from).localeCompare(String(a.from)));
  const lopName = clubbing.lopLeaveType || "Loss of Pay";
  return (
    <Panel
      title="CL / EL clubbing"
      subtitle={clubbing.note || "Applied automatically when Casual Leave runs out"}
      action={
        clubbing.rule ? (
          <span className="bg-muted rounded-full px-2.5 py-1 text-[11.5px] font-bold">
            {clubbing.rule}
          </span>
        ) : null
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {clubbing.order.map((b, i) => (
          <div key={b.code + b.leaveType} className="flex items-center gap-2">
            {i > 0 && <ArrowRight className="text-muted-foreground h-4 w-4" />}
            <div className="border-border rounded-xl border px-3 py-2">
              <div className="text-muted-foreground text-[11px] font-semibold">
                {i + 1}. {b.leaveType}
              </div>
              <div className="text-sm font-bold">
                {b.remaining}{" "}
                <span className="text-muted-foreground text-[11px] font-medium">
                  of {b.total} left
                </span>
              </div>
              <div className="text-muted-foreground text-[11px]">
                {b.used} used · {b.pending} on hold
              </div>
            </div>
          </div>
        ))}
        {clubbing.lopAvailable && (
          <div className="flex items-center gap-2">
            {clubbing.order.length > 0 && <ArrowRight className="text-muted-foreground h-4 w-4" />}
            <div className="border-destructive/30 bg-destructive/5 rounded-xl border px-3 py-2">
              <div className="text-muted-foreground text-[11px] font-semibold">
                {clubbing.order.length + 1}. {lopName}
              </div>
              <div className="text-sm font-bold">
                {clubbing.lopUsed}{" "}
                <span className="text-muted-foreground text-[11px] font-medium">
                  taken · unpaid
                </span>
              </div>
              <div className="text-muted-foreground text-[11px]">{clubbing.lopPending} on hold</div>
            </div>
          </div>
        )}
      </div>

      {clubbed.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
            Your clubbed leave
          </div>
          {clubbed.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onOpen?.(r)}
              className="border-border hover:bg-muted/60 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 text-left text-[12.5px]"
            >
              <span className="font-semibold">{r.clubbing?.summary}</span>
              <span className="text-muted-foreground">
                {fmtRange(r.from, r.to)} · {daysText(r.days)} · {r.id}
              </span>
              <span className="ml-auto">
                <StatusPill status={r.status} />
              </span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}

function EmpLeave() {
  const qc = useQueryClient();
  const { steps, mySteps, configured } = useLeaveFlow();

  const requestsQ = useQuery({ queryKey: ["my-leave", "requests"], queryFn: listMyLeaveRequests });
  const typesQ = useQuery({ queryKey: ["my-leave", "types"], queryFn: loadEmployeeLeaveTypes });
  const balancesQ = useQuery({
    queryKey: ["my-leave", "balances"],
    queryFn: () => leaveApi.getMyBalances(),
    retry: false,
  });
  const clubbingQ = useQuery({
    queryKey: ["my-leave", "clubbing"],
    queryFn: loadMyClubbing,
    retry: false,
  });
  const holidaysQ = useQuery({
    queryKey: ["my-leave", "holidays"],
    queryFn: () => loadEmployeeHolidays(),
    retry: false,
    ...FRESH_HOLIDAYS,
  });
  const approvalsQ = useQuery({
    queryKey: ["my-leave", "approvals"],
    queryFn: () => listLeaveApprovals(),
    retry: false,
  });

  const requests = useMemo(() => requestsQ.data ?? [], [requestsQ.data]);
  const types = typesQ.data ?? [];
  const holidays = holidaysQ.data ?? [];
  const balances = useMemo(
    () => buildBalances(typesQ.data ?? [], balanceLines(balancesQ.data), requests),
    [typesQ.data, balancesQ.data, requests],
  );
  const approvals = approvalsQ.data?.items ?? [];
  const waiting = approvals.filter((r) => r.status === "Pending").length;
  // Approvers: anyone with requests in their queue, or a step of the saved flow.
  const isApprover = approvals.length > 0 || (Array.isArray(mySteps) && mySteps.length > 0);

  const [tab, setTab] = useState("mine");
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [applyOpen, setApplyOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [withdrawing, setWithdrawing] = useState(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["my-leave"] });
    qc.invalidateQueries({ queryKey: ["emp-dashboard", "leave-balances"] });
  };

  const count = (st) => requests.filter((r) => r.status === st).length;
  const q = search.trim().toLowerCase();
  const shown = requests.filter(
    (r) =>
      (filter === "All" || r.status === filter) &&
      (!q ||
        [r.leaveType, r.id, r.description, r.reasonCategory].some((v) =>
          String(v ?? "")
            .toLowerCase()
            .includes(q),
        )),
  );

  const paid = balances.filter((b) => !b.unpaid);
  const left = paid.reduce((s, b) => s + (b.available || 0), 0);
  const total = paid.reduce((s, b) => s + (b.entitled || 0), 0);
  const usedDays = paid.reduce((s, b) => s + (b.used || 0), 0);
  const pendingDays = requests
    .filter((r) => r.status === "Pending")
    .reduce((s, r) => s + (Number(r.days) || 0), 0);
  const loading = requestsQ.isLoading || typesQ.isLoading;
  const fetching = requestsQ.isFetching || approvalsQ.isFetching;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Plane className="text-primary h-6 w-6" /> My Leave
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Apply for leave, follow each approval step and keep an eye on your balance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh} disabled={fetching} title="Refresh">
            <RefreshCw className={`h-4 w-4 ${fetching ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button size="sm" onClick={() => setApplyOpen(true)}>
            <Plus className="h-4 w-4" /> Apply for leave
          </Button>
        </div>
      </div>

      {isApprover && (
        <div className="bg-muted inline-flex rounded-xl p-1">
          {[
            { key: "mine", label: "My leave" },
            { key: "team", label: "Team approvals", badge: waiting },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[13px] font-semibold transition ${
                tab === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              {t.label}
              {t.badge ? (
                <span className="bg-destructive rounded-full px-1.5 text-[11px] font-bold text-white tabular-nums">
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {tab === "team" && isApprover ? (
        <TeamApprovals
          items={approvals}
          loading={approvalsQ.isLoading}
          error={approvalsQ.isError ? errorText(approvalsQ.error, "Please try again.") : ""}
          onChanged={() => qc.invalidateQueries({ queryKey: ["my-leave", "approvals"] })}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile
              icon={CalendarCheck2}
              tone="green"
              label="Available"
              value={loading ? null : round(left)}
              unit="days"
              ratio={total ? left / total : null}
              note="Paid leave left"
            />
            <StatTile
              icon={CheckCircle2}
              tone="orange"
              label="Used"
              value={loading ? null : round(usedDays)}
              unit="days"
              note="Taken this year"
            />
            <StatTile
              icon={Hourglass}
              tone="gold"
              label="Awaiting approval"
              value={loading ? null : count("Pending")}
              unit={count("Pending") === 1 ? "request" : "requests"}
              note={`${round(pendingDays)} days on hold`}
              onClick={() => setFilter("Pending")}
            />
            <StatTile
              icon={Wallet}
              tone="slate"
              label="Entitlement"
              value={loading ? null : round(total)}
              unit="days"
              note="This year"
            />
          </div>

          <Panel title="Leave balance" subtitle="Days left by leave type">
            {loading ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Skeleton className="h-[104px] rounded-2xl" />
                <Skeleton className="h-[104px] rounded-2xl" />
              </div>
            ) : balances.length === 0 ? (
              <EmptyNote icon={Wallet} title="No leave types yet">
                Your company has not set up leave types for you.
              </EmptyNote>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {balances.map((b) => (
                  <BalanceCard key={b.key} b={b} />
                ))}
              </div>
            )}
          </Panel>

          <div className="grid gap-6 lg:grid-cols-3">
            <Panel
              className="lg:col-span-2"
              title="My requests"
              subtitle={`${requests.length} request${requests.length === 1 ? "" : "s"} · newest first`}
            >
              <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
                <FilterChips
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { key: "All", label: "All", count: requests.length },
                    ...Object.entries(LEAVE_STATUS).map(([key, v]) => ({
                      key,
                      label: v.label,
                      count: count(key),
                    })),
                  ]}
                />
                <div className="relative ml-auto w-full sm:w-56">
                  <Search className="text-muted-foreground absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search type, ID, reason"
                    className="h-9 pl-8"
                  />
                </div>
              </div>

              {requestsQ.isError ? (
                <EmptyNote icon={Inbox} title="Could not load your requests">
                  {errorText(requestsQ.error, "Please refresh to try again.")}
                </EmptyNote>
              ) : loading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-[86px] rounded-2xl" />
                  <Skeleton className="h-[86px] rounded-2xl" />
                </div>
              ) : shown.length === 0 ? (
                <EmptyNote
                  icon={Inbox}
                  title={requests.length ? "No matching requests" : "No leave requests yet"}
                >
                  {requests.length
                    ? "Try another status or search."
                    : "Use Apply for leave to send your first request."}
                </EmptyNote>
              ) : (
                <div className="space-y-2.5">
                  {shown.map((r) => (
                    <RequestRow
                      key={r._apiId ?? r.id}
                      r={r}
                      onOpen={setDetail}
                      onWithdraw={setWithdrawing}
                    />
                  ))}
                </div>
              )}
            </Panel>

            <div className="flex flex-col gap-6">
              <ApprovalRoute steps={steps} configured={configured} />
              <ComingUp requests={requests} holidays={holidays} />
            </div>
          </div>

          {clubbingQ.data?.enabled && (
            <ClubbingStrip clubbing={clubbingQ.data} requests={requests} onOpen={setDetail} />
          )}
        </>
      )}

      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plane className="text-primary h-5 w-5" /> Apply for leave
            </DialogTitle>
            <DialogDescription>
              Working days are counted for you — weekly offs and holidays are left out.
            </DialogDescription>
          </DialogHeader>
          {applyOpen && (
            <ApplyLeaveForm
              types={types}
              balances={balances}
              requests={requests}
              holidays={holidays}
              steps={steps}
              onCancel={() => setApplyOpen(false)}
              onDone={() => {
                setApplyOpen(false);
                refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <RequestDetail
        r={detail}
        steps={steps}
        onClose={() => setDetail(null)}
        onWithdraw={(r) => {
          setDetail(null);
          setWithdrawing(r);
        }}
      />

      <WithdrawDialog
        r={withdrawing}
        onClose={() => setWithdrawing(null)}
        onDone={() => {
          setWithdrawing(null);
          refresh();
        }}
      />
    </div>
  );
}

export default EmpLeave;
