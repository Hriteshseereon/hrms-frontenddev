import { useCallback, useEffect, useState } from "react";
import { Check, MessageSquare, Pencil, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import { agentApi } from "../api/agent-api";

const iconButton = "text-muted-foreground hover:text-foreground hover:bg-muted rounded p-1.5";

export function History({ currentId, onOpen, onDeletedCurrent }) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async (term) => {
    try {
      setItems(await agentApi.list(term));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(search), 250);
    return () => clearTimeout(timer);
  }, [search, load]);

  const run = async (action, message) => {
    try {
      await action();
      await load(search);
    } catch {
      toast.error(message);
    }
  };

  const rename = (event) => {
    event.preventDefault();
    const { id, title } = editing;
    setEditing(null);
    if (title.trim())
      run(() => agentApi.rename(id, title.trim()), "Could not rename the conversation.");
  };

  const remove = (id) =>
    run(async () => {
      await agentApi.remove(id);
      if (id === currentId) onDeletedCurrent();
    }, "Could not delete the conversation.");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
      <label className="relative block">
        <span className="sr-only">Search conversations</span>
        <Search aria-hidden className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search conversations"
          className="border-input bg-background focus-visible:ring-ring w-full rounded-lg border py-2 pr-3 pl-8 text-sm outline-none focus-visible:ring-2"
        />
      </label>
      <div className="flex-1 overflow-y-auto">
        {failed ? (
          <p role="alert" className="text-muted-foreground p-4 text-center text-sm">
            Could not load your conversations.{" "}
            <button type="button" className="text-primary font-medium" onClick={() => load(search)}>
              Try again
            </button>
          </p>
        ) : items === null ? (
          <p role="status" className="text-muted-foreground p-4 text-center text-sm">
            Loading...
          </p>
        ) : items.length === 0 ? (
          <p className="text-muted-foreground p-4 text-center text-sm">No conversations found.</p>
        ) : (
          <ul className="space-y-1">
            {items.map((c) => (
              <li key={c.id} className="hover:bg-muted/60 flex items-center gap-1 rounded-lg px-1">
                {editing?.id === c.id ? (
                  <form onSubmit={rename} className="flex flex-1 items-center gap-1 py-1">
                    <input
                      autoFocus
                      aria-label="Conversation title"
                      maxLength={160}
                      value={editing.title}
                      onChange={(e) => setEditing({ id: c.id, title: e.target.value })}
                      className="border-input bg-background min-w-0 flex-1 rounded border px-2 py-1 text-sm"
                    />
                    <button type="submit" className={iconButton} aria-label="Save title">
                      <Check className="size-4" />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label="Cancel"
                      onClick={() => setEditing(null)}
                    >
                      <X className="size-4" />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpen(c.id)}
                      aria-current={c.id === currentId ? "true" : undefined}
                      className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-1 text-left text-sm aria-[current=true]:font-semibold"
                    >
                      <MessageSquare aria-hidden className="text-primary size-4 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{c.title}</span>
                        <span className="text-muted-foreground block text-[11px]">
                          {new Date(c.updated_at).toLocaleString()}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={`Rename ${c.title}`}
                      onClick={() => setEditing({ id: c.id, title: c.title })}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={`Delete ${c.title}`}
                      onClick={() => setDeleting(c)}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this conversation?"
        description={deleting ? `"${deleting.title}" is removed for good.` : ""}
        onConfirm={() => {
          const { id } = deleting;
          setDeleting(null);
          remove(id);
        }}
      />
    </div>
  );
}
