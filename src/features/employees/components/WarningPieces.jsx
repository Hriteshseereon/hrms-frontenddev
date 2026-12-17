// Pieces shared by the HR Warnings tab and the employee's My Warnings page.
import { useRef } from "react";
import { FileText, History, Paperclip, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const FINAL = "Level 3 (final)";

/** "2026-12-15" or ISO datetime -> "15/12/2026" (with the time for datetimes). */
export function fmtDate(value, withTime = false) {
  if (!value) return "—";
  const s = String(value);
  if (!withTime || s.length <= 10) {
    const [y, m, d] = s.slice(0, 10).split("-");
    return d ? `${d}/${m}/${y}` : s;
  }
  return new Date(s).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
}

export function SeverityBadge({ severity }) {
  const tone =
    severity === FINAL
      ? "border-destructive/40 bg-destructive/10 text-destructive"
      : severity === "Level 2"
        ? "border-gold/40 bg-gold/15 text-gold"
        : "border-border";
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap", tone)}>
      {severity}
    </Badge>
  );
}

export function WarningStatusBadge({ status }) {
  const tone =
    status === "Effective"
      ? "border-destructive/30 bg-destructive/10 text-destructive"
      : status === "Escalated"
        ? "border-gold/40 bg-gold/15 text-gold"
        : "border-primary/30 bg-primary/10 text-primary";
  return (
    <Badge variant="outline" className={tone}>
      {status === "Effective" ? "Active" : status}
    </Badge>
  );
}

/** The warning's history (employee_warning_events), newest last. */
export function WarningHistory({ history }) {
  if (!history?.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1 text-xs font-semibold">
        <History className="h-3.5 w-3.5" /> History
      </div>
      <ol className="border-border space-y-2 border-l pl-4">
        {history.map((h) => (
          <li key={h.id} className="relative text-xs">
            <span className="bg-primary absolute top-1.5 -left-[21px] h-2 w-2 rounded-full" />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold">{h.action}</span>
              <span className="text-muted-foreground">
                {fmtDate(h.at, true)} · {h.by || "System"}
                {h.side && h.side !== "HR" ? ` (${h.side})` : ""}
              </span>
            </div>
            {h.note && <div className="text-muted-foreground mt-0.5 whitespace-pre-wrap">{h.note}</div>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Files of a warning, grouped by kind; each one downloads through `onOpen(file)`. */
export function WarningFiles({ files, onOpen }) {
  if (!files?.length) return null;
  const label = { evidence: "Evidence", explanation: "Employee's documents" };
  return (
    <div className="space-y-1.5">
      {["evidence", "explanation"].map((kind) => {
        const list = files.filter((f) => f.kind === kind);
        if (!list.length) return null;
        return (
          <div key={kind} className="text-xs">
            <div className="mb-1 font-semibold">{label[kind]}</div>
            <div className="flex flex-wrap gap-1.5">
              {list.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onOpen(f)}
                  className="border-border hover:bg-muted inline-flex items-center gap-1 rounded-md border px-2 py-1"
                >
                  <FileText className="h-3.5 w-3.5" /> {f.file_name}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const ACCEPT = ".pdf,.jpg,.jpeg,.png";
const MAX_BYTES = 5 * 1024 * 1024;

/** Picks real files (pdf / jpg / png, 5 MB each, 5 at most) — they are uploaded with the request. */
export function FilePicker({ files, onChange, label = "Attach documents" }) {
  const input = useRef(null);
  const add = (list) => {
    const picked = Array.from(list ?? []);
    const bad = picked.find((f) => f.size > MAX_BYTES || !/\.(pdf|jpe?g|png)$/i.test(f.name));
    if (bad) {
      onChange(files, `${bad.name}: only PDF, JPG or PNG files up to 5 MB`);
      return;
    }
    const next = [...files, ...picked].slice(0, 5);
    onChange(next, picked.length + files.length > 5 ? "At most 5 files" : null);
  };
  return (
    <div className="space-y-2">
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>
        <Upload className="h-4 w-4" /> {label}
      </Button>
      <span className="text-muted-foreground ml-2 text-[11px]">PDF, JPG or PNG · 5 MB each · up to 5</span>
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} className="bg-muted inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs">
              <Paperclip className="h-3 w-3" /> {f.name}
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i), null)}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
