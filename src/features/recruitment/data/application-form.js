// Each job post has its own application form: which standard fields it asks for, its own questions and its theme.

/** Always asked: name, email, phone and CV. These can be required, optional or hidden per job. */
// Limits stay within the API's: text 150 characters, cover note and answers 5000, experience 60 years, notice 365 days.
export const FORM_FIELDS = [
  { key: "location", label: "Current location", maxLength: 150, place: true },
  { key: "currentCompany", label: "Current company", maxLength: 150, text: true },
  { key: "education", label: "Highest education", maxLength: 150, text: true },
  {
    key: "experienceYears",
    label: "Total experience (years)",
    number: true,
    step: "0.5",
    max: 60,
    decimals: 1,
  },
  { key: "noticeDays", label: "Notice period (days)", number: true, whole: true, max: 365 },
  {
    key: "currentCtc",
    label: "Current CTC (₹ per year)",
    help: "Decimals allowed, e.g. 450000.50",
    number: true,
    money: true,
    max: 100000000,
    decimals: 2,
  },
  {
    key: "expectedCtc",
    label: "Expected CTC (₹ per year)",
    help: "Decimals allowed, e.g. 600000.75",
    number: true,
    money: true,
    max: 100000000,
    decimals: 2,
  },
  {
    key: "skills",
    label: "Skills",
    help: "Separate with commas, e.g. React, Node.js, SQL",
    maxLength: 1000,
  },
  { key: "coverNote", label: "Cover note", long: true, maxLength: 5000 },
];

/* ------------------------------ Rules of the apply form ------------------------------ */
export const NAME_MAX = 150;
export const EMAIL_MAX = 150;
export const ANSWER_MAX = 5000;
const SKILL_MAX = 50;
const SKILLS_MAX = 30;

export const PHONE_DIGITS = 10;

/** Full name: starts with a capital letter; letters, spaces, dot, apostrophe and hyphen; no numbers. */
export function nameError(v) {
  const name = v.trim().replace(/\s+/g, " ");
  if (!name) return "This is a required question";
  if (name.length > NAME_MAX) return `Must be ${NAME_MAX} characters or fewer`;
  if (/\d/.test(name)) return "Name cannot contain numbers";
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(name))
    return "Use letters only; spaces, dots, apostrophes and hyphens are allowed";
  if (!/^\p{Lu}/u.test(name)) return "Name must start with a capital letter, e.g. Rahul Sharma";
  if ((name.match(/\p{L}/gu) ?? []).length < 2) return "Enter your full name";
  return null;
}

/** Email: lowercase only, one @, a domain with a dot, no spaces or doubled dots. */
export function emailError(v) {
  const email = v.trim();
  if (!email) return "This is a required question";
  if (email.length > EMAIL_MAX) return `Must be ${EMAIL_MAX} characters or fewer`;
  if (/[A-Z]/.test(email)) return "Use small letters only in the email";
  if (
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email) ||
    /\.\./.test(email) ||
    /^\.|\.@|@-|-\./.test(email)
  )
    return "Write a proper email address, e.g. name@example.com";
  return null;
}

/** Mobile number: exactly 10 digits, starting with 6, 7, 8 or 9. */
export function phoneError(v) {
  const phone = v.trim();
  if (!phone) return "This is a required question";
  if (!/^\d+$/.test(phone)) return "Use digits only";
  if (phone.length !== PHONE_DIGITS) return `Must be exactly ${PHONE_DIGITS} digits`;
  if (!/^[6-9]/.test(phone)) return "Must be a valid mobile number starting with 6, 7, 8 or 9";
  if (/^(\d)\1+$/.test(phone)) return "Must be a valid mobile number";
  return null;
}

