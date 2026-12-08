// Automatic attendance lock before payroll (on by default): a month is locked at 00:00 on the chosen day of the next
// month (default the 4th: October locks on 4 November). After the lock, punches, regularisation and attendance
// corrections for that month are refused. A month can still be locked by hand before that date.
// GET / PUT /attendance/auto-lock.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarClock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import attendanceApi from "@/api/attendanceApi";

const errorText = (err) => {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  if (err?.response?.status === 404) return "the server does not have this feature yet (restart the backend)";
  return typeof detail === "string" ? detail : (err?.message ?? "Something went wrong");
};
const monthName = (period) =>
  period ? new Date(`${period}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "";
const dayLabel = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : "";

/** @param {{ canLock: boolean }} props */
export function AttendanceAutoLockCard({ canLock }) {
  const [saved, setSaved] = useState(null); // what the server holds: { enabled, day, next_lock_at, next_period }
  const [enabled, setEnabled] = useState(true);
  const [day, setDay] = useState("4");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    let alive = true;
    attendanceApi
      .getAutoLock()
      .then((res) => {
        if (!alive) return;
        setSaved(res);
        setEnabled(Boolean(res.enabled));
        setDay(String(res.day ?? 4));
      })
      .catch((err) => alive && setFailed(errorText(err)));
    return () => {
      alive = false;
    };
  }, []);

  // The lock day is picked on a calendar: the month the next lock falls in (the month after the one being locked).
  // Only the day of the month is saved, and it repeats every month, so the calendar stops at the 28th.
  const lockMonth = (() => {
    const next = saved?.next_lock_at ? String(saved.next_lock_at).slice(0, 7) : "";
    if (/^\d{4}-\d{2}$/.test(next)) return next;
    const now = new Date();
    const following = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return `${following.getFullYear()}-${String(following.getMonth() + 1).padStart(2, "0")}`;
  })();
  const dayNumber = Number(day);
  const validDay = Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 28;
  const changed = saved && (enabled !== Boolean(saved.enabled) || dayNumber !== saved.day);

  const save = async () => {
    if (!validDay) {
      toast.error("Choose a lock date between the 1st and the 28th");
      return;
    }
    setBusy(true);
    try {
      const res = await attendanceApi.putAutoLock({ enabled, day: dayNumber });
      setSaved(res);
      toast.success(
        res.enabled
          ? `Automatic lock is on: day ${res.day} of every month at 00:00`
          : "Automatic lock is off. Months are locked by hand only.",
      );
    } catch (err) {
      toast.error(`Not saved: ${errorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CalendarClock className="text-primary h-4 w-4" /> Automatic attendance lock
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Locks each month for payroll at 00:00 on the chosen day of the next month (October locks on{" "}
              {validDay ? dayNumber : 4} November). A month can also be locked by hand before that. After the lock,
              attendance corrections for that month are not allowed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={enabled} onCheckedChange={setEnabled} disabled={!canLock || !saved} />
              {enabled ? "On" : "Off"}
            </label>
            <label className="flex items-center gap-2 text-sm">
              Lock date
              <Input
                type="date"
                min={`${lockMonth}-01`}
                max={`${lockMonth}-28`}
                value={validDay ? `${lockMonth}-${String(dayNumber).padStart(2, "0")}` : ""}
                onChange={(e) => {
                  const picked = Number(String(e.target.value).slice(8, 10));
                  if (picked) setDay(String(Math.min(picked, 28)));
                }}
                disabled={!canLock || !saved}
                className="h-9 w-[170px]"
                aria-label="Date on which the previous month is locked; the same day repeats every month"
              />
            </label>
            {canLock && (
              <Button size="sm" className="bg-gradient-emerald text-white" onClick={save} disabled={busy || !changed}>
                Save
              </Button>
            )}
          </div>
        </div>
        {failed && <p className="text-destructive text-xs">Could not load the setting: {failed}</p>}
        {saved?.enabled && saved.next_lock_at && (
          <p className="text-xs">
            Next lock: <span className="font-semibold">{monthName(saved.next_period)}</span> will be locked on{" "}
            <span className="font-semibold">{dayLabel(saved.next_lock_at)}</span> at 00:00.
          </p>
        )}
        {saved && !saved.enabled && (
          <p className="text-muted-foreground text-xs">Off: months are locked only when someone locks them below.</p>
        )}
      </CardContent>
    </Card>
  );
}
