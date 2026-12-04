// Public page "Acknowledge your offer letter" (/offer#<secret>) — no HRMS login. The candidate reads the offer and
// accepts or declines it. Personal details and documents are a separate page (CandidateDocumentsView).
import { useState } from "react";
import { ArrowRight, CheckCircle2, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { inr } from "@/lib/store";
import {
  documentsPage,
  Message,
  OfferPublicPage,
} from "@/features/recruitment/components/OfferPublicPage";
import {
  answerMyOffer,
  downloadMyLetter,
} from "@/features/recruitment/integration/careersIntegration";

export default function CandidateOfferView() {
  return (
    <OfferPublicPage>
      {(offer, token, show) => <Acknowledge offer={offer} token={token} onAnswered={show} />}
    </OfferPublicPage>
  );
}

function Acknowledge({ offer, token, onAnswered }) {
  const download = () =>
    downloadMyLetter(token, offer.reference).catch((err) => toast.error(err.message));
  const accepted = !["sent", "declined"].includes(offer.status);
  return (
    <>
      <Card>
        <CardContent className="space-y-3 p-4">
          <div>
            <p className="text-muted-foreground text-xs">{offer.company}</p>
            <h1 className="text-lg font-semibold">Acknowledge your offer letter</h1>
            <p className="text-sm">
              Dear {offer.name}, here are the terms of your offer for {offer.designation} (
              {offer.reference}).
            </p>
          </div>
          <dl className="divide-border divide-y rounded-md border text-sm">
            {[
              ["Company", offer.company],
              ["Designation", offer.designation],
              ["Role", offer.role],
              ["Annual CTC", inr(offer.ctc)],
              ["Date of joining", offer.joining],
              ["Work location", offer.location],
              ["Last day to answer", offer.validUntil],
            ].map(([label, value]) => (
              <div key={label} className="grid grid-cols-[40%_1fr] gap-2 px-3 py-2">
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <Button variant="outline" size="sm" onClick={download}>
            <Download className="h-4 w-4" /> Offer letter (PDF)
          </Button>
        </CardContent>
      </Card>

      {offer.canRespond && <Answer token={token} offer={offer} onAnswered={onAnswered} />}

      {accepted && (
        <Message title="You have accepted this offer">
          <CheckCircle2 className="text-primary mx-auto h-8 w-8" />
          <p className="text-sm">
            {offer.signature && `Signed as "${offer.signature}". `}Your personal details and
            documents are submitted on a separate page.
          </p>
          <Button className="bg-gradient-emerald text-white" asChild>
            <a href={documentsPage(token)}>
              Personal details &amp; documents <ArrowRight className="h-4 w-4" />
            </a>
          </Button>
        </Message>
      )}
      {offer.status === "declined" && (
        <Message title="You declined this offer">
          <XCircle className="text-muted-foreground mx-auto h-8 w-8" />
          <p className="text-sm">Thank you for letting us know. We wish you the very best.</p>
        </Message>
      )}
      {offer.status === "sent" && !offer.canRespond && (
        <Message title="This offer can no longer be answered">
          <p className="text-sm">Please contact the HR team.</p>
        </Message>
      )}
    </>
  );
}

function Answer({ token, offer, onAnswered }) {
  const [declining, setDeclining] = useState(false);
  const [signature, setSignature] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const answer = async (decision) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await answerMyOffer(token, decision, { signature, reason });
      toast.success(next.message);
      onAnswered(next);
    } catch (err) {
      toast.error(err.fields?.signature ?? err.message);
    } finally {
      setBusy(false);
    }
  };

  if (declining)
    return (
      <Card>
        <CardContent className="space-y-3 p-4">
          <h2 className="text-sm font-semibold">Decline this offer</h2>
          <Label htmlFor="reason" className="text-xs">
            Reason (optional)
          </Label>
          <Textarea
            id="reason"
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <p className="text-muted-foreground text-xs">This cannot be undone from this page.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeclining(false)}>
              Back
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => answer("decline")}>
              Confirm decline
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Your answer</h2>
        <div className="space-y-1">
          <Label htmlFor="signature" className="text-xs">
            Type your full name to sign
          </Label>
          <Input
            id="signature"
            maxLength={150}
            value={signature}
            placeholder={offer.name}
            onChange={(e) => setSignature(e.target.value)}
          />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          I have read the offer and I accept its terms.
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setDeclining(true)}>
            Decline
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            disabled={busy || !agreed || signature.trim().length < 2}
            onClick={() => answer("accept")}
          >
            <CheckCircle2 className="h-4 w-4" /> Accept offer
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
