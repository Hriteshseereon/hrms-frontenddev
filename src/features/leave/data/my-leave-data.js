// Data helpers of the employee's My Leave page: balances per leave type, the approval flow and the checks the
// server makes on apply that its preview does not (overlapping dates, back-dated leave).
import { useQuery } from "@tanstack/react-query";
import { leaveFlowApi } from "@/api/leaveFlowApi";
import { getMyRecord } from "@/api/meApi";

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const key = (v) =>
  String(v ?? "")
    .trim()
    .toLowerCase();

/** Back-dated leave may start at most this many days ago (BACKDATED_LIMIT_DAYS on the server). */
export const BACKDATED_LIMIT_DAYS = 7;

/** Loss of Pay (or Leave Without Pay, the same thing under another name): unpaid, no balance. */
export const isLop = (t) =>
  ["lop", "lwp"].includes(key(t?.code)) ||
  /loss of pay|without pay|\blop\b|\blwp\b|unpaid/.test(key(t?.name ?? t?.leaveType));

/** GET /leave/balances/me → { name, code, entitled, used, pending, available } (unlimited lines dropped). */
export function balanceLines(response) {
  const d = response?.data ?? response;
  const rows = Array.isArray(d) ? d : (d?.items ?? d?.balances ?? []);
  return rows
    .map((b) => {
      const entitled = num(b.entitled ?? b.total ?? b.allocated) ?? 0;
      const used = num(b.used) ?? 0;
      const pending = num(b.pending) ?? 0;
      const raw = num(b.available ?? b.balance);
      return {
        name: String(b.leave_type_name ?? b.type ?? b.leave_type ?? b.code ?? "Leave"),
        code: String(b.code ?? b.leave_type_code ?? ""),
        entitled,
        used,
        pending,
        available: raw == null ? Math.max(0, entitled - used - pending) : raw,
      };
    })
    .filter((l) => l.available < 999);
}

/**
 * One balance per active leave type (Loss of Pay last, marked unpaid). The server's balance line wins; without one,
 * the entitlement the admin set and the employee's own requests this year (approved = used, pending = on hold).
 */
export function buildBalances(types, lines, requests) {
  const year = String(new Date().getFullYear());
  const same = (a, b) => key(a) !== "" && key(a) === key(b);
  // a clubbed leave shown as one row counts each part against its own leave type
  const rows = requests.flatMap((r) =>
    r.clubParts
      ? r.clubParts.map((p) => ({
          ...r,
          leaveType: p.leaveType || p.code,
          days: p.days,
          from: p.from,
        }))
      : [r],
  );
  return types
    .map((t) => {
      if (isLop(t)) {
        return { key: t.id, name: t.name, code: t.code || "LOP", unpaid: true };
      }
      const line = lines.find(
        (l) => same(l.name, t.name) || same(l.code, t.code) || same(l.name, t.code),
      );
      if (line) return { key: t.id, ...line, name: t.name, code: t.code || line.code };
      const mine = rows.filter(
        (r) =>
          (same(r.leaveType, t.name) || same(r.leaveType, t.code)) &&
          String(r.from).startsWith(year),
      );
      const sum = (status) =>
        mine.filter((r) => r.status === status).reduce((s, r) => s + (Number(r.days) || 0), 0);
      const entitled = num(t.leaveBalance) ?? num(t.annual) ?? 0;
      const used = sum("Approved");
      const pending = sum("Pending");
      return {
        key: t.id,
        name: t.name,
        code: t.code,
        entitled,
        used,
        pending,
        available: Math.max(0, entitled - used - pending),
      };
    })
    .sort((a, b) => Number(Boolean(a.unpaid)) - Number(Boolean(b.unpaid)));
}

const COMPANY_ADMIN = "Company admin";

/**
 * The approval steps a request goes through and who decides each, as the server applies them — the same for every
 * employee, whether or not they hold a role themselves (nobody decides their own request):
 * - Master Data > Leave approval flow saved (`configured`): each step belongs to the roles the admin gave it; a step
 *   with no role is done by a company admin.
 * - not saved: the standard rules — the reporting manager, then the HR Manager.
 * `manager` is the reporting manager's name: undefined while unknown, null when the employee has none (then the
 * first step falls to managers with leave approval rights or a company admin).
 */
export function flowSteps(flow, { manager } = {}) {
  const step = (k) => (flow?.steps ?? []).find((s) => s.key === k);
  const roles = (k) =>
    (step(k)?.roles ?? [])
      .map((r) => r.name)
      .filter(Boolean)
      .join(" / ");
  const who = (k, standard) => (flow?.configured ? roles(k) || COMPANY_ADMIN : standard);
  const firstStandard =
    manager === undefined
      ? "Reporting manager"
      : manager
        ? `${manager}, reporting manager`
        : "A manager or company admin";
  return [
    {
      key: "first-approval",
      label: step("first-approval")?.label || "First approval",
      who: who("first-approval", firstStandard),
    },
    {
      key: "final-approval",
      label: step("final-approval")?.label || "Final approval",
      who: who("final-approval", "HR Manager"),
    },
  ];
}

/**
 * GET /leave/flow (read again when the tab regains focus, so a flow the admin just saved shows) and the employee's
 * reporting manager (GET /me/record, same cache entry as the dashboard).
 */
export function useLeaveFlow() {
  const q = useQuery({
    queryKey: ["leave", "flow"],
    queryFn: () => leaveFlowApi.get(),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const record = useQuery({
    queryKey: ["emp-dashboard", "record-job"],
    queryFn: () => getMyRecord(["job"]),
    retry: false,
  });
  const rec = record.data?.record ?? record.data;
  const manager = record.isSuccess ? (rec?.reporting_manager?.name ?? null) : undefined;
  return {
    flow: q.data ?? null,
    configured: Boolean(q.data?.configured),
    steps: flowSteps(q.data, { manager }),
    mySteps: q.data?.my_steps ?? null,
  };
}

/** An existing pending or approved request whose dates overlap from–to (the server refuses those with 409). */
export function overlapping(requests, from, to) {
  if (!from || !to) return null;
  return (
    requests.find(
      (r) => (r.status === "Pending" || r.status === "Approved") && r.from <= to && r.to >= from,
    ) ?? null
  );
}
