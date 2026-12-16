import { useEffect, useId, useState } from "react";
import {
  Briefcase,
  Building2,
  Eye,
  FileText,
  GraduationCap,
  Home,
  IdCard,
  Landmark,
  Link2,
  Lock,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserPen,
} from "lucide-react";
import { toast } from "sonner";
import {
  getEmployeeById,
  getEmployeeDocuments,
  putEmployeeForm,
  resolveApiUrl,
} from "@/api/employeeApi";
import { getMe, parseApiError } from "@/api/meApi";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { DocPreviewDialog } from "@/features/employees/components/DocPreviewDialog";
import { fmtDay, money } from "@/features/employees/components/MyRecordTabs";
import {
  cleanInput,
  FIRST_JOB_DATE,
  formatAmount,
  inputProblem,
  lastJobDate,
} from "@/features/employees/data/onboardingInputRules";
import {
  acceptOf,
  EDIT_DOCS,
  EDIT_TABS,
  editChanges,
  editProblems,
  editValues,
  educationRows,
  existingDoc,
  fieldMessage,
  fileProblem,
  jobRows,
  maskedHint,
  newPrevBlock,
  PREV_DOCS,
  PREV_FIELDS,
  prevBlocksOf,
  prevChanged,
  prevEntries,
  prevProblems,
  problemSummary,
  recordFromEmployee,
  tabOf,
  uploadHint,
} from "@/features/employees/data/profile-fields";

const ICONS = {
  user: User,
  phone: Phone,
  home: Home,
  link: Link2,
  briefcase: Briefcase,
  education: GraduationCap,
  file: FileText,
  id: IdCard,
  shield: ShieldCheck,
  bank: Landmark,
  building: Building2,
};
const INPUT_TYPE = { email: "email", phone: "tel", url: "url", date: "date", month: "month" };
const NONE = "__none"; // a Select item cannot have an empty value
// A refused request is shown inside the dialog, not as the portal's full-page "No access" screen.
const OWN_REQUEST = { suppressAccessError: true };
const isPdfName = (name) => /\.pdf($|\?)/i.test(name ?? "");

function SectionTitle({ icon, title, desc, action }) {
  const Icon = ICONS[icon] ?? FileText;
  return (
    <div className="flex items-center justify-between gap-3 pb-2">
      <div className="flex items-center gap-3">
        <div className="bg-gradient-emerald grid h-9 w-9 place-items-center rounded-lg text-white">
          <Icon className="h-4 w-4" />
        </div>
        <div>
          <div className="text-sm font-semibold">{title}</div>
          {desc && <div className="text-muted-foreground text-xs">{desc}</div>}
        </div>
      </div>
      {action}
    </div>
  );
}