/* What a box accepts while the candidate types; the checks above still run on leaving the box. */
const numberChars = (f, v) => {
  if (f.whole) return v.split(".")[0].replace(/\D/g, "");
  const s = v.replace(/[^\d.]/g, "");
  const [int, ...rest] = s.split(".");
  return rest.length ? `${int}.${rest.join("").slice(0, f.decimals ?? 2)}` : int;
};
const INPUT_CHARS = {
  // Letters only: numbers and symbols cannot be typed; the first letter becomes a capital.
  name: (v) =>
    v
      .replace(/[^\p{L}\p{M} .'’-]/gu, "")
      .replace(/^\s+/, "")
      .replace(/^\p{Ll}/u, (c) => c.toUpperCase()),
  email: (v) => v.toLowerCase().replace(/\s/g, ""),
  // A pasted +91 / 0 prefix is dropped, so only the 10-digit number stays.
  phone: (v) => {
    const d = v.replace(/\D/g, "");
    return (d.length > PHONE_DIGITS ? d.replace(/^(91|0)/, "") : d).slice(0, PHONE_DIGITS);
  },
};

/** An amount as shown in its box: 450000.5 -> "4,50,000.5" (Indian grouping); the kept value has no commas. */
export function groupDigits(v) {
  const [int, dec] = String(v ?? "").split(".");
  const grouped = int ? Number(int).toLocaleString("en-IN") : "";
  return dec === undefined ? grouped : `${grouped || "0"}.${dec}`;
}

/** What is kept of an amount box as it is typed: digits and one dot with at most two decimals, no commas. */
export const amountTyped = (v) =>
  String(v)
    .replace(/[^\d.]/g, "")
    .replace(/(\..*)\./g, "$1")
    .replace(/(\.\d{2}).+/, "$1")
    .slice(0, 15);

/** The value kept for a box of the apply form as the candidate types in it. */
export function inputChars(key, v) {
  if (typeof v !== "string") return v;
  if (INPUT_CHARS[key]) return INPUT_CHARS[key](v);
  const f = FORM_FIELDS.find((x) => x.key === key);
  return f?.number ? numberChars(f, v) : v;
}

/** Errors of one standard field's value, required or not. */
function fieldError(f, v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (f.maxLength && s.length > f.maxLength) return `Must be ${f.maxLength} characters or fewer`;
  if (f.place && !/^[\p{L}\p{M}][\p{L}\p{M}\d .,'’()/-]*$/u.test(s))
    return "Enter a city or place name";
  if (f.text && !/\p{L}/u.test(s)) return "Enter a valid answer with letters, not only numbers";
  if (f.number) {
    const n = Number(s);
    if (!/^\d+(\.\d+)?$/.test(s) || !Number.isFinite(n))
      return f.whole ? "Enter a whole number, e.g. 30" : "Enter a number, e.g. 450000.50";
    if (f.whole && !Number.isInteger(n)) return "Must be a whole number";
    if (f.max != null && n > f.max) return `Must be ${f.max.toLocaleString("en-IN")} or less`;
    const places = (s.split(".")[1] ?? "").length;
    if (f.decimals != null && places > f.decimals)
      return f.decimals === 1 ? "Use at most one decimal place" : "Use at most two decimal places";
  }
  if (f.key === "skills") {
    const skills = s
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (skills.some((x) => x.length > SKILL_MAX))
      return `Each skill must be ${SKILL_MAX} characters or fewer`;
    if (skills.length > SKILLS_MAX) return `Enter at most ${SKILLS_MAX} skills`;
  }
  return null;
}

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

// Every field is asked and required until HR changes it to Optional or Hidden.
const DEFAULT_FIELDS = Object.fromEntries(FORM_FIELDS.map((f) => [f.key, "required"]));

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
  // Blank: "Option 1", "Option 2" are only the placeholders HR types over.
  options: ["", ""],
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
    if (mode === "required" && (blank(v) || (f.key === "skills" && !v.replace(/[,;\s]/g, ""))))
      e[f.key] = "This is a required question";
    else {
      const problem = fieldError(f, v);
      if (problem) e[f.key] = problem;
    }
  }
  for (const q of form.questions) {
    const v = answers[q.id];
    const allowed = hasOptions(q.type) ? q.options : q.type === "scale" ? scalePoints(q) : null;
    if (blank(v)) {
      if (q.required) e[q.id] = "This is a required question";
    } else if (allowed && ![].concat(v).every((x) => allowed.includes(x)))
      e[q.id] = "Choose from the listed options";
    else if (!allowed && String(v).trim().length > ANSWER_MAX)
      e[q.id] = `Must be ${ANSWER_MAX} characters or fewer`;
  }
  return e;
}
