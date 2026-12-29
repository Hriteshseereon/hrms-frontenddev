// The company's asset register from the server (/assets/register), in the shape the Asset Lifecycle screens use.
import { useCallback, useEffect, useState } from "react";
import { assetRegisterApi } from "@/api/assetAssignmentApi";
import { apiErrorMessage } from "@/features/assets/data/assetMasterAdapter";

const EMPTY = { assets: [], types: [], loading: false, error: "" };

const toAsset = (a) => ({
  id: a.id,
  server: true,
  tag: a.tag,
  name: a.name,
  model: a.model ?? undefined,
  type: a.asset_type,
  kind: a.category,
  serial: a.serial_number || "—",
  specifications: a.specifications ?? undefined,
  purchaseDate: a.purchase_date,
  vendor: a.vendor || "—",
  invoiceNo: a.invoice_no ?? undefined,
  cost: Number(a.cost ?? 0),
  estimatedCost: Number(a.estimated_cost ?? 0),
  bills: a.bills ?? [],
  warrantyTill: a.warranty_till ?? undefined,
  condition: a.condition ?? "—",
  location: a.location ?? undefined,
  custodianDept: a.custodian_department ?? undefined,
  licenseKey: a.license_key ?? undefined,
  seats: a.seats ?? undefined,
  renewalDate: a.renewal_date ?? undefined,
  accessories: a.accessories ?? [],
  attachments: a.attachments ?? [],
  notes: a.notes ?? undefined,
  status: a.status,
  // The holder's name: screens show it where they would look a demo employee id up.
  holderId: a.holder_name,
  assignment: a.assignment,
  history: a.history ?? [],
});

/** Reloads whenever `refreshKey` changes, and on `reload()`. */
export function useAssetRegister(signedIn, refreshKey) {
  const [state, setState] = useState({ ...EMPTY, loading: signedIn });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!signedIn) return undefined;
    let alive = true;
    assetRegisterApi
      .list()
      .then((res) => {
        if (alive)
          setState({
            assets: res.items.map(toAsset),
            types: res.asset_types,
            loading: false,
            error: "",
          });
      })
      .catch((e) => {
        if (alive)
          setState({
            ...EMPTY,
            error: apiErrorMessage(e, "Could not load the asset register."),
          });
      });
    return () => {
      alive = false;
    };
  }, [signedIn, refreshKey, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
