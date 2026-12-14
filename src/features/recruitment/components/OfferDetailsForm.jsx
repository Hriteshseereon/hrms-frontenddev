// The candidate's personal details and documents, filled in after accepting an offer (public page).
// The boxes are those of the employee onboarding form, without the job, placement and pay part.
import { groupDigits } from "@/features/recruitment/data/application-form";
import { useEffect, useRef, useState } from "react";
import { Eye, FileText, Plus, Send, Save, Trash2, Upload, X } from "lucide-react";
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
  droppedProblem,
  FIELD_RULES,
  fieldProblem,
  fileProblem,
  latestBirthDate,
  EDUCATION_FIELDS,
  educationProblems,
  MAX_EDUCATIONS,
  MAX_PREVIOUS,
  toEducationRows,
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

const fileSize = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * One document: after choosing a file the candidate sees which one it is (a preview of an image, the name and
 * size, and View to open it) and can Change or Remove it before saving. A saved file shows its name and Change.
 */
function FilePick({ id, label, required, saved, chosen, problem, onPick }) {
  const input = useRef(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!chosen) return undefined;
    const link = URL.createObjectURL(chosen);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [chosen]);
  const image = chosen?.type.startsWith("image/");
  const choose = () => input.current?.click();

  return (
    <div id={`row-${id}`} className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-medium">
          {label}
          {required && <span className="text-destructive"> *</span>}
        </Label>
        {chosen ? (
          <Badge variant="outline">{saved ? "New file, not saved yet" : "Not saved yet"}</Badge>
        ) : (
          saved && (
            <Badge variant={saved.status === "rejected" ? "destructive" : "outline"}>
              {saved.status === "rejected" ? "Upload again" : "Uploaded"}
            </Badge>
          )
        )}
      </div>
      <input
        ref={input}
        id={id}
        type="file"
        className="sr-only"
        accept={acceptOf(id)}
        aria-invalid={Boolean(problem)}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file, e.target);
          e.target.value = ""; // so the same file can be chosen again after Remove
        }}
      />
      {chosen ? (
        <div className="flex items-center gap-3">
          {image && url ? (
            <img src={url} alt={`Preview of ${label}`} className="h-14 w-14 shrink-0 rounded border object-cover" />
          ) : (
            <FileText className="text-primary h-8 w-8 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium" title={chosen.name}>
              {chosen.name}
            </p>
            <p className="text-muted-foreground text-xs">{fileSize(chosen.size)}</p>
          </div>
        </div>
      ) : (
        saved && (
          <p className="text-muted-foreground flex items-center gap-1 truncate text-xs" title={saved.file}>
            <FileText className="h-4 w-4 shrink-0" /> {saved.file}
            {saved.note && <span className="text-destructive"> — {saved.note}</span>}
          </p>
        )
      )}
      <div className="flex flex-wrap gap-2">
        {chosen && url && (
          <Button type="button" size="sm" variant="outline" asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Eye className="h-4 w-4" /> View
            </a>
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={choose}>
          <Upload className="h-4 w-4" /> {chosen || saved ? "Change" : "Choose file"}
        </Button>
        {chosen && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onPick(null)}>
            <X className="h-4 w-4" /> Remove
          </Button>
        )}
      </div>
      <Problem text={problem} />
    </div>
  );
}

