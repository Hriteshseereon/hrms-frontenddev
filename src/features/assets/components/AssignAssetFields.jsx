// The Assign Asset form: pick an in-stock asset (added in Master Data → Asset master), then the employee — existing or
// newly onboarded, optionally narrowed by department and designation. The employee lists come from /assets/assignees,
// which only answers users who may assign assets.
import { useEffect, useState } from "react";
import { Boxes, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Field, KV } from "@/features/employees/components/CasePieces";
import { useSessionStore } from "@/features/auth/data/session-store";
import { assetAssigneeApi, assetAssignmentApi, assetRegisterApi } from "@/api/assetAssignmentApi";
import { apiErrorMessage } from "@/features/assets/data/assetMasterAdapter";

export const EMPTY_ASSIGNEE = {
  departmentId: "",
  designationId: "",
  joiner: "existing",
  employee: null,
};

const NO_TYPES = [];
const ALL = "all";

/** Asset type from the server → the shape the Add Asset form uses. */
const toFormType = (t) => ({
  id: t.id,
  serverId: t.id,
  code: t.code,
  name: t.type_name,
  kind: t.category,
  requiresSerial: Boolean(t.serial_number_required),
  usefulLifeYears: Number(t.useful_life_years ?? 1),
  depreciationPct: Number(t.depreciation_percentage ?? 0),
  custodianDept: t.custodian_department ?? "",
  accessories: t.default_accessories ?? [],
  checklist: t.condition_checklist ?? [],
  defaultReturnDays: Number(t.default_return_period_days ?? 0),
});

/** `options` stays null for a signed-out preview and for users who may not assign assets. */
export function useAssigneeOptions() {
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const [state, setState] = useState({ options: null, types: NO_TYPES, error: "" });

  useEffect(() => {
    if (!signedIn) return undefined;
    let alive = true;
    assetAssigneeApi
      .options()
      .then((options) => {
        if (alive) setState({ options, types: options.asset_types.map(toFormType), error: "" });
      })
      .catch((e) => {
        if (!alive || e?.response?.status === 403) return;
        setState((s) => ({ ...s, error: apiErrorMessage(e, "Could not load the departments.") }));
      });
    return () => {
      alive = false;
    };
  }, [signedIn]);

  return { ...state, signedIn };
}

/** Loads `fetcher()` whenever `key` changes; nothing while `key` is empty. Stale answers are dropped. */
function useList(key, fetcher) {
  const [state, setState] = useState({ key: "", data: null, error: "" });

  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      fetcher()
        .then((data) => alive && setState({ key, data, error: "" }))
        .catch(
          (e) =>
            alive && setState({ key, data: null, error: apiErrorMessage(e, "Could not load.") }),
        );
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // `key` carries every input of `fetcher`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const ready = Boolean(key) && state.key === key;
  return {
    data: ready ? state.data : null,
    error: ready ? state.error : "",
    loading: Boolean(key) && !ready,
  };
}

