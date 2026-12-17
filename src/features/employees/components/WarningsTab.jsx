// Employees > Warnings: HR issues, tracks and resolves disciplinary warnings (backend: /warnings).
// Issue -> letter from Document Master (Warning Letter template) e-mailed with the PDF + in-app notification ->
// employee acknowledges / explains on My Warnings -> HR reviews improvement, closes, or escalates after verifying
// a recurrence (a new warning at the next level). Every step is kept in the warning's history and the audit log.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  AlertTriangle,
  Eye,
  FileDown,
  ArrowUpCircle,
  CheckCircle2,
  ClipboardCheck,
  Mail,
  Upload,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Field,
  SectionTitle,
  KV,
  Toolbar,
  EmptyRow,
  EmployeeCombobox,
} from "@/features/employees/components/CasePieces";
import {
  FINAL,
  fmtDate,
  SeverityBadge,
  WarningStatusBadge,
  WarningHistory,
  WarningFiles,
  FilePicker,
} from "@/features/employees/components/WarningPieces";
import { useScreenAccess } from "@/features/auth/data/module-access";
import { templatesOf, useDocTemplates } from "@/features/organization/data/doc-master";
import { warningApi, warningError } from "@/api/warningApi";

const todayIso = () => new Date().toLocaleDateString("en-CA");
const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
};
const NEXT_LEVEL = { "Level 1": "Level 2", "Level 2": FINAL };
const PAGE_SIZE = 25;

