import { useState } from "react";
import { LocateFixed, MapPin, MapPinOff } from "lucide-react";
import { geofenceOn, geofenceState, punchPosition } from "@/features/attendance/data/geofence";
import { cn } from "@/lib/utils";

/** How long a click on Punch waits for the browser's position before saying it could not find it. */
const FIX_TIMEOUT_MS = 20000;

/**
 * One fresh look at the browser's position for a punch (the browser asks for permission the first time).
 * Resolves { position: { latitude, longitude, accuracy } | null, error: "denied" | "unavailable" | "timeout" | null }.
 */
function currentPosition() {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      resolve({ position: null, error: "unavailable" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          position: {
            latitude: p.coords.latitude,
            longitude: p.coords.longitude,
            accuracy: p.coords.accuracy,
          },
          error: null,
        }),
      (e) =>
        resolve({
          position: null,
          error: e.code === 1 ? "denied" : e.code === 3 ? "timeout" : "unavailable",
        }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: FIX_TIMEOUT_MS },
    );
  });
}

/**
 * Punching on the web against the office geofence of a GET /attendance/today answer, for any screen with punch
 * buttons (My Attendance, the dashboard's Today card). Mobile twin: hrms-mobile features/self/OfficeGeofence.jsx.
 * The buttons always show; the browser's position is read when one is clicked (nothing is watched while the page is
 * only open):
 *   const gate = usePunchGate(today?.geofence);
 *   const fields = await gate.check();      // null: not punched, gate.notice says why
 *   if (fields) attendanceApi.punchIn({ ...body, ...fields });
 * With an office location the fields are the position (the server checks it again); without one they are empty and
 * punching works as before. Returns { checking, notice, check, clear }.
 */
export function usePunchGate(geofence) {
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState(null);
  const check = async () => {
    setNotice(null);
    if (!geofenceOn(geofence)) return {};
    setChecking(true);
    try {
      const { position, error } = await currentPosition();
      const fence = geofenceState(geofence, position, error, "computer");
      if (!fence.canPunch) {
        setNotice(fence);
        return null;
      }
      return punchPosition(position);
    } finally {
      setChecking(false);
    }
  };
  return { checking, notice, check, clear: () => setNotice(null) };
}

/**
 * What the regularisation dialog asks about (GET /attendance/today answer): the open punch's out time when punched in
 * at a company with an office location (the employee cannot punch out where they are), else a day with no punch
 * (start + finish time, today by default; the date can be changed).
 */
export function regularisationTarget(today) {
  const open = today?.active_punch;
  if (!open || !geofenceOn(today?.geofence)) return { kind: "day", date: today?.date };
  const p = today.today_punches?.find((x) => x.id === open.id);
  return { punch_id: open.id, date: p?.date ?? today.date, in_time: p?.in_time, open: true };
}

/**
 * Why the last click on Punch did not punch (`notice` from usePunchGate: away from the office, the position only rough,
 * location blocked or off). Same wording as the app (shared geofence.js); clicking Punch again tries again.
 */
export function PunchNotice({ notice, className = "" }) {
  if (!notice) return null;
  // away from the office / only a rough position: a warning; location blocked or unavailable: an error
  const warn = notice.status === "outside" || notice.status === "approximate";
  const Icon = notice.status === "approximate" ? LocateFixed : warn ? MapPin : MapPinOff;
  return (
    <div
      className={cn(
        "flex gap-3 rounded-lg border p-3 text-xs",
        warn ? "border-gold/40 bg-gold/10" : "border-destructive/40 bg-destructive/10",
        className,
      )}
      role="status"
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", warn ? "text-gold" : "text-destructive")} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{notice.title}</div>
        <div className="text-muted-foreground mt-0.5">{notice.detail}</div>
      </div>
    </div>
  );
}

/**
 * "Request regularisation", under the punch buttons wherever the employee is (not in a locked month). While today's
 * request (GET /attendance/today → today_request) is pending, or once it is approved, that is shown instead.
 */
export function RegularisationLink({ today, onRequest, className = "" }) {
  if (!today || today.locked || !onRequest) return null;
  const request = today.today_request;
  if (request?.status === "PENDING")
    return (
      <p className={cn("text-muted-foreground text-center text-xs font-medium", className)}>
        Regularisation request sent · waiting for approval
      </p>
    );
  if (request?.status === "APPROVED")
    return (
      <p className={cn("text-primary text-center text-xs font-medium", className)}>
        Your regularisation for today is approved
      </p>
    );
  const ask = !geofenceOn(today.geofence)
    ? "Missed a punch?"
    : today.is_punched_in
      ? "Can't punch out?"
      : "Can't punch in?";
  return (
    <p className={cn("text-center text-xs", className)}>
      <span className="text-muted-foreground">{ask} </span>
      <button
        type="button"
        className="text-primary font-medium hover:underline"
        onClick={onRequest}
      >
        Request regularisation
      </button>
    </p>
  );
}
