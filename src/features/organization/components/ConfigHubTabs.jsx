import {
  createLeaveTypeApi,
} from "@/features/leave/data/leaveMasterAdapters";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSessionStore } from "@/features/auth/data/session-store";
import { nameError } from "@/lib/name-validation";
import { companiesOf, useCurrentTenant } from "@/features/organization/data/tenancy";
import { useOrgs, useActiveOrgId } from "@/features/organization/data/group-data";
import { captureFiles } from "@/lib/attachments";
import Link from "@/lib/router";
import {
  FileSignature,
  Plus,
  Save,
  Copy,
  Eye,
  Wallet,
  ClipboardList,
  CalendarDays,
  ShieldPlus,
  Settings2,
  ExternalLink,
  Sparkles,
  Upload,
  Trash2,
  Calculator,
  Pencil,
  FileSpreadsheet,
} from "lucide-react";
import {
  HolidayBulkUploadDialog,
  HOLIDAY_PAY_TYPES,
  parseHolidayExcel,
} from "@/features/organization/components/HolidayBulkUploadDialog";
import { LeaveTypeBulkUploadDialog } from "@/features/organization/components/LeaveTypeBulkUploadDialog";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { inr } from "@/lib/store";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import {
  DOC_TOKENS,
  DOC_TYPES,
  cloneTemplate,
  removeTemplate,
  renderTemplate,
  saveStyle,
  saveTemplate,
  useDesignStyles,
  useDocTemplates,
  aiDraftTemplate,
  parseUploadedTemplate,
} from "@/features/organization/data/doc-master";
import { WAGE_TYPES } from "@/features/payroll/data/salary-engine";
import {
  createAssessmentParamApi,
  createEvaluationParamApi,
  createHolidayCalendarApi,
  apiErrorMessage,
  createInterviewRoundApi,
} from "@/features/recruitment/data/recruitmentMasterAdapters";
import {
  useLeaveMaster,
  leaveMasterStore,
  saveLeaveMasterRow,
  useInsurancePlans,
  saveInsurancePlan,
  useLeavePolicy,
  saveLeavePolicy,
} from "@/features/organization/data/hr-masters";
import { RecordDetailDialog, clickableRow } from "@/components/common/RecordDetail";
import { useScreenGate } from "@/components/common/useScreenGate";
import { getPayGrades } from "@/api/payGradeApi";
import {
  calculateSalaryConfiguration,
  createSalaryConfiguration,
  deleteSalaryConfiguration,
  getSalaryConfigurationById,
  getSalaryConfigurationOptions,
  getSalaryConfigurations,
  previewSalaryConfiguration,
  updateSalaryConfiguration,
} from "@/api/salaryConfigurationApi";

