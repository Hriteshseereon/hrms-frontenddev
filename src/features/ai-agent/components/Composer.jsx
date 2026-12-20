import { forwardRef, useState } from "react";
import { Send, Square } from "lucide-react";

export const Composer = forwardRef(function Composer({ busy, disabled, onSend, onStop }, ref) {
  const [text, setText] = useState("");
  const submit = (event) => {
    event?.preventDefault();
    if (!text.trim() || busy || disabled) return;
    onSend(text);
    setText("");
  };
  return (
    <form onSubmit={submit} className="border-t p-3">
      <div className="border-input bg-background focus-within:ring-ring flex items-end gap-2 rounded-xl border p-1.5 focus-within:ring-2">
        <textarea
          ref={ref}
          rows={Math.min(5, text.split("\n").length)}
          maxLength={4000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
          }}
          aria-label="Ask a question about your HR data"
          placeholder="Ask about your HR data..."
          className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none"
        />
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop answering"
            className="bg-muted hover:bg-muted/70 flex size-9 shrink-0 items-center justify-center rounded-lg"
          >
            <Square className="size-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={disabled || !text.trim()}
            aria-label="Send"
            className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-lg disabled:opacity-40"
          >
            <Send className="size-4" />
          </button>
        )}
      </div>
      <p className="text-muted-foreground mt-1 text-[11px]">
        It can be wrong. Check important figures on the screen itself.
      </p>
    </form>
  );
});
