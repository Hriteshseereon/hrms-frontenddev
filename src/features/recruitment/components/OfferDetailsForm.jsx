// The candidate's personal details and documents, filled in after accepting an offer (public page).
// The boxes are those of the employee onboarding form, without the job, placement and pay part.
import { useEffect, useState } from "react";
import { Plus, Send, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  acceptOf,
  DETAIL_SECTIONS,
  FIELD_RULES,
  fieldProblem,
  fileProblem,
  latestBirthDate,
  MAX_PREVIOUS,
  PREVIOUS_DOCUMENTS,
  PREVIOUS_FIELDS,
  previousProblems,
  toDetailValues,
  toPreviousRows,
  typed,
  typedPrevious,
} from "@/features/recruitment/data/careers_adapter";
import { saveMyDetails } from "@/features/recruitment/integration/careersIntegration";

const SELECT =
  "border-input bg-background h-9 w-full rounded-md border px-3 text-sm aria-[invalid=true]:border-destructive";

function Problem({ text }) {
  return text ? <p className="text-destructive text-xs">{text}</p> : null;
}

function Section({ title, children }) {
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        {children}
      </CardContent>
    </Card>
  );
}

function FilePick({ id, label, required, saved, chosen, problem, onPick }) {
  return (
    <div id={`row-${id}`} className="space-y-1 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-medium">
          {label}
          {required && <span className="text-destructive"> *</span>}
        </Label>
        {saved && !chosen && (
          <Badge variant="outline">
            {saved.status === "rejected" ? "Upload again" : "Uploaded"}
          </Badge>
        )}
      </div>
      {saved && !chosen && (
        <p className="text-muted-foreground truncate text-xs">
          {saved.file}
          {saved.note && <span className="text-destructive"> — {saved.note}</span>}
        </p>
      )}
      <Input
        id={id}
        type="file"
        accept={acceptOf(id)}
        aria-invalid={Boolean(problem)}
        onChange={(e) => onPick(e.target.files?.[0] ?? null, e.target)}
      />
      <Problem text={problem} />
    </div>
  );
}

