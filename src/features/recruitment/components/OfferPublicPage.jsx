// Shared frame of the two public pages of an offer (no HRMS login): the acknowledgement of the offer letter and the
// personal details and documents. Both are opened with the secret that follows the "#" of the e-mailed link.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getMyOffer } from "@/features/recruitment/integration/careersIntegration";

const secretOfLink = () => window.location.hash.replace(/^#/, "").trim();

/** The other page of the same offer. */
export const acknowledgePage = (token) => `/offer#${token}`;
export const documentsPage = (token) => `/offer/documents#${token}`;

export function Message({ title, children }) {
  return (
    <Card>
      <CardContent className="space-y-2 p-6 text-center">
        <h1 className="text-lg font-semibold">{title}</h1>
        {children}
      </CardContent>
    </Card>
  );
}

/** Loads the offer of the link and hands it to `children(offer, token, show)`; `show` replaces the offer. */
export function OfferPublicPage({ children }) {
  const [token, setToken] = useState(secretOfLink);
  useEffect(() => {
    const read = () => setToken(secretOfLink());
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return (
    <div className="bg-muted/30 min-h-dvh px-3 py-4">
      <main className="mx-auto max-w-3xl space-y-4 pb-10">
        <Loaded key={token} token={token}>
          {children}
        </Loaded>
      </main>
    </div>
  );
}

function Loaded({ token, children }) {
  const [offer, setOffer] = useState(null);
  const [error, setError] = useState(null);
  const [run, setRun] = useState(0);
  const top = useRef(null);

  useEffect(() => {
    if (!token) return undefined;
    let live = true;
    setError(null);
    getMyOffer(token).then(
      (found) => live && setOffer(found),
      (err) => live && setError(err),
    );
    return () => {
      live = false;
    };
  }, [token, run]);

  if (!token)
    return (
      <Message title="This link is not complete">
        <p className="text-sm">Please open the link from your latest e-mail from HR.</p>
      </Message>
    );
  if (error)
    return (
      <Message title={error.gone ? "This link cannot be used" : "We could not load your offer"}>
        <p className="text-sm">{error.message}</p>
        {!error.gone && (
          <Button variant="outline" onClick={() => setRun((n) => n + 1)}>
            Try again
          </Button>
        )}
      </Message>
    );
  if (!offer) return <Message title="Loading your offer…" />;

  const show = (next) => {
    const moved = next.status !== offer.status;
    setOffer(next);
    if (moved) top.current?.scrollIntoView();
  };
  return (
    <div ref={top} className="space-y-4">
      {children(offer, token, show)}
    </div>
  );
}
