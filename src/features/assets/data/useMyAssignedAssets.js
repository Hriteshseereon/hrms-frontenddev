// Assets assigned to the signed-in employee through the approval flow (/assets/register/mine).
import { useCallback, useEffect, useState } from "react";
import { assetRegisterApi } from "@/api/assetAssignmentApi";
import { useSessionStore } from "@/features/auth/data/session-store";
import { apiErrorMessage } from "@/features/assets/data/assetMasterAdapter";

// `assigned_on` is a UTC timestamp; show the employee's local date.
const localDay = (at) => (at ? new Date(at).toLocaleDateString("en-CA") : "—");

const toAsset = (a) => ({
  id: a.id,
  requestNo: a.request_no,
  tag: a.tag,
  name: a.name,
  type: a.asset_type,
  model: a.model ?? undefined,
  serial: a.license_key || a.serial_number || "—",
  specifications: a.specifications ?? undefined,
  condition: a.condition ?? "—",
  location: a.location ?? undefined,
  renewalDate: a.renewal_date ?? undefined,
  accessories: a.accessories ?? [],
  purpose: a.purpose ?? undefined,
  notes: a.notes ?? undefined,
  issuedOn: localDay(a.assigned_on),
  expectedReturn: a.expected_return_date ?? "Until separation",
  returnStatus: a.return_status ?? undefined, // "requested" | "rejected"
  returnNote: a.return_note ?? undefined,
  returnOn: localDay(a.return_at),
});

export function useMyAssignedAssets() {
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const [state, setState] = useState({ assets: [], loading: signedIn, error: "" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!signedIn) return undefined;
    let alive = true;
    assetRegisterApi
      .mine()
      .then((res) => {
        if (alive) setState({ assets: res.items.map(toAsset), loading: false, error: "" });
      })
      .catch((e) => {
        if (alive)
          setState({
            assets: [],
            loading: false,
            error: apiErrorMessage(e, "Could not load your assigned assets."),
          });
      });
    return () => {
      alive = false;
    };
  }, [signedIn, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
