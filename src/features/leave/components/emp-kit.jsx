// Shared look of the employee Leave and Holiday pages: the same panels, tiles and pills as the employee dashboard
// (and the mobile app), plus the date helpers both pages use. Colours are full Tailwind class strings so Tailwind keeps them.
import { Card, CardContent } from "@/components/ui/card";

export const TONES = {
  green: {
    ink: "text-emerald-700 dark:text-emerald-400",
    soft: "bg-emerald-50 dark:bg-emerald-500/15",
    fill: "bg-emerald-700 dark:bg-emerald-400",
    ring: "border-emerald-600 dark:border-emerald-400",
  },
  red: {
    ink: "text-red-600 dark:text-red-400",
    soft: "bg-red-50 dark:bg-red-500/15",
    fill: "bg-red-600 dark:bg-red-400",
    ring: "border-red-500 dark:border-red-400",
  },
  orange: {
    ink: "text-orange-700 dark:text-orange-400",
    soft: "bg-orange-50 dark:bg-orange-500/15",
    fill: "bg-orange-700 dark:bg-orange-400",
    ring: "border-orange-600 dark:border-orange-400",
  },
  blue: {
    ink: "text-blue-700 dark:text-blue-400",
    soft: "bg-blue-50 dark:bg-blue-500/15",
    fill: "bg-blue-700 dark:bg-blue-400",
    ring: "border-blue-600 dark:border-blue-400",
  },
  violet: {
    ink: "text-violet-600 dark:text-violet-400",
    soft: "bg-violet-50 dark:bg-violet-500/15",
    fill: "bg-violet-600 dark:bg-violet-400",
    ring: "border-violet-500 dark:border-violet-400",
  },
  teal: {
    ink: "text-teal-700 dark:text-teal-400",
    soft: "bg-teal-50 dark:bg-teal-500/15",
    fill: "bg-teal-700 dark:bg-teal-400",
    ring: "border-teal-600 dark:border-teal-400",
  },
  gold: {
    ink: "text-amber-700 dark:text-amber-300",
    soft: "bg-amber-50 dark:bg-amber-500/15",
    fill: "bg-amber-600 dark:bg-amber-300",
    ring: "border-amber-500 dark:border-amber-300",
  },
  slate: {
    ink: "text-slate-600 dark:text-slate-300",
    soft: "bg-slate-100 dark:bg-slate-500/20",
    fill: "bg-slate-600 dark:bg-slate-300",
    ring: "border-slate-400 dark:border-slate-400",
  },
};

/** Holiday types as the holiday adapter labels them; the same colours on the dashboard, the Holiday page and mobile. */
export const HOLIDAY_TYPES = [
  { key: "Public", label: "Public", tone: "orange" },
  { key: "State", label: "State", tone: "blue" },
  { key: "Optional", label: "Optional", tone: "violet" },
];
export const holidayTone = (type) =>
  TONES[HOLIDAY_TYPES.find((t) => t.key === type)?.tone ?? "orange"];

/** Leave request statuses (Pending, Approved, Rejected, Cancelled). A cancelled request is one the employee withdrew. */
export const LEAVE_STATUS = {
  Pending: { label: "Pending", tone: "gold" },
  Approved: { label: "Approved", tone: "green" },
  Rejected: { label: "Rejected", tone: "red" },
  Cancelled: { label: "Withdrawn", tone: "slate" },
};
export const statusOf = (s) => LEAVE_STATUS[s] ?? { label: s || "—", tone: "slate" };

/* ------------------------------------------------------------------ dates */

export const pad = (n) => String(n).padStart(2, "0");
/** Local YYYY-MM-DD (toISOString is UTC and shifts the day in India). */
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => isoOf(new Date());
export const parseIso = (s) => (s ? new Date(`${String(s).slice(0, 10)}T00:00:00`) : null);

/** "Mon, 22 Dec 2026" (year left out with `short`). */
export function fmtDate(value, { short = false, weekday = true } = {}) {
  const d = parseIso(value);
  if (!d || Number.isNaN(d.getTime())) return value ? String(value) : "—";
  return d.toLocaleDateString("en-GB", {
    weekday: weekday ? "short" : undefined,
    day: "numeric",
    month: "short",
    year: short ? undefined : "numeric",
  });
}

/** "Mon, 22 Dec → Wed, 24 Dec 2026", or one date when from = to. */
export function fmtRange(from, to) {
  if (!from) return "—";
  if (!to || to === from) return fmtDate(from);
  const sameYear = String(from).slice(0, 4) === String(to).slice(0, 4);
  return `${fmtDate(from, { short: sameYear })} → ${fmtDate(to)}`;
}

/** Days from today to `iso` (negative = past). */
export function dayDiff(iso) {
  const d = parseIso(iso);
  if (!d) return 0;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d - start) / 86400000);
}

export function whenText(diff) {
  if (diff < 0) return "Passed";
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff < 7) return `In ${diff} days`;
  if (diff < 60) return `In ${Math.round(diff / 7)} wk${Math.round(diff / 7) === 1 ? "" : "s"}`;
  return `In ${Math.round(diff / 30)} months`;
}

