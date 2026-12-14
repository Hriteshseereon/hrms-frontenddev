import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  UserCircle,
  KeyRound,
  ShieldAlert,
  Trash2,
  Monitor,
  History,
  IdCard,
  Contact,
  Loader2,
  Pencil,
} from "lucide-react";
import { Camera, UserCircle, KeyRound, ShieldAlert, IdCard, Loader2, Pencil, Contact } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import { useLogins } from "@/features/auth/data/rbac-store";
import { useTenantUsers } from "@/features/auth/data/tenant-users";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { MyRecord } from "@/features/employees/components/MyRecord";
import { EditProfileDialog } from "@/features/employees/components/EditProfileDialog";
import { DataTable } from "@/features/employees/components/EmployeeDetail";
import { initials } from "@/features/employees/data/employee-directory";
import { useCurrentEmployee } from "@/features/auth/data/emp-session";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { ScrollTabsList } from "@/components/common/ScrollTabs";
import {
  changeMyPassword,
  deleteMyPhoto,
  downloadMyIdCard,
  downloadMyVisitingCard,
  getLoginHistory,
  getMe,
  getMySecurity,
  getPasswordPolicy,
  parseApiError,
  replaceTokens,
  revokeMySession,
  revokeOtherSessions,
  signOutAndRedirect,
  uploadMyPhoto,
} from "@/api/meApi";
import { blobErrorMessage, resolveApiUrl, saveBlobResponse } from "@/api/employeeApi";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const fmtDateTime = (v) => (v ? new Date(v).toLocaleString() : "—");

/** True while the signed-in account still has to replace a temporary / admin-reset password (local fallback when /me is unavailable). */
import { useSessionStore } from "@/features/auth/data/session-store";
function usePasswordResetPending(userId) {
  const logins = useLogins();
  const tenants = useTenantUsers();
  return !!logins[userId]?.mustReset || tenants.some((t) => t.user.id === userId && t.forceChange);
}

