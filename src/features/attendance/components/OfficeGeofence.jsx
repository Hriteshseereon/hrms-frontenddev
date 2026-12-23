import { Loader2, LocateFixed, MapPinOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDevicePosition } from "@/hooks/use-device-position";
import {
  formatDistance,
  geofenceOn,
  geofenceState,
  punchPosition,
} from "@/features/attendance/data/geofence";
import { cn } from "@/lib/utils";

/**
 * The office geofence of a GET /attendance/today answer, for any screen with punch buttons (My Attendance, the
 * dashboard's Today card). Watches the browser position only while the company has an office location.
 * Returns { fence, retry, punchFields, where }:
 *   fence       – geofenceState(): fence.canPunch says whether the punch buttons may show
 *   punchFields – the position fields to send with punch-in / punch-out ({} when there is no geofence)
 *   where       – "45 m from the … office · accuracy ±12 m" while inside, else ""
 */
export function useOfficeGeofence(geofence) {
  const fenced = geofenceOn(geofence);
  const { position, error, retry } = useDevicePosition(fenced);
  const fence = geofenceState(geofence, position, error);
  const accuracy =
    position?.accuracy != null ? ` · accuracy ±${formatDistance(position.accuracy)}` : "";
  return {
    fence,
    retry,
    punchFields: fenced ? punchPosition(position) : {},
    where: fence.status === "inside" ? `${fence.detail}${accuracy}` : "",
  };
}

/**
 * Why the punch buttons are hidden: the device is outside the office geofence, or its position is not known yet.
 * `stacked` puts "Check again" under the text, full width (narrow cards such as the dashboard's Today card).
 */
export function GeofenceNotice({ fence, onRetry, className = "", stacked = false }) {
  // not at the office yet / only a rough position: a warning, not an error
  const warn = fence.status === "outside" || fence.status === "approximate";
  const tone = warn
    ? "border-gold/40 bg-gold/10"
    : fence.status === "locating"
      ? "border-border bg-muted/30"
      : "border-destructive/30 bg-destructive/10";
  return (
    <div
      className={cn(
        "flex gap-3 rounded-lg border p-3 text-xs",
        stacked ? "flex-col rounded-xl" : "flex-wrap items-center",
        tone,
        className,
      )}
      role="status"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {fence.status === "locating" ? (
          <Loader2 className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0 animate-spin" />
        ) : fence.status === "approximate" ? (
          <LocateFixed className="text-gold mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <MapPinOff
            className={cn("mt-0.5 h-4 w-4 shrink-0", warn ? "text-gold" : "text-destructive")}
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-medium">{fence.title}</div>
          <div className="text-muted-foreground mt-0.5">{fence.detail}</div>
        </div>
      </div>
      {fence.status !== "locating" && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={stacked ? "w-full" : ""}
          onClick={onRetry}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Check again
        </Button>
      )}
    </div>
  );
}
