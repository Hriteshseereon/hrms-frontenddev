// The leave approval flow (Master Data → Leave approval flow): two steps, each given to one or more roles.
// The server keeps which role does which step and guards both steps with it; the Leave Applications screen asks
// `useLeaveFlow().can(step, fallback)` before showing a step's Approve / Reject buttons.
import { useEffect, useSyncExternalStore } from "react";
import { leaveFlowApi } from "@/api/leaveFlowApi";
import { useSessionStore } from "@/features/auth/data/session-store";

/** The two steps, in flow order. A step is addressed by its place, so the server is free to name its keys. */
export const LEAVE_FLOW_STEP = {
  FIRST_APPROVAL: 0, // was the manager's step  (/leave-approvals)
  FINAL_APPROVAL: 1, // was the HR Manager's step (/hr-leave-approvals)
};

// One copy of the flow for the whole app: the approval screen reads it, Master Data replaces it on save.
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
  leaveFlowApi
    .get()
    .then((flow) => loadedFor === owner && setState({ status: "ready", flow }))
    // A server without the flow API: the screen then keeps following the role permissions.
    .catch(() => loadedFor === owner && setState({ status: "error", flow: null }));
}

/** Put a flow returned by a save (or a reload) in place for every screen. */
export const setLeaveFlow = (flow) => setState({ status: "ready", flow });

/**
 * The company's leave approval flow.
 *   const flow = useLeaveFlow();
 *   flow.can(LEAVE_FLOW_STEP.FINAL_APPROVAL, access.can("Approve"))   // may the signed-in user do this step?
 *   flow.rolesOf(LEAVE_FLOW_STEP.FINAL_APPROVAL)                        // "HR Manager"
 * While the company has not saved a flow (or it could not be read) `can` returns the fallback, i.e. the role
 * permission the button used before.
 */
export function useLeaveFlow() {
  const authenticated = useSessionStore((s) => s.isAuthenticated);
  const owner = useSessionStore((s) => `${s.userId ?? ""}:${s.scopeCompanyId || s.companyId || ""}`);
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);

  useEffect(() => {
    if (authenticated && loadedFor !== owner) load(owner);
  }, [authenticated, owner]);

  const flow = authenticated && loadedFor === owner ? current.flow : null;
  const mine = flow?.configured && Array.isArray(flow.my_steps) ? flow.my_steps : null;
  const steps = [...(flow?.steps ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return {
    loading: authenticated && current.status !== "ready" && current.status !== "error",
    configured: Boolean(flow?.configured),
    steps,
    mySteps: mine,
    can: (step, fallback = false) => (mine && steps[step] ? mine.includes(steps[step].key) : Boolean(fallback)),
    /** Names of the roles a step is given to, e.g. "Team Lead, Manager"; "" when none (or not loaded). */
    rolesOf: (step) => (steps[step]?.roles ?? []).map((role) => role.name).join(", "),
    /** The step's label as the flow names it, e.g. "Final approval". */
    labelOf: (step) => steps[step]?.label ?? "",
    reload: () => load(owner),
  };
}
