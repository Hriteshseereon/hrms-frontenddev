// The steps of one request that goes through an approval flow: a dot per step, a one-line track, and the full
// trail. A step is { key, label, order, state, by?, at?, remarks? } as the approval APIs return it.
import { Check, Clock, Minus, X } from "lucide-react";
import { cn } from "@/lib/utils";

export const STEP_STATE = {
  approved: { icon: Check, text: "Approved", tone: "border-primary bg-primary text-white" },
  rejected: { icon: X, text: "Rejected", tone: "border-destructive bg-destructive text-white" },
  current: { icon: Clock, text: "Waiting for approval", tone: "border-gold bg-gold/10 text-gold" },
  waiting: { icon: null, text: "Not reached yet", tone: "border-border text-muted-foreground" },
  skipped: { icon: Minus, text: "Not needed", tone: "border-border text-muted-foreground" },
};

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

export function StepDot({ step, className }) {
  const state = STEP_STATE[step.state] ?? STEP_STATE.waiting;
  const Icon = state.icon;
  return (
    <span
      className={cn(
        "grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold",
        state.tone,
        className,
      )}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" /> : step.order}
    </span>
  );
}

/** The steps of a request in one line. */
export function StepTrack({ steps }) {
  return (
    <div className="flex items-center">
      {steps.map((step, i) => (
        <div key={step.key} className="flex items-center">
          {i > 0 && <span className="bg-border h-px w-3" />}
          <span
            title={`${step.label}: ${(STEP_STATE[step.state] ?? STEP_STATE.waiting).text}${
              step.by ? ` by ${step.by}` : ""
            }`}
          >
            <StepDot step={step} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Every step with who decided it, or who it is waiting for. `children` adds further <li> entries. */
export function StepTrail({ steps, rolesOf, children }) {
  return (
    <ol className="space-y-3">
      {steps.map((step) => (
        <li key={step.key} className="flex gap-3">
          <StepDot step={step} />
          <div className="min-w-0 text-sm">
            <div className="font-medium">{step.label}</div>
            <div className="text-muted-foreground text-xs">
              {step.by
                ? `${STEP_STATE[step.state].text} by ${step.by}${step.by_role ? ` (${step.by_role})` : ""} · ${formatDate(step.at)}`
                : step.state === "current"
                  ? `Waiting for ${rolesOf?.(step.key) || "a role to be given this step"}`
                  : (STEP_STATE[step.state] ?? STEP_STATE.waiting).text}
            </div>
            {step.remarks && <div className="mt-0.5 text-xs break-words">“{step.remarks}”</div>}
          </div>
        </li>
      ))}
      {children}
    </ol>
  );
}