/* ------------------------------ Doc Master ------------------------------ */
export function DocMasterTab({ screen } = {}) {
  // Master Data scopes this to "doc-master"; elsewhere (no scope) every button is shown.
  const gate = useScreenGate(screen);
  const me = useCurrentUser();
  const tenant = useCurrentTenant();
  const orgs = useOrgs();
  const companies = tenant ? companiesOf(tenant, orgs) : [];
  const templates = useDocTemplates();
  const styles = useDesignStyles();
  const [type, setType] = useState("all");
  const [edit, setEdit] = useState(null);
  const [styleEdit, setStyleEdit] = useState(null);
  const rows = templates.filter((t) => type === "all" || t.docType === type);
  const preview = (t) => {
    const ok = renderTemplate(t, {
      candidate: "Meera Raghavan",
      employee: "Subham Das",
      employeeId: "SRN-0006",
      position: "Senior Software Engineer",
      department: "Engineering",
      grade: "G4",
      branch: "Bhubaneswar HQ",
      entity: "the Company",
      ctc: "18,00,000",
      monthlyGross: "1,26,000",
      basic: "60,000",
      hra: "24,000",
      joiningDate: "2026-10-01",
      expiryDate: "2026-09-25",
      date: new Date().toISOString().slice(0, 10),
      reportingManager: "Subh Sahoo",
      lastWorkingDay: "2026-11-30",
      noticeDays: "60",
      amount: "1,50,000",
      emi: "12,500",
      tenure: "12",
      gratuity: "1,03,846",
      signatory: t.signatory,
      signatoryDesignation: t.signatoryDesignation,
    });
    toast[ok ? "success" : "error"](ok ? "Preview opened — save as PDF" : "Allow pop-ups");
  };
  return (
    <div className="space-y-4">
      <Card className="shadow-card">
        <CardContent className="p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div>
              <div className="flex items-center gap-2 font-semibold">
                <FileSignature className="text-primary h-4 w-4" /> Document Master
              </div>
              <div className="text-muted-foreground text-xs">
                Multiple templates per document type, each on a design style (header, footer,
                watermark, font). Used by offers, appointments, F&F, forms, handbook and every
                letter.
              </div>
            </div>
            <div className="ml-auto flex w-full min-w-0 flex-wrap gap-2 sm:w-auto">
              <Select value={type} onValueChange={(v) => setType(v)}>
                <SelectTrigger className="h-8 w-full sm:w-[220px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All document types</SelectItem>
                  {DOC_TYPES.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {gate.can("Create") && <Button
                size="sm"
                className="bg-gradient-emerald text-white"
                onClick={() =>
                  setEdit({
                    id: `TPL-${Date.now().toString(36).toUpperCase()}`,
                    docType: type === "all" ? "Offer Letter" : type,
                    name: "",
                    styleId: styles[0].id,
                    entity: "All entities",
                    subject: "",
                    body: "",
                    signatory: "",
                    signatoryDesignation: "",
                    version: 1,
                    active: true,
                    updatedOn: "",
                    updatedBy: "",
                  })
                }
              >
                <Plus className="h-4 w-4" /> New template
              </Button>}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                <tr>
                  {[
                    "Document type",
                    "Template",
                    "Style",
                    "Entity",
                    "Version",
                    "Fields",
                    "Status",
                    "",
                  ].map((h) => (
                    <th key={h} className="p-3 text-left">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {rows.map((t) => (
                  <tr key={t.id} className="hover:bg-muted/30">
                    <td className="p-3 font-medium">{t.docType}</td>
                    <td className="p-3">
                      {t.name}
                      <div className="text-muted-foreground font-mono text-xs">{t.id}</div>
                    </td>
                    <td className="p-3 text-xs">{styles.find((s) => s.id === t.styleId)?.name}</td>
                    <td className="p-3 text-xs">{t.entity}</td>
                    <td className="p-3">
                      v{t.version}
                      <div className="text-muted-foreground text-[11px]">
                        <span className="whitespace-nowrap">{t.updatedOn}</span> · {t.updatedBy}
                      </div>
                    </td>
                    <td className="p-3 text-xs">
                      {t.fields
                        ? `${t.fields.length} form fields`
                        : t.sections
                          ? `${t.sections.length} sections`
                          : "letter"}
                    </td>
                    <td className="p-3">
                      <Badge
                        variant="outline"
                        className={t.active ? "border-primary/30 bg-primary/10 text-primary" : ""}
                      >
                        {t.active ? "Active" : "Draft"}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7"
                          onClick={() => preview(t)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {gate.can("Edit") && <Button
                          size="sm"
                          variant="ghost"
                          className="h-7"
                          onClick={() => setEdit(t)}
                        >
                          Edit
                        </Button>}
                        {gate.can("Create") && <Button
                          size="sm"
                          variant="ghost"
                          className="h-7"
                          onClick={() => {
                            cloneTemplate(t.id, me.name);
                            toast.success("Template copied as draft");
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>}
                        {gate.can("Delete") && <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive h-7"
                          aria-label={`Delete template ${t.name}`}
                          onClick={() => {
                            if (
                              !window.confirm(
                                `Delete template "${t.name}"? It moves to the System Archive.`,
                              )
                            )
                              return;
                            removeTemplate(t.id);
                            toast.success(`${t.name} moved to the archive`);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-card">
        <CardContent className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-semibold">Design styles (header · footer · watermark)</div>
            {gate.can("Create") && <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setStyleEdit({
                  id: `STY-${Date.now().toString(36).toUpperCase()}`,
                  name: "",
                  headerStyle: "Logo left",
                  footerStyle: "Address + CIN",
                  watermark: "",
                  font: "Calibri",
                  accent: "#0f766e",
                  fontSize: 11,
                  marginMm: 20,
                  showSignatureBlock: true,
                })
              }
            >
              <Plus className="h-4 w-4" /> Style
            </Button>}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {styles.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStyleEdit(s)}
                className="border-border hover:bg-muted/30 rounded-xl border p-3 text-left"
              >
                <div className="h-6 rounded-t" style={{ background: s.accent }} />
                <div className="mt-2 text-sm font-semibold">{s.name}</div>
                <div className="text-muted-foreground text-xs">
                  {s.headerStyle} · {s.footerStyle}
                  {s.watermark ? ` · ${s.watermark}` : ""} · {s.font} {s.fontSize}pt
                </div>
                <div className="text-muted-foreground text-[11px]">
                  used by {templates.filter((t) => t.styleId === s.id).length} template(s)
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{edit?.name || "New template"}</DialogTitle>
            <DialogDescription>
              Tokens: {DOC_TOKENS.map((t) => `{{${t}}}`).join(" ")}
            </DialogDescription>
          </DialogHeader>
          {edit && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Document type</Label>
                <Select
                  value={edit.docType}
                  onValueChange={(v) => setEdit({ ...edit, docType: v })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DOC_TYPES.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Template name</Label>
                <Input
                  className="h-8"
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Design style</Label>
                <Select
                  value={edit.styleId}
                  onValueChange={(v) => setEdit({ ...edit, styleId: v })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {styles.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Company (template applies to)</Label>
                <Select value={edit.entity} onValueChange={(v) => setEdit({ ...edit, entity: v })}>
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All entities">All companies (shared)</SelectItem>
                    {companies.map((o) => (
                      <SelectItem key={o.id} value={o.legalName || o.name}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="text-muted-foreground text-[10px]">
                  Letters pick the company&apos;s own template first, then the shared one.
                </div>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Subject / title</Label>
                <Input
                  className="h-8"
                  value={edit.subject}
                  onChange={(e) => setEdit({ ...edit, subject: e.target.value })}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-xs">Body</Label>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => {
                        const d = aiDraftTemplate(edit.docType);
                        setEdit({ ...edit, subject: edit.subject || d.subject, body: d.body });
                        toast.success(
                          "Draft generated — review the tokens and wording before saving",
                        );
                      }}
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Generate with AI
                    </Button>
                    <label className="border-input hover:bg-muted inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium">
                      <Upload className="h-3.5 w-3.5" /> Import PDF / letter
                      <input
                        type="file"
                        accept=".pdf,.txt,.html,.htm"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const r = parseUploadedTemplate(String(reader.result ?? ""), file.name);
                            setEdit({
                              ...edit,
                              subject: edit.subject || r.subject,
                              body: r.body,
                              name: edit.name || file.name.replace(/\.[^.]+$/, ""),
                            });
                            toast[r.ok ? "success" : "info"](
                              r.ok
                                ? `${file.name} parsed — dates and amounts replaced with tokens`
                                : `${file.name} has no readable text layer — a stub was inserted`,
                            );
                          };
                          reader.readAsText(file);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
                <Textarea
                  rows={8}
                  value={edit.body}
                  onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                />
              </div>
              {edit.sections && (
                <div className="space-y-2 sm:col-span-2">
                  <Label className="text-xs">Sections</Label>
                  {edit.sections.map((s, i) => (
                    <div key={i} className="border-border grid gap-1 rounded-lg border p-2">
                      <Input
                        className="h-8 font-semibold"
                        value={s.heading}
                        onChange={(e) =>
                          setEdit({
                            ...edit,
                            sections: edit.sections.map((x, j) =>
                              j === i ? { ...x, heading: e.target.value } : x,
                            ),
                          })
                        }
                      />
                      <Textarea
                        rows={3}
                        value={s.body}
                        onChange={(e) =>
                          setEdit({
                            ...edit,
                            sections: edit.sections.map((x, j) =>
                              j === i ? { ...x, body: e.target.value } : x,
                            ),
                          })
                        }
                      />
                    </div>
                  ))}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEdit({
                        ...edit,
                        sections: [...edit.sections, { heading: "New section", body: "" }],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Section
                  </Button>
                </div>
              )}
              {edit.fields && (
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Form fields</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {edit.fields.map((f) => (
                      <Badge key={f.key} variant="outline">
                        {f.label} · {f.type}
                        {f.required ? " *" : ""}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-1">
                <Label className="text-xs">Signatory</Label>
                <Input
                  className="h-8"
                  value={edit.signatory}
                  onChange={(e) => setEdit({ ...edit, signatory: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Designation</Label>
                <Input
                  className="h-8"
                  value={edit.signatoryDesignation}
                  onChange={(e) => setEdit({ ...edit, signatoryDesignation: e.target.value })}
                />
              </div>
              <div className="border-border flex items-center justify-between rounded-lg border p-2 text-sm sm:col-span-2">
                <span>Active (available to modules)</span>
                <Switch
                  checked={edit.active}
                  onCheckedChange={(v) => setEdit({ ...edit, active: v })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => edit && preview(edit)}>
              <Eye className="h-4 w-4" /> Preview
            </Button>
            {gate.can(templates.some((t) => t.id === edit?.id) ? "Edit" : "Create") && <Button
              className="bg-gradient-emerald text-white"
              disabled={!edit?.name.trim() || !edit?.subject.trim()}
              onClick={() => {
                saveTemplate(edit, me.name);
                setEdit(null);
                toast.success("Template saved (new version)");
              }}
            >
              <Save className="h-4 w-4" /> Save
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!styleEdit} onOpenChange={(o) => !o && setStyleEdit(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Design style</DialogTitle>
            <DialogDescription>Applied to every template that uses it.</DialogDescription>
          </DialogHeader>
          {styleEdit && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Name</Label>
                <Input
                  className="h-8"
                  value={styleEdit.name}
                  onChange={(e) => setStyleEdit({ ...styleEdit, name: e.target.value })}
                />
              </div>
              {[
                ["headerStyle", ["Logo left", "Logo centre", "Letterhead band", "Minimal"]],
                [
                  "footerStyle",
                  ["Address + CIN", "Page number only", "Confidentiality note", "None"],
                ],
                ["watermark", ["", "CONFIDENTIAL", "DRAFT", "SEEREON", "ORIGINAL"]],
                ["font", ["Calibri", "Inter", "Georgia", "Times New Roman"]],
              ].map(([k, opts]) => (
                <div key={k} className="space-y-1">
                  <Label className="text-xs capitalize">{k.replace("Style", " style")}</Label>
                  <Select
                    value={String(styleEdit[k]) || "none"}
                    onValueChange={(v) =>
                      setStyleEdit({ ...styleEdit, [k]: v === "none" ? "" : v })
                    }
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {opts.map((o) => (
                        <SelectItem key={o || "none"} value={o || "none"}>
                          {o || "None"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
              <div className="space-y-1">
                <Label className="text-xs">Accent colour</Label>
                <Input
                  className="h-8"
                  type="color"
                  value={styleEdit.accent}
                  onChange={(e) => setStyleEdit({ ...styleEdit, accent: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Font size (pt)</Label>
                <Input
                  className="h-8"
                  type="number"
                  value={styleEdit.fontSize}
                  onChange={(e) => setStyleEdit({ ...styleEdit, fontSize: Number(e.target.value) })}
                />
              </div>
              <div className="border-border flex items-center justify-between rounded-lg border p-2 text-sm sm:col-span-2">
                <span>Signature block</span>
                <Switch
                  checked={styleEdit.showSignatureBlock}
                  onCheckedChange={(v) => setStyleEdit({ ...styleEdit, showSignatureBlock: v })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            {gate.can(styles.some((s) => s.id === styleEdit?.id) ? "Edit" : "Create") && <Button
              className="bg-gradient-emerald text-white"
              disabled={!styleEdit?.name.trim()}
              onClick={() => {
                saveStyle(styleEdit);
                setStyleEdit(null);
                toast.success("Style saved");
              }}
            >
              Save
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* --------------------------- Salary configuration --------------------------- */
// Backed by the Salary Configuration API (/salary-configurations). The UI keeps its camelCase shape; these two
// mappers are the only place that knows the API field names.
const SALARY_FALLBACK_OPTIONS = {
  wageTypes: WAGE_TYPES,
  employeeCategories: ["On-Roll", "Contractual", "Trainee"],
  bases: [
    "% of CTC",
    "% of Annual CTC",
    "% of Basic",
    "% of Basic + VDA",
    "% of Gross",
    "Fixed monthly",
    "Fixed yearly",
    "Fixed daily",
    "Balancing",
    "Monthly CTC - Gross",
  ],
  templates: [],
};

const salaryComponentFromApi = (c) => ({
  code: c.code ?? undefined,
  label: c.label,
  // a row that does not say is an employee row
  configuration: c.configuration ?? "Employee",
  section: c.section,
  basis: c.basis,
  value: Number(c.value ?? 0),
  cap: c.cap == null ? undefined : Number(c.cap),
  taxable: !!c.taxable,
  showOnPayslip: !!c.show_on_payslip,
});

const salaryStructureFromApi = (r) => ({
  id: r.id,
  grade: r.grade_code,
  name: r.name,
  wageType: r.wage_type,
  employeeCategory: r.employee_category,
  workingDays: r.working_days,
  notes: r.notes ?? "",
  active: r.is_active,
  components: (r.components ?? []).map(salaryComponentFromApi),
});

const salaryStructureToApi = (d) => ({
  grade_code: d.grade.trim(),
  name: d.name.trim(),
  wage_type: d.wageType,
  employee_category: d.employeeCategory,
  working_days: Number(d.workingDays) || 26,
  notes: d.notes?.trim() || null,
  is_active: d.active ?? true,
  components: d.components.map((c) => ({
    // A new row has no code yet: the server derives one (BASIC, HRA, VDA … or C<n>).
    ...(c.code ? { code: c.code } : {}),
    label: c.label.trim(),
    configuration: c.configuration,
    section: c.section,
    basis: c.basis,
    value: c.basis === "Balancing" ? 0 : Number(c.value) || 0,
    cap: c.basis === "Balancing" || !c.cap ? null : Number(c.cap),
    taxable: !!c.taxable,
    show_on_payslip: !!c.showOnPayslip,
  })),
});

const salaryBreakupFromApi = (b) => ({
  wageType: b.wage_type,
  workingDays: b.working_days,
  basic: b.basic,
  monthlyGross: b.monthly_gross,
  employerCostMonthly: b.employer_cost_monthly,
  monthlyCtc: b.monthly_ctc,
  employerMonthly: b.monthly_exclusions,
  monthlyDeductions: b.monthly_deductions ?? 0,
  monthlyNet: b.monthly_net ?? b.monthly_gross,
  // the actual CTC less the employer components: what the employee components are worked out on
  employeeCtcMonthly: b.employee_ctc_monthly,
  employeeCtcAnnual: b.employee_ctc_annual,
  dailyRate: b.daily_rate,
  employerPf: b.employer_pf_monthly,
  // one amount per component, in the structure's own order
  monthly: (b.components ?? []).map((c) => c.monthly_amount),
  // ... and for the year: an employer component is taken off the annual CTC once for the year
  annual: (b.components ?? []).map((c) => c.annual_amount),
  annualCtc: b.annual_ctc,
  employerAnnual: b.annual_exclusions ?? 0,
});

// "% of Annual CTC" is the stored name; the screen shows it as "% of monthly CTC"
const salaryBasisLabel = (basis) => (basis === "% of Annual CTC" ? "% of monthly CTC" : basis);

const salaryValueText = (c) =>
  c.basis === "Fixed monthly"
    ? inr(c.value)
    : c.basis === "Fixed yearly"
      ? `${inr(c.value)} / year`
      : c.basis === "Fixed daily"
      ? `${inr(c.value)} / day`
      : c.basis === "Balancing"
        ? "residual"
        : c.basis === "Monthly CTC - Gross"
          ? "CTC − gross"
        : `${c.value} %`;

// One pay grade holds two configurations, and every component is an Inclusion or an Exclusion:
//   Employee exclusion (PF, bonus, medical) -> taken off the monthly CTC; what is left is the gross salary
//   Employee inclusion (Basic, HRA, ...)     -> a part of the gross salary
//   Employer exclusion (EPS, EPF)            -> deducted from the gross salary; what is left is the net amount
//   Employer inclusion                       -> added to the monthly CTC
const SALARY_GROUPS = [
  {
    configuration: "Employee",
    title: "Employee configuration",
    hint: "Exclusions (PF, bonus, medical) are taken off the monthly CTC, and what is left is the gross salary. Inclusions (Basic, HRA, allowances) are the parts of that gross salary.",
  },
  {
    configuration: "Employer",
    title: "Employer configuration",
    hint: "Exclusions (EPS, EPF) are deducted from the gross salary. What is left is the monthly net amount.",
  },
];
// whether a component works on the monthly CTC, before the gross salary
const salaryOffCtc = (c) => (c.configuration === "Employer") !== (c.section === "Exclusion");
// the structure as it is worked out, top to bottom
const SALARY_VIEW = [
  {
    key: "ctc",
    title: "Employee configuration — exclusions",
    hint: "Taken off the monthly CTC. What is left is the gross salary.",
    match: salaryOffCtc,
    totals: (bk) => [
      ["gross-left", "Gross salary / month (monthly CTC − the exclusions above)", bk?.employeeCtcMonthly],
    ],
  },
  {
    key: "pay",
    title: "Employee configuration — inclusions",
    hint: "The parts of the gross salary.",
    match: (c) => c.configuration !== "Employer" && c.section !== "Exclusion",
    totals: (bk) => [["gross", "Monthly gross (inclusions)", bk?.monthlyGross]],
  },
  {
    key: "ded",
    title: "Employer configuration — exclusions",
    hint: "Deducted from the gross salary. What is left is the monthly net amount.",
    match: (c) => c.configuration === "Employer" && c.section === "Exclusion",
    totals: (bk) => [
      ["ded", "Deducted from the gross salary", bk?.monthlyDeductions],
      ["net", "Monthly net amount (gross salary − the deductions above)", bk?.monthlyNet],
    ],
  },
];
const SALARY_SECTIONS = ["Inclusion", "Exclusion"];

const salaryStructureLabel = (x) =>
  `${x.grade} — ${x.name} (${x.wageType} · ${x.employeeCategory})`;

export function SalaryConfigTab({ screen } = {}) {
  // Master Data scopes this to "salary-configuration"; elsewhere (no scope) every button is shown.
  const gate = useScreenGate(screen);
  const [structures, setStructures] = useState([]);
  const [listState, setListState] = useState("loading"); // loading | ready | error
  const [options, setOptions] = useState(SALARY_FALLBACK_OPTIONS);
  const [selectedId, setSelectedId] = useState(null);
  const [ctc, setCtc] = useState("1800000");
  const s = structures.find((x) => x.id === selectedId) ?? structures[0] ?? null;
  const [draft, setDraft] = useState(null);
  // True while a NEW draft still holds the untouched default rows: changing its wage type or employee category
  // then swaps in that combination's defaults. Any edit to the rows turns it off.
  const [draftPristine, setDraftPristine] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const loadStructures = useCallback(async (selectId) => {
    try {
      const res = await getSalaryConfigurations({ page: 1, page_size: 100 });
      const rows = (res?.data?.items ?? []).map(salaryStructureFromApi);
      setStructures(rows);
      setListState("ready");
      if (selectId) setSelectedId(selectId);
    } catch (err) {
      setListState("error");
      toast.error(apiErrorMessage(err, "Could not load the salary structures."));
    }
  }, []);

  useEffect(() => {
    loadStructures();
    getSalaryConfigurationOptions()
      .then((res) => {
        const o = res?.data ?? {};
        setOptions({
          wageTypes: o.wage_types ?? SALARY_FALLBACK_OPTIONS.wageTypes,
          employeeCategories: o.employee_categories ?? SALARY_FALLBACK_OPTIONS.employeeCategories,
          bases: o.bases ?? SALARY_FALLBACK_OPTIONS.bases,
          templates: o.templates ?? [],
        });
      })
      .catch(() => {}); // the built-in dropdown values still work
  }, [loadStructures]);

  /** Default component rows of a wage type + employee category (Basic 50 % of CTC, HRA 40 % of Basic …). */
  const templateFor = useCallback(
    (wageType, employeeCategory) =>
      (
        options.templates.find(
          (t) => t.wage_type === wageType && t.employee_category === employeeCategory,
        )?.components ?? []
      ).map(salaryComponentFromApi),
    [options.templates],
  );

  // ---- Salary calculator of the selected structure (server-computed) ----
  const [bk, setBk] = useState(null);
  const [bkError, setBkError] = useState("");
  const structureId = s?.id ?? null;
  useEffect(() => {
    if (!structureId) {
      setBk(null);
      setBkError("");
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const annual = Number(ctc) || 0;
      calculateSalaryConfiguration(structureId, annual > 0 ? { annual_ctc: annual } : {}, {
        signal: controller.signal,
      })
        .then((res) => {
          setBk(salaryBreakupFromApi(res.data));
          setBkError("");
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setBk(null);
          setBkError(apiErrorMessage(err, "Could not calculate the salary."));
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `s` is in the list so an edit of the selected structure recalculates
  }, [structureId, ctc, s]);

  // ---- Structure dialog ----
  const draftClash =
    !!draft &&
    structures.some(
      (x) =>
        x.id !== draft.id &&
        x.grade.toLowerCase() === draft.grade.trim().toLowerCase() &&
        x.employeeCategory === draft.employeeCategory,
    );
  // Grade codes come from Master Data → Pay grades & bands. Re-fetched each time the dialog opens so a grade
  // added a moment ago is already in the dropdown.
  const [payGrades, setPayGrades] = useState([]);
  const [payGradesState, setPayGradesState] = useState("idle"); // idle | loading | ready | error
  const dialogOpen = !!draft;
  useEffect(() => {
    if (!dialogOpen) return;
    let alive = true;
    setPayGradesState("loading");
    getPayGrades({ status: "Active", sort_by: "grade_code", sort_order: "asc", page_size: 100 })
      .then((res) => {
        const d = res?.data?.data ?? res?.data ?? [];
        const rows = Array.isArray(d) ? d : (d.items ?? d.pay_grades ?? []);
        if (!alive) return;
        setPayGrades(rows.filter((g) => g.grade_code && (g.status ?? "Active") === "Active"));
        setPayGradesState("ready");
      })
      .catch(() => alive && setPayGradesState("error"));
    return () => {
      alive = false;
    };
  }, [dialogOpen]);
  // A structure whose pay grade was deactivated or removed since keeps its own code selectable.
  const draftOriginalGrade = draft?.id
    ? (structures.find((x) => x.id === draft.id)?.grade ?? null)
    : null;
  const gradeOptions = useMemo(() => {
    const codes = payGrades.map((g) => g.grade_code);
    return draftOriginalGrade && !codes.includes(draftOriginalGrade)
      ? [{ grade_code: draftOriginalGrade, band: "" }, ...payGrades]
      : payGrades;
  }, [payGrades, draftOriginalGrade]);

  // Live check of the draft against the server's rules, at the calculator's CTC (nothing is saved).
  const [preview, setPreview] = useState(null); // { gross, cost } | { error }
  useEffect(() => {
    if (!draft) {
      setPreview(null);
      return;
    }
    if (!draft.name.trim() || draft.components.some((c) => !c.label.trim())) {
      setPreview(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const payload = salaryStructureToApi(draft);
      previewSalaryConfiguration(
        { ...payload, grade_code: payload.grade_code || "NEW" },
        Number(ctc) || 0,
        { signal: controller.signal },
      )
        .then((res) =>
          setPreview({
            gross: res.data.monthly_gross,
            net: res.data.monthly_net ?? res.data.monthly_gross,
            employer: res.data.annual_exclusions,
            employeeCtc: res.data.employee_ctc_monthly,
          }),
        )
        .catch((err) => {
          if (controller.signal.aborted) return;
          setPreview({ error: apiErrorMessage(err, "The structure could not be checked.") });
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draft, ctc]);

  const editRows = (components) => {
    setDraftPristine(false);
    setDraft((d) => (d ? { ...d, components } : d));
  };
  const setComp = (i, patch) =>
    draft && editRows(draft.components.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  /** Wage type / employee category of the draft; a still-untouched new draft takes that combination's defaults. */
  const setDraftKind = (patch) => {
    const next = { ...draft, ...patch };
    if (draftPristine) {
      const rows = templateFor(next.wageType, next.employeeCategory);
      if (rows.length) next.components = rows;
    }
    setDraft(next);
  };

  const openNew = () => {
    const wageType = options.wageTypes[0] ?? "Salaried";
    const employeeCategory = options.employeeCategories[0] ?? "On-Roll";
    const rows = templateFor(wageType, employeeCategory);
    setDraftPristine(rows.length > 0);
    setDraft({
      grade: "",
      name: "New structure",
      wageType,
      employeeCategory,
      components: rows.length ? rows : (s?.components ?? []).map((c) => ({ ...c })),
      workingDays: 26,
      notes: "",
      active: true,
    });
  };

  const openEdit = async () => {
    if (!s) return;
    setDraftPristine(false);
    try {
      // the latest saved copy, in case someone else edited it since the list loaded
      const res = await getSalaryConfigurationById(s.id);
      setDraft(salaryStructureFromApi(res.data));
    } catch (err) {
      toast.error(apiErrorMessage(err, "Could not open the structure."));
      loadStructures();
    }
  };

  const saveDraft = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const payload = salaryStructureToApi(draft);
      const res = draft.id
        ? await updateSalaryConfiguration(draft.id, payload)
        : await createSalaryConfiguration(payload);
      setDraft(null);
      toast.success(draft.id ? "Structure updated" : "Structure created");
      await loadStructures(res.data.id);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Could not save the structure."));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    const target = toDelete;
    setToDelete(null);
    if (!target) return;
    try {
      await deleteSalaryConfiguration(target.id);
      toast.success("Structure deleted");
      setSelectedId(null);
      await loadStructures();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Could not delete the structure."));
    }
  };

  const [compDetail, setCompDetail] = useState(null); // index into s.components
  const detail = s && compDetail !== null ? s.components[compDetail] : null;
  const basisOptions = options.bases.filter(
    (b) => b !== "Fixed daily" || draft?.wageType === "Daily wage",
  );
  return (
    <div className="space-y-4">
      <Card className="shadow-card">
        <CardContent className="p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div>
              <div className="flex items-center gap-2 font-semibold">
                <Wallet className="text-primary h-4 w-4" /> Salary Configuration — structures by
                grade
              </div>
              <div className="text-muted-foreground text-xs">
                Each grade has an employer and an employee configuration, and every component of
                either is an inclusion (added) or an exclusion (deducted). The employer
                exclusions of the employee configuration (PF, bonus, medical) are taken off the monthly CTC (annual CTC ÷ 12) and what is left is the gross salary; the exclusions of the employer configuration (EPS, EPF) are deducted from that gross salary. Enter a CTC to see every component computed.
              </div>
            </div>
            <div className="ml-auto flex w-full min-w-0 flex-wrap gap-2 sm:w-auto">
              {s && (
                <>
                  <Select value={s.id} onValueChange={setSelectedId}>
                    <SelectTrigger className="h-8 w-full sm:w-[300px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {structures.map((x) => (
                        <SelectItem key={x.id} value={x.id}>
                          {salaryStructureLabel(x)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {gate.can("Edit") && <Button size="sm" variant="outline" onClick={openEdit}>
                    Edit structure
                  </Button>}
                  {gate.can("Delete") && <Button
                    size="sm"
                    variant="outline"
                    className="text-destructive"
                    onClick={() => setToDelete(s)}
                  >
                    <Trash2 className="h-4 w-4" /> Delete
                  </Button>}
                </>
              )}
              {gate.can("Create") && <Button
                size="sm"
                className="bg-gradient-emerald text-white"
                disabled={listState !== "ready"}
                onClick={openNew}
              >
                <Plus className="h-4 w-4" /> New
              </Button>}
            </div>
          </div>
          {!s ? (
            <div className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
              {listState === "loading" ? (
                "Loading salary structures…"
              ) : listState === "error" ? (
                <>
                  The salary structures could not be loaded.{" "}
                  <button
                    type="button"
                    className="text-primary underline"
                    onClick={() => {
                      setListState("loading");
                      loadStructures();
                    }}
                  >
                    Retry
                  </button>
                </>
              ) : (
                "No salary structure yet. Click New to create the first one."
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                    <tr>
                      {[
                        "Section",
                        "Component",
                        "Basis",
                        "Value",
                        "Cap",
                        "Amount @ CTC",
                      ].map((h) => (
                        <th key={h} className="p-2 text-left">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    <tr className="text-xs font-semibold">
                      <td className="p-2" colSpan={5}>
                        Annual CTC
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {bk?.annualCtc != null ? inr(bk.annualCtc) : "—"}
                      </td>
                    </tr>
                    <tr className="text-xs font-semibold">
                      <td className="p-2" colSpan={5}>
                        Monthly CTC (annual CTC ÷ 12)
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {bk?.annualCtc != null ? inr(bk.annualCtc / 12) : "—"}
                      </td>
                    </tr>
                    {SALARY_VIEW.flatMap((g) => {
                      const rows = s.components
                        .map((c, i) => ({ c, i }))
                        .filter((x) => g.match(x.c));
                      const totalRow = (key, label, value) => (
                        <tr key={`${g.key}-${key}`} className="text-xs font-semibold">
                          <td className="p-2" colSpan={5}>
                            {label}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {bk && value != null ? inr(value) : "—"}
                          </td>
                        </tr>
                      );
                      return [
                        <tr key={`${g.key}-head`} className="bg-muted/30">
                          <td className="p-2" colSpan={6}>
                            <span className="text-foreground text-xs font-semibold">{g.title}</span>
                            <span className="text-muted-foreground ml-2 text-xs">{g.hint}</span>
                          </td>
                        </tr>,
                        ...(rows.length
                          ? rows.map(({ c, i }) => (
                              <tr
                                key={`${g.key}-${c.code ?? i}`}
                                className={clickableRow}
                                onClick={() => setCompDetail(i)}
                              >
                                <td className="p-2">
                                  <Badge
                                    variant="outline"
                                    className={
                                      c.section === "Inclusion"
                                        ? "border-primary/30 bg-primary/10 text-primary"
                                        : ""
                                    }
                                  >
                                    {c.section}
                                  </Badge>
                                </td>
                                <td className="text-foreground p-2 font-medium">
                                  {c.label}
                                  <div className="text-muted-foreground font-mono text-[10px]">
                                    {c.code}
                                  </div>
                                </td>
                                <td className="p-2">{salaryBasisLabel(c.basis)}</td>
                                <td className="p-2">{salaryValueText(c)}</td>
                                <td className="p-2">{c.cap ? inr(c.cap) : "—"}</td>
                                <td className="text-foreground p-2 text-right tabular-nums">
                                  {bk
                                    ? `${c.section === "Exclusion" ? "− " : "+ "}${inr(bk.monthly[i] ?? 0)}`
                                    : "—"}
                                </td>
                              </tr>
                            ))
                          : [
                              <tr key={`${g.key}-none`}>
                                <td className="text-muted-foreground p-2 text-xs" colSpan={6}>
                                  No component here. Add one with Edit structure.
                                </td>
                              </tr>,
                            ]),
                        ...g.totals(bk).map(([key, label, value]) => totalRow(key, label, value)),
                      ];
                    })}
                  </tbody>
                </table>
              </div>
              <div className="space-y-3">
                <div className="border-primary/20 bg-primary/5 rounded-xl border p-4">
                  <div className="flex items-center gap-1 text-xs font-semibold">
                    <Calculator className="h-3.5 w-3.5" /> Salary calculator
                  </div>
                  <Label className="text-muted-foreground mt-2 block text-xs">Annual CTC (₹)</Label>
                  <Input
                    type="number"
                    value={ctc}
                    onChange={(e) => setCtc(e.target.value)}
                    className="mt-1 h-8"
                  />
                  {bkError && <div className="text-destructive mt-2 text-xs">{bkError}</div>}
                  <div className="mt-3 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span>Wage type</span>
                      <b>{s.wageType}</b>
                    </div>
                    <div className="flex justify-between">
                      <span>Employee category</span>
                      <b>{s.employeeCategory}</b>
                    </div>
                    <div className="flex justify-between">
                      <span>Annual CTC</span>
                      <b>{bk?.annualCtc != null ? inr(bk.annualCtc) : "—"}</b>
                    </div>
                    <div className="flex justify-between">
                      <span>Monthly CTC</span>
                      <b>{bk?.annualCtc != null ? inr(bk.annualCtc / 12) : "—"}</b>
                    </div>
                    {/* every amount, in the order it is worked out */}
                    {SALARY_VIEW.map((g) => {
                      const rows = s.components
                        .map((c, i) => ({ c, i }))
                        .filter((x) => g.match(x.c));
                      const sign = (c) =>
                        g.key === "pay" ? "" : c.section === "Exclusion" ? "− " : "+ ";
                      return (
                        <div key={g.key} className="border-border space-y-1 border-t pt-1">
                          {rows.map(({ c, i }) => (
                            <div key={i} className="text-muted-foreground flex justify-between">
                              <span>
                                {sign(c)}
                                {c.label}
                              </span>
                              <span className="tabular-nums">
                                {bk ? `${sign(c)}${inr(bk.monthly[i] ?? 0)}` : "—"}
                              </span>
                            </div>
                          ))}
                          {g.key === "ctc" && (
                            <div className="flex justify-between">
                              <span>Gross salary / month</span>
                              <b>{bk?.employeeCtcMonthly != null ? inr(bk.employeeCtcMonthly) : "—"}</b>
                            </div>
                          )}
                          {g.key === "pay" && (
                            <div className="flex justify-between">
                              <span>Total of the inclusions</span>
                              <b>{bk ? inr(bk.monthlyGross) : "—"}</b>
                            </div>
                          )}
                          {g.key === "ded" && (
                            <>
                              <div className="flex justify-between">
                                <span>Deducted from the gross</span>
                                <b>{bk ? `− ${inr(bk.monthlyDeductions)}` : "—"}</b>
                              </div>
                              <div className="flex justify-between">
                                <span>Monthly net amount</span>
                                <b>{bk ? inr(bk.monthlyNet) : "—"}</b>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                    <div className="flex justify-between">
                      <span>Daily rate ({s.workingDays} d)</span>
                      <b>{bk ? inr(bk.dailyRate) : "—"}</b>
                    </div>
                    <div className="flex justify-between">
                      <span>Employer PF / month</span>
                      <b>{bk ? inr(bk.employerPf) : "—"}</b>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!draft} onOpenChange={(o) => !o && !saving && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Salary structure — {draft?.grade || "New"}</DialogTitle>
            <DialogDescription>
              Mark every component as an inclusion (added) or an exclusion (deducted). Exclusions
              of the employee configuration come off the monthly CTC and leave the gross salary; its
              inclusions are the parts of that gross. Exclusions of the employer configuration are
              deducted from the gross salary.
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs">Grade code</Label>
                  <Select
                    value={draft.grade}
                    onValueChange={(v) => setDraft({ ...draft, grade: v })}
                    disabled={gradeOptions.length === 0}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue
                        placeholder={
                          payGradesState === "loading"
                            ? "Loading grades…"
                            : payGradesState === "error"
                              ? "Could not load grades"
                              : gradeOptions.length === 0
                                ? "No pay grades yet"
                                : "Select grade"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {gradeOptions.map((g) => (
                        <SelectItem key={g.grade_code} value={g.grade_code}>
                          {g.grade_code}
                          {g.band ? ` — ${g.band}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {payGradesState !== "loading" && gradeOptions.length === 0 && (
                    <div className="text-muted-foreground text-[11px]">
                      {payGradesState === "error"
                        ? "Pay grades could not be loaded. Close and reopen to retry."
                        : "Add grades under Pay grades & bands first."}
                    </div>
                  )}
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Name</Label>
                  <Input
                    className="h-8"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Wage type</Label>
                  <Select value={draft.wageType} onValueChange={(v) => setDraftKind({ wageType: v })}>
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {options.wageTypes.map((w) => (
                        <SelectItem key={w} value={w}>
                          {w}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Employee category</Label>
                  <Select
                    value={draft.employeeCategory}
                    onValueChange={(v) => setDraftKind({ employeeCategory: v })}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {options.employeeCategories.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Working days / month</Label>
                  <Input
                    className="h-8"
                    type="number"
                    min={1}
                    max={31}
                    value={draft.workingDays}
                    onChange={(e) => setDraft({ ...draft, workingDays: e.target.value })}
                  />
                </div>
              </div>
              {SALARY_GROUPS.map((g) => {
                const rows = draft.components
                  .map((c, i) => ({ c, i }))
                  .filter((x) => x.c.configuration === g.configuration);
                const employer = g.configuration === "Employer";
                return (
                  <div key={g.configuration} className="border-border space-y-2 rounded-xl border p-3">
                    <div>
                      <div className="text-sm font-semibold">{g.title}</div>
                      <div className="text-muted-foreground text-xs">{g.hint}</div>
                    </div>
                    {rows.length === 0 && (
                      <div className="text-muted-foreground text-xs">
                        No {g.configuration.toLowerCase()} component yet.
                      </div>
                    )}
                    {rows.map(({ c, i }) => (
                      <div
                        key={i}
                        className="border-border grid grid-cols-1 items-center gap-2 rounded-lg border p-2 text-xs sm:grid-cols-[1fr_1.5fr_1.2fr_0.8fr_0.8fr_auto]"
                      >
                        <Select
                          value={c.section}
                          onValueChange={(v) =>
                            setComp(i, {
                              section: v,
                              // only an employee inclusion can be the balancing component
                              ...(c.basis === "Balancing" && (employer || v !== "Inclusion")
                                ? { basis: "Fixed monthly" }
                                : {}),
                            })
                          }
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {SALARY_SECTIONS.map((x) => (
                              <SelectItem key={x} value={x}>
                                {x}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          className="h-8"
                          value={c.label}
                          onChange={(e) => setComp(i, { label: e.target.value })}
                        />
                        <Select value={c.basis} onValueChange={(v) => setComp(i, { basis: v })}>
                          <SelectTrigger className="h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {/* keep a saved basis selectable even if this wage type no longer offers it;
                                the balancing component is an inclusion of the employee configuration */}
                            {(basisOptions.includes(c.basis)
                              ? basisOptions
                              : [...basisOptions, c.basis]
                            )
                              .filter(
                                (b) =>
                                  b === c.basis ||
                                  (b === "Balancing" || b === "Monthly CTC - Gross"
                                    ? !employer && c.section === "Inclusion"
                                    : b === "Fixed yearly"
                                      ? // an amount for the whole year: only for a row taken off the CTC
                                        salaryOffCtc(c)
                                      : b === "% of Gross"
                                        ? // an employee inclusion is itself part of the gross
                                          employer || c.section !== "Inclusion"
                                        : true),
                              )
                              .map((b) => (
                                <SelectItem key={b} value={b}>
                                  {salaryBasisLabel(b)}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        <Input
                          className="h-8"
                          type="number"
                          value={c.value}
                          disabled={c.basis === "Balancing" || c.basis === "Monthly CTC - Gross"}
                          onChange={(e) => setComp(i, { value: Number(e.target.value) })}
                        />
                        <Input
                          className="h-8"
                          type="number"
                          placeholder="cap"
                          value={c.cap ?? ""}
                          disabled={c.basis === "Balancing" || c.basis === "Monthly CTC - Gross"}
                          onChange={(e) =>
                            setComp(i, { cap: e.target.value ? Number(e.target.value) : undefined })
                          }
                        />
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => editRows(draft.components.filter((_, j) => j !== i))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        editRows([
                          ...draft.components,
                          {
                            label: "New component",
                            configuration: g.configuration,
                            // the usual kind of each: an employer row is deducted from the gross, an
                            // employee row is added to the pay. Either can be switched on the row.
                            section: employer ? "Exclusion" : "Inclusion",
                            basis: employer ? "% of Basic" : "Fixed monthly",
                            value: 0,
                            taxable: !employer,
                            showOnPayslip: !employer,
                          },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> {g.configuration} component
                    </Button>
                  </div>
                );
              })}
              {preview &&
                (preview.error ? (
                  <div className="text-destructive text-xs">{preview.error}</div>
                ) : (
                  <div className="text-muted-foreground text-xs">
                    At an annual CTC of {inr(Number(ctc) || 0)}: taken off the monthly CTC{" "}
                    <b className="text-foreground">{inr((preview.employer ?? 0) / 12)}</b>, gross
                    salary{" "}
                    <b className="text-foreground">
                      {preview.employeeCtc != null ? inr(preview.employeeCtc) : "—"}
                    </b>{" "}
                    a month, monthly net amount{" "}
                    <b className="text-foreground">{inr(preview.net)}</b>.
                  </div>
                ))}
            </div>
          )}
          <DialogFooter>
            {draftClash && (
              <span className="text-destructive mr-auto text-xs">
                Grade {draft?.grade} already has a {draft?.employeeCategory} structure — choose
                another grade or category.
              </span>
            )}
            <Button variant="outline" disabled={saving} onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              className="bg-gradient-emerald text-white"
              disabled={
                saving ||
                !draft?.grade.trim() ||
                !draft?.name.trim() ||
                draftClash ||
                !draft?.components.length ||
                !!draft?.components.some((c) => c.value < 0 || !c.label.trim())
              }
              onClick={saveDraft}
            >
              <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title="Delete salary structure?"
        description={`Are you sure you want to delete "${toDelete ? salaryStructureLabel(toDelete) : ""}"? This action cannot be undone.`}
        onConfirm={confirmDelete}
      />

      {detail && (
        <RecordDetailDialog
          onClose={() => setCompDetail(null)}
          title={detail.label}
          subtitle={`${detail.code} · ${salaryStructureLabel(s)}`}
          badges={
            <Badge
              variant="outline"
              className={
                detail.section === "Inclusion" ? "border-primary/30 bg-primary/10 text-primary" : ""
              }
            >
              {detail.configuration} · {detail.section}
            </Badge>
          }
          record={{
            code: detail.code,
            label: detail.label,
            configuration: `${detail.configuration} configuration`,
            section: detail.section,
            basis: salaryBasisLabel(detail.basis),
            value: salaryValueText(detail),
            cap: detail.cap ? inr(detail.cap) : "—",
            structure: `${s.grade} — ${s.name}`,
            wageType: s.wageType,
            employeeCategory: s.employeeCategory,
            annualCtc: inr(Number(ctc) || 0),
            monthlyAtCtc: bk
              ? inr(bk.monthly[compDetail] ?? 0)
              : "—",
          }}
          labels={{
            code: "Component code",
            label: "Component",
            monthlyAtCtc: "Amount @ CTC",
            annualCtc: "Annual CTC (calculator)",
            wageType: "Wage type",
            employeeCategory: "Employee category",
          }}
          sections={[
            { title: "Component", keys: ["code", "label", "configuration", "section"] },
            {
              title: "Computation",
              keys: ["basis", "value", "cap"],
            },
            {
              title: "At current CTC",
              keys: ["structure", "wageType", "employeeCategory", "annualCtc", "monthlyAtCtc"],
            },
          ]}
        />
      )}
    </div>
  );
}

/* --------------------- Assessment & evaluation parameters --------------------- */
/** The company's master interview rounds (Master Data › Interview rounds). */
function useMasterRounds(orgId) {
  const [rounds, setRounds] = useState([]);
  useEffect(() => {
    let live = true;
    createInterviewRoundApi(orgId)
      .list()
      .then((res) => {
        const items = res?.data?.items ?? res?.data?.data ?? [];
        if (live) setRounds(items.filter((r) => !r.job_id));
      })
      .catch((error) => toast.error(apiErrorMessage(error, "Unable to load interview rounds.")));
    return () => {
      live = false;
    };
  }, [orgId]);
  return rounds;
}

/** Which interview rounds score a parameter: every round, or the ticked ones. */
function RoundChoices({ value, rounds, onChange }) {
  const toggle = (id, on) => onChange(on ? [...value, id] : value.filter((x) => x !== id));
  const options = [
    ...rounds.filter((r) => r.status === "Active" || value.includes(r.id)),
    ...value.filter((v) => !rounds.some((r) => r.id === v)).map((v) => ({ id: v, name: v })),
  ];
  return (
    <div className="border-border max-h-40 space-y-1.5 overflow-y-auto rounded-md border p-2 text-sm">
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={value.length === 0} onChange={() => onChange([])} />
        All rounds
      </label>
      {options.map((r) => (
        <label key={r.id} className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.includes(r.id)}
            onChange={(e) => toggle(r.id, e.target.checked)}
          />
          {r.name}
        </label>
      ))}
      {options.length === 0 && (
        <p className="text-muted-foreground text-xs">
          Add rounds in Master Data › Interview rounds to choose them here.
        </p>
      )}
    </div>
  );
}

export function AssessmentParamsTab({ screen } = {}) {
  // Master Data scopes this to "assessment-evaluation-parameters"; elsewhere every button is shown.
  const gate = useScreenGate(screen);
  const orgId = useActiveOrgId();
  const api = useMemo(() => createAssessmentParamApi(orgId), [orgId]);
  const evalApi = useMemo(() => createEvaluationParamApi(orgId), [orgId]);
  const [params, setParams] = useState([]);
  const [evals, setEvals] = useState([]);
  const [edit, setEdit] = useState(null);
  const [ev, setEv] = useState(null);
  const rounds = useMasterRounds(orgId);
  // "Applies to" holds round ids; anything else (older job families) is shown as written.
  const roundName = (value) => rounds.find((r) => r.id === value)?.name ?? value;
  // Next free ids — a count-based id reused an existing one after a parameter was removed, so "Save" overwrote it.
  const nextId = (prefix, rows) =>
    `${prefix}-${String(rows.reduce((m, r) => Math.max(m, Number(String(r.id).replace(`${prefix}-`, "")) || 0), 0) + 1).padStart(2, "0")}`;

  // GET /recruitment/assessment-parameters
  const reload = useCallback(async () => {
    try {
      setParams(await api.list());
    } catch (error) {
      console.error("Failed to load assessment parameters:", error);
      toast.error(apiErrorMessage(error, "Unable to load assessment parameters."));
    }
  }, [api]);

  // GET /performance/evaluation-parameters
  const reloadEvals = useCallback(async () => {
    try {
      setEvals(await evalApi.list());
    } catch (error) {
      console.error("Failed to load evaluation parameters:", error);
      toast.error(apiErrorMessage(error, "Unable to load evaluation parameters."));
    }
  }, [evalApi]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    reloadEvals();
  }, [reloadEvals]);

  // POST (new) or PUT (existing — rows loaded from the API carry _apiId)
  const handleSave = async () => {
    try {
      if (edit._apiId) await api.update(edit._apiId, edit);
      else await api.create(edit);
      setEdit(null);
      toast.success("Saved");
      await reload();
    } catch (error) {
      console.error("Failed to save assessment parameter:", error);
      toast.error(apiErrorMessage(error, "Unable to save the parameter."));
    }
  };

  // PATCH /{id}/status
  const handleToggle = async (p, active) => {
    try {
      await api.toggleStatus(p._apiId, active);
      await reload();
    } catch (error) {
      console.error("Failed to update status:", error);
      toast.error(apiErrorMessage(error, "Unable to update the status."));
    }
  };

  // DELETE /{id}
  const handleRemove = async (p) => {
    try {
      await api.remove(p._apiId);
      toast.success("Removed");
      await reload();
    } catch (error) {
      console.error("Failed to remove assessment parameter:", error);
      toast.error(apiErrorMessage(error, "Unable to remove the parameter."));
    }
  };

  // Evaluation parameter: POST (new) or PUT (existing — rows loaded from the API carry _apiId)
  const handleSaveEval = async () => {
    try {
      if (ev._apiId) await evalApi.update(ev._apiId, ev);
      else await evalApi.create(ev);
      setEv(null);
      toast.success("Saved");
      await reloadEvals();
    } catch (error) {
      console.error("Failed to save evaluation parameter:", error);
      toast.error(apiErrorMessage(error, "Unable to save the parameter."));
    }
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-card">
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <div>
              <div className="flex items-center gap-2 font-semibold">
                <ClipboardList className="text-primary h-4 w-4" /> Candidate assessment parameters
              </div>
              <div className="text-muted-foreground text-xs">
                Scored after each interview round; weights compare the parameters of the same round.
              </div>
            </div>
            {gate.can("Create") && <Button
              size="sm"
              className="bg-gradient-emerald ml-auto text-white"
              onClick={() =>
                setEdit({
                  id: nextId("AP", params),
                  name: "",
                  group: "Technical",
                  weight: 10,
                  scale: 10,
                  description: "",
                  appliesTo: [],
                  mandatory: false,
                  active: true,
                })
              }
            >
              <Plus className="h-4 w-4" /> Parameter
            </Button>}
          </div>
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {[
                  "Parameter",
                  "Group",
                  "Weight",
                  "Scale",
                  "Applies to",
                  "Mandatory",
                  "Active",
                  "",
                ].map((h) => (
                  <th key={h} className="p-2 text-left">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {params.map((p) => (
                <tr key={p.id} className="hover:bg-muted/30">
                  <td className="p-2 font-medium">
                    {p.name}
                    <div className="text-muted-foreground text-xs">{p.description}</div>
                  </td>
                  <td className="p-2">
                    <Badge variant="outline">{p.group}</Badge>
                  </td>
                  <td className="p-2">{p.weight} %</td>
                  <td className="p-2">1–{p.scale}</td>
                  <td className="p-2 text-xs">
                    {p.appliesTo.length ? p.appliesTo.map(roundName).join(", ") : "All rounds"}
                  </td>
                  <td className="p-2">{p.mandatory ? "Yes" : "—"}</td>
                  <td className="p-2">
                    <Switch checked={p.active} disabled={!gate.can("Edit")} onCheckedChange={(v) => handleToggle(p, v)} />
                  </td>
                  <td className="p-2">
                    {gate.can("Edit") && <Button size="sm" variant="ghost" className="h-7" onClick={() => setEdit(p)}>
                      Edit
                    </Button>}
                    {gate.can("Delete") && <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive h-7"
                      onClick={() => handleRemove(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <Card className="shadow-card">
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <div>
              <div className="text-sm font-semibold">
                Employee evaluation parameters (appraisal, goals, reviews)
              </div>
              <div className="text-muted-foreground text-xs">
                Rated by the employee (self) and the manager on every quarterly review and the
                annual appraisal.
              </div>
            </div>
            {gate.can("Create") && <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={() =>
                setEv({
                  id: nextId("EP", evals),
                  name: "",
                  weight: 10,
                  description: "",
                  forRoles: "All",
                  active: true,
                })
              }
            >
              <Plus className="h-4 w-4" /> Parameter
            </Button>}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {evals.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setEv(e)}
                className={cn(
                  "hover:bg-muted/30 rounded-lg border p-3 text-left",
                  !e.active && "opacity-50",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{e.name}</span>
                  <Badge variant="outline">{e.weight} %</Badge>
                </div>
                <div className="text-muted-foreground text-xs">
                  {e.description} · {e.forRoles}
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Assessment parameter</DialogTitle>
            <DialogDescription>Weight is relative to other active parameters.</DialogDescription>
          </DialogHeader>
          {edit && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Name</Label>
                <Input
                  className="h-8"
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Group</Label>
                <Select value={edit.group} onValueChange={(v) => setEdit({ ...edit, group: v })}>
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      "Technical",
                      "Behavioural",
                      "Aptitude",
                      "Attitude",
                      "Communication",
                      "Leadership",
                      "Domain",
                      "Culture fit",
                    ].map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Weight %</Label>
                <Input
                  className="h-8"
                  type="number"
                  value={edit.weight}
                  onChange={(e) => setEdit({ ...edit, weight: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Scale</Label>
                <Select
                  value={String(edit.scale)}
                  onValueChange={(v) => setEdit({ ...edit, scale: Number(v) })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">1–5</SelectItem>
                    <SelectItem value="10">1–10</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Applies to interview rounds</Label>
                <RoundChoices
                  value={edit.appliesTo}
                  rounds={rounds}
                  onChange={(appliesTo) => setEdit({ ...edit, appliesTo })}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Description</Label>
                <Input
                  className="h-8"
                  value={edit.description}
                  onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={edit.mandatory}
                  onCheckedChange={(v) => setEdit({ ...edit, mandatory: v })}
                />{" "}
                Mandatory in every scorecard
              </label>
              {/* Same value as the table's Active switch; an inactive parameter is not scored in interviews. */}
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={edit.active}
                  onCheckedChange={(v) => setEdit({ ...edit, active: v })}
                />{" "}
                {edit.active ? "Active" : "Inactive"}
              </label>
            </div>
          )}
          <DialogFooter>
            {gate.can(params.some((p) => p.id === edit?.id) ? "Edit" : "Create") && <Button
              className="bg-gradient-emerald text-white"
              disabled={!edit?.name.trim() || !(edit.weight > 0 && edit.weight <= 100)}
              title="Weight must be between 1 and 100"
              onClick={handleSave}
            >
              Save
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!ev} onOpenChange={(o) => !o && setEv(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Evaluation parameter</DialogTitle>
            <DialogDescription>
              Shown on self-appraisal, manager review and goals.
            </DialogDescription>
          </DialogHeader>
          {ev && (
            <div className="grid gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Name</Label>
                <Input
                  className="h-8"
                  value={ev.name}
                  onChange={(e) => setEv({ ...ev, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Description</Label>
                <Input
                  className="h-8"
                  value={ev.description}
                  onChange={(e) => setEv({ ...ev, description: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Weight %</Label>
                  <Input
                    className="h-8"
                    type="number"
                    value={ev.weight}
                    onChange={(e) => setEv({ ...ev, weight: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">For roles</Label>
                  <Input
                    className="h-8"
                    value={ev.forRoles}
                    onChange={(e) => setEv({ ...ev, forRoles: e.target.value })}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={ev.active} onCheckedChange={(v) => setEv({ ...ev, active: v })} />{" "}
                Active
              </label>
            </div>
          )}
          <DialogFooter>
            {gate.can(evals.some((e) => e.id === ev?.id) ? "Edit" : "Create") && <Button
              className="bg-gradient-emerald text-white"
              disabled={!ev?.name.trim() || !(ev.weight >= 0 && ev.weight <= 100)}
              onClick={handleSaveEval}
            >
              Save
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* --------------------------- Leave master & calendars --------------------------- */
function LeavePolicyCard({ gate }) {
  const me = useCurrentUser();
  const cur = useLeavePolicy();
  const [p, setP] = useState(cur);
  // Saved policy arrives after hydration (server renders the defaults) — refresh the draft so Save keeps it.
  const [seen, setSeen] = useState(cur);
  if (seen !== cur) {
    setSeen(cur);
    setP(cur);
  }
  const b = (k, label) => (
    <label className="border-border flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
      <span>{label}</span>
      <Switch checked={p[k]} onCheckedChange={(v) => setP({ ...p, [k]: v })} />
    </label>
  );
  return (
    <Card className="shadow-card">
      <CardContent className="space-y-3 p-5">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            <Settings2 className="text-primary h-4 w-4" /> Leave policy (clubbing, encashment,
            comp-off validity)
          </div>
          <div className="text-muted-foreground text-xs">
            Q3 — clubbing SL/CL with holidays or EL · item 22 — EL encashed at year end on gross as
            a separate IT-linked component · item 19 — comp-off validity.
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {b("allowClubSLCLWithHoliday", "Allow SL / CL clubbed with holidays & weekly offs")}
          {b("allowClubSLCLWithEL", "Allow SL / CL clubbed with Earned Leave")}
          {b("sandwichRule", "Sandwich rule (holidays between leaves count)")}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
          <div className="space-y-1">
            <Label className="text-xs">EL encashment month</Label>
            <Select
              value={String(p.elEncashmentMonth)}
              onValueChange={(v) => setP({ ...p, elEncashmentMonth: +v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[
                  "January",
                  "February",
                  "March",
                  "April",
                  "May",
                  "June",
                  "July",
                  "August",
                  "September",
                  "October",
                  "November",
                  "December",
                ].map((m, i) => (
                  <SelectItem key={m} value={String(i + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Max EL days encashable</Label>
            <Input
              type="number"
              value={p.elEncashMaxDays}
              onChange={(e) => setP({ ...p, elEncashMaxDays: +e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Encash on</Label>
            <Select value={p.elEncashBasis} onValueChange={(v) => setP({ ...p, elEncashBasis: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Gross">Gross</SelectItem>
                <SelectItem value="Basic">Basic</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Salary component name</Label>
            <Input
              value={p.elEncashComponent}
              onChange={(e) => setP({ ...p, elEncashComponent: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Comp-off validity (days)</Label>
            <Input
              type="number"
              value={p.compOffValidityDays}
              onChange={(e) => setP({ ...p, compOffValidityDays: +e.target.value })}
            />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div className="text-muted-foreground text-xs">
            Updated <span className="whitespace-nowrap">{cur.updatedOn}</span> by {cur.updatedBy}
          </div>
          {gate.can("Edit") && <Button
            size="sm"
            className="bg-gradient-emerald text-white"
            onClick={() => {
              saveLeavePolicy(p, me.name);
              toast.success(
                "Leave policy saved — applies to new applications and the year-end payroll run",
              );
            }}
          >
            <Save className="h-4 w-4" /> Save policy
          </Button>}
        </div>
      </CardContent>
    </Card>
  );
}

/** Holidays must be named, fall inside the calendar year and not repeat a date (they were saved unchecked). */
function calendarError(c) {
  const calName = nameError(c.name, "Calendar name");
  if (calName) return calName;
  if (c.holidays.some((h) => !h.name.trim() || !h.date))
    return "Every holiday needs a date and a name.";
  for (const h of c.holidays) {
    const holName = nameError(h.name, `Holiday name "${h.name.trim()}"`);
    if (holName) return holName;
  }
  if (c.holidays.some((h) => !h.date.startsWith(`${c.year}-`)))
    return `All dates must fall in ${c.year}.`;
  if (new Set(c.holidays.map((h) => h.date)).size !== c.holidays.length)
    return "The same date is listed twice.";
  if (!HOLIDAY_PAY_TYPES.includes(c.payType ?? "Paid"))
    return "Select whether the calendar is Paid or Unpaid.";
  return null;
}

export function LeaveMasterTab({ section = "both", screen } = {}) {
  // Master Data scopes section "holidays" to "holiday-calendars" and "leave" to "leave-master-policy";
  // elsewhere (no scope) every button is shown.
  const gate = useScreenGate(screen);
  const storeRows = useLeaveMaster();
  const orgId = useActiveOrgId();
  const calApi = useMemo(() => createHolidayCalendarApi(orgId), [orgId]);
  const leaveApi = useMemo(() => createLeaveTypeApi(orgId), [orgId]);
  const [cals, setCals] = useState([]);
  const [edit, setEdit] = useState(null);
  const [cal, setCal] = useState(null);
  const [viewCal, setViewCal] = useState(null); // read-only "View" dialog
  const [bulkOpen, setBulkOpen] = useState(false); // Excel / CSV mass upload dialog
  const [leaveBulkOpen, setLeaveBulkOpen] = useState(false);
  const showLeave = section !== "holidays";
  const showHol = section !== "leave";

  // Leave types come from the API (GET /leave-types). They are also written into the local
  // leave master store so leave applications and balances keep resolving them.
  const [leaveOrder, setLeaveOrder] = useState(null); // ids of the leave types loaded from the server
  const [leaveStatus, setLeaveStatus] = useState("loading"); // loading | ready | failed
  const [savingLeave, setSavingLeave] = useState(false);
  const [viewLeave, setViewLeave] = useState(null); // read-only "View" dialog
  const [deletingLeaveId, setDeletingLeaveId] = useState(null);
  // Dropdown options (GET /leave-types/credits and /leave-types/approval-chains).
  // The built-in lists are used until (or unless) the server answers.
  const [creditOptions, setCreditOptions] = useState([
    "Quarterly pro-rata",
    "Monthly pro-rata",
    "Annual upfront",
    "On event",
  ]);
  const [chainOptions, setChainOptions] = useState([
    "Manager",
    "Manager → HR",
    "HOD",
    "HOD → HR",
    "Manager → HOD → HR",
  ]);

  useEffect(() => {
    if (!showLeave) return undefined;

    let active = true;

    leaveApi
      .list()
      .then((items) => {
        if (!active) return;
        items.forEach((item) => saveLeaveMasterRow(item));
        setLeaveOrder(items.map((item) => item.id));
        setLeaveStatus("ready");
      })
      .catch((error) => {
        if (!active) return;
        setLeaveStatus("failed");
        console.error("Failed to load leave types:", error);
        toast.error(apiErrorMessage(error, "Unable to load leave types."));
      });

    leaveApi
      .loadCredits()
      .then((names) => {
        if (active && names.length) setCreditOptions(names);
      })
      .catch(() => {});

    leaveApi
      .loadApprovalChains()
      .then((names) => {
        if (active && names.length) setChainOptions(names);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [showLeave, leaveApi]);

  // Shown in the table: the server's leave types once loaded, the previous local list if the
  // server could not be reached.
  const rows =
    leaveStatus === "ready"
      ? leaveOrder.map((id) => storeRows.find((r) => r.id === id)).filter(Boolean)
      : [];

  // GET /leave-types/{id}: open the leave type with its latest server values.
  // Used by both View (mode "view") and Edit (mode "edit").
  const [loadingLeaveId, setLoadingLeaveId] = useState(null);
  async function openLeaveType(r, mode = "edit") {
    const open = (record) => (mode === "view" ? setViewLeave(record) : setEdit(record));

    if (leaveStatus !== "ready" || !leaveOrder.includes(r.id)) {
      open(r);
      return;
    }

    setLoadingLeaveId(r.id);
    try {
      const fresh = await leaveApi.getById(r.id);
      open(fresh ?? r);
    } catch (error) {
      console.error("Failed to load leave type:", error);
      toast.error(apiErrorMessage(error, "Unable to load the leave type."));
      open(r);
    } finally {
      setLoadingLeaveId(null);
    }
  }

  // DELETE /leave-types/{id}, then drop the row from the local leave master store.
  function deleteLeaveType(r) {
    leaveDialogName.current = r.name;
    setLeaveToDelete(r);
  }

  // PATCH active=false: hides the leave type from employees without removing their records.
  async function confirmDeactivateLeaveType() {
    const r = leaveToDeactivate;
    setLeaveToDeactivate(null);
    if (!r) return;
    setDeletingLeaveId(r.id);
    try {
      const saved = await leaveApi.patch(r.id, { ...r, active: false }, r);
      saveLeaveMasterRow({ ...saved, active: false });
      toast.success(`${r.name} deactivated. Employees can no longer see or apply for it.`);
    } catch (error) {
      console.error("Failed to deactivate leave type:", error);
      toast.error(apiErrorMessage(error, "Unable to deactivate the leave type."));
    } finally {
      setDeletingLeaveId(null);
    }
  }

  async function confirmDeleteLeaveType() {
    const r = leaveToDelete;
    setLeaveToDelete(null);
    if (!r) return;

    const fromServer = leaveStatus === "ready" && leaveOrder.includes(r.id);
    setDeletingLeaveId(r.id);
    try {
      if (fromServer) await leaveApi.remove(r.id);
      leaveMasterStore.set((list) => list.filter((x) => x.id !== r.id));
      if (fromServer) setLeaveOrder((previous) => (previous ?? []).filter((id) => id !== r.id));
      toast.success(`${r.name} deleted`);
    } catch (error) {
      console.error("Failed to delete leave type:", error);
      const message = apiErrorMessage(error, "Unable to delete the leave type.");

      // The server refuses to delete a type once employees have balances / requests for it
      // (opening My Leave already creates a balance row). Offer to deactivate instead.
      if (fromServer && error?.response?.status && /deactivate/i.test(message)) {
        setLeaveToDeactivate(r);
      } else {
        toast.error(message);
      }
    } finally {
      setDeletingLeaveId(null);
    }
  }

  // The 6 standard leave types every company starts with. Company admins can edit / delete them.
  const DEFAULT_LEAVES = [
    { name: "Casual Leave", code: "CL", annual: 12, creditFrequency: "Quarterly pro-rata", maxConsecutive: 3, applicableTo: "All" },
    { name: "Sick Leave", code: "SL", annual: 12, creditFrequency: "Quarterly pro-rata", applicableTo: "All" },
    { name: "Earned Leave", code: "EL", annual: 15, creditFrequency: "Monthly pro-rata", maxCarry: 30, encashable: true, applicableTo: "All" },
    { name: "Maternity Leave", code: "ML", annual: 182, creditFrequency: "On event", applicableTo: "Female employees" },
    { name: "Paternity Leave", code: "PL", annual: 15, creditFrequency: "On event", applicableTo: "Male employees" },
    { name: "Bereavement Leave", code: "BL", annual: 5, creditFrequency: "On event", applicableTo: "All" },
  ];
  const keyOf = (v) => String(v ?? "").trim().toLowerCase();
  // Leave codes are unique across ALL companies in the database, so each default gets a short
  // company suffix (e.g. CL-049218). Falls back to the plain code when the company id is unknown.
  const companyId = useSessionStore((st) => st.companyId);
  const codeSuffix = String(companyId ?? "").replace(/-/g, "").slice(0, 6).toUpperCase();
  const defaultCode = (d) => (codeSuffix ? `${d.code}-${codeSuffix}` : d.code);
  const missingDefaults = DEFAULT_LEAVES.filter(
    (d) =>
      !rows.some(
        (r) => keyOf(r.name) === keyOf(d.name) || keyOf(r.code) === keyOf(defaultCode(d)),
      ),
  );
  const [addingDefaults, setAddingDefaults] = useState(false);

  // POST /leave-types once per missing default (existing ones are skipped).
  async function addDefaultLeaves() {
    if (leaveStatus !== "ready" || !missingDefaults.length) return;
    setAddingDefaults(true);
    let added = 0;
    let failed = 0;
    for (const d of missingDefaults) {
      try {
        const saved = await leaveApi.create({
          carryForward: false,
          maxCarry: 0,
          encashable: false,
          encashOn: "Gross",
          clubbable: true,
          minDays: 0.5,
          maxConsecutive: 0,
          needsAttachment: false,
          attachmentAfterDays: 0,
          approvalChain: "Manager → HR",
          validityDays: 0,
          paid: true,
          active: true,
          ...d,
          code: defaultCode(d),
        });
        saveLeaveMasterRow(saved);
        setLeaveOrder((previous) =>
          (previous ?? []).includes(saved.id) ? previous : [...(previous ?? []), saved.id],
        );
        added += 1;
      } catch (error) {
        failed += 1;
        console.error(`Failed to add default leave ${d.name}:`, error);
        toast.error(apiErrorMessage(error, `Unable to add ${d.name}.`));
      }
    }
    setAddingDefaults(false);
    if (added) toast.success(`${added} default leave type${added > 1 ? "s" : ""} added`);
    if (!added && !failed) toast.info("All default leave types already exist");
  }

  // POST for a new leave type, PATCH (changed fields only) for an existing one.
  async function submitLeaveType() {
    if (!edit) return;

    const leaveNameError = nameError(edit.name, "Leave name");
    if (leaveNameError) {
      toast.error(leaveNameError);
      return;
    }

    if (leaveStatus === "loading") {
      toast.error("Leave types are still loading. Please try again in a moment.");
      return;
    }

    if (leaveStatus === "failed") {
      toast.error("Leave types could not be loaded from the server. Please refresh and try again.");
      return;
    }

    setSavingLeave(true);

    try {
      const form = { ...edit, code: (edit.code ?? "").trim() };
      const saved = leaveOrder.includes(edit.id)
        ? await leaveApi.patch(
            edit.id,
            form,
            storeRows.find((r) => r.id === edit.id),
          )
        : await leaveApi.create(form);

      saveLeaveMasterRow(saved);
      setLeaveOrder((previous) =>
        (previous ?? []).includes(saved.id) ? previous : [...(previous ?? []), saved.id],
      );
      setEdit(null);
      toast.success("Leave type saved");
    } catch (error) {
      console.error("Failed to save leave type:", error);
      // A 500 here is almost always a leave code that is already taken (codes are unique across all
      // companies in the database, including deleted leave types).
      toast.error(
        error?.response?.status === 500
          ? "Could not save the leave type. Please check the details and try again."
          : apiErrorMessage(error, "Unable to save the leave type."),
      );
    } finally {
      setSavingLeave(false);
    }
  }

  // GET /attendance/holiday-calendars
  const reloadCals = useCallback(async () => {
    try {
      setCals(await calApi.list());
    } catch (error) {
      console.error("Failed to load holiday calendars:", error);
      toast.error(apiErrorMessage(error, "Unable to load holiday calendars."));
    }
  }, [calApi]);

  useEffect(() => {
    if (showHol) reloadCals();
  }, [showHol, reloadCals]);

  // POST (new) or PUT (existing — rows loaded from the API carry _apiId)
  const handleSaveCalendar = async () => {
    try {
      if (cal._apiId) await calApi.update(cal._apiId, cal);
      else await calApi.create(cal);
      setCal(null);
      toast.success("Calendar saved — visible on Holidays for employees");
      await reloadCals();
    } catch (error) {
      console.error("Failed to save holiday calendar:", error);
      toast.error(apiErrorMessage(error, "Unable to save the holiday calendar."));
    }
  };
  // DELETE /attendance/holiday-calendars/{id}
  // GET /attendance/holiday-calendars/{id}: load the latest copy before View / Edit.
  // If the request fails, the card's own data is used so the dialog still opens.
  const [loadingCalId, setLoadingCalId] = useState(null);
  const [calToDelete, setCalToDelete] = useState(null);
  const [leaveToDelete, setLeaveToDelete] = useState(null);
  const [leaveToDeactivate, setLeaveToDeactivate] = useState(null);
  const leaveDialogName = useRef(""); // keeps the name visible while the dialog fades out
  const openCalendar = async (c, mode) => {
    const open = (record) =>
      mode === "edit"
        ? setCal({ ...record, payType: record.payType ?? "Paid" })
        : setViewCal(record);

    if (!c._apiId) {
      open(c);
      return;
    }
    setLoadingCalId(c.id);
    try {
      const fresh = await calApi.getById(c._apiId);
      open(fresh?._apiId ? fresh : c);
    } catch (error) {
      console.error("Failed to load holiday calendar:", error);
      toast.error(apiErrorMessage(error, "Unable to load the holiday calendar."));
      open(c);
    } finally {
      setLoadingCalId(null);
    }
  };

  const handleDeleteCalendar = (c) => setCalToDelete(c);

  const confirmDeleteCalendar = async () => {
    const c = calToDelete;
    setCalToDelete(null);
    if (!c) return;
    try {
      await calApi.remove(c._apiId);
      toast.success(`${c.name} deleted`);
      await reloadCals();
    } catch (error) {
      console.error("Failed to delete holiday calendar:", error);
      toast.error(apiErrorMessage(error, "Unable to delete the holiday calendar."));
    }
  };
  return (
    <div className="space-y-4">
      <ConfirmDeleteDialog
        open={calToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setCalToDelete(null);
        }}
        title="Delete holiday calendar?"
        description={`Are you sure you want to delete "${calToDelete?.name ?? ""}"? This action cannot be undone.`}
        onConfirm={confirmDeleteCalendar}
      />
      <ConfirmDeleteDialog
        open={leaveToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setLeaveToDelete(null);
        }}
        title="Delete leave type?"
        description={`Are you sure you want to delete "${leaveToDelete?.name ?? leaveDialogName.current}"? This action cannot be undone.`}
        onConfirm={confirmDeleteLeaveType}
      />
      <ConfirmDeleteDialog
        open={leaveToDeactivate !== null}
        onOpenChange={(open) => {
          if (!open) setLeaveToDeactivate(null);
        }}
        title="This leave type can't be deleted"
        description={`"${leaveToDeactivate?.name ?? leaveDialogName.current}" already has employee leave records (balances or requests), so it can't be deleted. You can deactivate it instead: employees will no longer see it or be able to apply for it, and their existing records are kept.`}
        confirmLabel="Deactivate"
        onConfirm={confirmDeactivateLeaveType}
      />
      {/* {showLeave && <LeavePolicyCard gate={gate} />} */}
      {showLeave && (
        <Card className="shadow-card">
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <div>
                <div className="flex items-center gap-2 font-semibold">
                  <CalendarDays className="text-primary h-4 w-4" /> Leave master
                </div>
                <div className="text-muted-foreground text-xs">
                  Annual entitlement is credited pro-rata each quarter.clubbing
                  rules live here.
                </div>
              </div>
              {gate.can("Create") && leaveStatus === "ready" && missingDefaults.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  disabled={addingDefaults}
                  onClick={addDefaultLeaves}
                  title={`Adds: ${missingDefaults.map((d) => d.name).join(", ")}`}
                >
                  <Plus className="h-4 w-4" />
                  {addingDefaults ? "Adding…" : `Add default leaves (${missingDefaults.length})`}
                </Button>
              )}
              {gate.can("Bulk Upload") && <Button
                size="sm"
                variant="outline"
                className={gate.can("Create") && leaveStatus === "ready" && missingDefaults.length > 0 ? "" : "ml-auto"}
                onClick={() => setLeaveBulkOpen(true)}
              >
                <FileSpreadsheet className="h-4 w-4" /> Bulk upload
              </Button>}
              {gate.can("Create") && <Button
                size="sm"
                className={cn(
                  "bg-gradient-emerald text-white",
                  !gate.can("Bulk Upload") && !(leaveStatus === "ready" && missingDefaults.length > 0) && "ml-auto",
                )}
                onClick={() =>
                  setEdit({
                    id: `LM-${String(rows.reduce((m, r) => Math.max(m, Number(r.id.replace(/\D/g, "")) || 0), 0) + 1).padStart(2, "0")}`,
                    name: "",
                    code: "",
                    annual: "", // empty until the admin types a balance
                    creditFrequency: "Quarterly pro-rata",
                    carryForward: false,
                    maxCarry: 0,
                    encashable: false,
                    encashOn: "Gross",
                    clubbable: true,
                    minDays: 0.5,
                    maxConsecutive: 0,
                    needsAttachment: false,
                    attachmentAfterDays: 0,
                    approvalChain: "Manager",
                    validityDays: 0,
                    paid: true,
                    applicableTo: "All",
                    active: true,
                  })
                }
              >
                <Plus className="h-4 w-4" /> Leave type
              </Button>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                  <tr>
                    {[
                      "Type",
                      "Leave balance",
                      "Credit",
                      "Carry fwd",
                      "Encash",
                      "Clubbable",
                      "Max consecutive",
                      "Approval",
                      "Validity",
                      "Paid",
                      "Action",
                    ].map((h) => (
                      <th key={h} className="p-2 text-left whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {rows.map((r) => (
                    <tr key={r.id} className={cn("hover:bg-muted/30", !r.active && "opacity-50")}>
                      <td className="p-2 font-medium">
                        {r.name} <span className="text-muted-foreground text-xs">{r.code}</span>
                      </td>
                      <td className="p-2">{r.annual}</td>
                      <td className="p-2 text-xs">{r.creditFrequency}</td>
                      <td className="p-2 text-xs">{r.carryForward ? `≤ ${r.maxCarry}` : "No"}</td>
                      <td className="p-2 text-xs">
                        {r.encashable ? `Year-end on ${r.encashOn}` : "No"}
                      </td>
                      <td className="p-2 text-xs">{r.clubbable ? "Yes" : "No"}</td>
                      <td className="p-2">{r.maxConsecutive || "—"}</td>
                      <td className="p-2 text-xs">{r.approvalChain}</td>
                      <td className="p-2 text-xs">
                        {r.validityDays ? `${r.validityDays} days` : "—"}
                      </td>
                      <td className="p-2">{r.paid ? "Yes" : "LOP"}</td>
                      <td className="p-2">
                        <div className="flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            title="View"
                            aria-label={`View leave type ${r.name}`}
                            disabled={loadingLeaveId === r.id}
                            onClick={() => openLeaveType(r, "view")}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {gate.can("Edit") && <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            title="Edit"
                            aria-label={`Edit leave type ${r.name}`}
                            disabled={loadingLeaveId === r.id}
                            onClick={() => openLeaveType(r, "edit")}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>}
                          {gate.can("Delete") && <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive hover:text-destructive h-7 w-7"
                            title="Delete"
                            aria-label={`Delete leave type ${r.name}`}
                            disabled={deletingLeaveId === r.id}
                            onClick={() => deleteLeaveType(r)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={12} className="text-muted-foreground p-8 text-center text-sm">
                        {leaveStatus === "loading"
                          ? "Loading leave types…"
                          : leaveStatus === "failed"
                            ? "Could not load leave types from the server. Please refresh."
                            : "No leave types yet. Add one with the Leave type button."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
      {showLeave && (
        <LeaveTypeBulkUploadDialog
          open={leaveBulkOpen}
          onOpenChange={setLeaveBulkOpen}
          leaveApi={leaveApi}
          onDone={async () => {
            const items = await leaveApi.list();
            items.forEach((item) => saveLeaveMasterRow(item));
            setLeaveOrder(items.map((item) => item.id));
            setLeaveStatus("ready");
          }}
        />
      )}
      {showHol && (
        <Card className="shadow-card">
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <div>
                <div className="text-sm font-semibold">Holiday calendars (3 types)</div>
                <div className="text-muted-foreground text-xs">
                  National, state/regional and optional/restricted — each uploaded separately and
                  marked paid or unpaid.
                </div>
              </div>
              <div className="ml-auto flex flex-wrap gap-2">
                {gate.can("Bulk Upload") && <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}>
                  <FileSpreadsheet className="h-4 w-4" /> Bulk upload
                </Button>}
                {gate.can("Create") && <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setCal({
                      id: `HC-${Date.now().toString(36).toUpperCase()}`,
                      name: "",
                      type: "Regional / State",
                      year: 2026,
                      payType: "Paid",
                      holidays: [],
                      uploadedFile: "",
                      active: true,
                    })
                  }
                >
                  <Plus className="h-4 w-4" /> Calendar
                </Button>}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {cals.map((c) => {
                const payType = c.payType ?? "Paid";
                return (
                  <div
                    key={c.id}
                    className="border-border hover:bg-muted/30 flex min-w-0 flex-col rounded-xl border p-4"
                  >
                    <div className="mb-2 flex flex-wrap gap-1">
                      <Badge variant="outline">{c.type}</Badge>
                      <Badge
                        variant="outline"
                        className={
                          payType === "Paid"
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-destructive/30 bg-destructive/10 text-destructive"
                        }
                      >
                        {payType}
                      </Badge>
                    </div>
                    <div className="text-sm font-semibold break-words">{c.name}</div>
                    <div className="text-muted-foreground text-xs">
                      {c.year} · {c.holidays.length} holidays · {payType}
                    </div>
                    <div className="text-muted-foreground mt-1 truncate text-[11px]">
                      {c.uploadedFile ? `Uploaded: ${c.uploadedFile}` : "Not uploaded"}
                    </div>
                    <div className="mt-auto pt-3">
                      <div className="flex justify-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="View"
                          aria-label={`View holiday calendar ${c.name}`}
                          disabled={loadingCalId === c.id}
                          onClick={() => openCalendar(c, "view")}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {gate.can("Edit") && <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Edit"
                          aria-label={`Edit holiday calendar ${c.name}`}
                          disabled={loadingCalId === c.id}
                          onClick={() => openCalendar(c, "edit")}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>}
                        {gate.can("Delete") && <Button
                          size="icon"
                          variant="ghost"
                          className="text-destructive hover:text-destructive h-7 w-7"
                          title="Delete"
                          aria-label={`Delete holiday calendar ${c.name}`}
                          onClick={() => handleDeleteCalendar(c)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Leave type</DialogTitle>
            <DialogDescription>Changes apply from the next credit cycle.</DialogDescription>
          </DialogHeader>
          {edit && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Name</Label>
                <Input
                  className="h-8"
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Code</Label>
                <Input
                  className="bg-muted/40 h-8"
                  value={edit.code ?? ""}
                  readOnly
                  disabled
                  placeholder="Auto-generated on save"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Leave balance</Label>
                <Input
                  // Plain numeric field: no up/down spinner arrows and no change on mouse-wheel scroll.
                  className="h-8 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  type="number"
                  onWheel={(e) => e.currentTarget.blur()}
                  value={edit.annual}
                  placeholder="Enter days"
                  onChange={(e) =>
                    setEdit({ ...edit, annual: e.target.value === "" ? "" : Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Credit</Label>
                <Select
                  value={edit.creditFrequency}
                  onValueChange={(v) => setEdit({ ...edit, creditFrequency: v })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(creditOptions.includes(edit.creditFrequency)
                      ? creditOptions
                      : [...creditOptions, edit.creditFrequency].filter(Boolean)
                    ).map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Approval chain</Label>
                <Select
                  value={edit.approvalChain}
                  onValueChange={(v) => setEdit({ ...edit, approvalChain: v })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(chainOptions.includes(edit.approvalChain)
                      ? chainOptions
                      : [...chainOptions, edit.approvalChain].filter(Boolean)
                    ).map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max consecutive (0 = none)</Label>
                <Input
                  className="h-8"
                  type="number"
                  value={edit.maxConsecutive}
                  onChange={(e) => setEdit({ ...edit, maxConsecutive: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                {/* longer leave needs a supporting document, e.g. a medical certificate for Sick Leave */}
                <Label className="text-xs">Document needed after (days, 0 = never)</Label>
                <Input
                  className="h-8"
                  type="number"
                  value={edit.attachmentAfterDays ?? 0}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      attachmentAfterDays: Number(e.target.value),
                      needsAttachment: Number(e.target.value) > 0,
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Validity days (comp-off)</Label>
                <Input
                  className="h-8"
                  type="number"
                  value={edit.validityDays}
                  onChange={(e) => setEdit({ ...edit, validityDays: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max carry-forward</Label>
                <Input
                  className="h-8"
                  type="number"
                  value={edit.maxCarry}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      maxCarry: Number(e.target.value),
                      carryForward: Number(e.target.value) > 0,
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Encash on</Label>
                <Select
                  value={edit.encashOn}
                  onValueChange={(v) => setEdit({ ...edit, encashOn: v })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Gross">Gross</SelectItem>
                    <SelectItem value="Basic">Basic</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Applicable to</Label>
                <Input
                  className="h-8"
                  value={edit.applicableTo}
                  onChange={(e) => setEdit({ ...edit, applicableTo: e.target.value })}
                />
              </div>
              {[
                ["encashable", "Encashable at year end"],
                ["clubbable", "Clubbable with holidays / other leave"],
                ["paid", "Paid leave"],
                ["active", "Active"],
              ].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={Boolean(edit[k])}
                    onCheckedChange={(v) => setEdit({ ...edit, [k]: v })}
                  />
                  {l}
                </label>
              ))}
            </div>
          )}
          <DialogFooter>
            {edit && nameError(edit.name, "Leave name") && (
              <span className="text-destructive mr-auto text-xs">
                {nameError(edit.name, "Leave name")}
              </span>
            )}
            <Button
              className="bg-gradient-emerald text-white"
              disabled={
                !edit?.name.trim() ||
                !!nameError(edit?.name, "Leave name") ||
                edit.annual === "" ||
                [
                  edit.annual,
                  edit.maxConsecutive,
                  edit.attachmentAfterDays ?? 0,
                  edit.validityDays,
                  edit.maxCarry,
                ].some(
                  (n) => n < 0,
                ) ||
                savingLeave
              }
              onClick={submitLeaveType}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* View leave type (read-only) */}
      <Dialog open={!!viewLeave} onOpenChange={(o) => !o && setViewLeave(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewLeave?.name}</DialogTitle>
            <DialogDescription>Leave type detail</DialogDescription>
          </DialogHeader>
          {viewLeave && (
            <dl className="divide-border divide-y text-sm">
              {[
                ["Code", viewLeave.code || "—"],
                ["Leave balance", viewLeave.annual],
                ["Credit", viewLeave.creditFrequency || "—"],
                ["Carry forward", viewLeave.carryForward ? `≤ ${viewLeave.maxCarry}` : "No"],
                [
                  "Encashment",
                  viewLeave.encashable ? `Year-end on ${viewLeave.encashOn}` : "No",
                ],
                ["Clubbable", viewLeave.clubbable ? "Yes" : "No"],
                ["Max consecutive", viewLeave.maxConsecutive || "—"],
                ["Approval chain", viewLeave.approvalChain || "—"],
                ["Validity", viewLeave.validityDays ? `${viewLeave.validityDays} days` : "—"],
                ["Paid", viewLeave.paid ? "Yes" : "LOP"],
                ["Applicable to", viewLeave.applicableTo || "All"],
                ["Status", viewLeave.active === false ? "Inactive" : "Active"],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-3 gap-3 py-2">
                  <dt className="text-muted-foreground text-xs tracking-wide uppercase">{k}</dt>
                  <dd className="col-span-2">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewLeave(null)}>
              Close
            </Button>
            {gate.can("Edit") && <Button
              className="bg-gradient-emerald text-white"
              onClick={() => {
                const r = viewLeave;
                setViewLeave(null);
                if (r) setEdit(r);
              }}
            >
              <Pencil className="h-4 w-4" /> Edit
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cal} onOpenChange={(o) => !o && setCal(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{cal?._apiId ? `Edit ${cal.name}` : "Holiday calendar"}</DialogTitle>
            <DialogDescription>
              Upload an Excel file (Holiday Date, Holiday Name) or add holidays inline.
            </DialogDescription>
          </DialogHeader>
          {cal && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Name</Label>
                  <Input
                    className="h-8"
                    value={cal.name}
                    onChange={(e) => setCal({ ...cal, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Type</Label>
                  <Select value={cal.type} onValueChange={(v) => setCal({ ...cal, type: v })}>
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["National", "Regional / State", "Optional / Restricted"].map((o) => (
                        <SelectItem key={o} value={o}>
                          {o}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Year</Label>
                  <Input
                    className="h-8"
                    type="number"
                    value={cal.year}
                    onChange={(e) => setCal({ ...cal, year: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Holiday Category</Label>
                  <Select
                    value={cal.payType ?? "Paid"}
                    onValueChange={(v) => setCal({ ...cal, payType: v })}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {HOLIDAY_PAY_TYPES.map((o) => (
                        <SelectItem key={o} value={o}>
                          {o}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Upload Excel</Label>
                  <Input
                    className="h-8"
                    type="file"
                    accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={async (e) => {
                      captureFiles(e.target.files);
                      const f = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (!f) return;
                      try {
                        // Only the date + name columns are needed here; the form already has
                        // the title, type, year and category.
                        const parsed = await parseHolidayExcel(f, ["Holiday Date", "Holiday Name"]);
                        const rows = parsed
                          .filter((r) => r.date && r.name)
                          .map((r) => ({ date: r.date, name: r.name }));
                        setCal((prev) => ({
                          ...prev,
                          uploadedFile: f.name,
                          holidays: rows.length ? rows : prev.holidays,
                        }));
                        toast.success(`${rows.length} holidays read from ${f.name}`);
                      } catch (error) {
                        toast.error(error?.message || "Unable to read this Excel file");
                      }
                    }}
                  />
                </div>
              </div>
              <div className="space-y-1">
                {cal.holidays.map((h, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      className="h-8 w-full sm:w-[150px]"
                      type="date"
                      value={h.date}
                      onChange={(e) =>
                        setCal({
                          ...cal,
                          holidays: cal.holidays.map((x, j) =>
                            j === i ? { ...x, date: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <Input
                      className="h-8"
                      value={h.name}
                      onChange={(e) =>
                        setCal({
                          ...cal,
                          holidays: cal.holidays.map((x, j) =>
                            j === i ? { ...x, name: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCal({ ...cal, holidays: cal.holidays.filter((_, j) => j !== i) })
                      }
                    >
                      <Trash2 className="text-muted-foreground h-4 w-4" />
                    </button>
                  </div>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setCal({
                      ...cal,
                      holidays: [...cal.holidays, { date: `${cal.year}-01-01`, name: "" }],
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Holiday
                </Button>
              </div>
            </div>
          )}
          <DialogFooter>
            {cal && calendarError(cal) && (
              <span className="text-destructive mr-auto text-xs">{calendarError(cal)}</span>
            )}
            <Button
              className="bg-gradient-emerald text-white"
              disabled={!cal?.name.trim() || !!(cal && calendarError(cal))}
              onClick={handleSaveCalendar}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View holiday calendar (read-only) */}
      <Dialog open={!!viewCal} onOpenChange={(o) => !o && setViewCal(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewCal?.name}</DialogTitle>
            <DialogDescription>Holiday calendar detail</DialogDescription>
          </DialogHeader>
          {viewCal && (
            <div className="space-y-4">
              <dl className="divide-border divide-y text-sm">
                {[
                  ["Type", viewCal.type],
                  ["Year", viewCal.year],
                  ["Paid / Unpaid", viewCal.payType ?? "Paid"],
                  ["Holidays", viewCal.holidays.length],
                  ["Uploaded file", viewCal.uploadedFile || "Not uploaded"],
                  ["Status", viewCal.active === false ? "Inactive" : "Active"],
                ].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-3 gap-3 py-2">
                    <dt className="text-muted-foreground text-xs tracking-wide uppercase">{k}</dt>
                    <dd className="col-span-2">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="border-border overflow-hidden rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                    <tr>
                      <th className="p-2 text-left">Date</th>
                      <th className="p-2 text-left">Day</th>
                      <th className="p-2 text-left">Holiday</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {viewCal.holidays.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="text-muted-foreground p-4 text-center">
                          No holidays added yet.
                        </td>
                      </tr>
                    ) : (
                      [...viewCal.holidays]
                        .sort((a, b) => a.date.localeCompare(b.date))
                        .map((h) => (
                          <tr key={h.date}>
                            <td className="p-2 whitespace-nowrap">{h.date}</td>
                            <td className="text-muted-foreground p-2">
                              {new Date(`${h.date}T00:00:00`).toLocaleDateString("en-IN", {
                                weekday: "short",
                              })}
                            </td>
                            <td className="p-2">{h.name}</td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewCal(null)}>
              Close
            </Button>
            {gate.can("Edit") && <Button
              className="bg-gradient-emerald text-white"
              onClick={() => {
                const c = viewCal;
                setViewCal(null);
                if (c) setCal({ ...c, payType: c.payType ?? "Paid" });
              }}
            >
              <Pencil className="h-4 w-4" /> Edit
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk upload holiday calendars from Excel / CSV */}
      {showHol && (
        <HolidayBulkUploadDialog
          open={bulkOpen}
          onOpenChange={setBulkOpen}
          calendars={cals}
          calApi={calApi}
          onDone={reloadCals}
        />
      )}
    </div>
  );
}

/* ------------------------------ Insurance plans ------------------------------ */
export function InsurancePlansTab() {
  const plans = useInsurancePlans();
  const [edit, setEdit] = useState(null);
  return (
    <Card className="shadow-card">
      <CardContent className="p-5">
        <div className="mb-3 flex items-center gap-2">
          <div>
            <div className="flex items-center gap-2 font-semibold">
              <ShieldPlus className="text-primary h-4 w-4" /> Insurance & benefit plans
            </div>
            <div className="text-muted-foreground text-xs">
              ESI (statutory, gross ≤ threshold) or group mediclaim / term life (employer plan).
              Assigned per employee on the Employment Configuration card; premium flows to payroll.
            </div>
          </div>
          <Button
            size="sm"
            className="bg-gradient-emerald ml-auto text-white"
            onClick={() =>
              setEdit({
                id: `INS-${String(plans.reduce((m, p) => Math.max(m, Number(p.id.replace(/\D/g, "")) || 0), 0) + 1).padStart(2, "0")}`,
                name: "",
                kind: "Group mediclaim",
                provider: "",
                sumInsured: 300000,
                employeePremiumMonthly: 0,
                employerPremiumMonthly: 650,
                coverage: "Employee",
                eligibility: "All salaried",
                active: true,
              })
            }
          >
            <Plus className="h-4 w-4" /> Plan
          </Button>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
            <tr>
              {[
                "Plan",
                "Kind",
                "Provider",
                "Sum insured",
                "Employee / month",
                "Employer / month",
                "Coverage",
                "Eligibility",
                "",
              ].map((h) => (
                <th key={h} className="p-2 text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {plans.map((p) => (
              <tr key={p.id} className="hover:bg-muted/30">
                <td className="p-2 font-medium">{p.name}</td>
                <td className="p-2">
                  <Badge variant="outline">{p.kind}</Badge>
                </td>
                <td className="p-2 text-xs">{p.provider}</td>
                <td className="p-2">{p.kind === "ESI" ? "Statutory" : inr(p.sumInsured)}</td>
                <td className="p-2">
                  {p.kind === "ESI" ? "0.75 % of gross" : inr(p.employeePremiumMonthly)}
                </td>
                <td className="p-2">
                  {p.kind === "ESI" ? "3.25 % of gross" : inr(p.employerPremiumMonthly)}
                </td>
                <td className="p-2 text-xs">{p.coverage}</td>
                <td className="p-2 text-xs">{p.eligibility}</td>
                <td className="p-2">
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setEdit(p)}>
                    Edit
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Insurance plan</DialogTitle>
              <DialogDescription>Premiums in ₹&nbsp;per month.</DialogDescription>
            </DialogHeader>
            {edit && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Name</Label>
                  <Input
                    className="h-8"
                    value={edit.name}
                    onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Kind</Label>
                  <Select value={edit.kind} onValueChange={(v) => setEdit({ ...edit, kind: v })}>
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["ESI", "Group mediclaim", "Group term life", "Personal accident"].map(
                        (o) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Provider</Label>
                  <Input
                    className="h-8"
                    value={edit.provider}
                    onChange={(e) => setEdit({ ...edit, provider: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Sum insured</Label>
                  <Input
                    className="h-8"
                    type="number"
                    value={edit.sumInsured}
                    onChange={(e) => setEdit({ ...edit, sumInsured: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Coverage</Label>
                  <Select
                    value={edit.coverage}
                    onValueChange={(v) => setEdit({ ...edit, coverage: v })}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["Employee", "Employee + Spouse", "Family floater", "Family + Parents"].map(
                        (o) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Employee premium / month</Label>
                  <Input
                    className="h-8"
                    type="number"
                    value={edit.employeePremiumMonthly}
                    onChange={(e) =>
                      setEdit({ ...edit, employeePremiumMonthly: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Employer premium / month</Label>
                  <Input
                    className="h-8"
                    type="number"
                    value={edit.employerPremiumMonthly}
                    onChange={(e) =>
                      setEdit({ ...edit, employerPremiumMonthly: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Eligibility</Label>
                  <Input
                    className="h-8"
                    value={edit.eligibility}
                    onChange={(e) => setEdit({ ...edit, eligibility: e.target.value })}
                  />
                </div>
              </div>
            )}
            <DialogFooter>
              <Button
                className="bg-gradient-emerald text-white"
                disabled={
                  !edit?.name.trim() ||
                  [edit.sumInsured, edit.employeePremiumMonthly, edit.employerPremiumMonthly].some(
                    (n) => n < 0,
                  )
                }
                onClick={() => {
                  saveInsurancePlan(edit);
                  setEdit(null);
                  toast.success("Plan saved");
                }}
              >
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

/** Cross-links to every configuration screen that lives in its own module so Master Data is the single entry point. */
export function ConfigLinksTab() {
  const links = [
    [
      "Statutory configuration (PF / ESI / TDS, approval chain)",
      "/org/compliance",
      "Statutory Compliance → Statutory Config",
    ],
    [
      "State policies (PT slabs, LWF, minimum wage)",
      "/org/compliance",
      "Statutory Compliance → State Policies",
    ],
    [
      "Attendance patterns & workday overrides",
      "/org/compliance",
      "Statutory Compliance → Attendance Patterns",
    ],
    [
      "HR policy parameters (retirement age, probation reminders)",
      "/org/notifications",
      "Notification Centre → HR policy",
    ],
    ["Helpdesk departments, categories, SLA", "/helpdesk/settings", "Helpdesk → Desk Settings"],
    ["Approval engine (workflows per module)", "/org/approvals", "Approval Engine"],
    ["Company groups, entities, branding", "/org/groups", "Company Groups"],
    ["Branches, biometric devices, geofences", "/org/infrastructure", "Infrastructure"],
    ["Roles & permissions", "/org/roles", "Roles & Permissions"],
    ["Integrations (SSO, AD, e-mail-to-ticket)", "/org/settings", "Settings → Integrations"],
    ["Exit & F&F configuration", "/org/exits", "Exit Management → Configuration"],
    ["Recruitment masters (locations, rounds)", "/org/recruitment/masters", "Recruitment Master"],
    ["Grievance routing & SLA matrix", "/org/grievances", "Grievance Redressal"],
    [
      "Loan / advance policy (3 × gross, ≤ 12 months)",
      "/org/finance",
      "Finance → Loans & Advances",
    ],
    ["Evaluation parameters & review forms", "/org/performance", "Performance → Review Forms"],
  ];
  return (
    <Card className="shadow-card">
      <CardContent className="p-5">
        <div className="mb-1 flex items-center gap-2 font-semibold">
          <ExternalLink className="text-primary h-4 w-4" /> Configuration in other modules
        </div>
        <div className="text-muted-foreground mb-3 text-xs">
          Every configuration in the product is reachable from Master Data. These open their owning
          screen.
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {links.map(([l, to, where]) => (
            <Link
              href={to}
              key={l}
              className="border-border hover:bg-muted/30 flex items-center gap-2 rounded-lg border p-3 text-sm"
            >
              <span className="flex-1">
                {l}
                <div className="text-muted-foreground text-xs">{where}</div>
              </span>
              <ExternalLink className="text-muted-foreground h-4 w-4" />
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