export function WarningsTab() {
  const access = useScreenAccess("employee-warnings");
  const canCreate = access.can("Create");
  const canEdit = access.can("Edit");
  const can = {
    create: canCreate,
    resend: canCreate || canEdit,
    review: access.can("Review") || canEdit,
    close: access.can("Close") || canEdit,
    escalate: access.can("Escalate") || canEdit,
  };

  const [dash, setDash] = useState(null);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [pending, setPending] = useState("all");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, list] = await Promise.all([
        warningApi.dashboard(),
        warningApi.list({ q: q.trim(), status, severity, pending, page, page_size: PAGE_SIZE }),
      ]);
      setDash(d);
      setRows(list.items ?? []);
      setTotal(list.total ?? 0);
    } catch (err) {
      toast.error(`Could not load warnings: ${warningError(err)}`);
    } finally {
      setLoading(false);
    }
  }, [q, status, severity, pending, page]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  // A tile filters the table to what it counts.
  const filterTo = (nextStatus, nextSeverity, nextPending) => () => {
    setStatus(nextStatus);
    setSeverity(nextSeverity);
    setPending(nextPending);
  };
  const tiles = [
    ["Active warnings", dash?.active, filterTo("Effective", "all", "all")],
    ["Pending acknowledgement", dash?.pending_acknowledgement, filterTo("all", "all", "acknowledgement")],
    ["Final warnings (Level 3)", dash?.final_warnings, filterTo("Effective", FINAL, "all")],
    ["Reviews due in 30 days", dash?.upcoming_reviews, null],
    ["Reviews overdue", dash?.overdue_reviews, filterTo("all", "all", "review")],
    ["Explanations to review", dash?.explanations_to_review, filterTo("all", "all", "explanation")],
  ];
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map(([label, value, onClick]) => (
          <Card
            key={label}
            className={`shadow-card ${onClick ? "hover:border-primary/40 cursor-pointer" : ""}`}
            onClick={() => {
              if (!onClick) return;
              onClick();
              setPage(1);
            }}
          >
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs">{label}</div>
              <div className="text-2xl font-bold">{value ?? "—"}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {dash?.reviews?.length > 0 && (
        <Card className="shadow-card">
          <CardContent className="p-4">
            <div className="mb-2 text-sm font-semibold">Upcoming &amp; overdue reviews</div>
            <div className="flex flex-wrap gap-2">
              {dash.reviews.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setDetailId(r.id)}
                  className={`rounded-md border px-2.5 py-1.5 text-left text-xs ${r.review_due ? "border-destructive/40 bg-destructive/5" : "border-border hover:bg-muted"}`}
                >
                  <div className="font-medium">
                    {r.employee_name} · {r.severity}
                  </div>
                  <div className="text-muted-foreground">
                    Review {fmtDate(r.review_date)}
                    {r.review_due ? " · due" : ""}
                  </div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Toolbar
            q={q}
            setQ={(v) => {
              setQ(v);
              setPage(1);
            }}
            placeholder="Search employee, reference, type…"
          >
            {[
              [status, setStatus, [["all", "All statuses"], ["Effective", "Active"], ["Closed", "Closed"], ["Escalated", "Escalated"]]],
              [severity, setSeverity, [["all", "All levels"], ["Level 1", "Level 1"], ["Level 2", "Level 2"], [FINAL, FINAL]]],
              [
                pending,
                setPending,
                [
                  ["all", "Any stage"],
                  ["acknowledgement", "Pending acknowledgement"],
                  ["explanation", "Explanation received"],
                  ["review", "Review due"],
                ],
              ],
            ].map(([value, set, options], i) => (
              <Select
                key={i}
                value={value}
                onValueChange={(v) => {
                  set(v);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-full sm:w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
          </Toolbar>
          <Button size="sm" variant="ghost" onClick={load} disabled={loading} aria-label="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          {can.create && (
            <Button size="sm" className="bg-gradient-emerald shadow-premium ml-auto text-white" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Issue warning
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {["Reference", "Employee", "Type / category", "Severity", "Incident", "Issued", "Review", "Acknowledged", "Status", ""].map(
                  (h, i) => (
                    <th key={i} className={`p-3 whitespace-nowrap ${h ? "text-left" : "text-right"}`}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <EmptyRow cols={10} text={loading ? "Loading…" : "No warnings match these filters."} />
              )}
              {rows.map((c) => (
                <tr key={c.id} className="border-border hover:bg-muted/30 border-t">
                  <td className="p-3 font-mono text-xs whitespace-nowrap">{c.letter_ref}</td>
                  <td className="p-3">
                    <div className="font-medium">{c.employee_name}</div>
                    <div className="text-muted-foreground text-xs">
                      {c.employee_code}
                      {c.department ? ` · ${c.department}` : ""}
                    </div>
                  </td>
                  <td className="p-3 text-xs">
                    {c.type}
                    <div className="text-muted-foreground">{c.category}</div>
                  </td>
                  <td className="p-3">
                    <SeverityBadge severity={c.severity} />
                  </td>
                  <td className="p-3 text-xs whitespace-nowrap">{fmtDate(c.incident_date)}</td>
                  <td className="p-3 text-xs">
                    <span className="whitespace-nowrap">{fmtDate(c.issued_on)}</span>
                    <div className="text-muted-foreground">{c.issued_by}</div>
                  </td>
                  <td className={`p-3 text-xs whitespace-nowrap ${c.review_due ? "text-destructive font-semibold" : ""}`}>
                    {fmtDate(c.review_date)}
                  </td>
                  <td className="p-3 text-xs">
                    {c.acknowledged ? (
                      <span className="text-primary whitespace-nowrap">Yes · {fmtDate(c.acknowledged_on)}</span>
                    ) : (
                      <span className="text-destructive">Pending</span>
                    )}
                    {c.has_explanation && <div className="text-gold">Explanation sent</div>}
                  </td>
                  <td className="p-3">
                    <WarningStatusBadge status={c.status} />
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => setDetailId(c.id)}>
                      <Eye className="h-4 w-4" /> View
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {total > PAGE_SIZE && (
          <div className="text-muted-foreground flex items-center justify-between border-t p-3 text-xs">
            <span>
              Page {page} of {pages} · {total} warnings
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Issue warning</DialogTitle>
            {/* for screen readers only (the dialog needs a description) */}
            <DialogDescription className="sr-only">Issue a warning to an employee</DialogDescription>
          </DialogHeader>
          {open && (
            <WarningForm
              onDone={(w) => {
                setOpen(false);
                load();
                setDetailId(w.id);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <WarningDetail id={detailId} can={can} onClose={() => setDetailId(null)} onChanged={load} onOpen={setDetailId} />
    </div>
  );
}

/** The Document Master "Warning Letter" templates (the company's own win over "All entities"). */
function useWarningTemplates() {
  const all = useDocTemplates();
  return useMemo(() => templatesOf("Warning Letter"), [all]); // eslint-disable-line react-hooks/exhaustive-deps
}
const asTemplate = (t) =>
  t
    ? {
        name: t.name,
        subject: t.subject,
        body: t.body,
        signatory: t.signatory || null,
        signatory_designation: t.signatoryDesignation || null,
      }
    : null;

function WarningForm({ onDone }) {
  const today = todayIso();
  const templates = useWarningTemplates();
  const [meta, setMeta] = useState(null);
  const [employee, setEmployee] = useState(null);
  const [typeId, setTypeId] = useState("");
  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState("Level 1");
  const [incidentDate, setIncidentDate] = useState(today);
  const [description, setDescription] = useState("");
  const [witnesses, setWitnesses] = useState("");
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState(null);
  const [improvementPlan, setImprovementPlan] = useState("");
  const [reviewDate, setReviewDate] = useState(addDays(today, 30));
  const [validityMonths, setValidityMonths] = useState("6");
  const [escalation, setEscalation] = useState("Level 2 warning on recurrence");
  const [pipLinked, setPipLinked] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    warningApi
      .meta()
      .then(setMeta)
      .catch((err) => toast.error(`Could not load warning types: ${warningError(err)}`));
  }, []);
  useEffect(() => {
    if (!templateId && templates[0]) setTemplateId(templates[0].id);
  }, [templates, templateId]);

  // Master Data > Warning types (active ones); picking a type fills in its defaults
  const types = meta?.types ?? [];
  const chosenType = types.find((t) => t.id === typeId) ?? null;
  const applySeverity = (v) => {
    setSeverity(v);
    setEscalation(
      v === "Level 1"
        ? "Level 2 warning on recurrence"
        : v === "Level 2"
          ? "Level 3 (final) warning and PIP on recurrence"
          : "Termination proceedings on recurrence",
    );
    setPipLinked(v !== "Level 1");
  };
  const applyType = (id) => {
    setTypeId(id);
    setErrors((e) => ({ ...e, type: undefined }));
    const t = types.find((x) => x.id === id);
    if (!t) return;
    setCategory(t.category || "");
    if (t.severity) applySeverity(t.severity);
    if (t.improvement_plan) setImprovementPlan(t.improvement_plan);
    if (t.review_period_days) setReviewDate(addDays(today, t.review_period_days));
    if (t.validity_months) setValidityMonths(String(t.validity_months));
  };
  const template = templates.find((t) => t.id === templateId) ?? templates[0] ?? null;

  const validate = () => {
    const e = {};
    if (!employee) e.employee = "Choose the employee";
    if (!typeId) e.type = "Choose the warning type";
    if (chosenType?.evidence_required && files.length === 0) {
      e.evidence = `${chosenType.name} needs evidence: attach at least one file`;
    }
    if (!category) e.category = "Choose the category";
    if (!incidentDate || incidentDate > today) e.incidentDate = "The incident date cannot be in the future";
    if (description.trim().length < 10) e.description = "Describe the incident (at least 10 characters)";
    if (improvementPlan.trim().length < 5) e.improvementPlan = "Write the improvement plan";
    if (!reviewDate || reviewDate < today) e.reviewDate = "The review date must be today or later";
    const months = Number(validityMonths);
    if (!Number.isInteger(months) || months < 1 || months > 36) e.validityMonths = "1 to 36 months";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const w = await warningApi.issue({
        employee_id: employee.id,
        warning_type_id: chosenType?.id ?? null,
        type: chosenType?.name ?? "",
        category,
        severity,
        incident_date: incidentDate,
        description: description.trim(),
        witnesses: witnesses.trim() || null,
        improvement_plan: improvementPlan.trim(),
        review_date: reviewDate,
        validity_months: Number(validityMonths),
        escalation_note: escalation.trim() || null,
        pip_linked: pipLinked,
        template: asTemplate(template),
        send_email: sendEmail,
      });
      if (files.length) {
        try {
          await warningApi.addEvidence(w.id, files);
        } catch (err) {
          toast.error(`Warning issued, but the evidence was not uploaded: ${warningError(err)}`);
        }
      }
      toast.success(
        w.letter_sent_at
          ? `Warning ${w.letter_ref} issued; the letter was e-mailed to the employee.`
          : `Warning ${w.letter_ref} issued.`,
      );
      onDone(w);
    } catch (err) {
      toast.error(warningError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionTitle n={1} title="Employee & incident" />
      <Field label="Employee" required error={errors.employee}>
        <EmployeeCombobox
          value={employee?.id ?? ""}
          invalid={Boolean(errors.employee)}
          onChange={(id, e) => {
            setEmployee(id ? e : null);
            setErrors((x) => ({ ...x, employee: undefined }));
          }}
        />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field
          label="Warning type"
          required
          error={errors.type}
          hint={
            meta && types.length === 0
              ? "No active warning types: add them in Master Data > Warning types"
              : chosenType
                ? `Review in ${chosenType.review_period_days} days · on record ${chosenType.validity_months} months${chosenType.evidence_required ? " · evidence required" : ""}`
                : "Fills in category, severity, plan and review date"
          }
        >
          <Select value={typeId} onValueChange={applyType} disabled={!meta || types.length === 0}>
            <SelectTrigger>
              <SelectValue placeholder={meta ? "Select warning type" : "Loading types…"} />
            </SelectTrigger>
            <SelectContent>
              {types.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} · {t.severity}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          label="Category"
          required
          error={errors.category}
          hint={!chosenType ? "Comes from the warning type" : chosenType.category ? "Set by the warning type" : "This type has no category: choose one"}
        >
          <Select
            value={category}
            onValueChange={setCategory}
            disabled={!chosenType || Boolean(chosenType.category)}
          >
            <SelectTrigger>
              <SelectValue placeholder={chosenType ? "Choose" : "Select a warning type first"} />
            </SelectTrigger>
            <SelectContent>
              {(meta?.categories ?? []).map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Severity" required hint={chosenType ? "Set by the warning type" : "Comes from the warning type"}>
          <Select value={chosenType ? severity : ""} onValueChange={applySeverity} disabled>
            <SelectTrigger>
              <SelectValue placeholder="Select a warning type first" />
            </SelectTrigger>
            <SelectContent>
              {(meta?.severities ?? ["Level 1", "Level 2", FINAL]).map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Incident date" required error={errors.incidentDate}>
          <Input type="date" max={today} value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} />
        </Field>
        <Field label="Witnesses" className="sm:col-span-2">
          <Input value={witnesses} onChange={(e) => setWitnesses(e.target.value)} placeholder="Names, if any" />
        </Field>
        <Field label="Incident details (appear in the letter)" required className="sm:col-span-3" error={errors.description}>
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field
          label={chosenType?.evidence_required ? "Evidence (required for this type)" : "Evidence"}
          required={Boolean(chosenType?.evidence_required)}
          className="sm:col-span-3"
          error={fileError || errors.evidence}
        >
          <FilePicker
            files={files}
            label="Attach evidence"
            onChange={(next, error) => {
              setFiles(next);
              setFileError(error);
              setErrors((x) => ({ ...x, evidence: undefined }));
            }}
          />
        </Field>
      </div>

      <SectionTitle n={2} title="Improvement plan & review" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Improvement plan" required className="sm:col-span-3" error={errors.improvementPlan}>
          <Textarea
            rows={2}
            value={improvementPlan}
            onChange={(e) => setImprovementPlan(e.target.value)}
            placeholder="Measurable expectations and the support offered"
          />
        </Field>
        <Field label="Review date" required error={errors.reviewDate}>
          <Input type="date" min={today} value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
        </Field>
        <Field label="Valid for (months)" error={errors.validityMonths}>
          <Input type="number" min={1} max={36} value={validityMonths} onChange={(e) => setValidityMonths(e.target.value)} />
        </Field>
        <Field label="Escalation on recurrence">
          <Input value={escalation} onChange={(e) => setEscalation(e.target.value)} />
        </Field>
        <div className="flex items-center gap-2 text-sm sm:col-span-3">
          <Checkbox id="pip" checked={pipLinked} onCheckedChange={(v) => setPipLinked(!!v)} />
          <Label htmlFor="pip" className="font-normal">
            Link a performance improvement plan (PIP)
          </Label>
        </div>
      </div>

      <SectionTitle n={3} title="Warning letter" sub="From Master Data > Document Master > Warning Letter" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Letter template" hint={templates.length ? null : "No active Warning Letter template: the default text is used"}>
          <Select value={template?.id ?? ""} onValueChange={setTemplateId} disabled={!templates.length}>
            <SelectTrigger>
              <SelectValue placeholder="Default warning letter" />
            </SelectTrigger>
            <SelectContent>
              {templates.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} (v{t.version})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="flex items-center gap-2 pt-6 text-sm">
          <Checkbox id="send" checked={sendEmail} onCheckedChange={(v) => setSendEmail(!!v)} />
          <Label htmlFor="send" className="font-normal">
            E-mail the letter (PDF) to the employee
          </Label>
        </div>
        {template && (
          <div className="bg-muted/40 text-muted-foreground rounded-md border p-3 text-xs whitespace-pre-wrap sm:col-span-2">
            <div className="text-foreground mb-1 font-semibold">{template.subject}</div>
            {template.body}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button className="bg-gradient-emerald text-white" onClick={submit} disabled={saving}>
          {saving ? "Issuing…" : "Issue warning & send letter"}
        </Button>
      </DialogFooter>
    </div>
  );
}

function WarningDetail({ id, can, onClose, onChanged, onOpen }) {
  const [w, setW] = useState(null);
  const [mode, setMode] = useState(null); // review | close | escalate
  const [busy, setBusy] = useState(false);
  const [evidence, setEvidence] = useState([]);
  const [fileError, setFileError] = useState(null);

  useEffect(() => {
    setW(null);
    setMode(null);
    setEvidence([]);
    if (!id) return;
    warningApi
      .get(id)
      .then(setW)
      .catch((err) => {
        toast.error(warningError(err));
        onClose();
      });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn, message) => {
    setBusy(true);
    try {
      const next = await fn();
      toast.success(message);
      onChanged();
      setMode(null);
      if (next?.id && next.id !== w.id) onOpen(next.id);
      else setW(next);
    } catch (err) {
      toast.error(warningError(err));
    } finally {
      setBusy(false);
    }
  };
  const download = (fn) => fn().catch((err) => toast.error(err.message));
  const active = w?.status === "Effective";

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        {!w ? (
          <div className="text-muted-foreground p-6 text-center text-sm">Loading…</div>
        ) : (
          <div className="space-y-4">
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                <AlertTriangle className="text-gold h-5 w-5" /> {w.letter_ref} · {w.employee_name}
                <SeverityBadge severity={w.severity} />
                <WarningStatusBadge status={w.status} />
              </DialogTitle>
              <DialogDescription>
                {w.employee_code} · {w.designation || "—"} · {w.department || "—"} · issued {fmtDate(w.issued_on)} by{" "}
                {w.issued_by || "—"}
              </DialogDescription>
            </DialogHeader>

            <KV
              items={[
                ["Type / category", `${w.type} · ${w.category}`],
                ["Incident date", fmtDate(w.incident_date)],
                ["Incident details", w.description],
                ["Witnesses", w.witnesses],
                ["Improvement plan", w.improvement_plan],
                ["Review date", fmtDate(w.review_date)],
                ["Valid until", `${fmtDate(w.expires_on)} (${w.validity_months} months)`],
                ["Escalation on recurrence", w.escalation_note],
                ["PIP linked", w.pip_linked ? "Yes" : "No"],
                ["Letter", w.letter_sent_at ? `E-mailed ${fmtDate(w.letter_sent_at, true)}` : "Not e-mailed"],
                ["Acknowledged", w.acknowledged ? `${fmtDate(w.acknowledged_at || w.acknowledged_on, true)}${w.employee_comment ? ` — "${w.employee_comment}"` : ""}` : "Pending"],
                ["Last review", w.review_outcome ? `${w.review_outcome} on ${fmtDate(w.reviewed_on)} by ${w.reviewed_by || "—"}: ${w.review_note}` : null],
                ["Closed", w.closed_on ? `${fmtDate(w.closed_on)} by ${w.closed_by || "—"}: ${w.closure_note}` : null],
                ["Escalated from", w.escalated_from_id],
                ["Escalated to", w.escalated_to_id],
              ].filter(([, v]) => v !== null && v !== undefined)}
            />

            {w.explanation && (
              <div className="border-gold/40 bg-gold/5 rounded-md border p-3 text-sm">
                <div className="mb-1 text-xs font-semibold">Employee's explanation · {fmtDate(w.explanation_at, true)}</div>
                <div className="whitespace-pre-wrap">{w.explanation}</div>
              </div>
            )}

            <WarningFiles files={w.files} onOpen={(f) => download(() => warningApi.downloadFile(w.id, f))} />

            {active && (can.create || can.resend) && (
              <div className="space-y-2">
                <FilePicker
                  files={evidence}
                  label="Add evidence"
                  onChange={(next, error) => {
                    setEvidence(next);
                    setFileError(error);
                  }}
                />
                {fileError && <p className="text-destructive text-[11px]">{fileError}</p>}
                {evidence.length > 0 && (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const next = await warningApi.addEvidence(w.id, evidence);
                        setEvidence([]);
                        return next;
                      }, "Evidence uploaded.")
                    }
                  >
                    <Upload className="h-4 w-4" /> Upload {evidence.length} file(s)
                  </Button>
                )}
              </div>
            )}

            {w.other_warnings?.length > 0 && (
              <div className="text-xs">
                <div className="mb-1 font-semibold">Other warnings of this employee</div>
                <ul className="space-y-1">
                  {w.other_warnings.map((o) => (
                    <li key={o.id}>
                      <button type="button" className="text-primary hover:underline" onClick={() => onOpen(o.id)}>
                        {o.id}
                      </button>{" "}
                      · {o.severity} · {o.type} / {o.category} · incident {fmtDate(o.incident_date)} · {o.status === "Effective" ? "Active" : o.status}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <WarningHistory history={w.history} />

            {mode === "review" && <ReviewForm w={w} busy={busy} onCancel={() => setMode(null)} onSubmit={(body) => run(() => warningApi.review(w.id, body), body.close ? "Reviewed and closed." : "Review recorded.")} />}
            {mode === "close" && <CloseForm busy={busy} onCancel={() => setMode(null)} onSubmit={(note) => run(() => warningApi.close(w.id, note), "Warning closed.")} />}
            {mode === "escalate" && <EscalateForm w={w} busy={busy} onCancel={() => setMode(null)} onSubmit={(body) => run(() => warningApi.escalate(w.id, body), `Escalated to ${NEXT_LEVEL[w.severity]}; the new letter was sent.`)} />}

            {!mode && (
              <DialogFooter className="flex-wrap gap-2">
                <Button variant="outline" onClick={() => download(() => warningApi.downloadLetter(w.id))}>
                  <FileDown className="h-4 w-4" /> Warning letter PDF
                </Button>
                {active && can.resend && (
                  <Button variant="outline" disabled={busy} onClick={() => run(() => warningApi.resendLetter(w.id), "Letter e-mailed again.")}>
                    <Mail className="h-4 w-4" /> Resend letter
                  </Button>
                )}
                {active && can.review && (
                  <Button variant="outline" onClick={() => setMode("review")}>
                    <ClipboardCheck className="h-4 w-4" /> Review improvement
                  </Button>
                )}
                {active && can.escalate && w.severity !== FINAL && (
                  <Button variant="outline" onClick={() => setMode("escalate")}>
                    <ArrowUpCircle className="h-4 w-4" /> Escalate
                  </Button>
                )}
                {active && can.close && (
                  <Button className="bg-gradient-emerald text-white" onClick={() => setMode("close")}>
                    <CheckCircle2 className="h-4 w-4" /> Close warning
                  </Button>
                )}
              </DialogFooter>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FormBox({ title, children, onCancel, onSubmit, busy, submitLabel }) {
  return (
    <div className="border-primary/30 bg-primary/5 space-y-3 rounded-lg border p-4">
      <div className="text-sm font-semibold">{title}</div>
      {children}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button className="bg-gradient-emerald text-white" onClick={onSubmit} disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </Button>
      </div>
    </div>
  );
}

function ReviewForm({ w, busy, onCancel, onSubmit }) {
  const [outcome, setOutcome] = useState("Improved");
  const [note, setNote] = useState("");
  const [next, setNext] = useState(addDays(todayIso(), 30));
  const [close, setClose] = useState(true);
  const [error, setError] = useState(null);
  const submit = () => {
    if (note.trim().length < 5) return setError("Write the review note");
    if (outcome !== "Improved" && (!next || next <= todayIso())) return setError("Set the next review date (after today)");
    setError(null);
    onSubmit({
      outcome,
      note: note.trim(),
      next_review_date: outcome === "Improved" ? null : next,
      close: outcome === "Improved" && close,
    });
  };
  return (
    <FormBox title={`Review improvement — plan: ${w.improvement_plan || "—"}`} onCancel={onCancel} onSubmit={submit} busy={busy} submitLabel="Save review">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Outcome" required>
          <Select value={outcome} onValueChange={setOutcome}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["Improved", "Partially improved", "Not improved"].map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {outcome === "Improved" ? (
          <div className="flex items-center gap-2 pt-6 text-sm">
            <Checkbox id="close-on-review" checked={close} onCheckedChange={(v) => setClose(!!v)} />
            <Label htmlFor="close-on-review" className="font-normal">
              Close the warning (improvement sustained)
            </Label>
          </div>
        ) : (
          <Field label="Next review date" required hint="If the conduct recurred, use Escalate instead">
            <Input type="date" min={addDays(todayIso(), 1)} value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
        )}
        <Field label="Review note" required className="sm:col-span-2" error={error}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was checked and what was found" />
        </Field>
      </div>
    </FormBox>
  );
}

function CloseForm({ busy, onCancel, onSubmit }) {
  const [note, setNote] = useState("Improvement sustained at review");
  const [error, setError] = useState(null);
  return (
    <FormBox
      title="Close the warning"
      onCancel={onCancel}
      busy={busy}
      submitLabel="Close warning"
      onSubmit={() => (note.trim().length < 5 ? setError("Write the reason for closing") : onSubmit(note.trim()))}
    >
      <Field label="Reason" required error={error}>
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormBox>
  );
}

function EscalateForm({ w, busy, onCancel, onSubmit }) {
  const today = todayIso();
  const templates = useWarningTemplates();
  const [date, setDate] = useState(today);
  const [details, setDetails] = useState("");
  const [plan, setPlan] = useState(w.improvement_plan || "");
  const [review, setReview] = useState(addDays(today, 30));
  const [months, setMonths] = useState(String(w.validity_months || 6));
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState(null);
  const submit = () => {
    if (!verified) return setError("Confirm that you verified the recurrence");
    if (!date || date < w.issued_on || date > today) return setError(`The recurrence date must be between ${fmtDate(w.issued_on)} and today`);
    if (details.trim().length < 10) return setError("Describe the recurrence (at least 10 characters)");
    if (!review || review < today) return setError("The review date must be today or later");
    setError(null);
    onSubmit({
      recurrence_verified: true,
      recurrence_date: date,
      recurrence_details: details.trim(),
      improvement_plan: plan.trim() || null,
      review_date: review,
      validity_months: Number(months) || 6,
      template: asTemplate(templates[0]),
    });
  };
  return (
    <FormBox
      title={`Escalate to ${NEXT_LEVEL[w.severity]} — a new warning and letter are issued; this one is marked Escalated`}
      onCancel={onCancel}
      onSubmit={submit}
      busy={busy}
      submitLabel={`Escalate to ${NEXT_LEVEL[w.severity]}`}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Date of recurrence" required>
          <Input type="date" min={w.issued_on} max={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="New review date" required>
          <Input type="date" min={today} value={review} onChange={(e) => setReview(e.target.value)} />
        </Field>
        <Field label="Valid for (months)">
          <Input type="number" min={1} max={36} value={months} onChange={(e) => setMonths(e.target.value)} />
        </Field>
        <Field label="What recurred (appears in the new letter)" required className="sm:col-span-3">
          <Textarea rows={2} value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        <Field label="Improvement plan" className="sm:col-span-3">
          <Textarea rows={2} value={plan} onChange={(e) => setPlan(e.target.value)} />
        </Field>
        <div className="flex items-start gap-2 text-sm sm:col-span-3">
          <Checkbox id="verified" checked={verified} onCheckedChange={(v) => setVerified(!!v)} className="mt-0.5" />
          <Label htmlFor="verified" className="font-normal">
            I have verified the recurrence (records checked, employee's explanation considered
            {w.explanation ? "" : " — no explanation was submitted"}).
          </Label>
        </div>
        {error && <p className="text-destructive text-xs sm:col-span-3">{error}</p>}
      </div>
    </FormBox>
  );
}
