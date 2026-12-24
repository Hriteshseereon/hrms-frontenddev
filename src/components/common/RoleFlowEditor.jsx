// A flow of steps with the roles that do each step: the steps left to right, then a role × step grid of ticks.
// Used by Master Data → Payroll flow and Master Data → Leave approval flow; both APIs share one contract:
//   get()        → { configured, can_edit, steps: [{ key, label, order, roles: [{ id, name }] }], roles: [{ id, name, status }] }
//   save(steps)  → the saved flow;  steps: [{ key, role_ids }]
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Loader2, RotateCcw, Save, Workflow } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";

/** { [stepKey]: [roleId, ...] } of a flow returned by the API. */
const assignmentOf = (flow) =>
  Object.fromEntries((flow?.steps ?? []).map((step) => [step.key, (step.roles ?? []).map((role) => String(role.id))]));

const sameRoles = (a = [], b = []) => a.length === b.length && a.every((id) => b.includes(id));

const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.message || fallback;
};

/**
 * @param {object} props
 * @param {{ get: () => Promise<object>, save: (steps: object[]) => Promise<object> }} props.api
 * @param {(flow: object) => void} [props.onApply] called with every flow loaded or saved (to refresh the app's copy)
 * @param {string} props.title        e.g. "Payroll Flow"
 * @param {string} props.description  one line under the title
 * @param {string} props.name         the flow in a sentence, e.g. "payroll flow"
 * @param {string} props.savedMessage toast after a save
 * @param {string} props.noRolesHint  shown when the company has no roles yet
 * @param {string} [props.emptyStepText] shown on a step with no role
 */
export function RoleFlowEditor({ api, onApply, icon: Icon = Workflow, title, description, name, savedMessage, noRolesHint, emptyStepText = "No role — admins only" }) {
  const [flow, setFlow] = useState(null);
  // draft: { [stepKey]: [roleId] } being edited; the saved one comes from `flow`
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const apply = useCallback(
    (next) => {
      setFlow(next);
      setDraft(assignmentOf(next));
      onApply?.(next); // the step screens follow at once
    },
    [onApply],
  );

  useEffect(() => {
    let alive = true;
    api
      .get()
      .then((next) => alive && apply(next))
      .catch((e) => alive && setError(errorText(e, `Could not load the ${name}.`)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, apply, name]);

  const steps = flow?.steps ?? [];
  const roles = flow?.roles ?? [];
  const canEdit = Boolean(flow?.can_edit);
  const saved = useMemo(() => assignmentOf(flow), [flow]);
  const changed = steps.filter((step) => !sameRoles(draft[step.key], saved[step.key]));
  const canSave = canEdit && !saving && Boolean(flow) && (changed.length > 0 || !flow.saved);

  const toggle = (stepKey, roleId, on) =>
    setDraft((current) => {
      const held = (current[stepKey] ?? []).filter((id) => id !== roleId);
      return { ...current, [stepKey]: on ? [...held, roleId] : held };
    });

  const save = async () => {
    setSaving(true);
    try {
      apply(await api.save(steps.map((step) => ({ key: step.key, role_ids: draft[step.key] ?? [] }))));
      toast.success(savedMessage);
    } catch (e) {
      toast.error(errorText(e, `Could not save the ${name}.`));
    } finally {
      setSaving(false);
    }
  };

  const roleName = (id) => roles.find((role) => String(role.id) === id)?.name ?? "";

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-5 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-10 w-10 place-items-center rounded-xl text-white">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">{title}</div>
              <div className="text-muted-foreground text-xs">{description}</div>
            </div>
          </div>
          {canEdit && (
            <div className="ml-auto flex items-center justify-end gap-2">
              <Button size="sm" variant="outline" disabled={!changed.length || saving} onClick={() => setDraft(saved)}>
                <RotateCcw className="h-4 w-4" /> Reset
              </Button>
              <Button size="sm" className="bg-gradient-emerald text-white" disabled={!canSave} onClick={save}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? "Saving..." : "Save Flow"}
              </Button>
            </div>
          )}
        </div>

        {flow && !flow.configured && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No role holds a step yet. Tick the role for each step and press Save Flow.
          </div>
        )}
        {changed.length > 0 && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            You have unsaved changes. They take effect only after you press Save Flow.
          </div>
        )}

        {/* The flow, left to right, with the roles holding each step */}
        <div className="flex flex-wrap items-stretch gap-2">
          {loading && <Skeleton className="h-14 w-full" />}
          {steps.map((step, i) => {
            const names = (draft[step.key] ?? []).map(roleName).filter(Boolean);
            return (
              <Fragment key={step.key}>
                {i > 0 && <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0 self-center" />}
                <div className="border-border bg-muted/30 min-w-[150px] flex-1 rounded-lg border px-3 py-2">
                  <div className="text-xs font-semibold">
                    {step.order}. {step.label}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {names.length ? (
                      names.map((roleLabel) => (
                        <Badge key={roleLabel} variant="outline" className="border-primary/30 bg-primary/10 text-primary">
                          {roleLabel}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-[11px] text-amber-700">{emptyStepText}</span>
                    )}
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                <th className="p-3 text-left">Role</th>
                {steps.map((step) => (
                  <th key={step.key} className="p-3 text-center">
                    {step.order}. {step.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {loading &&
                Array.from({ length: 3 }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={steps.length + 1} className="p-3">
                      <Skeleton className="h-6 w-full" />
                    </td>
                  </tr>
                ))}
              {!loading && !roles.length && !error && (
                <tr>
                  <td colSpan={steps.length + 1} className="text-muted-foreground p-8 text-center">
                    {noRolesHint}
                  </td>
                </tr>
              )}
              {roles.map((role) => {
                const id = String(role.id);
                return (
                  <tr key={id} className="hover:bg-muted/30">
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{role.name}</span>
                        {role.status && role.status !== "Active" && (
                          <Badge
                            variant="outline"
                            className="text-muted-foreground"
                            title="Only an Active role gives its holders the step"
                          >
                            {role.status}
                          </Badge>
                        )}
                      </div>
                    </td>
                    {steps.map((step) => (
                      <td key={step.key} className="p-3 text-center">
                        <Checkbox
                          className="mx-auto"
                          checked={(draft[step.key] ?? []).includes(id)}
                          disabled={!canEdit || saving}
                          onCheckedChange={(on) => toggle(step.key, id, on === true)}
                          aria-label={`${step.label} — ${role.name}`}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
