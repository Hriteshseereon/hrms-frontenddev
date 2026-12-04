// Employee form → Job & Role: the components of the chosen salary structure, each with its monthly amount for
// the employee's CTC. A component can be removed for this one employee (Basic cannot); the structure itself in
// Master Data → Salary configuration is not changed. Amounts come from the Salary Configuration calculator.
import { useEffect, useMemo, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { previewSalaryConfiguration } from "@/api/salaryConfigurationApi";

const inr = (n) => `₹${Number(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const valueText = (c) =>
  c.basis === "Fixed monthly"
    ? inr(c.value)
    : c.basis === "Fixed daily"
      ? `${inr(c.value)} / day`
      : c.basis === "Balancing"
        ? "remaining amount"
        : `${Number(c.value)} ${c.basis}`;

export function SalaryStructureComponents({ structure, ctc, excluded, onChange }) {
  const [state, setState] = useState({ loading: false, amounts: null, gross: null, error: "" });
  const removed = useMemo(() => new Set(excluded.map((c) => c.toUpperCase())), [excluded]);
  const isRemoved = (c) => removed.has(String(c.code).toUpperCase());
  const daily = structure.wage_type === "Daily wage";
  const annual = Number(ctc) || 0;
  const key = excluded.join(",");

  useEffect(() => {
    if (!daily && !annual) {
      setState({ loading: false, amounts: null, gross: null, error: "" });
      return undefined;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(() => {
      previewSalaryConfiguration(
        {
          grade_code: structure.grade_code,
          name: structure.name,
          wage_type: structure.wage_type,
          employee_category: structure.employee_category,
          working_days: structure.working_days,
          is_active: true,
          components: structure.components
            .filter((c) => !removed.has(String(c.code).toUpperCase()))
            .map((c) => ({
              code: c.code,
              label: c.label,
              section: c.section,
              basis: c.basis,
              value: Number(c.value) || 0,
              cap: c.cap ?? null,
              taxable: !!c.taxable,
              show_on_payslip: !!c.show_on_payslip,
            })),
        },
        daily ? 0 : annual,
        { signal: controller.signal },
      )
        .then((res) =>
          setState({
            loading: false,
            amounts: Object.fromEntries((res.data.components ?? []).map((c) => [c.code, c.monthly_amount])),
            gross: res.data.monthly_gross,
            error: "",
          }),
        )
        .catch((err) => {
          if (controller.signal.aborted) return;
          const d = err?.response?.data?.detail;
          setState({
            loading: false,
            amounts: null,
            gross: null,
            error: typeof d === "string" ? d : (d?.[0]?.msg ?? "Could not calculate the components."),
          });
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `key` stands for `removed`; `structure` changes identity only when another structure is chosen
  }, [structure, annual, daily, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = (c) => onChange([...excluded, c.code]);
  const shown = structure.components.filter((c) => !isRemoved(c));

  return (
    <div className="border-border rounded-lg border">
      <div className="bg-muted/40 flex items-center justify-between px-3 py-2">
        <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
          Salary components of this employee
        </div>
        {state.loading && <Loader2 className="text-muted-foreground h-4 w-4 animate-spin" />}
      </div>
      <div className="divide-border divide-y">
        {shown.map((c) => {
          const basic = String(c.code).toUpperCase() === "BASIC";
          return (
            <div key={c.code} className="flex items-center gap-3 px-3 py-2 text-sm">
              <Badge variant="outline" className="w-20 justify-center text-[10px]">
                {c.section}
              </Badge>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{c.label}</div>
                <div className="text-muted-foreground text-xs">{valueText(c)}</div>
              </div>
              <div className="w-28 text-right tabular-nums">
                {state.amounts ? inr(state.amounts[c.code] ?? 0) : "—"}
              </div>
              <div className="flex w-8 justify-end">
                {!basic && (
                  <button
                    type="button"
                    title="Delete this component for this employee"
                    aria-label={`Delete ${c.label}`}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => remove(c)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="bg-muted/20 flex items-center justify-between px-3 py-2 text-xs">
        {state.error ? (
          <span className="text-destructive">{state.error}</span>
        ) : (
          <span className="text-muted-foreground">
            {!daily && !annual
              ? "Enter the annual CTC to see the amounts."
              : "Deleting a component changes this employee only, not the structure."}
            {excluded.length > 0 && (
              <button type="button" className="text-primary ml-2 hover:underline" onClick={() => onChange([])}>
                Restore all ({excluded.length} deleted)
              </button>
            )}
          </span>
        )}
        {state.gross != null && (
          <span className="font-semibold">Monthly gross {inr(state.gross)}</span>
        )}
      </div>
    </div>
  );
}
