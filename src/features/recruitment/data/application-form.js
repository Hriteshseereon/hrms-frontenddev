// Each job post has its own application form: which standard fields it asks for, its own questions and its theme.

/** Always asked: name, email, phone and CV. These can be required, optional or hidden per job. */
export const FORM_FIELDS = [
  { key: "location", label: "Current location" },
  { key: "currentCompany", label: "Current company" },
  { key: "education", label: "Highest education" },
  { key: "experienceYears", label: "Total experience (years)", number: true, step: "0.5" },
  { key: "noticeDays", label: "Notice period (days)", number: true, whole: true },
  { key: "currentCtc", label: "Current CTC (₹ per year)", number: true },
  { key: "expectedCtc", label: "Expected CTC (₹ per year)", number: true },
  { key: "skills", label: "Skills", help: "Separate with commas, e.g. React, Node.js, SQL" },
  { key: "coverNote", label: "Cover note", long: true },
];

export const QUESTION_TYPES = [
  { value: "short", label: "Short answer" },
  { value: "paragraph", label: "Paragraph" },
  { value: "choice", label: "Multiple choice" },
  { value: "checkboxes", label: "Checkboxes" },
  { value: "dropdown", label: "Dropdown" },
  { value: "scale", label: "Linear scale" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "time", label: "Time" },
];
/** Types the backend can store. The others can only be in forms made before it was connected. */
export const SAVED_TYPES = ["short", "choice"];
export const hasOptions = (type) => ["choice", "checkboxes", "dropdown"].includes(type);

export const THEMES = [
  "#673ab7",
  "#3f51b5",
  "#1a73e8",
  "#00796b",
  "#2e7d32",
  "#c2410c",
  "#c62828",
  "#455a64",
];

const DEFAULT_FIELDS = Object.fromEntries(
  FORM_FIELDS.map((f) => [
    f.key,
    f.key === "experienceYears" || f.key === "skills" ? "required" : "optional",
  ]),
);

/** A job without a saved form gets the default one. */
export const formOf = (saved) => ({
  formId: saved?.formId ?? null,
  active: saved?.active ?? true,
  title: saved?.title ?? "",
  description: saved?.description ?? "",
  confirmation: saved?.confirmation ?? "",
  theme: THEMES.includes(saved?.theme) ? saved.theme : THEMES[0],
  fields: { ...DEFAULT_FIELDS, ...(saved?.fields ?? {}) },
  questions: saved?.questions ?? [],
});

const newId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newQuestion = () => ({
  id: newId(),
  label: "",
  description: "",
  type: "choice",
  required: false,
  options: ["Option 1", "Option 2"],
});
export const copyQuestion = (q) => ({
  ...q,
  id: newId(),
  options: [...q.options],
  optionIds: [],
});

/** Points of a linear scale: 1 to `max`. */
export const scalePoints = (q) => Array.from({ length: q.max ?? 5 }, (_, i) => String(i + 1));

/** First problem with a form being edited: { id, message }, or null. */
export function formProblem(form) {
  for (const [i, q] of form.questions.entries()) {
    const bad = (message) => ({ id: q.id, message: `Question ${i + 1} ${message}` });
    if (!q.label.trim()) return bad("has no text.");
    if (!SAVED_TYPES.includes(q.type))
      return bad("uses a type the server cannot store. Choose Short answer or Multiple choice.");
    if (!hasOptions(q.type)) continue;
    const opts = q.options.map((o) => o.trim().toLowerCase());
    if (opts.length < 2 || opts.some((o) => !o))
      return bad("needs at least two options, none of them blank.");
    if (new Set(opts).size !== opts.length) return bad("has repeated options.");
  }
  return null;
}

const blank = (v) => (Array.isArray(v) ? v.length === 0 : !String(v ?? "").trim());

/** Errors of a candidate's input against the job's form: { [field key or question id]: message }. */
export function answerErrors(form, values, answers) {
  const e = {};
  for (const f of FORM_FIELDS) {
    const mode = form.fields[f.key];
    if (mode === "hidden") continue;
    const v = values[f.key];
    if (mode === "required" && (blank(v) || (f.key === "skills" && !v.replace(/[,\s]/g, ""))))
      e[f.key] = "This is a required question";
    else if (f.number && !blank(v) && !(Number(v) >= 0)) e[f.key] = "Must be 0 or more";
    else if (f.whole && !blank(v) && !Number.isInteger(Number(v)))
      e[f.key] = "Must be a whole number";
  }
  for (const q of form.questions) {
    const v = answers[q.id];
    const allowed = hasOptions(q.type) ? q.options : q.type === "scale" ? scalePoints(q) : null;
    if (blank(v)) {
      if (q.required) e[q.id] = "This is a required question";
    } else if (allowed && ![].concat(v).every((x) => allowed.includes(x)))
      e[q.id] = "Choose from the listed options";
  }
  return e;
}
