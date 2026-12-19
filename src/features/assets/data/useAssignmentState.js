// What the Asset Lifecycle page needs from the server-side assignment flow: whether to show the approvals tab (the
// user holds a step of the flow, or may assign assets) and how many requests and returns wait for the user.
import { useEffect, useState } from "react";
import { assetAssignmentApi, assetFlowApi } from "@/api/assetAssignmentApi";

const NONE = { canView: false, toApprove: 0 };

/** Reloads whenever `refreshKey` changes. */
export function useAssignmentState(signedIn, refreshKey) {
  const [state, setState] = useState(NONE);

  useEffect(() => {
    if (!signedIn) return undefined;
    let alive = true;
    Promise.all([
      assetFlowApi.get(),
      assetAssignmentApi.list({ status: "Pending", page_size: 100 }),
    ])
      .then(([flow, list]) => {
        if (!alive) return;
        setState({
          canView: Boolean(flow.my_steps?.length || list.can_request),
          toApprove:
            list.items.filter((r) => r.actions.can_approve).length +
            (list.return_requests ?? 0),
        });
      })
      // No Assets module or no access: the page works without the approvals tab.
      .catch(() => alive && setState(NONE));
    return () => {
      alive = false;
    };
  }, [signedIn, refreshKey]);

  return state;
}
