import { inr } from "@/lib/store";
import { payslipView } from "@/features/payroll/data/my-payslip";

/** A block of [label, amount] lines with its total underneath. */
function AmountBlock({ title, rows, totalLabel, total }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="bg-muted/40 text-muted-foreground border-b px-4 py-2 text-xs font-semibold tracking-wider uppercase">
        {title}
      </div>
      <div className="divide-y">
        {rows.length ? (
          rows.map(([label, amount], i) => (
            <div key={`${label}-${i}`} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span>{label}</span>
              <span className="tabular-nums">{inr(amount)}</span>
            </div>
          ))
        ) : (
          <div className="text-muted-foreground px-4 py-2 text-sm">None</div>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t px-4 py-2 text-sm font-semibold">
        <span>{totalLabel}</span>
        <span className="tabular-nums">{inr(total)}</span>
      </div>
    </div>
  );
}

/** A block of [label, value] facts; nothing when it has none. */
function FactBlock({ title, rows }) {
  if (!rows.length) return null;
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="bg-muted/40 text-muted-foreground border-b px-4 py-2 text-xs font-semibold tracking-wider uppercase">
        {title}
      </div>
      <div className="divide-y">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-medium">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * One published payslip (GET /me/payslips?month=YYYY-MM): net pay first, then earnings, deductions, attendance and
 * the bank it was paid into. The rows come from data/my-payslip.js, which the mobile app shares.
 */
export function MyPayslipDetail({ slip }) {
  const v = payslipView(slip);
  return (
    <div className="space-y-4">
      <div className="rounded-xl border p-4">
        <div className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">Net pay</div>
        <div className="mt-1 text-3xl font-bold tabular-nums">{inr(v.net)}</div>
        {v.paidOn && <div className="text-muted-foreground mt-1 text-sm">Paid on {v.paidOn}</div>}
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-muted-foreground text-xs">Gross earnings</div>
            <div className="font-semibold tabular-nums">{inr(v.gross)}</div>
          </div>
          <div>
            <div className="text-muted-foreground text-xs">Total deductions</div>
            <div className="font-semibold tabular-nums">{inr(v.totalDeductions)}</div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <AmountBlock title="Earnings" rows={v.earnings} totalLabel="Gross earnings" total={v.gross} />
        <AmountBlock
          title="Deductions"
          rows={v.deductions}
          totalLabel="Total deductions"
          total={v.totalDeductions}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FactBlock title="Attendance" rows={v.attendance} />
        <FactBlock title="Paid into" rows={v.bank} />
      </div>
    </div>
  );
}