/** GET /me — header identity, photo and the must-change-password flag. */
function useMeProfile() {
  const [profile, setProfile] = useState(null);
  const reload = useCallback(async () => {
    try {
      setProfile(await getMe());
    } catch {
      // the header falls back to the session identity
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return [profile, reload];
}

function EmpProfile() {
  const fallback = useCurrentEmployee();
  const user = useCurrentUser();
  const [profile, reloadProfile] = useMeProfile();
  const fileRef = useRef(null);
  const retried = useRef(false);
  const localMustReset = usePasswordResetPending(user.id);
  const mustReset = profile ? !!profile.must_change_password : localMustReset;
  const [busy, setBusy] = useState(false);
  // Edit profile: saving remounts My record (recordKey) so it shows the new values.
  const [editing, setEditing] = useState(null); // the Edit profile tab to open, null = closed
  const [recordKey, setRecordKey] = useState(0);
  // Login redirects "must change password" users here — open the Sign-in & security tab for them.
  const [tab, setTab] = useState("record");
  useEffect(() => {
    if (mustReset) setTab("security");
  }, [mustReset]);

  const name = profile?.full_name || fallback.name;
  const photo = resolveApiUrl(profile?.profile_photo_url);
  // GET /me answers employee_id: null for a login with no employee record. Edit, ID card and photo all write to that
  // record, so they are hidden (My record explains why). Until /me answers they stay, as before.
  const linked = !profile || !!profile.employee_id;

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP image");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("The photo must be 2 MB or smaller");
      return;
    }
    setBusy(true);
    try {
      await uploadMyPhoto(file);
      retried.current = false;
      await reloadProfile();
      toast.success("Profile picture updated");
    } catch (err) {
      const { fields, general } = parseApiError(err);
      toast.error(fields.photo || general);
    } finally {
      setBusy(false);
    }
  }

  // Own visiting card (PDF, front + back): shown here only, never to other employees.
  const [visitingBusy, setVisitingBusy] = useState(false);
  async function onDownloadVisitingCard() {
    setVisitingBusy(true);
    try {
      const response = await downloadMyVisitingCard();
      saveBlobResponse(response, `Visiting_Card_${profile?.employee_code || "employee"}.pdf`);
      toast.success("Visiting card downloaded");
    } catch (err) {
      toast.error(await blobErrorMessage(err, "Could not download your visiting card."));
    } finally {
      setVisitingBusy(false);
    }
  }

  // Own ID card (PDF, front + back) in the company's logo and colour.
  const [cardBusy, setCardBusy] = useState(false);
  async function onDownloadIdCard() {
    setCardBusy(true);
    try {
      const response = await downloadMyIdCard();
      saveBlobResponse(response, `ID_Card_${profile?.employee_code || "employee"}.pdf`);
      toast.success("ID card downloaded");
    } catch (err) {
      toast.error(await blobErrorMessage(err, "Could not download your ID card."));
    } finally {
      setCardBusy(false);
    }
  }

  // The signed photo URL expires (~15 min): when the image fails to load, refetch /me once for a fresh one.
  const onPhotoStatus = (status) => {
    if (status === "error" && !retried.current) {
      retried.current = true;
      reloadProfile();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My Profile</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Your record and sign-in settings. You can update everything except your job details, which
          HR keeps.
        </p>
      </div>

      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-center gap-5 p-5">
          <div className="relative">
            <Avatar className="border-border h-20 w-20 border">
              {photo && (
                <AvatarImage src={photo} alt={name} onLoadingStatusChange={onPhotoStatus} />
              )}
              <AvatarFallback className="bg-muted text-foreground text-xl font-semibold">
                {initials(name)}
              </AvatarFallback>
            </Avatar>
            {linked && (
              <button
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="bg-background border-border text-foreground hover:bg-muted absolute -right-1 -bottom-1 grid h-8 w-8 place-items-center rounded-full border shadow-sm"
                aria-label="Change profile picture"
              >
                <Camera className="h-4 w-4" />
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={onPick}
            />
          </div>
          <div>
            <div className="text-lg font-semibold">{name}</div>
            <div className="text-muted-foreground text-sm">
              {[
                profile?.designation || fallback.role,
                profile?.department || fallback.dept,
                profile?.branch_name || fallback.branch,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
            <div className="text-muted-foreground mt-0.5 text-xs">
              {[profile?.email || fallback.email, profile?.phone || fallback.phone]
                .filter(Boolean)
                .join(" · ")}
              {profile?.employee_code ? ` · ${profile.employee_code}` : ""}
            </div>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {linked && (
              <Button variant="outline" size="sm" onClick={() => setEditing("personal")}>
                <Pencil className="h-4 w-4" /> Edit profile
              </Button>
            )}
            <Button variant="outline" size="sm" disabled={cardBusy} onClick={onDownloadIdCard}>
              {cardBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <IdCard className="h-4 w-4" />
              )}{" "}
              Download ID card
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={visitingBusy}
              onClick={onDownloadVisitingCard}
            >
              {visitingBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Contact className="h-4 w-4" />
              )}{" "}
              Download visiting card
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <Camera className="h-4 w-4" /> Change photo
            </Button>
            {photo && (
              <Button variant="outline" size="sm" disabled={busy} onClick={onRemove}>
                <Trash2 className="h-4 w-4" /> Remove
              </Button>
            )}
          </div>
              </Button>
              <Button variant="outline" size="sm" disabled={cardBusy} onClick={onDownloadIdCard}>
                {cardBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <IdCard className="h-4 w-4" />
                )}{" "}
                Download ID card
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={visitingBusy}
                onClick={onDownloadVisitingCard}
              >
                {visitingBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Contact className="h-4 w-4" />
                )}{" "}
                Download visiting card
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
              >
                <Camera className="h-4 w-4" /> Change photo
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <ScrollTabsList>
          <TabsTrigger value="record">
            <UserCircle className="h-4 w-4" /> My record
          </TabsTrigger>
          <TabsTrigger value="security">
            <KeyRound className="h-4 w-4" /> Sign-in & security
            {mustReset && (
              <span
                className="bg-destructive ml-1 h-2 w-2 rounded-full"
                aria-label="action required"
              />
            )}
          </TabsTrigger>
        </ScrollTabsList>
        <TabsContent value="record" className="pt-4">
          <MyRecord key={recordKey} />
        </TabsContent>
        <TabsContent value="security" className="space-y-4 pt-4">
          <SecurityCard mustReset={mustReset} onChanged={reloadProfile} />
          <SessionsCard />
        </TabsContent>
      </Tabs>

      <EditProfileDialog
        open={!!editing}
        employeeId={profile?.employee_id}
        tab={editing ?? "personal"}
        onClose={() => setEditing(null)}
        onSaved={() => {
          reloadProfile();
          setRecordKey((k) => k + 1);
        }}
      />
    </div>
  );
}

/** Rules text + live check, both driven by GET /auth/password-policy. */
function policyHint(p) {
  if (!p) return "";
  const parts = [
    p.require_upper && "an uppercase letter",
    p.require_lowercase && "a lowercase letter",
    p.require_number && "a number",
    p.require_symbol && "a symbol",
  ].filter(Boolean);
  return `Minimum ${p.min_length} characters${parts.length ? ` with ${parts.join(", ")}` : ""}.`;
}
function policyError(p, pw) {
  if (!p || !pw) return "";
  if (pw.length < p.min_length) return `Use at least ${p.min_length} characters.`;
  if (p.require_upper && !/[A-Z]/.test(pw)) return "Add an uppercase letter.";
  if (p.require_lowercase && !/[a-z]/.test(pw)) return "Add a lowercase letter.";
  if (p.require_number && !/[0-9]/.test(pw)) return "Add a number.";
  if (p.require_symbol && !/[^A-Za-z0-9]/.test(pw)) return "Add a symbol.";
  return "";
}

function PwField({ label, value, onChange, error, disabled }) {
  return (
    <div className="space-y-1">
      <Label className="text-muted-foreground text-xs">{label}</Label>
      <Input
        type="password"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`h-9 ${error ? "border-destructive" : ""}`}
      />
      {error && <p className="text-destructive text-[11px]">{error}</p>}
    </div>
  );
}

/** Self-service password change: POST /auth/change-password (tokens are replaced on success). */
function SecurityCard({ mustReset = false, onChanged }) {
  const user = useCurrentUser();
  const [policy, setPolicy] = useState(null);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState({});
  const [locked, setLocked] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getPasswordPolicy()
      .then(setPolicy)
      .catch(() => {});
  }, []);

  const liveNew = policyError(policy, next);
  const liveConfirm =
    confirm && next !== confirm ? "New password and confirmation do not match." : "";

  const submit = async () => {
    const local = {
      ...(liveNew ? { new_password: liveNew } : {}),
      ...(liveConfirm ? { confirm_password: liveConfirm } : {}),
    };
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const res = await changeMyPassword({
        current_password: cur,
        new_password: next,
        confirm_password: confirm,
      });
      replaceTokens(res ?? {}); // every other device was signed out — keep this one signed in
      toast.success(res?.message || "Password updated.");
      setCur("");
      setNext("");
      setConfirm("");
      onChanged?.();
      // Admins were sent here to replace a temporary password: take them back to their portal, reloaded with the new token.
      if (mustReset && useSessionStore.getState().redirectPortal === "org") {
        window.location.assign("/org/dashboard");
      }
    } catch (err) {
      const { status, fields, general } = parseApiError(err);
      if (status === 429) {
        setLocked(fields.current_password || general);
      } else if (Object.keys(fields).length) {
        setErrors(fields);
      } else {
        toast.error(general);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-3 p-5">
        {mustReset && (
          <div className="border-border bg-muted/50 flex items-start gap-2 rounded-lg border p-3 text-xs">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              You signed in with a temporary password. Enter it as the current password and set a
              new one now — the reminder clears as soon as the change is saved.
            </span>
          </div>
        )}
        {locked && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border p-3 text-xs">
            {locked}
          </div>
        )}
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-[220px]">
            <h3 className="text-sm font-semibold">Change password</h3>
            <div className="text-muted-foreground mt-1 text-xs">
              Login {user.email} · {user.role}. {policyHint(policy)}
            </div>
          </div>
          <div className="ml-auto grid grid-cols-1 items-start gap-2 sm:grid-cols-4">
            <PwField
              label="Current password"
              value={cur}
              onChange={setCur}
              error={errors.current_password}
              disabled={!!locked}
            />
            <PwField
              label="New password"
              value={next}
              onChange={setNext}
              error={errors.new_password || liveNew}
              disabled={!!locked}
            />
            <PwField
              label="Confirm"
              value={confirm}
              onChange={setConfirm}
              error={errors.confirm_password || liveConfirm}
              disabled={!!locked}
            />
            <Button
              className="mt-5 h-9"
              disabled={!cur || !next || !confirm || saving || !!locked}
              onClick={submit}
            >
              {saving ? "Saving…" : "Change password"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** GET /me/security (password age, last login, active devices) + GET /me/login-history. MFA stays hidden unless enabled. */
function SessionsCard() {
  const [sec, setSec] = useState(null);
  const [history, setHistory] = useState([]);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    const [s, h] = await Promise.allSettled([getMySecurity(), getLoginHistory(10)]);
    if (s.status === "fulfilled") setSec(s.value);
    if (h.status === "fulfilled")
      setHistory(Array.isArray(h.value) ? h.value : (h.value?.items ?? []));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const signOutDevice = async (session) => {
    setBusyId(session.id);
    try {
      await revokeMySession(session.id);
      if (session.current) {
        signOutAndRedirect();
        return;
      }
      toast.success("Device signed out");
      await load();
    } catch (err) {
      toast.error(parseApiError(err).general);
    } finally {
      setBusyId(null);
    }
  };

  const signOutOthers = async () => {
    setBusyId("others");
    try {
      await revokeOtherSessions();
      toast.success("Signed out of all other devices");
      await load();
    } catch (err) {
      toast.error(parseApiError(err).general);
    } finally {
      setBusyId(null);
    }
  };

  if (!sec && !history.length) return null;
  const sessions = sec?.active_sessions ?? [];

  return (
    <>
      {sec && (
        <Card className="shadow-card">
          <CardContent className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Login email", sec.login_email],
                ["Password last changed", fmtDateTime(sec.password_last_changed_at)],
                [
                  "Password expires",
                  sec.password_expires_at ? fmtDateTime(sec.password_expires_at) : "Never",
                ],
                [
                  "Last sign-in",
                  `${fmtDateTime(sec.last_login_at)}${sec.last_login_ip ? ` · ${sec.last_login_ip}` : ""}`,
                ],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="text-muted-foreground text-xs">{k}</div>
                  <div className="mt-0.5 font-medium break-words">{v || "—"}</div>
                </div>
              ))}
            </div>
            {sec.mfa?.enabled && (
              <div className="text-xs">
                Two-step verification is on{sec.mfa.method ? ` (${sec.mfa.method})` : ""}.
              </div>
            )}
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">Active sessions</h3>
                {sessions.some((s) => !s.current) && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busyId === "others"}
                    onClick={signOutOthers}
                  >
                    Sign out all other devices
                  </Button>
                )}
              </div>
              <DataTable
                head={["Device", "Browser", "IP", "Location", "Last active", ""]}
                rows={sessions.map((s) => [
                  <span key="d">
                    {s.device || "—"}
                    {s.current && (
                      <span className="bg-muted text-muted-foreground ml-2 rounded px-1.5 py-0.5 text-[10px]">
                        This device
                      </span>
                    )}
                  </span>,
                  s.browser || "—",
                  s.ip || "—",
                  s.location || "—",
                  fmtDateTime(s.last_active_at),
                  <Button
                    key="o"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={busyId === s.id}
                    onClick={() => signOutDevice(s)}
                  >
                    Sign out
                  </Button>,
                ])}
              />
            </div>
          </CardContent>
        </Card>
      )}
      {history.length > 0 && (
        <Card className="shadow-card">
          <CardContent className="space-y-3 p-5">
            <h3 className="text-sm font-semibold">Recent sign-in activity</h3>
            <DataTable
              head={["When", "IP", "Device", "Result"]}
              rows={history.map((h) => [
                fmtDateTime(h.at),
                h.ip || "—",
                h.device || "—",
                <span
                  key="s"
                  className={h.status === "success" ? "text-muted-foreground" : "text-destructive"}
                >
                  {h.status === "success" ? "Success" : "Failed"}
                </span>,
              ])}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}

export default EmpProfile;
