// HR's side of an online candidate's offer: send the offer letter, follow the answer, check the personal details and
// documents. Also the list of those candidates on the Offers step.
import { amountTyped, groupDigits } from "@/features/recruitment/data/application-form";
import { useEffect, useState } from "react";
import { useRouter } from "@/lib/router";
import { Download, Eye, FileSignature, RefreshCw, Send, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCanScreen } from "@/features/auth/data/module-access";
import { RECRUITMENT_SCREENS } from "@/features/auth/data/rbac";
import { inr } from "@/lib/store";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import { useActiveOrgId, useOrgs } from "@/features/organization/data/group-data";
import {
  stageLabel,
  stageTone,
  useScopedApplicants,
  useScopedJobPosts,
} from "@/features/recruitment/data/recruitment-engine";
import {
  declinedOffer,
  hasOffer,
  isoDay,
  OFFER_STATUS,
  offerErrors,
  offerForm,
} from "@/features/recruitment/data/job_posting_adapter";
import { DETAIL_SECTIONS, EDUCATION_FIELDS, PREVIOUS_FIELDS } from "@/features/recruitment/data/careers_adapter";
import {
  fetchJob,
  openOfferFile,
  previewCandidateOffer,
  resendOfferLink,
  reviewOfferDetails,
  sendCandidateOffer,
  useOffer,
  useOfferOptions,
} from "@/features/recruitment/integration/useJobPostings";

