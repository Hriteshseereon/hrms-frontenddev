import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  History as HistoryIcon,
  Maximize2,
  Minimize2,
  Sparkles,
  SquarePen,
  WifiOff,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { usePathname, useRouter } from "@/lib/router";
import { useAgentStore } from "../store/agent-store";
import { suggestionsFor } from "../utils/suggestions";
import { Composer } from "./Composer";
import { History } from "./History";
import { Message } from "./Message";

const headerButton =
  "hover:bg-white/15 focus-visible:ring-white rounded-md p-1.5 outline-none focus-visible:ring-2";

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

function Welcome({ name, suggestions, onAsk }) {
  return (
    <div className="flex flex-col items-center px-2 py-8 text-center">
      <span className="from-primary to-gold mb-3 flex size-14 items-center justify-center rounded-2xl bg-linear-to-br text-white shadow-lg">
        <Sparkles aria-hidden className="size-7" />
      </span>
      <h3 className="text-lg font-semibold">Hello{name ? `, ${name}` : ""}</h3>
      <p className="text-muted-foreground mt-1 mb-4 text-sm">
        Ask a question and get an answer from your live HR data.
      </p>
      <ul className="w-full space-y-2">
        {suggestions.map((q) => (
          <li key={q}>
            <button
              type="button"
              onClick={() => onAsk(q)}
              className="border-border bg-card hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-ring w-full rounded-xl border px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none"
            >
              {q}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AgentPanel({ open, onOpenChange, user }) {
  const pathname = usePathname();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const {
    messages,
    busy,
    loading,
    error,
    conversationId,
    send,
    stop,
    retry,
    open: openConversation,
    newChat,
  } = useAgentStore();
  const online = useOnline();
  const input = useRef(null);
  const end = useRef(null);
  const pinned = useRef(true);

  // follow the answer while it is written, unless the reader has scrolled up
  useEffect(() => {
    if (pinned.current) end.current?.scrollIntoView({ block: "end" });
  }, [messages, showHistory, open]);

  const ask = useCallback(
    (text) => {
      pinned.current = true;
      setShowHistory(false);
      send(text, pathname);
    },
    [send, pathname],
  );
  const onRetry = useCallback((key) => retry(key, pathname), [retry, pathname]);
  const navigate = useCallback(
    (path) => {
      if (!/^\/(org|emp)\//.test(path)) return;
      router.push(path);
      onOpenChange(false);
    },
    [router, onOpenChange],
  );

  const firstName = user?.name?.split(" ")[0] ?? "";
  const suggestions = suggestionsFor(user?.role === "Employee", pathname);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <Dialog.Portal>
        <Dialog.Content
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            input.current?.focus();
          }}
          aria-describedby={undefined}
          className={cn(
            "bg-background animate-in slide-in-from-right-8 fade-in fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l shadow-2xl duration-200 outline-none motion-reduce:animate-none",
            expanded ? "sm:w-full" : "sm:w-[440px]",
          )}
        >
          <header className="from-emerald-brand-dark to-emerald-brand flex items-center gap-2 bg-linear-to-r px-3 py-2.5 text-white dark:from-[oklch(0.24_0.05_168)] dark:to-[oklch(0.34_0.07_165)]">
            <span className="flex size-8 items-center justify-center rounded-lg bg-white/15">
              <Sparkles aria-hidden className="text-gold size-4" />
            </span>
            <Dialog.Title className="mr-auto text-sm font-semibold">HRMS AI Agent</Dialog.Title>
            <button
              type="button"
              className={headerButton}
              aria-label={showHistory ? "Back to chat" : "Conversation history"}
              onClick={() => setShowHistory((v) => !v)}
            >
              {showHistory ? <ArrowLeft className="size-4" /> : <HistoryIcon className="size-4" />}
            </button>
            <button
              type="button"
              className={headerButton}
              aria-label="New conversation"
              onClick={() => {
                newChat();
                setShowHistory(false);
                input.current?.focus();
              }}
            >
              <SquarePen className="size-4" />
            </button>
            <button
              type="button"
              className={cn(headerButton, "hidden sm:block")}
              aria-label={expanded ? "Shrink panel" : "Expand to full screen"}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
            <Dialog.Close className={headerButton} aria-label="Close assistant">
              <X className="size-4" />
            </Dialog.Close>
          </header>

          {!online && (
            <p role="status" className="bg-muted flex items-center gap-2 px-3 py-1.5 text-xs">
              <WifiOff aria-hidden className="size-3.5" /> You are offline.
            </p>
          )}

          <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
            {showHistory ? (
              <History
                currentId={conversationId}
                onOpen={(id) => {
                  pinned.current = true;
                  setShowHistory(false);
                  openConversation(id);
                }}
                onDeletedCurrent={newChat}
              />
            ) : (
              <>
                <div
                  className="flex-1 space-y-4 overflow-y-auto p-3"
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                  }}
                >
                  {loading ? (
                    <div role="status" className="space-y-3" aria-label="Loading conversation">
                      {[60, 90, 75].map((w) => (
                        <div
                          key={w}
                          className="bg-muted h-4 animate-pulse rounded motion-reduce:animate-none"
                          style={{ width: `${w}%` }}
                        />
                      ))}
                    </div>
                  ) : error ? (
                    <p role="alert" className="text-muted-foreground p-6 text-center text-sm">
                      {error.message}
                    </p>
                  ) : messages.length === 0 ? (
                    <Welcome name={firstName} suggestions={suggestions} onAsk={ask} />
                  ) : (
                    messages.map((message, i) => (
                      <Message
                        key={message.key}
                        message={message}
                        isLast={i === messages.length - 1}
                        onAsk={ask}
                        onRetry={onRetry}
                        onNavigate={navigate}
                      />
                    ))
                  )}
                  <div ref={end} />
                </div>
                <Composer
                  ref={input}
                  busy={busy}
                  disabled={!online || loading}
                  onSend={ask}
                  onStop={stop}
                />
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
