// A time field that opens a clock: tap or drag the hand to the hour, then to the minute, and choose AM / PM.
// The value stays "HH:MM" in 24-hour form, exactly as <input type="time"> gives it.
import { useRef, useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CLOCK_FACE,
  clockAngle,
  clockLabel,
  clockValueAt,
  joinTime,
  splitTime,
} from "@/features/attendance/data/regularisation";
import { cn } from "@/lib/utils";

const SIZE = 224;
const RADIUS = 88; // of the ring of numbers
const pad = (n) => String(n).padStart(2, "0");
const nowTime = () => new Date().toTimeString().slice(0, 5);

function ClockFace({ mode, value, onPick, onDone }) {
  const face = useRef(null);
  const pick = (e) => {
    const box = face.current.getBoundingClientRect();
    onPick(clockValueAt(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2, mode));
  };
  const step = (by) => (mode === "hour" ? ((value - 1 + by + 12) % 12) + 1 : (value + by + 60) % 60);
  const angle = clockAngle(value, mode);
  return (
    <div
      ref={face}
      role="slider"
      tabIndex={0}
      aria-label={mode === "hour" ? "Hour" : "Minute"}
      aria-valuemin={mode === "hour" ? 1 : 0}
      aria-valuemax={mode === "hour" ? 12 : 59}
      aria-valuenow={value}
      className="bg-muted focus-visible:ring-ring relative mx-auto cursor-pointer touch-none rounded-full outline-none select-none focus-visible:ring-2"
      style={{ width: SIZE, height: SIZE }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pick(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pick(e)}
      onPointerUp={(e) => {
        pick(e);
        onDone();
      }}
      onKeyDown={(e) => {
        const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
        if (by) {
          e.preventDefault();
          onPick(step(by));
        } else if (e.key === "Enter") {
          e.preventDefault();
          onDone();
        }
      }}
    >
      {/* the hand: from the middle to the chosen number */}
      <div
        className="bg-primary absolute left-1/2 w-0.5 origin-bottom"
        style={{ height: RADIUS, top: SIZE / 2 - RADIUS, transform: `translateX(-50%) rotate(${angle}deg)` }}
      >
        <span className="bg-primary absolute -top-[18px] left-1/2 h-9 w-9 -translate-x-1/2 rounded-full" />
      </div>
      <span className="bg-primary absolute top-1/2 left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full" />
      {CLOCK_FACE[mode].map((n, i) => {
        const a = (i * 30 * Math.PI) / 180;
        return (
          <span
            key={n}
            className={cn(
              "pointer-events-none absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center text-sm",
              n === value ? "text-primary-foreground font-semibold" : "text-foreground",
            )}
            style={{ left: SIZE / 2 + RADIUS * Math.sin(a), top: SIZE / 2 - RADIUS * Math.cos(a) }}
          >
            {mode === "minute" ? pad(n) : n}
          </span>
        );
      })}
    </div>
  );
}

/**
 * `label` above a large time; clicking it opens the clock. `start`: the time the clock opens at when there is no
 * value yet (else now). `size="sm"`: a one-line button for a row of controls.
 */
export function ClockTimePicker({ label, value, onChange, start, invalid, disabled, placeholder = "Set time", size, className }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("hour");
  const [draft, setDraft] = useState(() => splitTime(value || start || nowTime()));
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const change = (next) => {
    if (next) {
      setDraft(splitTime(value || start || nowTime()));
      setMode("hour");
    }
    setOpen(next);
  };
  const part = (key, text) => (
    <button
      type="button"
      onClick={() => setMode(key)}
      aria-label={`Choose the ${key}`}
      aria-pressed={mode === key}
      className={cn(
        "rounded-md px-2 py-0.5 text-3xl font-semibold tabular-nums",
        mode === key ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted",
      )}
    >
      {text}
    </button>
  );
  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`${label}: ${clockLabel(value) || "not set"}`}
          className={cn(
            "border-input bg-background hover:border-primary/50 focus-visible:ring-ring border text-left outline-none focus-visible:ring-2 disabled:opacity-60",
            size === "sm" ? "flex h-8 items-center gap-2 rounded-md px-2.5 text-xs" : "w-full rounded-xl p-3",
            open && "border-primary",
            invalid && "border-destructive",
            className,
          )}
        >
          {size === "sm" ? (
            <>
              <Clock className="text-muted-foreground h-3.5 w-3.5" />
              <span className={value ? "font-medium" : "text-muted-foreground"}>{clockLabel(value) || placeholder}</span>
            </>
          ) : (
            <>
              <span className="text-muted-foreground flex items-center justify-between text-xs">
                {label} <Clock className="h-4 w-4" />
              </span>
              <span
                className={cn(
                  "mt-1 block text-xl font-semibold tabular-nums",
                  !value && "text-muted-foreground font-medium",
                )}
              >
                {clockLabel(value) || placeholder}
              </span>
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[264px] space-y-3 rounded-xl p-4" collisionPadding={8} aria-label={label}>
        <div className="flex items-center justify-between">
          <div className="flex items-center">
            {part("hour", draft.hour)}
            <span className="text-2xl font-semibold">:</span>
            {part("minute", pad(draft.minute))}
          </div>
          <div className="border-border flex flex-col overflow-hidden rounded-md border text-xs font-semibold">
            {["AM", "PM"].map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={draft.period === p}
                onClick={() => set({ period: p })}
                className={cn(
                  "px-2.5 py-1",
                  draft.period === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <ClockFace
          key={mode}
          mode={mode}
          value={draft[mode]}
          onPick={(n) => set({ [mode]: n })}
          onDone={() => mode === "hour" && setMode("minute")}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              onChange(joinTime(draft));
              setOpen(false);
            }}
          >
            Set time
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default ClockTimePicker;
