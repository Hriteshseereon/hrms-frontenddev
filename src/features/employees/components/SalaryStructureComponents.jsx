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
    : c.basis === "Fixed yearly"
      ? `${inr(c.value)} / year`
      : c.basis === "Fixed daily"
        ? `${inr(c.value)} / day`
      : c.basis === "Balancing"
          ? "remaining amount"
          : `${Number(c.value)} ${c.basis}`;

// The two configurations of a salary structure, as in Master Data → Salary configuration: the employer one
// is taken off the annual CTC for the year, the employee one is worked out monthly on the CTC that is left.
const configOf = (c) => c.configuration ?? (c.section === "Exclusion" ? "Employer" : "Employee");
const GROUPS = [
  {
    configuration: "Employer",
    title: "Employer configuration",
    hint: "Taken off the annual CTC for the year. What is left is the employee CTC.",
  },
  {
    configuration: "Employee",
    title: "Employee configuration",
    hint: "Calculated on a month of the employee CTC. What is left is the monthly net pay.",
  },
];

export function SalaryStructureComponents({ structure, ctc, excluded, onChange }) {
  const [state, setState] = useState({ loading: false, amounts: null, bk: null, error: "" });
  const removed = useMemo(() => new Set(excluded.map((c) => c.toUpperCase())), [excluded]);
  const isRemoved = (c) => removed.has(String(c.code).toUpperCase());
  const daily = structure.wage_type === "Daily wage";
  const annual = Number(ctc) || 0;
  const key = excluded.join(",");

  useEffect(() => {
    if (!daily && !annual) {
      setState({ loading: false, amounts: null, bk: null, error: "" });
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
              ...(c.configuration ? { configuration: c.configuration } : {}),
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
            amounts: Object.fromEntries(
              (res.data.components ?? []).map((c) => [
                c.code,
                { monthly: c.monthly_amount, annual: c.annual_amount },
              ]),
            ),
            bk: res.data,
            error: "",
          }),
        )
        .catch((err) => {
          if (controller.signal.aborted) return;
          const d = err?.response?.data?.detail;
          setState({
            loading: false,
            amounts: null,
            bk: null,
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
      {GROUPS.map((g) => {
        const rows = shown.filter((c) => configOf(c) === g.configuration);
        const employer = g.configuration === "Employer";
        const bk = state.bk;
        const totals = employer
          ? [
              ["Employee CTC / year", bk?.employee_ctc_annual],
              ["Employee CTC / month", bk?.employee_ctc_monthly],
            ]
          : [
              ["Monthly gross (inclusions)", bk?.monthly_gross],
              ["Deductions (exclusions)", bk?.monthly_deductions],
              ["Monthly net pay", bk?.monthly_net],
            ];
        return (
          <div key={g.configuration} className="border-border border-t">
            <div className="bg-muted/20 px-3 py-2">
              <span className="text-xs font-semibold">{g.title}</span>
              <span className="text-muted-foreground ml-2 text-xs">{g.hint}</span>
            </div>
            <div className="divide-border divide-y">
              {rows.length === 0 && (
                <div className="text-muted-foreground px-3 py-2 text-xs">
                  No {g.configuration.toLowerCase()} component.
                </div>
              )}
              {rows.map((c) => {
                const basic = String(c.code).toUpperCase() === "BASIC";
                const found = state.amounts?.[c.code];
                return (
                  <div key={c.code} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <Badge variant="outline" className="w-20 justify-center text-[10px]">
                      {c.section}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{c.label}</div>
                      <div className="text-muted-foreground text-xs">{valueText(c)}</div>
                    </div>
                    <div className="w-36 text-right tabular-nums">
                      {state.amounts
                        ? `${c.section === "Exclusion" ? "− " : "+ "}${
                            employer ? `${inr(found?.annual)} / year` : inr(found?.monthly)
                          }`
                        : "—"}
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
              {bk &&
                !daily &&
                totals.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between px-3 py-2 text-xs font-semibold"
                  >
                    <span>{label}</span>
                    <span className="mr-11 tabular-nums">{value != null ? inr(value) : "—"}</span>
                  </div>
                ))}
            </div>
          </div>
        );
      })}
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
        {state.bk && (
          <span className="font-semibold">
            Monthly net pay {inr(state.bk.monthly_net ?? state.bk.monthly_gross)}
          </span>
        )}
      </div>
    </div>
  );
}
