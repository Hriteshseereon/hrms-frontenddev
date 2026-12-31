// The employee's own leave application (My Leave → Apply for leave). Server data only:
//   leave types + balances (from the page), reason categories and team members (GET /leave-requests/*),
//   the day count and deduction from GET /leave-requests/clubbing/preview (working days only: weekly offs and
//   holidays left out; refuses short balance, Max Consecutive and half-day mistakes),
//   submit = POST /leave-requests (multipart). Overlap and back-dating are checked here too, as the server does.
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarCheck2,
  Info,
  Loader2,
  Paperclip,
  PartyPopper,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  applyForLeave,
  loadReasonCategories,
  loadTeamMembers,
  previewLeaveClubbing,
} from "@/features/leave/data/leaveRequestAdapter";
import { BACKDATED_LIMIT_DAYS, isLop, overlapping } from "@/features/leave/data/my-leave-data";
import {
  TONES,
  errorText,
  fmtDate,
  fmtRange,
  isoOf,
  daysText,
} from "@/features/leave/components/emp-kit";
import { LeaveMailFields, mailReady } from "@/features/leave/components/LeaveMailFields";

const DAY_PARTS = ["Full day", "First half", "Second half"];
const MAX_FILES = 10;
const MAX_SIZE = 5 * 1024 * 1024;
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];