function FieldBox({ id, label, required, error, hint, action, wide, children }) {
  return (
    <div className={`space-y-1.5 ${wide ? "md:col-span-2" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <Label
          htmlFor={id}
          className={`text-xs font-medium ${error ? "text-destructive" : "text-muted-foreground"}`}
        >
          {label} {required && <span aria-hidden>*</span>}
        </Label>
        {action}
      </div>
      {children}
      {error ? (
        <p className="text-destructive text-[11px]">{error}</p>
      ) : hint ? (
        <p className="text-muted-foreground text-[11px]">{hint}</p>
      ) : null}
    </div>
  );
}

// A pen at the right of every editable box, so it reads as editable next to the grey "Set by HR" boxes (as on mobile).
// The pen ignores the mouse: a click on it reaches the box under it.
const PEN = "text-muted-foreground pointer-events-none absolute right-3 h-3.5 w-3.5";

/**
 * Input with the pen. Date and month boxes: the browser's calendar button becomes invisible (still clickable) and the
 * pen is drawn in its place. Firefox draws its own calendar icon there, so it keeps that and shows no pen.
 */
function PenInput({ type, className = "", ...props }) {
  const picker = type === "date" || type === "month";
  return (
    <div className="relative">
      <Input
        type={type}
        className={`${className} ${picker ? "[&::-webkit-calendar-picker-indicator]:opacity-0" : "pr-9"}`}
        {...props}
      />
      <Pencil
        aria-hidden
        className={`${PEN} top-1/2 -translate-y-1/2 ${picker ? "supports-[-moz-appearance:none]:hidden" : ""}`}
      />
    </div>
  );
}

/** Textarea with the pen at its top right. */
function PenTextarea({ className = "", ...props }) {
  return (
    <div className="relative">
      <Textarea className={`pr-9 ${className}`} {...props} />
      <Pencil aria-hidden className={`${PEN} top-3`} />
    </div>
  );
}

/** One document: the file on record (view), a newly picked one (view / remove), or "Click to upload". */
function FileBox({
  label,
  hint,
  accept,
  file,
  existing,
  readOnly,
  error,
  onPick,
  onClear,
  onView,
}) {
  const id = useId();
  const sub = file
    ? `${(file.size / (1024 * 1024)).toFixed(2)} MB · Selected`
    : readOnly
      ? "Issued by HR"
      : existing
        ? "Uploaded · click to replace"
        : hint;
  return (
    <div className="space-y-1.5">
      <Label className="text-muted-foreground text-xs font-medium">{label}</Label>
      <div
        className={`bg-muted/30 flex items-center justify-between gap-3 rounded-lg border border-dashed px-3 py-2.5 ${
          error ? "border-destructive" : "border-border"
        }`}
      >
        <label
          htmlFor={readOnly ? undefined : id}
          className={`flex min-w-0 flex-1 items-center gap-2 ${readOnly ? "" : "cursor-pointer"}`}
        >
          <div className="bg-background grid h-8 w-8 shrink-0 place-items-center rounded-md border">
            {readOnly ? <Lock className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">
              {file?.name ?? existing?.file_name ?? "Click to upload"}
            </div>
            <div className="text-muted-foreground text-[11px]">{sub}</div>
          </div>
        </label>
        <div className="flex items-center">
          {(file || existing) && (
            <button
              type="button"
              title="Preview"
              onClick={onView}
              className="text-muted-foreground hover:text-foreground p-1"
            >
              <Eye className="h-4 w-4" />
            </button>
          )}
          {file && (
            <button
              type="button"
              title="Remove the selected file"
              onClick={onClear}
              className="text-muted-foreground hover:text-foreground p-1"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
        {!readOnly && (
          <input
            id={id}
            type="file"
            className="hidden"
            accept={accept.map((e) => `.${e}`).join(",")}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (picked) onPick(picked);
            }}
          />
        )}
      </div>
      {error && <p className="text-destructive text-[11px]">{error}</p>}
    </div>
  );
}

/**
 * Employee portal → My Profile → Edit profile: the HR employee form's tabs (Personal, Previous Employment, Legal &
 * Documents, Bank Details, Job & Role) on the employee's own record. Like the HR edit, it loads the record by id
 * (GET /employees/{id} + GET /employees/{id}/documents, every field prefilled, ID numbers included) and saves what
 * changed at once with PUT /employees/{id}/form. Everything but Job & Role can be changed; numbers and documents HR
 * assigns are shown locked. `employeeId` is GET /me's employee_id (looked up when not given). `tab` opens on that tab.
 */
export function EditProfileDialog({
  open,
  employeeId,
  tab: startTab = "personal",
  onClose,
  onSaved,
}) {
  const [empId, setEmpId] = useState(null);
  const [record, setRecord] = useState(null);
  const [before, setBefore] = useState(null);
  const [form, setForm] = useState(null);
  const [prevBefore, setPrevBefore] = useState([]);
  const [prev, setPrev] = useState([]);
  const [files, setFiles] = useState({}); // document key, or "<block uid>:<type>" → File
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState("");
  const [loadFailed, setLoadFailed] = useState(""); // "" | "missing" (no employee record linked) | "error"
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState(startTab);
  const [preview, setPreview] = useState(null);
  const [attempt, setAttempt] = useState(0); // bumped by "Try again" to reload the record

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setForm(null);
    setFiles({});
    setErrors({});
    setGeneral("");
    setLoadFailed("");
    setLoadError("");
    setTab(startTab);
    (async () => {
      const id = employeeId || (await getMe())?.employee_id;
      if (!id) throw Object.assign(new Error("No employee record"), { response: { status: 404 } });
      const [detail, docs] = await Promise.all([
        getEmployeeById(id, OWN_REQUEST),
        getEmployeeDocuments(id, OWN_REQUEST),
      ]);
      return { id, rec: recordFromEmployee(detail, docs) };
    })()
      .then(({ id, rec }) => {
        if (!live) return;
        const values = editValues(rec);
        setEmpId(id);
        const blocks = prevBlocksOf(rec);
        setRecord(rec);
        setBefore(values);
        setForm(values);
        setPrevBefore(blocks);
        setPrev(blocks.map((b) => ({ ...b, ctc: formatAmount(b.ctc) })));
      })
      .catch((err) => {
        if (!live) return;
        setLoadFailed(err?.response?.status === 404 ? "missing" : "error");
        setLoadError(err?.response ? parseApiError(err).general : "");
      });
    return () => {
      live = false;
    };
  }, [open, employeeId, startTab, attempt]);

  const clearError = (key) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  const set = (field, raw) => {
    setForm((v) => ({ ...v, [field.key]: field.rule ? cleanInput(field.rule, raw) : raw }));
    clearError(field.key);
  };
  const setBlock = (uid, i, key, raw) => {
    const value = cleanInput(`prev1_${key}`, raw);
    setPrev((list) => list.map((b) => (b.uid === uid ? { ...b, [key]: value } : b)));
    clearError(`prev${i + 1}_${key}`);
  };
  const removeBlock = (uid) => {
    setPrev((list) => list.filter((b) => b.uid !== uid));
    setFiles((all) =>
      Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith(`${uid}:`))),
    );
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith("prev"))));
  };
  const pick = (fileKey, docKey, errorKey, file) => {
    const problem = fileProblem(docKey, file.name, file.size);
    if (problem) {
      setErrors((e) => ({ ...e, [errorKey]: problem }));
      return;
    }
    setFiles((all) => ({ ...all, [fileKey]: file }));
    clearError(errorKey);
  };
  const unpick = (fileKey) =>
    setFiles((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== fileKey)));
  const view = (label, file, existing) => {
    if (file)
      setPreview({
        title: file.name,
        src: URL.createObjectURL(file),
        isPdf: isPdfName(file.name),
        own: true,
      });
    else
      setPreview({
        title: label,
        src: resolveApiUrl(existing.view_url),
        isPdf: isPdfName(existing.file_name),
      });
  };
  const closePreview = () => {
    if (preview?.own) URL.revokeObjectURL(preview.src);
    setPreview(null);
  };

  const ready = !!(form && before);
  const changes = ready ? editChanges(before, form) : {};
  const prevFileCount = Object.keys(files).filter((k) => k.includes(":")).length;
  const prevDirty = ready && prevChanged(prevBefore, prev, prevFileCount > 0);
  const dirty =
    ready && (Object.keys(changes).length > 0 || Object.keys(files).length > 0 || prevDirty);
  const badTabs = new Set(
    Object.entries(errors)
      .filter(([, m]) => m)
      .map(([k]) => tabOf(k)),
  );

  const showErrors = (found, message) => {
    setErrors(found);
    setGeneral(message);
    const first = Object.keys(found).find((k) => found[k]);
    const where = first && tabOf(first);
    if (where) setTab(where);
    // Bring the first problem into view inside the tab's own scroll area (the tab bar stays put).
    if (first)
      requestAnimationFrame(() => {
        const el = document.getElementById(`ep-${first}`);
        const box = el?.closest("[data-edit-scroll]");
        if (!el || !box) return;
        el.focus({ preventScroll: true });
        box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 120;
      });
  };

  const save = async () => {
    // The HR Add / Edit Employee form's checks on save: required boxes, ID / bank formats, date of birth, typing rules.
    const found = { ...editProblems(before, form, inputProblem, record), ...prevProblems(prev) };
    if (Object.keys(found).length) {
      const summary = problemSummary(found);
      toast.error(summary);
      showErrors(found, summary);
      return;
    }
    const fd = new FormData();
    Object.entries(changes).forEach(([k, v]) => fd.append(k, v));
    Object.entries(files).forEach(([k, file]) => !k.includes(":") && fd.append(k, file));
    if (prevDirty) {
      prevEntries(prev).forEach(([k, v]) => fd.append(k, v));
      prev.forEach((b, i) =>
        PREV_DOCS.forEach(([type]) => {
          const file = files[`${b.uid}:${type}`];
          if (file) fd.append(`prev${i + 1}_${type}`, file);
        }),
      );
    }
    setSaving(true);
    setGeneral("");
    try {
      const saved = await putEmployeeForm(empId, fd, OWN_REQUEST);
      toast.success("Profile updated");
      onSaved?.(saved);
      onClose();
    } catch (err) {
      // Messages for a field go under it (its tab is opened); anything else shows in the footer.
      const { fields, general: message } = parseApiError(err);
      const shown = {};
      const other = [message];
      Object.entries(fields).forEach(([k, m]) => {
        if (tabOf(k)) shown[k] = fieldMessage(k, m);
        else other.push(m);
      });
      const n = Object.keys(shown).length;
      const text = other.filter(Boolean).join(" ");
      showErrors(
        shown,
        text ||
          (n ? `Check the highlighted field${n > 1 ? "s" : ""}.` : "Could not save your changes."),
      );
    } finally {
      setSaving(false);
    }
  };

  const control = (field) => {
    const id = `ep-${field.key}`;
    const value = form[field.key];
    const bad = errors[field.key] ? "border-destructive" : "";
    if (field.readOnly) return <Input id={id} value={value} disabled className="h-9" />;
    if (field.kind === "choice")
      return (
        <Select value={value || NONE} onValueChange={(v) => set(field, v === NONE ? "" : v)}>
          {/* The pen takes the place of the arrow (the trigger's last icon). */}
          <SelectTrigger id={id} className={`h-9 w-full [&>svg:last-child]:hidden ${bad}`}>
            <SelectValue />
            <Pencil aria-hidden className="text-muted-foreground h-3.5 w-3.5" />
          </SelectTrigger>
          <SelectContent>
            {(!field.required || !value) && (
              <SelectItem value={NONE}>{field.required ? "Select" : "Not set"}</SelectItem>
            )}
            {field.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    if (field.kind === "address" || field.kind === "note")
      return (
        <PenTextarea
          id={id}
          rows={2}
          maxLength={field.max}
          value={value}
          onChange={(e) => set(field, e.target.value)}
          className={bad}
        />
      );
    const masked = field.sensitive ? maskedHint(record, field.key) : "";
    return (
      <PenInput
        id={id}
        type={INPUT_TYPE[field.kind] ?? "text"}
        inputMode={field.numeric ? "numeric" : undefined}
        maxLength={field.max}
        value={value}
        placeholder={masked ? `${masked} · type a new one to change it` : undefined}
        onChange={(e) => set(field, e.target.value)}
        className={`h-9 ${field.upper ? "uppercase placeholder:normal-case" : ""} ${bad}`}
      />
    );
  };

  const fieldsOf = (section) =>
    section.fields.filter((x) => !x.readOnly || String(form[x.key] ?? "").trim());

  const sectionView = (section) => (
    <div key={section.title} className="space-y-3">
      <SectionTitle icon={section.icon} title={section.title} desc={section.desc} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {fieldsOf(section).map((x) => (
          <FieldBox
            key={x.key}
            id={`ep-${x.key}`}
            label={x.label}
            required={x.required}
            wide={x.wide}
            error={errors[x.key]}
            hint={x.readOnly ? "Set by HR" : undefined}
            action={
              x.sameAs && (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
                  onClick={() => set(x, form[x.sameAs.key])}
                >
                  {x.sameAs.label}
                </button>
              )
            }
          >
            {control(x)}
          </FieldBox>
        ))}
      </div>
    </div>
  );

  const docsView = (keys, title, desc) => {
    const shown = keys.filter((k) => !EDIT_DOCS[k].readOnly || existingDoc(record, k));
    if (!shown.length) return null;
    return (
      <div className="space-y-3">
        <SectionTitle icon="file" title={title} desc={desc} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {shown.map((k) => (
            <FileBox
              key={k}
              label={EDIT_DOCS[k].label}
              hint={uploadHint(k)}
              accept={acceptOf(k)}
              file={files[k]}
              existing={existingDoc(record, k)}
              readOnly={EDIT_DOCS[k].readOnly}
              error={errors[k]}
              onPick={(file) => pick(k, k, k, file)}
              onClear={() => unpick(k)}
              onView={() => view(EDIT_DOCS[k].label, files[k], existingDoc(record, k))}
            />
          ))}
        </div>
      </div>
    );
  };

  const previousView = () => (
    <div className="space-y-4">
      <SectionTitle
        icon="briefcase"
        title="Previous Employment"
        desc="History, tenure and supporting documents"
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPrev((list) => [...list, newPrevBlock()])}
          >
            <Plus className="h-4 w-4" /> Add Employer
          </Button>
        }
      />
      {!prev.length && (
        <p className="text-muted-foreground text-sm">No previous employment added.</p>
      )}
      {prev.map((b, i) => (
        <Card key={b.uid} className="shadow-none">
          <CardContent className="space-y-4 p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">Employer #{i + 1}</div>
              <Button type="button" variant="ghost" size="sm" onClick={() => removeBlock(b.uid)}>
                <Trash2 className="h-4 w-4" /> Remove
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {PREV_FIELDS.map((x) => {
                const key = `prev${i + 1}_${x.key}`;
                return (
                  <FieldBox
                    key={x.key}
                    id={`ep-${key}`}
                    label={x.label}
                    required={x.required}
                    error={errors[key]}
                  >
                    <PenInput
                      id={`ep-${key}`}
                      type={INPUT_TYPE[x.kind] ?? "text"}
                      inputMode={x.kind === "amount" ? "decimal" : undefined}
                      min={x.kind === "date" ? FIRST_JOB_DATE : undefined}
                      max={x.kind === "date" ? lastJobDate() : undefined}
                      value={b[x.key]}
                      onChange={(e) => setBlock(b.uid, i, x.key, e.target.value)}
                      className={`h-9 ${errors[key] ? "border-destructive" : ""}`}
                    />
                  </FieldBox>
                );
              })}
            </div>
            <Separator />
            <div className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
              Documents
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {PREV_DOCS.map(([type, label]) => {
                const fileKey = `${b.uid}:${type}`;
                const errorKey = `prev${i + 1}_${type}`;
                return (
                  <FileBox
                    key={type}
                    label={label}
                    hint={uploadHint(type)}
                    accept={acceptOf(type)}
                    file={files[fileKey]}
                    existing={b.docs[type]}
                    error={errors[errorKey]}
                    onPick={(file) => pick(fileKey, type, errorKey, file)}
                    onClear={() => unpick(fileKey)}
                    onView={() => view(label, files[fileKey], b.docs[type])}
                  />
                );
              })}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  // Education is kept by HR (several rows, as on the HR form); shown here locked, like Job & Role.
  const educationView = () => {
    const rows = educationRows(record);
    return (
      <div className="space-y-4">
        <SectionTitle
          icon="education"
          title="Education"
          desc="Kept by HR. If something is wrong, raise a Helpdesk ticket."
        />
        {!rows.length && <p className="text-muted-foreground text-sm">No education on record.</p>}
        {rows.map((items, i) => (
          <Card key={i} className="shadow-none">
            <CardContent className="space-y-4 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                Education #{i + 1} <Lock className="text-muted-foreground h-3 w-3" />
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {items.map(([label, value]) => (
                  <FieldBox key={label} label={label}>
                    <Input value={String(value)} disabled className="h-9" />
                  </FieldBox>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  };

  const jobView = () => (
    <div className="space-y-3">
      <SectionTitle
        icon="building"
        title="Placement & Role"
        desc="Kept by HR. If something is wrong, raise a Helpdesk ticket."
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {jobRows(record, { day: fmtDay, money }).map(([label, value]) => (
          <FieldBox key={label} label={label}>
            <Input value={String(value)} disabled className="h-9" />
          </FieldBox>
        ))}
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 pt-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-11 w-11 place-items-center rounded-xl text-white">
              <UserPen className="h-5 w-5" />
            </div>
            <div className="text-left">
              <DialogTitle className="text-xl">Edit Profile</DialogTitle>
              <DialogDescription>
                Update your personal, ID and bank details and documents. Job & Role is kept by HR.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {loadFailed === "missing" ? (
          <p className="text-muted-foreground px-6 py-6 text-sm">
            Your account is not linked to an employee record yet, so there is nothing to edit.
            Please contact HR.
          </p>
        ) : loadFailed ? (
          <div className="flex flex-wrap items-center gap-3 px-6 py-6">
            <p className="text-muted-foreground text-sm">
              Could not load your details.{loadError ? ` ${loadError}.` : ""}
            </p>
            <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </div>
        ) : !ready ? (
          <p className="text-muted-foreground px-6 py-6 text-sm">Loading…</p>
        ) : (
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-0">
            <div className="bg-muted/30 shrink-0 overflow-x-auto border-b px-6 pt-4">
              <TabsList className="inline-flex h-auto w-max flex-nowrap gap-1 bg-transparent p-0">
                {EDIT_TABS.map((t) => {
                  const Icon = ICONS[t.icon] ?? FileText;
                  return (
                    <TabsTrigger
                      key={t.id}
                      value={t.id}
                      className="data-[state=active]:border-primary gap-2 rounded-md data-[state=active]:border-b-2 data-[state=active]:bg-white data-[state=active]:shadow-sm"
                    >
                      <Icon className="h-4 w-4" /> {t.label}
                      {t.readOnly && <Lock className="text-muted-foreground h-3 w-3" />}
                      {badTabs.has(t.id) && (
                        <span
                          className="bg-destructive h-1.5 w-1.5 rounded-full"
                          aria-label="has errors"
                        />
                      )}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </div>
            <div data-edit-scroll className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
              {EDIT_TABS.map((t) => (
                <TabsContent key={t.id} value={t.id} className="mt-0 space-y-6">
                  {t.readOnly && jobView()}
                  {t.previous && previousView()}
                  {t.previous && t.education && <Separator />}
                  {t.education && educationView()}
                  {(t.sections ?? []).map(sectionView)}
                  {t.id === "legal" &&
                    docsView(
                      t.docs,
                      "Document Uploads",
                      "PDF, JPG or PNG up to 5 MB; photo and signature up to 2 MB",
                    )}
                  {t.id === "bank" &&
                    docsView(t.docs, "Verification", "Proof of the salary account")}
                </TabsContent>
              ))}
            </div>
          </Tabs>
        )}

        <div className="bg-muted/30 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-6 py-4">
          <p className={`text-sm ${general ? "text-destructive" : "text-muted-foreground"}`}>
            {general || "Changes are saved to your record straight away."}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button
              onClick={save}
              disabled={!dirty || saving}
              className="bg-gradient-emerald shadow-premium flex items-center gap-2 text-white"
            >
              {saving ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Saving Changes…</span>
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
      <DocPreviewDialog
        open={!!preview}
        onClose={closePreview}
        title={preview?.title}
        src={preview?.src}
        isPdf={preview?.isPdf}
      />
    </Dialog>
  );
}
