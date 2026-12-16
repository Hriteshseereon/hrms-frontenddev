// Organization > Masters > Warning types.
// Each type carries what a warning of the type is issued with: category, severity (Level 1 / 2 / 3),
// the default improvement plan, the review period, how long it stays on record and whether evidence
// must be attached. Real API: /warning-types (see terminationTypeAdapter.js).
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Download, Eye, FileText, Pencil, Plus, Search, Trash2 } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useScreenGate } from "@/components/common/useScreenGate";
import { exportCsv, exportReportPdf } from "@/lib/export-utils";
import {
  WARNING_CATEGORIES,
  WARNING_SEVERITIES,
  createWarningTypeApi,
  toWarningTypeRow,
} from "@/features/exit/data/terminationTypeAdapter";

const api = createWarningTypeApi();
const NO_CATEGORY = "__none__";

const EMPTY = {
  name: "",
  description: "",
  category: "",
  severity: "Level 1",
  improvementPlan: "",
  reviewPeriodDays: 30,
  validityMonths: 6,
  evidenceRequired: false,
  isActive: true,
};

const SEVERITY_STYLE = {
  "Level 1": "border-amber-200 bg-amber-50 text-amber-700",
  "Level 2": "border-orange-200 bg-orange-50 text-orange-700",
  "Level 3 (final)": "border-red-200 bg-red-50 text-red-700",
};

function errorText(error, fallback) {
  const detail = error?.response?.data?.detail ?? error?.response?.data?.message ?? error?.message;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : "";
        return field && field !== "body" ? `${field}: ${d.msg}` : d.msg;
      })
      .join(", ");
  }
  return fallback;
}

function listOf(response) {
  const body = response?.data ?? response;
  if (Array.isArray(body)) return body;
  return Array.isArray(body?.items) ? body.items : [];
}

function Field({ label, required, hint, error, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-muted-foreground text-xs font-medium">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {error ? (
        <p className="text-destructive text-xs">{error}</p>
      ) : (
        hint && <p className="text-muted-foreground text-xs">{hint}</p>
      )}
    </div>
  );
}

export function SeverityPill({ value }) {
  return (
    <Badge variant="outline" className={SEVERITY_STYLE[value] ?? ""}>
      {value}
    </Badge>
  );
}

function validate(form, rows, editingId) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Name is required";
  else if (name.length > 150) errors.name = "Name cannot exceed 150 characters";
  else if (
    rows.some(
      (r) => String(r.id) !== String(editingId) && r.name.trim().toLowerCase() === name.toLowerCase(),
    )
  ) {
    errors.name = `"${name}" already exists`;
  }
  if (form.description.length > 1000) errors.description = "Description cannot exceed 1000 characters";
  if (form.improvementPlan.length > 2000) {
    errors.improvementPlan = "Improvement plan cannot exceed 2000 characters";
  }
  const review = Number(form.reviewPeriodDays);
  if (!Number.isInteger(review) || review < 1 || review > 365) {
    errors.reviewPeriodDays = "Enter whole days between 1 and 365";
  }
  const validity = Number(form.validityMonths);
  if (!Number.isInteger(validity) || validity < 1 || validity > 36) {
    errors.validityMonths = "Enter whole months between 1 and 36";
  }
  return errors;
}