export function AssignAssetFields({ options, value, onChange, typeName, typeInMaster }) {
  const { departmentId, designationId, joiner, employee } = value;

  const designations = useList(departmentId, () => assetAssigneeApi.designations(departmentId));
  const people = useList(JSON.stringify([departmentId, designationId, joiner]), () =>
    assetAssigneeApi.employees({
      department_id: departmentId || undefined,
      designation_id: designationId || undefined,
      joiner,
    }),
  );

  const found = people.data?.items ?? [];
  // The chosen employee stays selectable even if the list was reloaded without them.
  const employees =
    employee && !found.some((e) => e.id === employee.id) ? [employee, ...found] : found;
  const total = people.data?.total ?? 0;

  // A different department, designation or filter makes the chosen employee invalid.
  const change = (patch) => {
    onChange({ ...value, ...patch, employee: null });
  };

  const employeePlaceholder = people.loading
    ? "Loading employees…"
    : employees.length
      ? "Select employee"
      : "No employees found";

  const employeeHint = people.data
    ? total > found.length
      ? `Showing ${found.length} of ${total}. Search to narrow the list.`
      : `${total} ${joiner === "new" ? "newly onboarded" : "existing"} employee${total === 1 ? "" : "s"}`
    : undefined;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field
        label="Department"
        hint={options.departments.length ? undefined : "No departments in Master Data yet."}
      >
        <Select
          value={departmentId || ALL}
          onValueChange={(id) => change({ departmentId: id === ALL ? "" : id, designationId: "" })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All departments</SelectItem>
            {options.departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field
        label="Designation"
        error={designations.error || undefined}
        hint={
          !departmentId
            ? "Choose a department to filter by designation."
            : designations.data && !designations.data.items.length
              ? "No designations in this department."
              : undefined
        }
      >
        <Select
          value={designationId || ALL}
          onValueChange={(id) => change({ designationId: id === ALL ? "" : id })}
          disabled={!departmentId || designations.loading}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All designations</SelectItem>
            {(designations.data?.items ?? []).map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field
        label="Employee filter"
        hint={
          joiner === "new"
            ? `Added in the last ${options.new_joiner_days} days`
            : `Added more than ${options.new_joiner_days} days ago`
        }
      >
        <Select value={joiner} onValueChange={(v) => change({ joiner: v })}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="existing">Existing employee</SelectItem>
            <SelectItem value="new">Newly onboarded employee</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      <Field label="Employee" error={people.error || undefined} hint={employeeHint}>
        <Select
          value={employee?.id ?? ""}
          onValueChange={(id) =>
            onChange({ ...value, employee: employees.find((e) => e.id === id) ?? null })
          }
          disabled={!employees.length}
        >
          <SelectTrigger>
            <SelectValue placeholder={employeePlaceholder} />
          </SelectTrigger>
          <SelectContent>
            {employees.map((e) => (
              <SelectItem key={e.id} value={e.id}>
                {e.name} · {e.code}
                {e.onboarded_by_link ? " · via onboarding link" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {employee && (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs sm:col-span-2">
          <span className="text-foreground font-medium">{employee.name}</span>
          <span>{[employee.designation, employee.department].filter(Boolean).join(" · ")}</span>
          {employee.date_of_joining && <span>Joined {employee.date_of_joining}</span>}
          <button
            type="button"
            className="text-primary underline"
            onClick={() => onChange({ ...value, employee: null })}
          >
            Remove
          </button>
        </div>
      )}

      {employee && !typeInMaster && (
        <p className="text-destructive text-xs sm:col-span-2 lg:col-span-4">
          “{typeName}” is not saved in Master Data → Asset master, so it cannot be sent for
          approval. Add the asset type there first, or remove the employee to only add the asset.
        </p>
      )}
    </div>
  );
}

/** Assign an asset of the register to an employee. Its details come from the asset; assigned ones are not listed. */
export function AssignExistingAssetForm({ assets, loading, onDone }) {
  const assigning = useAssigneeOptions();
  const [assetId, setAssetId] = useState("");
  const [assignee, setAssignee] = useState(EMPTY_ASSIGNEE);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Free = in stock and not waiting for anyone's approval. A returned asset comes back here.
  const free = assets.filter((a) => a.status === "In Stock" && !a.assignment);
  const asset = free.find((a) => a.id === assetId);

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await assetRegisterApi.assign(asset.id, {
        employee_id: assignee.employee.id,
        purpose: assignee.joiner === "new" ? "New joiner kit" : "Regular work",
        notes: notes.trim() || null,
      });
      toast.success(`${saved.tag} · ${saved.assignment.request_no} sent for first approval`);
      onDone(saved.id);
    } catch (e) {
      toast.error(apiErrorMessage(e, "Could not assign the asset."));
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Boxes className="text-primary h-5 w-5" /> Assign Asset
        </DialogTitle>
        <DialogDescription>
          Choose an asset in stock and the employee. The assignment goes through the approval flow.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <Field
          label="Asset"
          required
          hint={
            loading
              ? "Loading assets…"
              : free.length
                ? `${free.length} in stock`
                : "No asset in stock. Add one in Master Data → Asset master."
          }
        >
          <Select value={asset?.id ?? ""} onValueChange={setAssetId} disabled={!free.length}>
            <SelectTrigger>
              <SelectValue placeholder="Select asset" />
            </SelectTrigger>
            <SelectContent>
              {free.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.tag} · {a.name} · {a.type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {asset && (
          <KV
            items={[
              ["Asset type", asset.type],
              ["Category", asset.kind],
              ["Asset tag", asset.tag],
              ["Serial / IMEI / registration no.", asset.serial],
              ["Asset name", asset.name],
              ["Model / variant", asset.model ?? "—"],
              ["Specifications", asset.specifications ?? "—"],
              ["Accessories", asset.accessories.join(", ") || "—"],
            ]}
          />
        )}

        {assigning.options && (
          <AssignAssetFields
            options={assigning.options}
            value={assignee}
            onChange={setAssignee}
            typeName={asset?.type}
            typeInMaster
          />
        )}
        {assigning.error && <p className="text-destructive text-xs">{assigning.error}</p>}

        <Field label="Notes">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onDone()}>
          Cancel
        </Button>
        <Button
          disabled={!asset || !assignee.employee || saving}
          className="bg-gradient-emerald shadow-premium text-white"
          onClick={submit}
        >
          {saving ? "Sending…" : "Send for approval"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Downloads the Asset Handover Report of an assignment. Without `label` it is an icon button. */
export function HandoverButton({ requestId, tag, label }) {
  const [busy, setBusy] = useState(false);

  const download = async (event) => {
    event.stopPropagation(); // the rows and cards it sits on open a dialog on click
    setBusy(true);
    try {
      const url = URL.createObjectURL(await assetAssignmentApi.handover(requestId));
      const link = document.createElement("a");
      link.href = url;
      link.download = `Asset_Handover_${String(tag).replace(/[^a-z0-9]+/gi, "_")}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (e) {
      // the error of a file request arrives as a file too
      const body = await e?.response?.data?.text?.().catch(() => "");
      let detail = "";
      try {
        detail = JSON.parse(body).detail;
      } catch {
        // not JSON
      }
      toast.error(detail || "Could not download the handover form.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      size={label ? "sm" : "icon"}
      variant={label ? "outline" : "ghost"}
      className={label ? undefined : "h-8 w-8"}
      title="Download handover form"
      aria-label={`Download handover form of ${tag}`}
      disabled={busy}
      onClick={download}
    >
      <Download className="h-4 w-4" />
      {label}
    </Button>
  );
}