export const daysText = (n) => {
  const v = Number(n) || 0;
  return `${Number.isInteger(v) ? v : v.toFixed(1)} day${v === 1 ? "" : "s"}`;
};

/** The server's message ({"detail": "…"} or a 422 list), else the fallback. */
export function errorText(err, fallback) {
  const d = err?.response?.data?.detail;
  if (typeof d === "string" && d) return d;
  if (Array.isArray(d) && d[0]?.msg) return String(d[0].msg).replace(/^Value error, /, "");
  return err?.userMessage || fallback;
}

/* ------------------------------------------------------------------ pieces */

/** A dashboard panel: title, optional subtitle, optional right-hand action (a link or button). */
export function Panel({ title, subtitle, action, className = "", bodyClassName = "", children }) {
  return (
    <Card className={`shadow-card flex flex-col rounded-2xl ${className}`}>
      <CardContent className={`flex flex-1 flex-col p-5 ${bodyClassName}`}>
        {(title || action) && (
          <div className="mb-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              {title && <h2 className="text-[15px] font-bold">{title}</h2>}
              {subtitle && <p className="text-muted-foreground mt-0.5 text-xs">{subtitle}</p>}
            </div>
            {action}
          </div>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

/** A number tile (as on the dashboard): label + tinted icon, big number, optional bar and note. */
export function StatTile({
  icon: Icon,
  tone = "slate",
  label,
  value,
  unit,
  ratio,
  note,
  onClick,
  active,
}) {
  const t = TONES[tone];
  const shown = value != null && value !== "";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`bg-background flex w-full flex-col gap-1 rounded-2xl border p-3 text-left transition ${
        active ? `${t.ring} border-[1.5px]` : "border-border"
      } ${onClick ? "hover:border-primary/40 cursor-pointer" : ""}`}
    >
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">{label}</span>
        {Icon && (
          <span
            className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full ${t.soft} ${t.ink}`}
          >
            <Icon className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
      <div className={`truncate text-2xl font-extrabold tracking-tight tabular-nums ${t.ink}`}>
        {shown ? value : "—"}
        {shown && unit ? <span className="text-[12.5px] font-bold"> {unit}</span> : null}
      </div>
      {ratio != null ? (
        <div className="bg-muted h-[5px] overflow-hidden rounded-full">
          <div
            className={`h-full rounded-full ${t.fill}`}
            style={{ width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%` }}
          />
        </div>
      ) : null}
      {note ? (
        <div className="text-muted-foreground truncate text-[11px] font-medium">{note}</div>
      ) : null}
    </Tag>
  );
}

/** A soft filled pill with a dot (status) or plain (tag). */
export function Pill({ tone = "slate", dot = false, children, className = "" }) {
  const t = TONES[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap ${t.soft} ${t.ink} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${t.fill}`} />}
      {children}
    </span>
  );
}

/** `label` replaces the status word, e.g. "Cancelled" for an approved leave the employee cancelled. */
export function StatusPill({ status, label }) {
  const s = statusOf(status);
  return (
    <Pill tone={s.tone} dot>
      {label || s.label}
    </Pill>
  );
}

/** Filter chips with counts, e.g. All 12 · Pending 2 · Approved 8. */
export function FilterChips({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            onClick={() => onChange(o.key)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${
              on
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            {o.label}
            {o.count != null && (
              <span
                className={`rounded-full px-1.5 text-[11px] tabular-nums ${
                  on ? "bg-white/20" : "bg-muted"
                }`}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** A date block: day number over the short weekday, in a tone. */
export function DateChip({ iso, tone = "orange", size = 42 }) {
  const t = TONES[tone];
  const d = parseIso(iso);
  return (
    <div
      style={{ width: size, height: size }}
      className={`grid shrink-0 place-content-center rounded-xl text-center ${t.soft} ${t.ink}`}
    >
      <div className="text-[15px] leading-none font-extrabold">{d ? d.getDate() : "—"}</div>
      <div className="mt-0.5 text-[9px] font-bold uppercase">
        {d ? d.toLocaleDateString("en-GB", { month: "short" }) : ""}
      </div>
    </div>
  );
}

/** Ring of a share (0–1) with content in the middle. */
export function Ring({ ratio, size = 88, children }) {
  const r = 40;
  const length = 2 * Math.PI * r;
  const share = Math.min(1, Math.max(0, ratio || 0));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-muted" />
        {share > 0 && (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - share)}
            className="stroke-primary"
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
    </div>
  );
}

/** An empty or loading block inside a panel. */
export function EmptyNote({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
      {Icon && (
        <span className="bg-muted text-muted-foreground grid h-11 w-11 place-items-center rounded-full">
          <Icon className="h-5 w-5" />
        </span>
      )}
      {title && <div className="text-sm font-semibold">{title}</div>}
      {children && <div className="text-muted-foreground max-w-sm text-xs">{children}</div>}
    </div>
  );
}