export function WarningTypeMaster({ screen = "warning-types" }) {
  const gate = useScreenGate(screen);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [viewRow, setViewRow] = useState(null);
  const [deleteRow, setDeleteRow] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .list()
      .then((res) => active && setRows(listOf(res).map(toWarningTypeRow)))
      .catch((e) => active && toast.error(errorText(e, "Unable to load warning types")))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (severityFilter === "all" || r.severity === severityFilter) &&
        (!q ||
          [r.code, r.name, r.category, r.description].some((v) =>
            String(v ?? "").toLowerCase().includes(q),
          )),
    );
  }, [rows, query, severityFilter]);

  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function startCreate() {
    setEditingId(null);
    setForm(EMPTY);
    setErrors({});
    setOpen(true);
  }

  function startEdit(row) {
    setEditingId(row.id);
    setForm({ ...EMPTY, ...row });
    setErrors({});
    setOpen(true);
  }

  async function submit() {
    const found = validate(form, rows, editingId);
    setErrors(found);
    if (Object.keys(found).length) {
      toast.error("Please correct the highlighted fields");
      return;
    }
    setSaving(true);
    try {
      const res = editingId ? await api.update(editingId, form) : await api.create(form);
      const saved = toWarningTypeRow(res?.data ?? res);
      setRows((prev) =>
        editingId
          ? prev.map((r) => (String(r.id) === String(editingId) ? saved : r))
          : [saved, ...prev],
      );
      toast.success(editingId ? `${saved.code} updated` : `${saved.code} added`);
      setOpen(false);
    } catch (e) {
      toast.error(errorText(e, "Unable to save the warning type"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(row, isActive) {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, isActive } : r)));
    try {
      await api.setActive(row.id, isActive);
      toast.success(`${row.name} ${isActive ? "activated" : "deactivated"}`);
    } catch (e) {
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, isActive: !isActive } : r)));
      toast.error(errorText(e, "Unable to change the status"));
    }
  }

  async function confirmDelete() {
    if (!deleteRow) return;
    setSaving(true);
    try {
      await api.remove(deleteRow.id);
      setRows((prev) => prev.filter((r) => r.id !== deleteRow.id));
      toast.success(`${deleteRow.code} deleted`);
      setDeleteRow(null);
    } catch (e) {
      toast.error(errorText(e, "Unable to delete the warning type"));
    } finally {
      setSaving(false);
    }
  }

  const exportColumns = [
    "Code",
    "Name",
    "Category",
    "Severity",
    "Review (days)",
    "On record (months)",
    "Evidence",
    "Status",
    "Improvement plan",
    "Description",
  ];
  const exportRows = visible.map((r) => [
    r.code,
    r.name,
    r.category || "—",
    r.severity,
    r.reviewPeriodDays,
    r.validityMonths,
    r.evidenceRequired ? "Required" : "Optional",
    r.isActive ? "Active" : "Inactive",
    r.improvementPlan || "—",
    r.description || "—",
  ]);

  return (
    <Card className="shadow-card">
      <CardContent className="p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-10 w-10 place-items-center rounded-xl text-white">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">Warning Types</div>
              <div className="text-muted-foreground text-xs">
                Category, severity, improvement plan and review period a warning of each type is issued with
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {gate.can("Export") && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  exportCsv("warning-types", exportColumns, exportRows);
                  toast.success("CSV exported");
                }}
              >
                <Download className="h-4 w-4" /> CSV
              </Button>
            )}
            {gate.canPrint() && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  exportReportPdf({
                    title: "Warning Types",
                    subtitle: "Organization masters",
                    summary: [{ label: "Records", value: String(visible.length) }],
                    columns: exportColumns.slice(0, 8),
                    rows: exportRows.map((r) => r.slice(0, 8)),
                  })
                    ? toast.success("Warning Types PDF ready in the print dialog")
                    : toast.error("Allow pop-ups to generate the PDF")
                }
              >
                <FileText className="h-4 w-4" /> PDF
              </Button>
            )}
            {gate.can("Create") && (
              <Button size="sm" className="bg-gradient-emerald text-white" onClick={startCreate}>
                <Plus className="h-4 w-4" /> Add Warning Type
              </Button>
            )}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-4 w-4" />
            <Input
              className="pl-8"
              placeholder="Search code, name or category"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All severities</SelectItem>
              {WARNING_SEVERITIES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                <th className="p-3 text-left">Code</th>
                <th className="p-3 text-left">Name</th>
                <th className="p-3 text-left">Category</th>
                <th className="p-3 text-left">Severity</th>
                <th className="p-3 text-left">Review</th>
                <th className="p-3 text-left">On record</th>
                <th className="p-3 text-left">Evidence</th>
                <th className="p-3 text-left">Active</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {loading ? (
                <tr>
                  <td colSpan={9} className="text-muted-foreground p-6 text-center">
                    Loading warning types...
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-muted-foreground p-6 text-center">
                    {rows.length ? "No warning types match the filters." : "No warning types yet."}
                  </td>
                </tr>
              ) : (
                visible.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30">
                    <td className="text-muted-foreground p-3 font-mono text-xs">{r.code}</td>
                    <td className="p-3">
                      <div className="font-medium">{r.name}</div>
                      {r.description && (
                        <div className="text-muted-foreground line-clamp-1 text-xs">{r.description}</div>
                      )}
                    </td>
                    <td className="text-muted-foreground p-3">{r.category || "—"}</td>
                    <td className="p-3">
                      <SeverityPill value={r.severity} />
                    </td>
                    <td className="p-3 whitespace-nowrap">{r.reviewPeriodDays} days</td>
                    <td className="p-3 whitespace-nowrap">
                      {r.validityMonths} month{r.validityMonths === 1 ? "" : "s"}
                    </td>
                    <td className="p-3">
                      <Badge
                        variant="outline"
                        className={
                          r.evidenceRequired
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-border bg-muted text-muted-foreground"
                        }
                      >
                        {r.evidenceRequired ? "Required" : "Optional"}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <Switch
                        checked={r.isActive}
                        disabled={!gate.can("Edit")}
                        onCheckedChange={(v) => toggleActive(r, v)}
                        aria-label={`${r.name} active`}
                      />
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          title="View"
                          onClick={() => setViewRow(r)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {gate.can("Edit") && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            title="Edit"
                            onClick={() => startEdit(r)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        {gate.can("Delete") && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive hover:text-destructive h-8 w-8"
                            title="Delete"
                            onClick={() => setDeleteRow(r)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* add / edit */}
        <Dialog open={open} onOpenChange={(v) => !saving && setOpen(v)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {editingId
                  ? `Edit ${rows.find((r) => r.id === editingId)?.code ?? "warning type"}`
                  : "Add Warning Type"}
              </DialogTitle>
              <DialogDescription>
                When HR issues a warning of this type, these values are filled in; HR can still change them on
                the warning.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-2 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Name" required error={errors.name}>
                  <Input
                    value={form.name}
                    onChange={(e) => set("name")(e.target.value)}
                    placeholder="e.g. Written Warning – Attendance"
                    disabled={saving}
                  />
                </Field>
              </div>

              <Field label="Category" hint="The incident category the warning starts with">
                <Select
                  value={form.category || NO_CATEGORY}
                  onValueChange={(v) => set("category")(v === NO_CATEGORY ? "" : v)}
                  disabled={saving}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_CATEGORY}>No default</SelectItem>
                    {WARNING_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field label="Severity" required hint="Level 3 is the final warning">
                <Select value={form.severity} onValueChange={set("severity")} disabled={saving}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WARNING_SEVERITIES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field
                label="Review after (days)"
                required
                error={errors.reviewPeriodDays}
                hint="Improvement review date = issue date + these days"
              >
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={form.reviewPeriodDays}
                  onChange={(e) => set("reviewPeriodDays")(e.target.value)}
                  disabled={saving}
                />
              </Field>

              <Field
                label="On record for (months)"
                required
                error={errors.validityMonths}
                hint="How long the warning stays effective"
              >
                <Input
                  type="number"
                  min={1}
                  max={36}
                  value={form.validityMonths}
                  onChange={(e) => set("validityMonths")(e.target.value)}
                  disabled={saving}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field
                  label="Default improvement plan"
                  error={errors.improvementPlan}
                  hint="Expected corrective action, e.g. no unplanned absence for 60 days"
                >
                  <Textarea
                    rows={3}
                    value={form.improvementPlan}
                    onChange={(e) => set("improvementPlan")(e.target.value)}
                    placeholder="What the employee must do to improve"
                    disabled={saving}
                  />
                </Field>
              </div>

              <div className="sm:col-span-2">
                <Field label="Description" error={errors.description}>
                  <Textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => set("description")(e.target.value)}
                    placeholder="When this type is used"
                    disabled={saving}
                  />
                </Field>
              </div>

              <div className="border-border bg-muted/40 flex items-center justify-between rounded-lg border px-3 py-2.5">
                <div>
                  <div className="text-sm font-medium">Evidence required</div>
                  <div className="text-muted-foreground text-xs">HR must attach evidence when issuing</div>
                </div>
                <Switch
                  checked={form.evidenceRequired}
                  onCheckedChange={set("evidenceRequired")}
                  disabled={saving}
                />
              </div>

              <div className="border-border bg-muted/40 flex items-center justify-between rounded-lg border px-3 py-2.5">
                <div>
                  <div className="text-sm font-medium">Active</div>
                  <div className="text-muted-foreground text-xs">Offered when issuing a warning</div>
                </div>
                <Switch checked={form.isActive} onCheckedChange={set("isActive")} disabled={saving} />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button className="bg-gradient-emerald text-white" onClick={submit} disabled={saving}>
                {saving ? "Saving..." : editingId ? "Save changes" : "Save"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* view */}
        <Dialog open={!!viewRow} onOpenChange={(v) => !v && setViewRow(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{viewRow?.name}</DialogTitle>
              <DialogDescription>{viewRow?.code} · Warning type</DialogDescription>
            </DialogHeader>
            <dl className="divide-border divide-y text-sm">
              {[
                ["Category", viewRow?.category],
                ["Severity", viewRow && <SeverityPill value={viewRow.severity} />],
                ["Review after", viewRow && `${viewRow.reviewPeriodDays} days`],
                ["On record for", viewRow && `${viewRow.validityMonths} months`],
                ["Evidence", viewRow && (viewRow.evidenceRequired ? "Required" : "Optional")],
                ["Status", viewRow && (viewRow.isActive ? "Active" : "Inactive")],
                ["Improvement plan", viewRow?.improvementPlan],
                ["Description", viewRow?.description],
              ].map(([key, value]) => (
                <div key={key} className="grid grid-cols-3 gap-3 py-2">
                  <dt className="text-muted-foreground text-xs tracking-wide uppercase">{key}</dt>
                  <dd className="col-span-2 break-words whitespace-pre-line">{value || "—"}</dd>
                </div>
              ))}
            </dl>
            <DialogFooter>
              <Button variant="outline" onClick={() => setViewRow(null)}>
                Close
              </Button>
              {gate.can("Edit") && (
                <Button
                  className="bg-gradient-emerald text-white"
                  onClick={() => {
                    const row = viewRow;
                    setViewRow(null);
                    startEdit(row);
                  }}
                >
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* delete */}
        <Dialog open={!!deleteRow} onOpenChange={(v) => !v && !saving && setDeleteRow(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Delete {deleteRow?.code}?</DialogTitle>
              <DialogDescription>
                This removes “{deleteRow?.name}” from the warning types. A type already used on a warning
                cannot be deleted; switch it to inactive instead.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteRow(null)} disabled={saving}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={confirmDelete} disabled={saving}>
                <Trash2 className="h-4 w-4" /> {saving ? "Deleting..." : "Delete"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
