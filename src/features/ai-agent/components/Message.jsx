import { memo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Database,
  Loader2,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { agentApi } from "../api/agent-api";
import { followUpsFor, sourceLabel } from "../utils/suggestions";
import { AgentChart, StatCards } from "./AgentChart";
import { Markdown } from "./Markdown";

const chip =
  "border-primary/30 hover:bg-primary/10 focus-visible:ring-ring inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs outline-none focus-visible:ring-2";
const iconButton =
  "text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring rounded p-1 outline-none focus-visible:ring-2";

function Timeline({ steps, writing }) {
  return (
    <ul className="text-muted-foreground mb-2 space-y-1 text-xs">
      {steps.map((step) => (
        <li key={step.id} className="flex items-center gap-1.5">
          {step.ok === undefined ? (
            <Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
          ) : step.ok ? (
            <Check aria-hidden className="text-primary size-3" />
          ) : (
            <X aria-hidden className="text-destructive size-3" />
          )}
          {step.label}
          {step.ok === false && <span className="sr-only">not available</span>}
        </li>
      ))}
      {writing && steps.every((s) => s.ok !== undefined) && (
        <li className="flex items-center gap-1.5">
          <Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
          {steps.length ? "Writing the answer..." : "Thinking..."}
        </li>
      )}
    </ul>
  );
}

function Sources({ sources, at }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 text-xs">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
      >
        <Database aria-hidden className="size-3" />
        Sources ({sources.length})
        <ChevronDown aria-hidden className={cn("size-3", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="bg-muted/60 mt-1 space-y-0.5 rounded-md p-2">
          {sources.map((path) => (
            <li key={path}>{sourceLabel(path)}</li>
          ))}
          {at && (
            <li className="text-muted-foreground pt-1">Read on {new Date(at).toLocaleString()}</li>
          )}
        </ul>
      )}
    </div>
  );
}

function Actions({ message }) {
  const [rating, setRating] = useState(null);
  const [copied, setCopied] = useState(false);
  const rate = async (value) => {
    setRating(value);
    try {
      await agentApi.feedback(message.id, value);
    } catch {
      setRating(null);
      toast.error("Could not save your feedback.");
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy.");
    }
  };
  return (
    <div className="mt-1 flex items-center gap-1">
      <button type="button" className={iconButton} onClick={copy} aria-label="Copy answer">
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
      {message.id && (
        <>
          <button
            type="button"
            className={cn(iconButton, rating === "up" && "text-primary")}
            onClick={() => rate("up")}
            aria-label="Good answer"
            aria-pressed={rating === "up"}
          >
            <ThumbsUp className="size-3.5" />
          </button>
          <button
            type="button"
            className={cn(iconButton, rating === "down" && "text-destructive")}
            onClick={() => rate("down")}
            aria-label="Bad answer"
            aria-pressed={rating === "down"}
          >
            <ThumbsDown className="size-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

export const Message = memo(function Message({ message, isLast, onAsk, onRetry, onNavigate }) {
  if (message.role === "user")
    return (
      <div className="bg-primary text-primary-foreground ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-sm whitespace-pre-wrap">
        <span className="sr-only">You asked: </span>
        {message.text}
      </div>
    );

  const streaming = message.status === "streaming";
  const failed = message.status === "failed" || message.status === "stopped";
  const followUps =
    isLast && message.status === "done"
      ? followUpsFor(message.sources, message.charts.length > 0)
      : [];
  return (
    <div className="text-sm" aria-busy={streaming}>
      <span className="sr-only">Assistant answered: </span>
      {(streaming || message.steps.length > 0) && (
        <Timeline steps={message.steps} writing={streaming && !message.text} />
      )}
      {message.stats.length > 0 && <StatCards stats={message.stats} />}
      {message.text && <Markdown text={message.text} />}
      {message.charts.map((chart, i) => (
        <AgentChart key={i} chart={chart} />
      ))}
      {message.navigation.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {message.navigation.map((n) => (
            <button key={n.path} type="button" className={chip} onClick={() => onNavigate(n.path)}>
              Open {n.label} <ArrowRight aria-hidden className="size-3" />
            </button>
          ))}
        </div>
      )}
      {message.status === "cut_off" && (
        <p className="text-muted-foreground mt-1 text-xs">
          The answer was cut off. Ask for less at once.
        </p>
      )}
      {failed && (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/10 mt-1 flex items-start gap-2 rounded-lg border p-2 text-xs"
        >
          <AlertTriangle aria-hidden className="text-destructive size-4 shrink-0" />
          <div className="flex-1">
            {message.status === "stopped"
              ? "Stopped. This exchange is not saved."
              : message.error?.message}
            {message.question &&
              message.error?.code !== "session" &&
              message.error?.code !== "not_configured" && (
                <button
                  type="button"
                  className="text-primary mt-1 flex items-center gap-1 font-medium"
                  onClick={() => onRetry(message.key)}
                >
                  <RotateCcw aria-hidden className="size-3" /> Try again
                </button>
              )}
          </div>
        </div>
      )}
      {message.sources.length > 0 && !streaming && (
        <Sources sources={message.sources} at={message.at} />
      )}
      {!streaming && message.text && <Actions message={message} />}
      {followUps.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {followUps.map((q) => (
            <button key={q} type="button" className={chip} onClick={() => onAsk(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
