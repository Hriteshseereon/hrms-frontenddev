// Employee form → Job & Role: the components of the chosen salary structure, each with its monthly amount for
// the employee's CTC. A component can be removed for this one employee (Basic cannot), or given a fixed monthly
// amount for them alone (the PF, medical or Basic the company sets per person); the structure itself in
// Master Data → Salary configuration is not changed. Amounts come from the Salary Configuration calculator.
// `excluded` holds both: "CODE" = removed, "CODE=amount" = that amount a month for this employee.
import { useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, RotateCcw, Trash2 } from "lucide-react";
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
          : c.basis === "Monthly CTC - Gross"
            ? "monthly CTC − gross"
          : `${Number(c.value)} ${c.basis === "% of Annual CTC" ? "% of monthly CTC" : c.basis}`;

// The salary structure as it is worked out, as in Master Data → Salary configuration: the exclusions of the
// employee configuration come off the monthly CTC and leave the gross salary, its inclusions are the parts of
// that gross, and the exclusions of the employer configuration are deducted from the gross.
const configOf = (c) => c.configuration ?? "Employee";
const offCtc = (c) => (configOf(c) === "Employer") !== (c.section === "Exclusion");
const GROUPS = [
  {
    key: "ctc",
    title: "Employer configuration — exclusions",
    hint: "Taken off the monthly CTC. What is left is the gross salary.",
    match: offCtc,
  },
  {
    key: "pay",
    title: "Employee configuration — inclusions",
    hint: "The parts of the gross salary.",
    match: (c) => configOf(c) !== "Employer" && c.section !== "Exclusion",
  },
  {
    key: "ded",
    title: "Employee configuration — exclusions",
    hint: "Deducted from the gross salary. What is left is the monthly net pay.",
    match: (c) => configOf(c) === "Employer" && c.section === "Exclusion",
  },
];

export function SalaryStructureComponents({ structure, ctc, excluded, onChange }) {
  const [state, setState] = useState({ loading: false, amounts: null, bk: null, error: "" });
  const [editing, setEditing] = useState(null); // { code, text } while an amount is being typed
  const { removed, fixed } = useMemo(() => {
    const removed = new Set();
    const fixed = new Map(); // CODE -> the monthly amount set for this employee
    excluded.forEach((entry) => {
      const [code, amount] = String(entry).toUpperCase().split("=");
      if (amount === undefined) removed.add(code.trim());
      else fixed.set(code.trim(), Number(amount) || 0);
    });
    return { removed, fixed };
  }, [excluded]);
  const codeOf = (c) => String(c.code).toUpperCase();
  const isRemoved = (c) => removed.has(codeOf(c));
  // the component as this employee has it
  const own = (c) =>
    fixed.has(codeOf(c)) ? { ...c, basis: "Fixed monthly", value: fixed.get(codeOf(c)), cap: null } : c;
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
            .filter((c) => !isRemoved(c))
            .map(own)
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

  const without = (c) => excluded.filter((e) => String(e).toUpperCase().split("=")[0].trim() !== codeOf(c));
  const remove = (c) => onChange([...without(c), c.code]);
  const reset = (c) => onChange(without(c));
  const saveAmount = (c) => {
    const amount = Number(editing?.text);
    if (editing?.text !== "" && Number.isFinite(amount) && amount >= 0 && !(amount === 0 && codeOf(c) === "BASIC"))
      onChange([...without(c), `${c.code}=${amount}`]);
    setEditing(null);
  };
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
        const rows = shown.filter(g.match);
        const bk = state.bk;
        const totals =
          g.key === "ctc"
            ? [
                ["Monthly CTC (annual CTC ÷ 12)", bk ? Number(bk.annual_ctc ?? annual) / 12 : null],
                ["Gross salary / month", bk?.employee_ctc_monthly],
              ]
            : g.key === "pay"
              ? [["Monthly gross (inclusions)", bk?.monthly_gross]]
              : [
                  ["Deducted from the gross salary", bk?.monthly_deductions],
                  ["Monthly net pay", bk?.monthly_net],
                ];
        return (
          <div key={g.key} className="border-border border-t">
            <div className="bg-muted/20 px-3 py-2">
              <span className="text-xs font-semibold">{g.title}</span>
              <span className="text-muted-foreground ml-2 text-xs">{g.hint}</span>
            </div>
            <div className="divide-border divide-y">
              {rows.length === 0 && (
                <div className="text-muted-foreground px-3 py-2 text-xs">
                  No component here.
                </div>
              )}
              {rows.map((c) => {
                const basic = String(c.code).toUpperCase() === "BASIC";
                const found = state.amounts?.[c.code];
                const mine = fixed.has(codeOf(c));
                const typing = editing?.code === c.code;
                return (
                  <div key={c.code} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <Badge variant="outline" className="w-20 justify-center text-[10px]">
                      {c.section}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{c.label}</div>
                      {typing ? (
                        <input
                          type="number"
                          min="0"
                          autoFocus
                          aria-label={`${c.label} amount a month for this employee`}
                          placeholder="₹ / month for this employee"
                          className="border-input bg-background mt-1 h-7 w-48 rounded-md border px-2 text-xs"
                          value={editing.text}
                          onChange={(e) => setEditing({ code: c.code, text: e.target.value })}
                          onBlur={() => saveAmount(c)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              saveAmount(c);
                            } else if (e.key === "Escape") setEditing(null);
                          }}
                        />
                      ) : (
                        <div className="text-muted-foreground text-xs">
                          {mine ? `${inr(fixed.get(codeOf(c)))} / month · set for this employee` : valueText(c)}
                        </div>
                      )}
                    </div>
                    <div className="w-36 text-right tabular-nums">
                      {state.amounts
                        ? `${c.section === "Exclusion" ? "− " : "+ "}${inr(found?.monthly)}`
                        : "—"}
                    </div>
                    <div className="flex w-16 justify-end gap-2">
                      {mine ? (
                        <button
                          type="button"
                          title="Back to the structure's own rule"
                          aria-label={`Reset ${c.label}`}
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() => reset(c)}
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="Set a fixed monthly amount for this employee"
                          aria-label={`Set ${c.label} amount`}
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() =>
                            setEditing({ code: c.code, text: found ? String(found.monthly) : "" })
                          }
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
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
                    <span className="mr-[4.75rem] tabular-nums">{value != null ? inr(value) : "—"}</span>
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
              : "Setting an amount or deleting a component changes this employee only, not the structure."}
            {excluded.length > 0 && (
              <button type="button" className="text-primary ml-2 hover:underline" onClick={() => onChange([])}>
                Restore all ({excluded.length} changed)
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