function Section({ n, title, hint, children }) {
  return (
    <section className="border-border space-y-3 rounded-2xl border p-4">
      <div className="flex items-center gap-2.5">
        <span className="bg-primary text-primary-foreground grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold">
          {n}
        </span>
        <h3 className="text-sm font-bold">{title}</h3>
        {hint && <span className="text-muted-foreground ml-auto text-xs">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Label({ children, required, htmlFor }) {
  return (
    <label htmlFor={htmlFor} className="text-muted-foreground mb-1.5 block text-xs font-semibold">
      {children}
      {required && <span className="text-destructive"> *</span>}
    </label>
  );
}

function Notice({ tone = "red", icon: Icon = AlertCircle, children }) {
  const t = TONES[tone];
  return (
    <div
      className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] font-medium ${t.soft} ${t.ink}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function ApplyLeaveForm({ types, balances, requests, holidays, steps, onDone, onCancel }) {
  const [leaveType, setLeaveType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dayPart, setDayPart] = useState("Full day");
  const [reasonCategory, setReasonCategory] = useState("");
  const [description, setDescription] = useState("");
  const [contact, setContact] = useState("");
  const [location, setLocation] = useState("");
  const [handoverTo, setHandoverTo] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");
  const [files, setFiles] = useState([]);

  const [reasons, setReasons] = useState([]);
  const [members, setMembers] = useState([]);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mail, setMail] = useState(null); // {subject, body}; null while filling the form

  useEffect(() => {
    let live = true;
    Promise.allSettled([loadReasonCategories(), loadTeamMembers()]).then(([r, m]) => {
      if (!live) return;
      if (r.status === "fulfilled") {
        setReasons(r.value);
        setReasonCategory((prev) => prev || r.value[0]?.value || "");
      }
      if (m.status === "fulfilled") setMembers(m.value);
    });
    return () => {
      live = false;
    };
  }, []);

  const half = dayPart !== "Full day";

  // Day count and deduction, from the server (300 ms after the last change; older answers are dropped).
  useEffect(() => {
    setPreview(null);
    setPreviewError("");
    if (!leaveType || !from || !to || to < from) {
      setChecking(false);
      return undefined;
    }
    let live = true;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const p = await previewLeaveClubbing({ leaveType, from, to, dayPart });
        if (live) setPreview(p);
      } catch (err) {
        if (live && err?.response?.status === 422) setPreviewError(errorText(err, ""));
      } finally {
        if (live) setChecking(false);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [leaveType, from, to, dayPart]);

  const type = types.find((t) => t.name === leaveType);
  const balance = balances.find((b) => b.key === type?.id);
  const days = preview?.days ?? null;

  const calendarDays =
    from && to && to >= from
      ? Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000) + 1
      : 0;
  const inRange = useMemo(
    () => (from && to ? holidays.filter((h) => h.from >= from && h.from <= to) : []),
    [holidays, from, to],
  );
  const skipped = days != null && !half ? Math.max(0, calendarDays - days) : 0;

  const earliest = isoOf(new Date(Date.now() - BACKDATED_LIMIT_DAYS * 86400000));
  const clash = overlapping(requests, from, to);
  const attachAfter = Number(type?.attachmentAfterDays) || 0;
  const docRequired =
    (attachAfter > 0 && days != null && days > attachAfter) || Boolean(preview?.needsDocument);
  const needsDoc = docRequired && files.length === 0;

  const problems = [
    from && to && to < from ? "The To date is before the From date." : "",
    from && from < earliest
      ? `Back-dated leave can start at most ${BACKDATED_LIMIT_DAYS} days ago (from ${fmtDate(earliest)}).`
      : "",
    clash
      ? `These dates overlap your ${clash.status.toLowerCase()} ${clash.leaveType} (${fmtRange(clash.from, clash.to)}).`
      : "",
    previewError,
    preview && days === 0
      ? "The selected dates have no working days (only weekly offs or holidays)."
      : "",
  ].filter(Boolean);

  const ready =
    leaveType &&
    from &&
    to &&
    to >= from &&
    reasonCategory &&
    description.trim() &&
    preview?.canApply &&
    days > 0 &&
    problems.length === 0 &&
    !needsDoc &&
    !checking;

  const pickFrom = (v) => {
    setFrom(v);
    if (!to || to < v || half) setTo(v);
  };
  const pickPart = (p) => {
    setDayPart(p);
    if (p !== "Full day" && from) setTo(from);
  };

  const addFiles = (e) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    const ok = picked.filter((f) => {
      if (!FILE_TYPES.includes(f.type)) {
        toast.error(`${f.name}: only PDF, JPG and PNG files.`);
        return false;
      }
      if (f.size > MAX_SIZE) {
        toast.error(`${f.name}: larger than 5 MB.`);
        return false;
      }
      return true;
    });
    setFiles((prev) => {
      const next = [...prev];
      ok.forEach((f) => {
        if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
      });
      if (next.length > MAX_FILES) toast.error(`At most ${MAX_FILES} documents.`);
      return next.slice(0, MAX_FILES);
    });
  };

  // The mail the first approvers will get, written in the employee's words.
  const writeMail = () => {
    if (!ready) return;
    setMail({
      subject: `Leave request: ${leaveType}, ${fmtRange(from, to)}`,
      body: [
        `I would like to apply for ${leaveType} for ${fmtRange(from, to)} (${daysText(days)}${half ? `, ${dayPart.toLowerCase()}` : ""}).`,
        `Reason: ${description.trim()}`,
        "Kindly review and approve my request.",
      ].join("\n\n"),
    });
  };

  const submit = async () => {
    if (!ready || !mailReady(mail)) return;
    setSubmitting(true);
    try {
      const result = await applyForLeave(
        {
          leaveType,
          from,
          to,
          dayPart,
          reasonCategory,
          description: description.trim(),
          contactDuringLeave: contact,
          locationDuringLeave: location,
          handoverTo,
          handoverNotes,
        },
        files,
        mail,
      );
      if (result?.clubbing) {
        const ids = result.clubbing.parts
          .map((p) => p.requestId)
          .filter(Boolean)
          .join(", ");
        toast.success(`Leave applied as ${result.clubbing.summary}${ids ? ` (${ids})` : ""}.`);
      } else {
        toast.success(`Leave request ${result?.id || ""} sent for approval.`);
      }
      onDone?.();
    } catch (err) {
      toast.error(errorText(err, "Could not submit the leave request."));
    } finally {
      setSubmitting(false);
    }
  };

  if (mail) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground text-sm">
          This mail goes to your first approver. You can edit it before it is sent.
        </p>
        <LeaveMailFields mail={mail} onChange={setMail} />
        <div className="border-border flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setMail(null)} disabled={submitting}>
            Back
          </Button>
          <Button onClick={submit} disabled={!ready || !mailReady(mail) || submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? "Sending…" : "Send for approval"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Section n={1} title="Leave & dates">
        <div>
          <Label required>Leave type</Label>
          {types.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No active leave types are set up for you yet.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {types.map((t) => {
                const b = balances.find((x) => x.key === t.id);
                const on = t.name === leaveType;
                const left = b?.unpaid ? "Unpaid" : b ? `${b.available} left` : "";
                const empty = b && !b.unpaid && b.available <= 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLeaveType(t.name)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition ${
                      on
                        ? "border-primary bg-primary/5 ring-primary/30 ring-2"
                        : "border-border hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold">{t.name}</span>
                      {t.code && (
                        <span className="text-muted-foreground text-[10.5px] font-bold">
                          {t.code}
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-0.5 text-xs font-semibold ${
                        empty
                          ? "text-destructive"
                          : b?.unpaid
                            ? "text-muted-foreground"
                            : "text-primary"
                      }`}
                    >
                      {left || " "}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          {types.length > 0 && types.every(isLop) && (
            <div className="mt-2">
              <Notice tone="gold" icon={Info}>
                Only unpaid Loss of Pay is set up for you. Ask HR to add paid leave types for your
                company or branch.
              </Notice>
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label required htmlFor="leave-from">
              From
            </Label>
            <Input
              id="leave-from"
              type="date"
              min={earliest}
              value={from}
              onChange={(e) => pickFrom(e.target.value)}
            />
          </div>
          <div>
            <Label required htmlFor="leave-to">
              To
            </Label>
            <Input
              id="leave-to"
              type="date"
              min={from || earliest}
              value={to}
              disabled={half}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-muted inline-flex rounded-xl p-1">
            {DAY_PARTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => pickPart(p)}
                className={`rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition ${
                  dayPart === p ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          {half && (
            <span className="text-muted-foreground text-xs">A half day is one date only.</span>
          )}
        </div>

        {from && to && to >= from && leaveType && (
          <div className="bg-muted/60 flex flex-wrap items-center gap-4 rounded-xl px-4 py-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl leading-none font-extrabold tabular-nums">
                {checking || days == null ? "…" : days}
              </span>
              <span className="text-muted-foreground text-xs font-semibold">
                working day{days === 1 ? "" : "s"}
              </span>
            </div>
            <div className="text-muted-foreground min-w-0 flex-1 text-xs">
              {fmtRange(from, to)}
              {half ? ` · ${dayPart.toLowerCase()}` : ""}
              {skipped > 0 && ` · ${daysText(skipped)} not counted (weekly off / holiday)`}
            </div>
            {balance && !balance.unpaid && days != null && (
              <div className="text-right text-xs">
                <div className="text-muted-foreground">Balance after</div>
                <div
                  className={`font-extrabold tabular-nums ${balance.available - days < 0 ? "text-destructive" : ""}`}
                >
                  {Math.max(0, balance.available - days)} of {balance.entitled}
                </div>
              </div>
            )}
          </div>
        )}

        {inRange.length > 0 && (
          <Notice tone="orange" icon={PartyPopper}>
            Includes {inRange.length === 1 ? "a holiday" : `${inRange.length} holidays`} — not
            counted:{" "}
            {inRange.map((h) => `${h.name} (${fmtDate(h.from, { short: true })})`).join(", ")}
          </Notice>
        )}

        {needsDoc && preview?.canApply && (
          // longer leave of this type needs proof: say so next to the dates, the file is attached further down
          <Notice tone="gold" icon={Info}>
            {preview.needsDocument && preview.message
              ? preview.message
              : `${leaveType} of more than ${daysText(attachAfter)} needs a supporting document, like a medical certificate. Please attach it below.`}
          </Notice>
        )}

        {preview && !preview.canApply && preview.message && (
          // not enough leave / too many days in a row: the server says why, as a note (not an error)
          <Notice tone="gold" icon={Info}>
            {preview.message}
          </Notice>
        )}

        {preview && preview.parts.length > 0 && (preview.clubbed || preview.lopDays > 0) && (
          <Notice tone="gold" icon={Info}>
            <div className="font-bold">
              {preview.clubbed
                ? `Clubbed as ${preview.summary}`
                : `Loss of Pay: ${preview.summary}`}
            </div>
            <ul className="mt-0.5 space-y-0.5 font-normal">
              {preview.parts.map((p) => (
                <li key={`${p.code}-${p.from}`}>
                  {daysText(p.days)} · {p.leaveType} · {fmtRange(p.from, p.to)}
                  {p.paid ? "" : " · unpaid"}
                </li>
              ))}
            </ul>
            {preview.clubbed && (
              <div className="mt-0.5 font-normal">One request is created per leave type.</div>
            )}
          </Notice>
        )}

        {problems.map((p) => (
          <Notice key={p}>{p}</Notice>
        ))}
      </Section>

      <Section n={2} title="Reason">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label required>Category</Label>
            <Select value={reasonCategory} onValueChange={setReasonCategory}>
              <SelectTrigger>
                <SelectValue placeholder="Select" />
              </SelectTrigger>
              <SelectContent>
                {reasons.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label required htmlFor="leave-desc">
              Description
            </Label>
            <Textarea
              id="leave-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell your approvers why you need this leave"
            />
          </div>
        </div>
      </Section>

      <Section
        n={3}
        title="While you're away"
        hint={docRequired ? "Document required" : "Optional"}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Hand over to</Label>
            <Select
              value={handoverTo}
              onValueChange={(name) => {
                setHandoverTo(name);
                const picked = members.find((m) => m.name === name);
                if (picked?.workEmail) setContact(picked.workEmail);
              }}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={members.length ? "Choose a colleague" : "No colleagues found"}
                />
              </SelectTrigger>
              <SelectContent>
                {members.length === 0 && (
                  <p className="text-muted-foreground px-2 py-1.5 text-sm">
                    No colleagues found in your company.
                  </p>
                )}
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.name}>
                    {m.name}
                    {m.designation || m.department ? ` · ${m.designation || m.department}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="leave-contact">Contact during leave</Label>
            <Input
              id="leave-contact"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Phone or e-mail"
            />
          </div>
          <div>
            <Label htmlFor="leave-notes">Handover notes</Label>
            <Input
              id="leave-notes"
              value={handoverNotes}
              onChange={(e) => setHandoverNotes(e.target.value)}
              placeholder="Open work, calls, deliverables"
            />
          </div>
          <div>
            <Label htmlFor="leave-location">Location during leave</Label>
            <Input
              id="leave-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="City / out of station"
            />
          </div>
        </div>
        <div>
          <Label required={docRequired}>Supporting documents</Label>
          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`hover:bg-muted inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed px-3 py-1.5 text-xs font-semibold ${
                needsDoc ? "border-destructive/60 text-destructive" : "border-border"
              } ${files.length >= MAX_FILES ? "pointer-events-none opacity-50" : ""}`}
            >
              <Paperclip className="h-3.5 w-3.5" /> Add file
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={addFiles}
              />
            </label>
            {files.map((f, i) => (
              <span
                key={`${f.name}-${f.size}`}
                className="bg-muted inline-flex max-w-[220px] items-center gap-1 rounded-full py-1 pr-1.5 pl-2.5 text-xs font-medium"
              >
                <span className="truncate">{f.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                  className="hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
          <p
            className={`mt-1.5 text-[11px] ${needsDoc ? "text-destructive" : "text-muted-foreground"}`}
          >
            {needsDoc
              ? "Please attach a supporting document, like a medical certificate."
              : "PDF, JPG or PNG · up to 5 MB each · 10 files"}
          </p>
        </div>
      </Section>

      <div className="bg-muted/60 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-4 py-3 text-xs">
        <CalendarCheck2 className="text-primary h-4 w-4" />
        <span className="font-semibold">Approval:</span>
        {steps.map((s, i) => (
          <span key={s.key} className="text-muted-foreground">
            {i > 0 && <span className="mr-2">→</span>}
            <span className="text-foreground font-semibold">{s.label}</span> ({s.who})
          </span>
        ))}
      </div>

      <div className="border-border flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button onClick={writeMail} disabled={!ready}>
          Next: review mail
        </Button>
      </div>
    </div>
  );
}
