import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Monitor, RefreshCw } from "lucide-react";
import { getAdIdentity, retryAdIdentity } from "@/api/activeDirectoryApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const LABEL = {
  PENDING: "Pending",
  PROVISIONING: "Creating…",
  ACTIVE: "Active",
  FAILED: "Failed",
  DISABLED: "Disabled",
};
const TONE = {
  ACTIVE: "border-primary/30 bg-primary/10 text-primary",
  FAILED: "border-destructive/30 bg-destructive/10 text-destructive",
};
const WAITING = new Set(["PENDING", "PROVISIONING"]);
const POLL_MS = 5000;
const POLL_MAX = 24; // about two minutes

/**
 * Windows (Active Directory) ID of one employee: status, and a Retry button after a failure.
 * Shows nothing for an employee who never asked for a Windows ID (NOT_CONFIGURED) or when the call is refused,
 * so screens of companies that do not use Active Directory look exactly as before.
 */
export function AdIdentityCard({ empId }) {
  const [identity, setIdentity] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [polls, setPolls] = useState(0);

  const load = useCallback(async () => {
    try {
      setIdentity(await getAdIdentity(empId));
    } catch {
      setIdentity(null); // no permission / integration unavailable: the card stays hidden
    }
  }, [empId]);

  useEffect(() => {
    setIdentity(null);
    setPolls(0);
    if (empId) load();
  }, [empId, load]);

  // While the account is being created, read the status again every few seconds.
  const status = identity?.provisioning_status;
  useEffect(() => {
    if (!WAITING.has(status) || polls >= POLL_MAX) return undefined;
    const timer = setTimeout(async () => {
      await load();
      setPolls((n) => n + 1);
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [status, polls, load]);

  const retry = async () => {
    setRetrying(true);
    try {
      setIdentity(await retryAdIdentity(empId));
      setPolls(0);
      toast.success("Windows ID creation queued again.");
    } catch (error) {
      const detail = error?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Could not retry the Windows ID.");
    } finally {
      setRetrying(false);
    }
  };

  if (!identity || !status || status === "NOT_CONFIGURED") return null;

  const rows = [
    ["Windows username", identity.ad_username],
    ["Windows email (UPN)", identity.ad_upn || identity.ad_email],
  ].filter(([, value]) => value);

  return (
    <Card className="shadow-card" data-testid="ad-identity-card">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Monitor className="text-primary h-4 w-4" /> Windows ID (Active Directory)
          </div>
          <div className="flex items-center gap-2">
            {WAITING.has(status) && <Loader2 className="text-muted-foreground h-3.5 w-3.5 animate-spin" />}
            <Badge variant="outline" className={TONE[status] ?? ""} data-testid="ad-status">
              {LABEL[status] ?? status}
            </Badge>
            {identity.dry_run && <Badge variant="outline">Test mode</Badge>}
            {status === "FAILED" && (
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={retry} disabled={retrying}>
                <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} /> Retry
              </Button>
            )}
          </div>
        </div>
        {status === "PENDING" && (
          <p className="text-muted-foreground text-xs">
            The Windows ID is being created. The email with the login details follows shortly.
          </p>
        )}
        {status === "FAILED" && (identity.last_error || identity.last_message) && (
          <p className="text-destructive text-xs">{identity.last_error || identity.last_message}</p>
        )}
        {rows.length > 0 && (
          <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium break-all">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
