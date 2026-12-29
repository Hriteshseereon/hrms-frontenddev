// The employee's regularisation request (My Attendance and the dashboard). Mobile twin: attendance/regularisation-new.
import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, Loader2, Moon, Send } from "lucide-react";
import { toast } from "sonner";
import { attendanceApi } from "@/api/attendanceApi";
import { ClockTimePicker } from "@/components/common/ClockTimePicker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { apiError } from "@/features/attendance/components/RegularisationPieces";
import {
  clockLabel,
  dayLabel,
  durationLabel,
  endsNextDay,
  toHHMM,
  workedMinutes,
} from "@/features/attendance/data/regularisation";

/** Today as YYYY-MM-DD in the browser's time zone (the latest date a request can be for). */
const todayIso = () => new Date().toLocaleDateString("en-CA");

/**
 * `target`:
 *   { punch_id, date, in_time }        – a missed punch-out: the out time (the in time can be corrected too)
 *   { punch_id, date, in_time, open }  – the open punch, when the office geofence stops the punch-out
 *   { kind: "day", date }              – a day with no punch (e.g. worked away from the office): in + out time
 * Plus a reason. "Next day" follows from the two times and can be changed. The server validates the rules.
 */
export function RegularisationDialog({ target, onClose, onDone }) {
  const addDay = target?.kind === "day";
  const punchedIn = addDay ? "" : toHHMM(target?.in_time);
  const [day, setDay] = useState("");
  const [inTime, setInTime] = useState("");
  const [outTime, setOutTime] = useState("");
  const [nextDay, setNextDay] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDay(target?.date ?? "");
    setInTime(target?.kind === "day" ? "" : toHHMM(target?.in_time));
    setOutTime("");
    setNextDay(false);
    setReason("");
    setErrors({});
  }, [target]);

  const changeTimes = (nextIn, nextOut) => {
    setInTime(nextIn);
    setOutTime(nextOut);
    setNextDay(endsNextDay(nextIn, nextOut));
    setErrors({});
  };

  const inChanged = !addDay && inTime !== punchedIn;
  const worked = workedMinutes(inTime, outTime, nextDay, !addDay && !inChanged);
  const badTimes = Boolean(inTime && outTime) && worked == null;

  const submit = async () => {
    setSaving(true);
    setErrors({});
    try {
      await attendanceApi.createRegularisation({
        ...(addDay ? { date: day } : target.punch_id ? { punch_id: target.punch_id } : { date: target.date }),
        // an unchanged in time is not sent: the punch keeps the exact time it was made at
        ...(addDay || inChanged ? { requested_in_time: inTime } : {}),
        requested_out_time: outTime,
        next_day: nextDay,
        reason: reason.trim(),
      });
      toast.success("Regularisation request sent");
      onDone?.();
      onClose();
    } catch (err) {
      const { fields, general } = apiError(err);
      if (Object.keys(fields).length) setErrors(fields);
      toast.error(general);
    } finally {
      setSaving(false);
    }
  };

  const description = addDay
    ? "Add the hours you worked on a day you could not punch."
    : target?.open
      ? "You are still punched in. Tell us when you finished work."
      : "You missed the punch-out on this day. Tell us when you finished work.";
  const timeError = errors.requested_in_time || errors.requested_out_time;
  const ready = inTime && outTime && !badTimes && reason.trim() && (!addDay || day);
  // about today: the out time cannot be later than now, so a request sent while still at work is refused
  const aboutToday = target?.open || (addDay && day === todayIso());

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md gap-5">
        <DialogHeader>
          <DialogTitle>Request regularisation</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {addDay ? (
            <div className="space-y-1.5">
              <Label htmlFor="reg-day" className="text-xs">
                Date
              </Label>
              <Input
                id="reg-day"
                type="date"
                value={day}
                max={todayIso()}
                onChange={(e) => {
                  setDay(e.target.value);
                  setErrors({});
                }}
                className={`dark:[color-scheme:dark] ${errors.date ? "border-destructive" : ""}`}
              />
            </div>
          ) : (
            <div className="bg-muted/50 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium">
              <CalendarDays className="text-muted-foreground h-4 w-4" />
              {dayLabel(target?.date)}
            </div>
          )}
          {errors.date && <p className="text-destructive -mt-2 text-xs">{errors.date}</p>}

          <div className="space-y-2">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <ClockTimePicker
                label="Punch in"
                value={inTime}
                start="09:00"
                invalid={!!errors.requested_in_time}
                onChange={(v) => changeTimes(v, outTime)}
              />
              <ArrowRight className="text-muted-foreground h-4 w-4" />
              <ClockTimePicker
                label="Punch out"
                value={outTime}
                start="18:00"
                invalid={!!errors.requested_out_time || badTimes}
                onChange={(v) => changeTimes(inTime, v)}
              />
            </div>
            {inChanged && (
              <p className="text-muted-foreground text-xs">
                You punched in at {clockLabel(punchedIn) || "another time"}. The change needs approval.
              </p>
            )}
            {timeError && <p className="text-destructive text-xs">{timeError}</p>}
            {badTimes && !timeError && (
              <p className="text-destructive text-xs">
                {nextDay
                  ? "That is more than 24 hours. Check the times, or turn off next day."
                  : "Punch out must be after punch in. Turn on next day for a night shift."}
              </p>
            )}
          </div>

          <div className="border-border divide-border divide-y rounded-xl border text-sm">
            <div className="flex items-center justify-between px-3 py-2.5">
              <span className="text-muted-foreground">Total hours</span>
              <span className="font-semibold tabular-nums">{durationLabel(worked) || "—"}</span>
            </div>
            <label className="flex cursor-pointer items-center justify-between px-3 py-2.5">
              <span className="text-muted-foreground flex items-center gap-2">
                <Moon className="h-4 w-4" /> Finished the next day (night shift)
              </span>
              <Switch
                checked={nextDay}
                onCheckedChange={(v) => {
                  setNextDay(v);
                  setErrors({});
                }}
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-reason" className="text-xs">
              Reason
            </Label>
            <Textarea
              id="reg-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                addDay
                  ? "Client visit, field work, forgot to punch…"
                  : target?.open
                    ? "Client visit, left for a meeting…"
                    : "Forgot to punch out, client site, power cut…"
              }
              className={errors.reason ? "border-destructive" : ""}
            />
            {errors.reason && <p className="text-destructive text-xs">{errors.reason}</p>}
          </div>
          {aboutToday && !timeError && (
            <p className="text-muted-foreground text-xs">
              Still working? Send this once you finish for the day: the out time can't be later than now.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving || !ready} onClick={submit}>
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
