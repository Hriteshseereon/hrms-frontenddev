// A time field that always reads in 12-hour form: hour, minute and AM / PM pickers. The browser's own
// <input type="time"> follows the computer's settings and often shows 24-hour time, which is easy to misread for
// shifts (14:00 vs 2:00). The value stays "HH:MM" in 24-hour form, exactly as <input type="time"> gives it.
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

/** "14:05" -> { hour: "2", minute: "05", period: "PM" } (empty parts when there is no value). */
function split(value) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ""));
  if (!m) return { hour: "", minute: "", period: "AM" };
  const h = Number(m[1]);
  return { hour: String(h % 12 || 12), minute: m[2], period: h >= 12 ? "PM" : "AM" };
}

/** 12-hour parts -> "HH:MM" in 24-hour form. */
function join({ hour, minute, period }) {
  const h = (Number(hour || 12) % 12) + (period === "PM" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${minute || "00"}`;
}

/** "22:00" -> "10:00 PM"; "" for no value. */
export function formatAmPm(value) {
  const { hour, minute, period } = split(value);
  return hour ? `${hour}:${minute} ${period}` : "";
}

/** "10:00 PM – 6:00 AM (next day)" for a shift / break window. */
export function formatTimeRange(start, end) {
  const a = formatAmPm(start);
  const b = formatAmPm(end);
  if (!a || !b) return a || b || "—";
  const nextDay = String(end).slice(0, 5) <= String(start).slice(0, 5);
  return `${a} – ${b}${nextDay ? " (next day)" : ""}`;
}

export function AmPmTimeInput({ value, onChange, id, disabled, "aria-label": ariaLabel }) {
  const parts = split(value);
  const set = (patch) => onChange?.(join({ ...parts, hour: parts.hour || "12", ...patch }));
  return (
    <div className="flex items-center gap-1.5" id={id} aria-label={ariaLabel}>
      <Select value={parts.hour} onValueChange={(hour) => set({ hour })} disabled={disabled}>
        <SelectTrigger className="w-[68px]" aria-label="Hour">
          <SelectValue placeholder="hh" />
        </SelectTrigger>
        <SelectContent>
          {HOURS.map((h) => (
            <SelectItem key={h} value={h}>
              {h}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-muted-foreground font-semibold">:</span>
      <Select value={parts.minute} onValueChange={(minute) => set({ minute })} disabled={disabled}>
        <SelectTrigger className="w-[68px]" aria-label="Minute">
          <SelectValue placeholder="mm" />
        </SelectTrigger>
        <SelectContent className="max-h-60">
          {MINUTES.map((m) => (
            <SelectItem key={m} value={m}>
              {m}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={parts.period} onValueChange={(period) => set({ period })} disabled={disabled}>
        <SelectTrigger className="w-[72px] font-medium" aria-label="AM or PM">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="AM">AM</SelectItem>
          <SelectItem value="PM">PM</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export default AmPmTimeInput;