/** The button of an online candidate who can be offered, or already has an offer. */
export function OfferButton({ applicant, className }) {
  const [open, setOpen] = useState(false);
  const canOn = useCanScreen();
  const canEdit = canOn(RECRUITMENT_SCREENS.offers, "Edit");
  if (!canOn(RECRUITMENT_SCREENS.offers, "View")) return null;
  if (!applicant.api || !(applicant.stage === "Finalised" || hasOffer(applicant))) return null;
  const create = applicant.stage === "Finalised";
  if (create && !canEdit) return null;
  return (
    <>
      <Button
        size="sm"
        variant={create ? "default" : "outline"}
        className={cn(create && "bg-gradient-emerald text-white", className)}
        onClick={() => setOpen(true)}
      >
        <FileSignature className="h-4 w-4" /> {create ? "Create offer letter" : "Offer & details"}
      </Button>
      {/* Mounted again after the dialog closes, so a check made there shows at once. */}
      {canEdit && applicant.stage === "Onboarding" && !open && (
        <OnboardWhenVerified applicant={applicant} className={className} />
      )}
      {open && <OfferDialog applicant={applicant} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Opens the employee onboarding form filled with this candidate's details. */
function OnboardButton({ applicant, className }) {
  const router = useRouter();
  return (
    <Button
      size="sm"
      className={cn("bg-gradient-emerald text-white", className)}
      onClick={() => router.push(`/org/employees?onboard=${encodeURIComponent(applicant.id)}`)}
    >
      <UserPlus className="h-4 w-4" /> Onboard
    </Button>
  );
}

function OnboardWhenVerified({ applicant, className }) {
  const { offer } = useOffer(applicant.id);
  return offer?.status === "verified" ? (
    <OnboardButton applicant={applicant} className={className} />
  ) : null;
}

/** Runs one server action at a time and reports how it went. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (action, done) => {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await action();
      if (done) toast.success(done);
      return result ?? true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return [busy, run];
}

function OfferDialog({ applicant: a, onClose }) {
  const { loading, offer, error, setOffer, reload } = useOffer(a.id);
  const [editing, setEditing] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Offer — {a.name}</DialogTitle>
          <DialogDescription>
            {a.jobTitle} · {a.email}
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p className="text-muted-foreground py-8 text-center text-sm">Loading the offer…</p>
        ) : error ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-destructive text-sm">{error}</p>
            <Button variant="outline" onClick={reload}>
              Try again
            </Button>
          </div>
        ) : !offer || editing ? (
          <OfferForm
            a={a}
            offer={offer}
            onCancel={offer ? () => setEditing(false) : onClose}
            onSent={(sent) => {
              setOffer(sent);
              setEditing(false);
            }}
          />
        ) : (
          <OfferSummary a={a} offer={offer} onChange={setOffer} onRevise={() => setEditing(true)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const SELECT =
  "border-input bg-background h-10 w-full rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60";
const inrText = (n) => `₹ ${Number(n).toLocaleString("en-IN")}`;

function OfferForm({ a, offer, onCancel, onSent }) {
  const me = useCurrentUser();
  const orgId = useActiveOrgId();
  const entity = useOrgs().find((o) => o.id === orgId);
  const job = useScopedJobPosts().find((j) => j.id === a.jobId);
  // The company the job post was created for (from the job post API); the workspace name only as a fallback.
  const [f, setF] = useState(() => offerForm(a, job, job?.companyName || entity?.legalName, offer));
  const [tried, setTried] = useState(false);
  const [busy, run] = useAction();
  const options = useOfferOptions(job?.companyId);
  const grade = options.grades.find((g) => g.code === f.grade);
  const structures = options.structures.filter((x) => x.grade === f.grade);
  const errors = offerErrors(f, grade);
  // A vacancy can be offered at another branch of the company. The server keeps only the work location, so the chosen
  // branch is that text.
  const branch = options.branches.find((b) => b.branch_name === f.location);
  const set = (patch) => setF((p) => ({ ...p, ...patch }));
  // The CTC is checked against the pay grade as it is typed, not only on Send.
  const ctcError = (tried || f.ctc.trim() !== "") && errors.ctc;
  const designations = options.designations.filter((d) => d.departmentId === f.departmentId);
  // A designation of the department named like the offer (or the job title) is picked for HR.
  useEffect(() => {
    const name = f.designation.trim().toLowerCase();
    const match = options.designations.find(
      (d) => d.departmentId === f.departmentId && d.name.trim().toLowerCase() === name,
    );
    if (match) setF((p) => (p.designationId ? p : { ...p, designationId: match.id }));
  }, [options.designations, f.departmentId, f.designation]);
  const [preview, setPreview] = useState(""); // blob URL of the letter being previewed
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  // A revised offer opens with its structure already chosen.
  useEffect(() => {
    if (!offer?.structure) return;
    const match = options.structures.find((x) => x.name === offer.structure && x.grade === offer.grade);
    if (match) setF((p) => (p.structureId ? p : { ...p, structureId: match.id }));
  }, [offer, options.structures]);
  // Only the job post's details carry its company: read them for a new offer whose company is not known yet.
  const jobId = a.jobId;
  useEffect(() => {
    if (offer || job?.companyName) return undefined;
    let live = true;
    fetchJob(jobId).then(
      (row) =>
        live &&
        row.companyName &&
        setF((p) => (p.company ? p : { ...p, company: row.companyName })),
      () => {}, // the field stays editable: HR can type it
    );
    return () => {
      live = false;
    };
  }, [offer, job?.companyName, jobId]);
  const showPreview = async () => {
    setTried(true);
    if (Object.keys(errors).length) return;
    const url = await run(() => previewCandidateOffer(a.id, f));
    if (url) setPreview(url);
  };
  const send = async (event) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(errors).length) return;
    const sent = await run(
      () => sendCandidateOffer(a.id, f, me.name),
      `Offer letter e-mailed to ${a.email}`,
    );
    if (sent) onSent(sent);
  };
  return (
    <form onSubmit={send} noValidate className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Box id="company" label="Company name" error={tried && errors.company}>
          <Input id="offer-company" value={f.company} readOnly disabled placeholder="Loading…" />
        </Box>
        {options.branches.length > 0 && (
          <Box id="branch" label="Branch">
            <select
              id="offer-branch"
              className={SELECT}
              value={branch?.branch_name ?? ""}
              onChange={(e) => set({ location: e.target.value })}
            >
              <option value="">No branch</option>
              {options.branches.map((b) => (
                <option key={b.id} value={b.branch_name}>
                  {b.branch_name}
                </option>
              ))}
            </select>
          </Box>
        )}
        <Box id="departmentId" label="Department" error={tried && errors.departmentId}>
          <select
            id="offer-departmentId"
            className={SELECT}
            value={f.departmentId}
            disabled={options.loading}
            onChange={(e) => set({ departmentId: e.target.value, designationId: "" })}
          >
            <option value="">
              {options.loading ? "Loading departments…" : "Select the department"}
            </option>
            {options.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Box>
        <Box id="designationId" label="Designation" error={tried && errors.designationId}>
          <select
            id="offer-designationId"
            className={SELECT}
            value={f.designationId}
            disabled={!f.departmentId || options.loading}
            onChange={(e) => set({ designationId: e.target.value })}
          >
            <option value="">
              {!f.departmentId
                ? "Select the department first"
                : options.loading
                  ? "Loading designations…"
                  : designations.length
                    ? "Select the designation"
                    : "No designations in this department"}
            </option>
            {designations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Box>
        <Box id="location" label="Work location" error={tried && errors.location}>
          <Input
            id="offer-location"
            value={f.location}
            readOnly={Boolean(branch)}
            aria-invalid={Boolean(tried && errors.location)}
            className={branch ? "opacity-60" : undefined}
            onChange={(e) => set({ location: e.target.value })}
          />
        </Box>
        <Box id="grade" label="Pay grade" error={tried && errors.grade}>
          <select
            id="offer-grade"
            className={SELECT}
            value={f.grade}
            disabled={options.loading}
            onChange={(e) => set({ grade: e.target.value, structureId: "" })}
          >
            <option value="">{options.loading ? "Loading pay grades…" : "Select the pay grade"}</option>
            {options.grades.map((g) => (
              <option key={g.code} value={g.code}>
                {g.code}
                {g.band && ` · ${g.band}`} ({inrText(g.min)} – {inrText(g.max)})
              </option>
            ))}
          </select>
        </Box>
        <Box id="structureId" label="Salary structure" error={tried && errors.structureId}>
          <select
            id="offer-structureId"
            className={SELECT}
            value={f.structureId}
            disabled={!f.grade}
            onChange={(e) => set({ structureId: e.target.value })}
          >
            <option value="">
              {!f.grade
                ? "Select the pay grade first"
                : structures.length
                  ? "Select the salary structure"
                  : "No salary structure for this grade"}
            </option>
            {structures.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Box>
        <Box id="ctc" label="Annual CTC (₹)" error={ctcError}>
          <Input
            id="offer-ctc"
            inputMode="decimal"
            value={groupDigits(f.ctc)}
            aria-invalid={Boolean(ctcError)}
            className={ctcError ? "border-destructive focus-visible:ring-destructive" : undefined}
            onChange={(e) => set({ ctc: amountTyped(e.target.value) })}
          />
          {grade && (
            <p className="text-muted-foreground text-xs">
              {grade.code} range: {inrText(grade.min)} – {inrText(grade.max)}
            </p>
          )}
        </Box>
        <Box id="joining" label="Date of joining" error={tried && errors.joining}>
          <Input
            id="offer-joining"
            type="date"
            min={isoDay()}
            value={f.joining}
            aria-invalid={Boolean(tried && errors.joining)}
            onChange={(e) => set({ joining: e.target.value })}
          />
        </Box>
        <Box id="validUntil" label="Last day to answer" error={tried && errors.validUntil}>
          <Input
            id="offer-validUntil"
            type="date"
            min={isoDay()}
            value={f.validUntil}
            aria-invalid={Boolean(tried && errors.validUntil)}
            onChange={(e) => set({ validUntil: e.target.value })}
          />
        </Box>
      </div>
      {options.error && <p className="text-destructive text-xs">{options.error}</p>}
      <p className="text-muted-foreground text-xs">
        The candidate gets an e-mail with the offer letter (PDF) and one personal link for their
        details and documents. Submitting them accepts the offer.
        {offer && " Sending again replaces the earlier offer and its link."}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={showPreview}>
          <Eye className="h-4 w-4" /> Preview letter
        </Button>
        <Button type="submit" disabled={busy} className="bg-gradient-emerald text-white">
          <Send className="h-4 w-4" /> {busy ? "Please wait…" : "Send offer letter"}
        </Button>
      </DialogFooter>
      {preview && (
        <Dialog open onOpenChange={(open) => !open && setPreview("")}>
          <DialogContent className="flex h-[92dvh] flex-col sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>Offer letter preview</DialogTitle>
              <DialogDescription>
                This is how the letter will look. Nothing is sent until you press Send offer letter.
              </DialogDescription>
            </DialogHeader>
            <iframe
              title="Offer letter preview"
              // The whole page width in view, without the thumbnail pane.
              src={`${preview}#view=FitH&navpanes=0`}
              className="min-h-0 w-full flex-1 rounded-md border"
            />
          </DialogContent>
        </Dialog>
      )}
    </form>
  );
}

function Box({ id, label, error, children }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`offer-${id}`} className="text-xs">
        {label}
      </Label>
      {children}
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}

function Rows({ rows }) {
  return (
    <dl className="divide-border grid divide-y rounded-md border text-sm">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="grid grid-cols-[40%_1fr] gap-2 px-3 py-1.5">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="font-medium break-words whitespace-pre-line">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function OfferSummary({ a, offer: o, onChange, onRevise }) {
  const me = useCurrentUser();
  const [busy, run] = useAction();
  const canOn = useCanScreen();
  const canEdit = canOn(RECRUITMENT_SCREENS.offers, "Edit");
  const open = (key, name) => run(() => openOfferFile(a.id, key, name));
  const waiting = o.status === "sent";
  const revisable = waiting || o.status === "declined";
  const linkUseful = ["sent", "accepted", "changes_requested", "submitted"].includes(o.status);
  const resend = async () => {
    const sent = await run(() => resendOfferLink(a.id, me.name), `New link e-mailed to ${o.email}`);
    if (sent) onChange(sent);
  };
  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold">Offer letter acknowledgement</h3>
      <div className="bg-muted/40 rounded-md p-3 text-sm">
        <div className="font-medium">{OFFER_STATUS[o.status] ?? o.status}</div>
        <div className="text-muted-foreground text-xs">
          Sent {o.sentOn}
          {o.respondedOn && ` · answered ${o.respondedOn}`}
          {o.signature && ` · accepted by "${o.signature}"`}
          {o.submittedOn && ` · details submitted ${o.submittedOn}`}
          {o.verifiedOn && ` · verified ${o.verifiedOn} by ${o.verifiedBy}`}
        </div>
        {o.declineReason && <div className="mt-1 text-xs">Reason: {o.declineReason}</div>}
        {o.status === "changes_requested" && o.reviewNote && (
          <div className="mt-1 text-xs">Your note: {o.reviewNote}</div>
        )}
      </div>

      <Rows
        rows={[
          ["Company", o.company],
          ["Designation", o.designation],
          ["Pay grade", o.grade],
          ["Salary structure", o.structure],
          ["Annual CTC", inr(o.ctc)],
          ["Date of joining", o.joining],
          ["Work location", o.location],
          ["Last day to answer", o.validUntil],
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => open(null, `Offer-letter-${a.code}.pdf`)}
        >
          <Download className="h-4 w-4" /> Offer letter
        </Button>
        {canEdit && linkUseful && (
          <Button size="sm" variant="outline" disabled={busy} onClick={resend}>
            <RefreshCw className="h-4 w-4" /> Resend link
          </Button>
        )}
        {canEdit && revisable && (
          <Button size="sm" variant="outline" onClick={onRevise}>
            <FileSignature className="h-4 w-4" />{" "}
            {waiting ? "Change the offer" : "Make a new offer"}
          </Button>
        )}
      </div>

      {!revisable && <Details a={a} offer={o} open={open} busy={busy} onChange={onChange} />}
      {canEdit && o.status === "verified" && (
        <DialogFooter>
          <OnboardButton applicant={a} />
        </DialogFooter>
      )}
    </div>
  );
}

/** [label, value] of a section of the candidate's form; a choice shows its words, a blank box a dash. */
const sectionRows = (section, fields) =>
  section.fields.flatMap(({ name, options }) => {
    const found = fields.find((f) => f.key === name);
    if (!found) return [];
    const words = options?.find(([value]) => value === found.value)?.[1];
    return [[found.label, words || found.value || "—"]];
  });

/** What the candidate filled in, and HR's check once it is submitted. */
function Details({ a, offer: o, open, busy, onChange }) {
  const me = useCurrentUser();
  const [rejected, setRejected] = useState({});
  const [note, setNote] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [saving, run] = useAction();
  const canOn = useCanScreen();
  const checking = o.status === "submitted" && canOn(RECRUITMENT_SCREENS.offers, "Edit");
  const review = async (action, done) => {
    const saved = await run(
      () => reviewOfferDetails(a.id, { action, note, rejected, sendEmail }, me.name),
      done,
    );
    if (saved) onChange(saved);
  };
  const askChanges = () => {
    if (Object.values(rejected).some((text) => text.trim().length < 2))
      return toast.error("Say what is wrong with each document you marked.");
    if (!note.trim() && !Object.keys(rejected).length)
      return toast.error("Write a note, or mark the documents to upload again.");
    return review("request_changes", `Changes e-mailed to ${o.email}`);
  };
  const mark = (key, on) =>
    setRejected((all) => {
      const next = { ...all };
      if (on) next[key] = "";
      else delete next[key];
      return next;
    });
  return (
    <div className="border-border space-y-4 border-t pt-4">
      <h3 className="text-sm font-semibold">
        Personal details &amp; documents (submitted separately)
      </h3>
      {DETAIL_SECTIONS.map((section) => (
        <section key={section.title} className="space-y-1.5">
          <h3 className="text-sm font-semibold">{section.title}</h3>
          <Rows rows={sectionRows(section, o.fields)} />
          {section.title === "Education" &&
            o.educations.map((e, n) => (
              <div key={e.index} className="space-y-1">
                <div className="text-xs font-semibold">Education {n + 2}</div>
                <Rows rows={EDUCATION_FIELDS.map(([k, label]) => [label, e[k] || "—"])} />
              </div>
            ))}
        </section>
      ))}

      <section className="space-y-1.5">
        <h3 className="text-sm font-semibold">Previous employment</h3>
        {o.previous.length === 0 && <p className="text-muted-foreground text-xs">None added.</p>}
        {o.previous.map((p) => (
          <Rows key={p.index} rows={PREVIOUS_FIELDS.map(([k, label]) => [label, p[k] || "—"])} />
        ))}
      </section>

      <section className="space-y-1.5">
        <h3 className="text-sm font-semibold">Documents ({o.documents.length})</h3>
        {o.documents.length === 0 && (
          <p className="text-muted-foreground text-xs">Nothing uploaded yet.</p>
        )}
        {o.documents.map((d) => (
          <div key={d.key} className="space-y-1 rounded-md border px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-medium">{d.label}</div>
                <div className="text-muted-foreground truncate text-xs">{d.file}</div>
              </div>
              <div className="flex items-center gap-2">
                {d.status !== "uploaded" && (
                  <Badge variant="outline">
                    {d.status === "approved" ? "Verified" : "To upload again"}
                  </Badge>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  aria-label={`Download ${d.label}`}
                  disabled={busy}
                  onClick={() => open(d.key, d.file)}
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
                {checking && (
                  <label className="flex items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={d.key in rejected}
                      onChange={(e) => mark(d.key, e.target.checked)}
                    />
                    Ask again
                  </label>
                )}
              </div>
            </div>
            {checking && d.key in rejected && (
              <Input
                aria-label={`What is wrong with ${d.label}`}
                placeholder="What is wrong with it?"
                maxLength={300}
                value={rejected[d.key]}
                onChange={(e) => setRejected({ ...rejected, [d.key]: e.target.value })}
              />
            )}
            {!checking && d.note && <p className="text-xs">{d.note}</p>}
          </div>
        ))}
      </section>

      {!["verified", "onboarded"].includes(o.status) && o.missing.length > 0 && (
        <p className="text-muted-foreground text-xs">Still missing: {o.missing.join(", ")}</p>
      )}

      {checking && (
        <div className="space-y-2">
          <Label htmlFor="offer-note" className="text-xs">
            Note to the candidate (when asking for changes)
          </Label>
          <Textarea
            id="offer-note"
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
            />
            E-mail the candidate when verified (changes are always e-mailed)
          </label>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={askChanges}>
              Request changes
            </Button>
            <Button
              className="bg-gradient-emerald text-white"
              disabled={saving || Object.keys(rejected).length > 0}
              onClick={() => review("verify", "Details verified")}
            >
              <ShieldCheck className="h-4 w-4" /> Verify details
            </Button>
          </DialogFooter>
        </div>
      )}
    </div>
  );
}

/** Online candidates of the Offers step: ready for an offer, offered, or onboarding. */
export function OnlineOffers() {
  const rows = useScopedApplicants().filter(
    (a) => a.api && (a.stage === "Finalised" || hasOffer(a)),
  );
  return (
    <Card className="shadow-card">
      <CardContent className="overflow-x-auto p-0">
        <div className="border-border border-b p-3 text-sm font-semibold">
          Candidates who applied online ({rows.length})
        </div>
        {rows.length === 0 ? (
          <p className="text-muted-foreground p-6 text-center text-sm">
            Candidates appear here after clearing every interview round.
          </p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-border divide-y">
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="p-3">
                    <div className="font-medium">{a.name}</div>
                    <div className="text-muted-foreground text-xs">{a.email}</div>
                  </td>
                  <td className="p-3 text-xs">{a.jobTitle}</td>
                  <td className="p-3">
                    <Badge variant="outline" className={stageTone(a.stage)}>
                      {declinedOffer(a) ? "Offer declined" : stageLabel(a.stage)}
                    </Badge>
                  </td>
                  <td className="p-3 text-right">
                    <OfferButton applicant={a} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