export function OfferDetailsForm({ token, offer, onSaved }) {
  const [values, setValues] = useState(() => toDetailValues(offer));
  const [previous, setPrevious] = useState(() => toPreviousRows(offer));
  const [files, setFiles] = useState({});
  const [errors, setErrors] = useState({});
  const [declared, setDeclared] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (name, value) => {
    setDirty(true);
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const changeRow = (index, key, text) => {
    setDirty(true);
    const value = typedPrevious(key, text);
    setPrevious((rows) => rows.map((r) => (r.index === index ? { ...r, [key]: value } : r)));
    setErrors((e) => ({ ...e, [`prev${index}_${key}`]: undefined }));
  };
  const pick = (key, file, input) => {
    const problem = file ? fileProblem(key, file) : "";
    if (problem) input.value = "";
    setDirty(true);
    setFiles((f) => ({ ...f, [key]: problem ? null : file }));
    setErrors((e) => ({ ...e, [key]: problem || undefined }));
  };
  const addRow = () => {
    setDirty(true);
    setPrevious((rows) => [
      ...rows,
      {
        index: Math.max(0, ...rows.map((r) => r.index)) + 1,
        ...Object.fromEntries(PREVIOUS_FIELDS.map(([k]) => [k, ""])),
      },
    ]);
  };

  const check = (submit) => {
    const found = {};
    const account = values.bank_account_number.trim();
    if (account && account !== values.bank_account_number_again.trim())
      found.bank_account_number_again = "The account numbers do not match";
    Object.entries(values).forEach(([name, value]) => {
      const problem = fieldProblem(name, value);
      if (problem) found[name] = problem;
    });
    previous.forEach((r) =>
      Object.entries(previousProblems(r)).forEach(([key, problem]) => {
        found[`prev${r.index}_${key}`] = problem;
      }),
    );
    if (!submit) return found;
    offer.required.forEach((name) => {
      if (!values[name].trim() && !offer.masked[name]) found[name] = "This is required";
    });
    const keys = new Set([...offer.requiredDocuments, ...Object.keys(offer.documents)]);
    keys.forEach((key) => {
      const saved = offer.documents[key];
      const kept =
        !key.startsWith("prev") || previous.some((r) => key.startsWith(`prev${r.index}_`));
      if (!kept || files[key]) return;
      if (saved?.status === "rejected") found[key] = "Upload this document again";
      else if (!saved && offer.requiredDocuments.includes(key)) found[key] = "This is required";
    });
    if (!declared) found.declared = "Please confirm the declaration";
    return found;
  };

  const showFirst = (found) => {
    // After the render, so the message is on the page.
    setTimeout(() => {
      const first = document.querySelector('[data-offer-form] [aria-invalid="true"]');
      first?.scrollIntoView({ block: "center" });
      first?.focus({ preventScroll: true });
    });
    return Object.keys(found).length > 0;
  };

  const save = async (submit) => {
    if (busy) return;
    const found = check(submit);
    setErrors(found);
    if (showFirst(found)) {
      toast.error("Please correct the marked entries.");
      return;
    }
    setBusy(submit ? "submit" : "save");
    try {
      const saved = await saveMyDetails(token, { values, previous, files }, submit);
      setDirty(false);
      toast.success(saved.message);
      onSaved(saved);
    } catch (err) {
      setErrors(err.fields ?? {});
      toast.error(err.message);
      showFirst(err.fields ?? {});
    } finally {
      setBusy("");
    }
  };

  const box = (field) => {
    const { name, type, options, hint, max } = field;
    const label = field.label ?? offer.labels[name];
    const required = offer.required.includes(name) || name === "bank_account_number_again";
    const saved = offer.masked[name];
    const common = {
      id: name,
      value: values[name],
      "aria-invalid": Boolean(errors[name]),
      onChange: (e) => change(name, typed(name, e.target.value)),
      onBlur: () => {
        const problem = fieldProblem(name, values[name]);
        if (problem) setErrors((e) => ({ ...e, [name]: problem }));
      },
    };
    return (
      <div key={name} className={cn("space-y-1", type === "area" && "sm:col-span-2")}>
        <Label htmlFor={name} className="text-xs">
          {label}
          {required && <span className="text-destructive"> *</span>}
        </Label>
        {options ? (
          <select {...common} className={SELECT}>
            <option value="">Select…</option>
            {options.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        ) : type === "area" ? (
          <Textarea {...common} maxLength={max} />
        ) : (
          <Input
            {...common}
            type={type ?? "text"}
            inputMode={FIELD_RULES[name]?.mode}
            max={name === "date_of_birth" ? latestBirthDate() : undefined}
            maxLength={type === "tel" ? 16 : max}
            autoComplete="off"
            placeholder={saved ? `Saved: ${saved}` : hint}
          />
        )}
        {saved && (
          <p className="text-muted-foreground text-xs">
            Saved. Type only if you want to change it.
          </p>
        )}
        <Problem text={errors[name]} />
      </div>
    );
  };

  const fileRow = (key, label) => (
    <FilePick
      key={key}
      id={key}
      label={label}
      required={offer.requiredDocuments.includes(key)}
      saved={offer.documents[key]}
      chosen={files[key]}
      problem={errors[key]}
      onPick={(file, input) => pick(key, file, input)}
    />
  );

  return (
    <div className="space-y-4" data-offer-form>
      {DETAIL_SECTIONS.map((section) => (
        <Section key={section.title} title={section.title}>
          <div className="grid gap-3 sm:grid-cols-2">{section.fields.map(box)}</div>
        </Section>
      ))}

      <Section title="Previous employment">
        {previous.length === 0 && (
          <p className="text-muted-foreground text-xs">
            Add your earlier jobs, if any. Freshers can skip this.
          </p>
        )}
        {previous.map((row, n) => (
          <div key={row.index} className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Employment {n + 1}</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDirty(true);
                  setPrevious((rows) => rows.filter((r) => r.index !== row.index));
                }}
              >
                <Trash2 className="h-4 w-4" /> Remove
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {PREVIOUS_FIELDS.map(([key, label, type]) => {
                const id = `prev${row.index}_${key}`;
                return (
                  <div key={key} className="space-y-1">
                    <Label htmlFor={id} className="text-xs">
                      {label}
                    </Label>
                    <Input
                      id={id}
                      type={type ?? "text"}
                      value={row[key]}
                      aria-invalid={Boolean(errors[id])}
                      onChange={(e) => changeRow(row.index, key, e.target.value)}
                    />
                    <Problem text={errors[id]} />
                  </div>
                );
              })}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {PREVIOUS_DOCUMENTS.map(([kind, label]) =>
                fileRow(`prev${row.index}_${kind}`, label),
              )}
            </div>
          </div>
        ))}
        {previous.length < MAX_PREVIOUS && (
          <Button type="button" size="sm" variant="outline" onClick={addRow}>
            <Plus className="h-4 w-4" /> Add previous employment
          </Button>
        )}
        <Problem text={errors.previous_employments} />
      </Section>

      <Section title="Documents">
        <p className="text-muted-foreground text-xs">
          PDF, JPG or PNG up to 5 MB each. Photo and e-signature: JPG, PNG or WEBP up to 2 MB.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(offer.documentLabels).map(([key, label]) => fileRow(key, label))}
        </div>
        <Problem text={errors.documents} />
      </Section>

      <Card>
        <CardContent className="space-y-3 p-4">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={declared}
              aria-invalid={Boolean(errors.declared)}
              onChange={(e) => {
                setDeclared(e.target.checked);
                setErrors((x) => ({ ...x, declared: undefined }));
              }}
            />
            I confirm that the details and documents are true and belong to me.
          </label>
          <Problem text={errors.declared} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busy)}
              onClick={() => save(false)}
            >
              <Save className="h-4 w-4" /> {busy === "save" ? "Saving…" : "Save for later"}
            </Button>
            <Button
              type="button"
              className="bg-gradient-emerald text-white"
              disabled={Boolean(busy)}
              onClick={() => save(true)}
            >
              <Send className="h-4 w-4" /> {busy === "submit" ? "Submitting…" : "Submit to HR"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
