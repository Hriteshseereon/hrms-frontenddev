// The signed-in employee's own asset requests (Request Asset). They go through the three-step Asset Assign
// Approval Flow of Master Data, so the steps come from the server; a signed-out preview keeps the local list.
import { useCallback, useEffect, useState } from "react";
import { assetAssignmentApi } from "@/api/assetAssignmentApi";
import { useSessionStore } from "@/features/auth/data/session-store";
import { apiErrorMessage } from "@/features/assets/data/assetMasterAdapter";

const STEP_STATE = {
  approved: "Approved",
  rejected: "Rejected",
  current: "Pending",
  waiting: "Waiting",
  skipped: "Skipped",
};

// `created_at` is a UTC timestamp; show the employee's local date.
const localDay = (at) => (at ? new Date(at).toLocaleDateString("en-CA") : "—");

const toRequest = (r) => ({
  id: r.id,
  requestNo: r.request_no,
  assetType: r.asset_type,
  status: r.status,
  statusLabel: r.withdrawn ? "Withdrawn" : r.status,
  urgency: r.urgency ?? "Normal",
  neededBy: r.needed_by ?? undefined,
  reason: r.notes ?? "",
  purpose: r.purpose ?? undefined,
  project: r.project ?? undefined,
  specifications: r.specifications ?? undefined,
  duration: r.duration ?? undefined,
  raisedOn: localDay(r.created_at),
  canCancel: !!r.actions?.can_cancel,
  statusMessage: r.status_message,
  chain: r.steps.map((s) => ({
    label: s.label,
    // the approval flow's role, with the person once they have decided
    approverName: s.by ? (s.role ? `${s.role} (${s.by})` : s.by) : (s.role ?? "role holder"),
    status: STEP_STATE[s.state] ?? s.state,
  })),
});

export function useMyAssetRequestsApi() {
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const [state, setState] = useState({
    requests: [],
    types: [],
    noticeMessage: "", // set while the employee is in the notice period: no new asset requests
    loading: signedIn,
    error: "",
  });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!signedIn) return undefined;
    let alive = true;
    Promise.all([assetAssignmentApi.mine(), assetAssignmentApi.mineTypes()])
      .then(([mine, types]) => {
        if (alive)
          setState({
            requests: mine.items.map(toRequest),
            types: types.asset_types,
            noticeMessage: types.on_notice ? (types.notice_message ?? "You are in your notice period, so you cannot request new assets.") : "",
            loading: false,
            error: "",
          });
      })
      .catch((e) => {
        if (alive)
          setState((s) => ({
            ...s,
            loading: false,
            error: apiErrorMessage(e, "Could not load your asset requests."),
          }));
      });
    return () => {
      alive = false;
    };
  }, [signedIn, tick]);

  return { ...state, signedIn, reload };
}
