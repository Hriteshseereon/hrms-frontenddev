import { lazy, Suspense, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import { tokenStore } from "@/services/api/token-store";
import { useAgentStore } from "../store/agent-store";

const AgentPanel = lazy(() => import("./AgentPanel"));

/** The floating button. The panel's code is downloaded the first time it is opened. */
export function AgentLauncher() {
  const user = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const onKey = (event) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "j"
      ) {
        event.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // signing out empties the panel, so the next person never sees these answers
  useEffect(
    () =>
      tokenStore.subscribe(() => {
        if (!tokenStore.getAccess()) useAgentStore.getState().reset();
      }),
    [],
  );

  useEffect(() => {
    if (!open) return;
    setLoaded(true);
    useAgentStore.getState().claim(user.id);
  }, [open, user.id]);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open HRMS AI Agent"
          title="HRMS AI Agent (Ctrl+J)"
          className="from-emerald-brand-dark to-emerald-brand ring-gold/60 focus-visible:ring-ring fixed right-4 bottom-4 z-40 flex size-14 items-center justify-center rounded-full bg-linear-to-br text-white shadow-xl ring-2 transition-transform outline-none hover:scale-105 focus-visible:ring-4 motion-reduce:transition-none motion-reduce:hover:scale-100 md:right-6 md:bottom-6 print:hidden"
        >
          <Sparkles aria-hidden className="text-gold size-6" />
        </button>
      )}
      {loaded && (
        <Suspense fallback={null}>
          <AgentPanel open={open} onOpenChange={setOpen} user={user} />
        </Suspense>
      )}
    </>
  );
}
