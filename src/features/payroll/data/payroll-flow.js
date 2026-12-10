// The monthly payroll flow (Master Data → Payroll flow). The server keeps which role does which step and guards
// every step with it; screens ask `usePayrollFlow().can(step, fallback)` before showing a step's buttons.
import { useEffect, useSyncExternalStore } from "react";
import { payrollFlowApi } from "@/api/payrollFlowApi";
import { useSessionStore } from "@/features/auth/data/session-store";

/** Step keys, in flow order (the same keys the API uses). */
export const FLOW_STEP = {
  ATTENDANCE_UPLOAD: "attendance-upload",
  ATTENDANCE_LOCK: "attendance-lock",
  PAYROLL_CREATE: "payroll-create",
  APPROVAL: "approval",
  PAYROLL_PROCESS: "payroll-process",
  SALARY_SLIP: "salary-slip",
};

// One copy of the flow for the whole app: every step screen reads it, Master Data replaces it on save.
let state = { status: "idle", flow: null };
let loadedFor = null; // the sign-in / company the copy belongs to
const listeners = new Set();
const setState = (next) => {
  state = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const snapshot = () => state;

function load(owner) {
  loadedFor = owner;
  setState({ status: "loading", flow: null });
  payrollFlowApi
    .get()
    .then((flow) => loadedFor === owner && setState({ status: "ready", flow }))
    // An older server has no flow API: the screens then keep following the role permissions.
    .catch(() => loadedFor === owner && setState({ status: "error", flow: null }));
}

/** Put a flow returned by a save (or a reload) in place for every screen. */
export const setPayrollFlow = (flow) => setState({ status: "ready", flow });

/**
 * The company's payroll flow.
 *   const flow = usePayrollFlow();
 *   flow.can(FLOW_STEP.APPROVAL, access.can("Approve"))   // may the signed-in user do this step?
 *   flow.rolesOf(FLOW_STEP.APPROVAL)                        // "Finance Manager"
 * While the company has not saved a flow (or it could not be read) `can` returns the fallback, i.e. the role
 * permission the button used before.
 */
export function usePayrollFlow() {
  const authenticated = useSessionStore((s) => s.isAuthenticated);
  const owner = useSessionStore((s) => `${s.userId ?? ""}:${s.scopeCompanyId || s.companyId || ""}`);
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);

  useEffect(() => {
    if (authenticated && loadedFor !== owner) load(owner);
  }, [authenticated, owner]);

  const flow = authenticated && loadedFor === owner ? current.flow : null;
  const mine = flow?.configured && Array.isArray(flow.my_steps) ? flow.my_steps : null;
  const steps = flow?.steps ?? [];
  return {
    loading: authenticated && current.status !== "ready" && current.status !== "error",
    configured: Boolean(flow?.configured),
    steps,
    mySteps: mine,
    can: (step, fallback = false) => (mine ? mine.includes(step) : Boolean(fallback)),
    /** Names of the roles a step is given to, e.g. "HR Manager, Payroll Admin"; "" when none (or not loaded). */
    rolesOf: (step) =>
      (steps.find((item) => item.key === step)?.roles ?? []).map((role) => role.name).join(", "),
    /** The step's label as the flow names it, e.g. "Approval". */
    labelOf: (step) => steps.find((item) => item.key === step)?.label ?? "",
    reload: () => load(owner),
  };
}
