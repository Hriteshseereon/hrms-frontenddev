// "Assign to employee" part of the Add Asset form: existing or newly onboarded → employee, optionally narrowed by
// department and designation. The lists come from /assets/assignees, which only answers users who may assign assets.
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Field } from "@/features/employees/components/CasePieces";
import { useSessionStore } from "@/features/auth/data/session-store";
import { assetAssigneeApi } from "@/api/assetAssignmentApi";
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
  const [search, setSearch] = useState("");
  const term = search.trim();

  const designations = useList(departmentId, () => assetAssigneeApi.designations(departmentId));
  const people = useList(JSON.stringify([departmentId, designationId, joiner, term]), () =>
    assetAssigneeApi.employees({
      department_id: departmentId || undefined,
      designation_id: designationId || undefined,
      joiner,
      search: term || undefined,
    }),
  );

  const found = people.data?.items ?? [];
  // The chosen employee stays selectable while the search narrows the list to others.
  const employees =
    employee && !found.some((e) => e.id === employee.id) ? [employee, ...found] : found;
  const total = people.data?.total ?? 0;

  // A different department, designation or filter makes the chosen employee invalid.
  const change = (patch) => {
    setSearch("");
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

      <Field label="Search employee" className="sm:col-span-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          maxLength={100}
          placeholder="Name or employee code"
        />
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
