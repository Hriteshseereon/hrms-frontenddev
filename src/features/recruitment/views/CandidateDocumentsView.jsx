// Public page "Personal details and documents" (/offer/documents#<secret>) — no HRMS login. The offer mail links
// here: submitting the details accepts the offer.
import { CheckCircle2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { OfferDetailsForm } from "@/features/recruitment/components/OfferDetailsForm";
import { Message, OfferPublicPage } from "@/features/recruitment/components/OfferPublicPage";

export default function CandidateDocumentsView() {
  return (
    <OfferPublicPage>
      {(offer, token, show) => <Documents offer={offer} token={token} onSaved={show} />}
    </OfferPublicPage>
  );
}

function Documents({ offer, token, onSaved }) {
  return (
    <>
      <Card>
        <CardContent className="space-y-1 p-4">
          <p className="text-muted-foreground text-xs">{offer.company}</p>
          <h1 className="text-lg font-semibold">Your personal details and documents</h1>
          <p className="text-sm">
            {offer.name} · {offer.designation} ({offer.reference})
          </p>
        </CardContent>
      </Card>

      {offer.status === "sent" && offer.canEdit && (
        <Card className="border-primary/30">
          <CardContent className="space-y-1 p-4 text-sm">
            <p className="font-semibold">Accept your offer by submitting your details</p>
            <p className="text-muted-foreground text-xs">
              Please read the offer letter attached to your e-mail. When you submit your details and
              documents to HR, you accept the offer. Last day: {offer.validUntil}.
            </p>
          </CardContent>
        </Card>
      )}

      {offer.status === "sent" && !offer.canEdit && (
        <Message title="This offer can no longer be accepted">
          <p className="text-sm">Please contact the HR team.</p>
        </Message>
      )}

      {offer.status === "changes_requested" && (
        <Card className="border-destructive/40">
          <CardContent className="space-y-1 p-4 text-sm">
            <p className="font-semibold">HR asked you to update your details</p>
            {offer.reviewNote && <p className="whitespace-pre-line">{offer.reviewNote}</p>}
            <p className="text-muted-foreground text-xs">Correct them below and submit again.</p>
          </CardContent>
        </Card>
      )}

      {offer.canEdit && (
        // A saved draft starts the form again from what the server now has.
        <OfferDetailsForm
          key={`${offer.status}-${JSON.stringify(offer.documents)}-${JSON.stringify(offer.masked)}`}
          token={token}
          offer={offer}
          onSaved={onSaved}
        />
      )}

      {offer.status === "submitted" && (
        <Message title="Your details are submitted">
          <CheckCircle2 className="text-primary mx-auto h-8 w-8" />
          <p className="text-sm">HR will check them and write to you by e-mail.</p>
        </Message>
      )}
      {offer.status === "verified" && (
        <Message title="Your documents are verified">
          <CheckCircle2 className="text-primary mx-auto h-8 w-8" />
          <p className="text-sm">HR will complete your onboarding. See you on {offer.joining}.</p>
        </Message>
      )}
      {offer.status === "declined" && (
        <Message title="You declined this offer">
          <p className="text-sm">There is nothing to submit.</p>
        </Message>
      )}
    </>
  );
}