export function OfferDetailsForm({ token, offer, onSaved }) {
  const [values, setValues] = useState(() => toDetailValues(offer));
  const [previous, setPrevious] = useState(() => toPreviousRows(offer));
  const [educations, setEducations] = useState(() => toEducationRows(offer));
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

  /** The re-entered account number: while it is typed only a wrong digit counts, afterwards the whole number. */
  const accountAgain = (all, whole) => {
    const account = all.bank_account_number.trim();
    const again = all.bank_account_number_again.trim();
    const wrong = account && again && (whole ? again !== account : !account.startsWith(again));
    return { bank_account_number_again: wrong ? "The account numbers do not match" : undefined };
  };
  // Every box is checked as it is typed: the message under it appears and goes with each key.
  const change = (name, raw) => {
    const value = typed(name, raw);
    const all = { ...values, [name]: value };
    const emptied = offer.required.includes(name) && !value.trim() && !offer.masked[name];
    setDirty(true);
    setValues(all);
    setErrors((e) => ({
      ...e,
      [name]:
        fieldProblem(name, value) ||
        (emptied ? "This is required" : "") ||
        droppedProblem(name, raw) ||
        undefined,
      ...(name === "bank_account_number" && accountAgain(all, true)),
      ...(name === "bank_account_number_again" &&
        !droppedProblem(name, raw) &&
        accountAgain(all, false)),
    }));
  };
  const changeRow = (index, key, text) => {
    setDirty(true);
    const value = typedPrevious(key, text);
    const rows = previous.map((r) => (r.index === index ? { ...r, [key]: value } : r));
    const found = previousProblems(rows.find((r) => r.index === index));
    setPrevious(rows);
    setErrors((e) => ({
      ...e,
      ...Object.fromEntries(PREVIOUS_FIELDS.map(([k]) => [`prev${index}_${k}`, found[k]])),
    }));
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

  const changeEducation = (index, key, text) => {
    setDirty(true);
    const value = typed(key, text);
    const rows = educations.map((r) => (r.index === index ? { ...r, [key]: value } : r));
    const found = educationProblems(rows.find((r) => r.index === index));
    setEducations(rows);
    setErrors((e) => ({
      ...e,
      ...Object.fromEntries(EDUCATION_FIELDS.map(([k]) => [`edu${index}_${k}`, found[k]])),
      ...(!found[key] && { [`edu${index}_${key}`]: droppedProblem(key, text) || undefined }),
    }));
  };
  const addEducation = () => {
    setDirty(true);
    setEducations((rows) => [
      ...rows,
      {
        index: Math.max(0, ...rows.map((r) => r.index)) + 1,
        ...Object.fromEntries(EDUCATION_FIELDS.map(([k]) => [k, ""])),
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
    educations.forEach((r) =>
      Object.entries(educationProblems(r)).forEach(([key, problem]) => {
        found[`edu${r.index}_${key}`] = problem;
      }),
    );
    // As onboarding asks: an education that is filled in has its qualification.
    if (
      !values.qualification.trim() &&
      ["institution", "year_of_passing", "education_score"].some((n) => values[n].trim())
    )
      found.qualification = "Enter the qualification of this education";
    if (!submit) return found;
    offer.required.forEach((name) => {
      if (!values[name].trim() && !offer.masked[name]) found[name] = "This is required";
    });
    const keys = new Set([...offer.requiredDocuments, ...Object.keys(offer.documents)]);
    keys.forEach((key) => {
      const saved = offer.documents[key];
      const kept =
        !/^(prev|edu)\d/.test(key) ||
        previous.some((r) => key.startsWith(`prev${r.index}_`)) ||
        educations.some((r) => key.startsWith(`edu${r.index}_`));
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
      // A file box is hidden behind its buttons: show its whole row.
      (first?.closest('[id^="row-"]') ?? first)?.scrollIntoView({ block: "center" });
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
      const saved = await saveMyDetails(token, { values, previous, educations, files }, submit);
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
      onChange: (e) => change(name, e.target.value),
      onBlur: () =>
        setErrors((e) => {
          const problem = fieldProblem(name, values[name]);
          if (problem) return { ...e, [name]: problem };
          if (name === "bank_account_number_again") return { ...e, ...accountAgain(values, true) };
          // A message about a character that was not accepted does not stay once the box is left.
          return e[name] === "This is required" ? e : { ...e, [name]: undefined };
        }),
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
            maxLength={type === "tel" ? 20 : max}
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
          {section.title === "Education" && (
            <>
              {/* The first education's certificate: the same document HR and the employee record already use. */}
              {offer.documentLabels.educational_certificate &&
                fileRow("educational_certificate", "Certificate")}
              {educations.map((row, n) => (
                <div key={row.index} className="space-y-3 rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Education {n + 2}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDirty(true);
                        setEducations((rows) => rows.filter((r) => r.index !== row.index));
                      }}
                    >
                      <Trash2 className="h-4 w-4" /> Remove
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {EDUCATION_FIELDS.map(([key, label]) => {
                      const id = `edu${row.index}_${key}`;
                      return (
                        <div key={key} className="space-y-1">
                          <Label htmlFor={id} className="text-xs">
                            {label}
                          </Label>
                          <Input
                            id={id}
                            inputMode={FIELD_RULES[key]?.mode}
                            maxLength={key === "education_score" ? 20 : 120}
                            value={row[key]}
                            aria-invalid={Boolean(errors[id])}
                            onChange={(e) => changeEducation(row.index, key, e.target.value)}
                          />
                          <Problem text={errors[id]} />
                        </div>
                      );
                    })}
                  </div>
                  {fileRow(`edu${row.index}_certificate`, "Certificate")}
                </div>
              ))}
              {educations.length < MAX_EDUCATIONS && (
                <Button type="button" size="sm" variant="outline" onClick={addEducation}>
                  <Plus className="h-4 w-4" /> Add education
                </Button>
              )}
              <Problem text={errors.educations} />
            </>
          )}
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
                      inputMode={key === "ctc" ? "decimal" : undefined}
                      value={key === "ctc" ? groupDigits(row[key]) : row[key]}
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
          {Object.entries(offer.documentLabels)
            .filter(([key]) => key !== "educational_certificate") // asked under Education
            .map(([key, label]) => fileRow(key, label))}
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
