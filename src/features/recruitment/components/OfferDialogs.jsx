// HR's side of an online candidate's offer: send the offer letter, follow the answer, check the personal details and
// documents. Also the list of those candidates on the Offers step.
import { useEffect, useState } from "react";
import { useRouter } from "@/lib/router";
import { Download, FileSignature, RefreshCw, Send, ShieldCheck, UserPlus } from "lucide-react";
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
import { PREVIOUS_FIELDS } from "@/features/recruitment/data/careers_adapter";
import {
  fetchJob,
  openOfferFile,
  resendOfferLink,
  reviewOfferDetails,
  sendCandidateOffer,
  useOffer,
} from "@/features/recruitment/integration/useJobPostings";

/** The button of an online candidate who can be offered, or already has an offer. */
export function OfferButton({ applicant, className }) {
  const [open, setOpen] = useState(false);
  if (!applicant.api || !(applicant.stage === "Finalised" || hasOffer(applicant))) return null;
  const create = applicant.stage === "Finalised";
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
      {applicant.stage === "Onboarding" && !open && (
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

const OFFER_BOXES = [
  ["company", "Company name"],
  ["designation", "Designation"],
  ["role", "Role"],
  ["location", "Work location"],
  ["ctc", "Annual CTC (₹)", { inputMode: "decimal" }],
  ["joining", "Date of joining", { type: "date" }],
  ["validUntil", "Last day to answer", { type: "date" }],
];

function OfferForm({ a, offer, onCancel, onSent }) {
  const me = useCurrentUser();
  const orgId = useActiveOrgId();
  const entity = useOrgs().find((o) => o.id === orgId);
  const job = useScopedJobPosts().find((j) => j.id === a.jobId);
  // The company the job post was created for (from the job post API); the workspace name only as a fallback.
  const [f, setF] = useState(() => offerForm(a, job, job?.companyName || entity?.legalName, offer));
  const [tried, setTried] = useState(false);
  const [busy, run] = useAction();
  const errors = offerErrors(f);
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
        {OFFER_BOXES.map(([key, label, props]) => (
          <div key={key} className="space-y-1">
            <Label htmlFor={`offer-${key}`} className="text-xs">
              {label}
            </Label>
            <Input
              id={`offer-${key}`}
              value={f[key]}
              min={props?.type === "date" ? isoDay() : undefined}
              aria-invalid={Boolean(tried && errors[key])}
              onChange={(e) => setF({ ...f, [key]: e.target.value })}
              {...props}
            />
            {tried && errors[key] && <p className="text-destructive text-xs">{errors[key]}</p>}
          </div>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">
        The candidate gets an e-mail with the offer letter (PDF) and one personal link for their
        details and documents. Submitting them accepts the offer.
        {offer && " Sending again replaces the earlier offer and its link."}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy} className="bg-gradient-emerald text-white">
          <Send className="h-4 w-4" /> {busy ? "Sending…" : "Send offer letter"}
        </Button>
      </DialogFooter>
    </form>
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
          ["Role", o.role],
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
        {linkUseful && (
          <Button size="sm" variant="outline" disabled={busy} onClick={resend}>
            <RefreshCw className="h-4 w-4" /> Resend link
          </Button>
        )}
        {revisable && (
          <Button size="sm" variant="outline" onClick={onRevise}>
            <FileSignature className="h-4 w-4" />{" "}
            {waiting ? "Change the offer" : "Make a new offer"}
          </Button>
        )}
      </div>

      {!revisable && <Details a={a} offer={o} open={open} busy={busy} onChange={onChange} />}
      {o.status === "verified" && (
        <DialogFooter>
          <OnboardButton applicant={a} />
        </DialogFooter>
      )}
    </div>
  );
}

/** What the candidate filled in, and HR's check once it is submitted. */
function Details({ a, offer: o, open, busy, onChange }) {
  const me = useCurrentUser();
  const [rejected, setRejected] = useState({});
  const [note, setNote] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [saving, run] = useAction();
  const checking = o.status === "submitted";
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
      <section className="space-y-1.5">
        <h3 className="text-sm font-semibold">Personal details</h3>
        <Rows rows={o.fields.map((f) => [f.label, f.value])} />
      </section>

      {o.previous.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-sm font-semibold">Previous employment</h3>
          {o.previous.map((p) => (
            <Rows key={p.index} rows={PREVIOUS_FIELDS.map(([k, label]) => [label, p[k]])} />
          ))}
        </section>
      )}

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
