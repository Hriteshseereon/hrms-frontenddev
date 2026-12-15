// Employee portal > My Warnings: the employee's own warnings (backend: /emp/warnings). They can read each warning,
// download the letter, acknowledge receipt (once) and submit an explanation with supporting documents while the
// warning is active. HR sees the acknowledgement and explanation on Employees > Warnings and is notified.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, FileDown, MessageSquare, ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { KV } from "@/features/employees/components/CasePieces";
import {
  fmtDate,
  SeverityBadge,
  WarningStatusBadge,
  WarningHistory,
  WarningFiles,
  FilePicker,
} from "@/features/employees/components/WarningPieces";
import { myWarningApi, warningError } from "@/api/warningApi";

export default function MyWarningsView() {
  const [data, setData] = useState(null);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await myWarningApi.list());
    } catch (err) {
      toast.error(`Could not load your warnings: ${warningError(err)}`);
      setData({ items: [], summary: null });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const items = data?.items ?? [];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ShieldAlert className="text-primary h-6 w-6" /> My Warnings
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Warnings issued to you, with the letter, the improvement plan and the review date. Please acknowledge each
          warning; you may also send HR your explanation.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ["Active warnings", data?.summary?.active],
          ["Awaiting your acknowledgement", data?.summary?.pending_acknowledgement],
          ["Final warnings", data?.summary?.final],
        ].map(([label, value]) => (
          <Card key={label} className="shadow-card">
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs">{label}</div>
              <div className="text-2xl font-bold">{value ?? "—"}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {!data && <p className="text-muted-foreground text-sm">Loading…</p>}
      {data && items.length === 0 && (
        <Card className="shadow-card">
          <CardContent className="text-muted-foreground p-8 text-center text-sm">
            <CheckCircle2 className="text-primary mx-auto mb-2 h-8 w-8" />
            You have no warnings on record.
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {items.map((w) => (
          <Card key={w.id} className={`shadow-card ${w.status === "Effective" && !w.acknowledged ? "border-destructive/40" : ""}`}>
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <AlertTriangle className="text-gold h-4 w-4" />
                <span className="font-mono text-xs">{w.letter_ref}</span>
                <SeverityBadge severity={w.severity} />
                <WarningStatusBadge status={w.status} />
                {w.status === "Effective" && !w.acknowledged && (
                  <span className="text-destructive text-xs font-semibold">Please acknowledge</span>
                )}
                <span className="text-muted-foreground ml-auto text-xs">
                  Issued {fmtDate(w.issued_on)}
                  {w.issued_by ? ` by ${w.issued_by}` : ""}
                </span>
              </div>
              <div className="text-sm">
                <b>{w.type}</b> · {w.category} · incident {fmtDate(w.incident_date)}
              </div>
              <div className="text-muted-foreground line-clamp-2 text-xs">{w.description}</div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => myWarningApi.downloadLetter(w.id).catch((err) => toast.error(err.message))}
                >
                  <FileDown className="h-4 w-4" /> Download letter
                </Button>
                <Button size="sm" variant={openId === w.id ? "secondary" : "outline"} onClick={() => setOpenId(openId === w.id ? null : w.id)}>
                  {openId === w.id ? "Hide details" : "View details"}
                </Button>
              </div>
              {openId === w.id && <MyWarningDetail id={w.id} onChanged={load} />}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function MyWarningDetail({ id, onChanged }) {
  const [w, setW] = useState(null);
  const [comment, setComment] = useState("");
  const [explanation, setExplanation] = useState("");
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    myWarningApi
      .get(id)
      .then((d) => {
        setW(d);
        setExplanation(d.explanation ?? "");
      })
      .catch((err) => toast.error(warningError(err)));
  }, [id]);

  const run = async (fn, message) => {
    setBusy(true);
    try {
      setW(await fn());
      toast.success(message);
      onChanged();
    } catch (err) {
      toast.error(warningError(err));
    } finally {
      setBusy(false);
    }
  };

  if (!w) return <p className="text-muted-foreground text-sm">Loading…</p>;
  const active = w.status === "Effective";
  return (
    <div className="border-border space-y-4 border-t pt-4">
      <KV
        items={[
          ["Incident details", w.description],
          ["Improvement plan", w.improvement_plan],
          ["Review date", fmtDate(w.review_date)],
          ["Valid until", fmtDate(w.expires_on)],
          ["If it recurs", w.escalation_note],
          ["Acknowledged", w.acknowledged ? fmtDate(w.acknowledged_at || w.acknowledged_on, true) : "Not yet"],
          ["Last review", w.review_outcome ? `${w.review_outcome} (${fmtDate(w.reviewed_on)}): ${w.review_note}` : null],
          ["Closed", w.closed_on ? `${fmtDate(w.closed_on)}: ${w.closure_note}` : null],
          ["Replaced by", w.escalated_to_id],
        ].filter(([, v]) => v !== null && v !== undefined)}
      />

      <WarningFiles files={w.files} onOpen={(f) => myWarningApi.downloadFile(w.id, f).catch((err) => toast.error(err.message))} />

      {!w.acknowledged && w.status !== "Closed" && (
        <div className="border-gold/40 bg-gold/5 space-y-2 rounded-lg border p-3">
          <div className="text-sm font-semibold">Acknowledge receipt</div>
          <p className="text-muted-foreground text-xs">
            Acknowledging confirms you have received and read the letter; it does not mean you agree with it. You can
            still send your explanation below.
          </p>
          <Textarea rows={2} value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} placeholder="Comment (optional)" />
          <Button
            size="sm"
            className="bg-gradient-emerald text-white"
            disabled={busy}
            onClick={() => run(() => myWarningApi.acknowledge(w.id, comment.trim() || null), "Acknowledgement recorded; HR has been notified.")}
          >
            <CheckCircle2 className="h-4 w-4" /> Acknowledge
          </Button>
        </div>
      )}

      {active ? (
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <MessageSquare className="h-4 w-4" /> {w.explanation ? "Update your explanation" : "Submit your explanation"}
          </div>
          {w.explanation_at && <p className="text-muted-foreground text-xs">Last sent {fmtDate(w.explanation_at, true)}</p>}
          <Textarea
            rows={4}
            maxLength={5000}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Your side of what happened, and anything HR should consider"
          />
          <FilePicker
            files={files}
            label="Attach supporting documents"
            onChange={(next, error) => {
              setFiles(next);
              setFileError(error);
            }}
          />
          {fileError && <p className="text-destructive text-[11px]">{fileError}</p>}
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              if (explanation.trim().length < 10) {
                toast.error("Write your explanation (at least 10 characters)");
                return;
              }
              run(async () => {
                const next = await myWarningApi.explain(w.id, explanation.trim(), files);
                setFiles([]);
                return next;
              }, "Explanation sent to HR.");
            }}
          >
            Send to HR
          </Button>
        </div>
      ) : (
        w.explanation && (
          <div className="rounded-lg border p-3 text-sm">
            <div className="mb-1 text-xs font-semibold">Your explanation · {fmtDate(w.explanation_at, true)}</div>
            <div className="whitespace-pre-wrap">{w.explanation}</div>
          </div>
        )
      )}

      <WarningHistory history={w.history} />
    </div>
  );
}
