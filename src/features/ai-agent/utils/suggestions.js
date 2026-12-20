/** Starter questions and follow-ups. Only topics the server holds data for are offered. */
const ADMIN = {
  default: [
    "How many employees do we have, by department?",
    "Who is absent or on leave today?",
    "What is waiting for approval?",
    "What is the status of the latest payroll run?",
  ],
  attendance: [
    "Show today's attendance summary",
    "Who came late today?",
    "Pending regularisation requests",
  ],
  leave: ["Pending leave requests", "Who is on leave today?", "Show leave types and their limits"],
  finance: ["Status of the latest payroll run", "Compare net pay across recent payroll runs"],
  employees: [
    "Headcount by branch with a chart",
    "List employees by designation",
    "Active warnings",
  ],
  recruitment: ["Open job postings", "Candidates who applied recently"],
  tasks: ["Which tasks are overdue?", "Tasks by status"],
};

const EMPLOYEE = {
  default: [
    "What is my leave balance?",
    "Show my attendance this month",
    "Which holidays are coming up?",
    "Show my latest payslip",
  ],
  attendance: [
    "Did I punch in today?",
    "Show my attendance this month",
    "My regularisation requests",
  ],
  leave: ["What is my leave balance?", "Status of my leave applications"],
  payslips: ["Show my latest payslip", "Which months have payslips?"],
  tasks: ["What tasks are assigned to me?"],
};

export function suggestionsFor(isEmployee, pathname) {
  const set = isEmployee ? EMPLOYEE : ADMIN;
  const section = pathname.split("/")[2];
  return set[section] ?? set.default;
}

const FOLLOW_UPS = [
  [/headcount|^\/employees/, ["Split that by branch with a chart", "List those employees"]],
  [/attendance/, ["Show this month's summary", "Who came late?"]],
  [/leave/, ["Which requests are still pending?", "Show leave balances"]],
  [/payroll|payslips/, ["Break down the latest run", "Compare with the month before"]],
  [/recruitment/, ["Show candidates by status"]],
  [/tasks/, ["Which of these are overdue?"]],
];

export function followUpsFor(sources = [], hasChart = false) {
  const last = sources[sources.length - 1];
  const found = (last && FOLLOW_UPS.find(([pattern]) => pattern.test(last))?.[1]) || [];
  return hasChart ? found.filter((text) => !text.includes("with a chart")) : found;
}

/** "/career-exit/resignation-requests" -> "Career exit: resignation requests" */
export function sourceLabel(path) {
  const parts = path
    .split("/")
    .filter((p) => p && !p.startsWith("{") && p !== "ai-agent" && p !== "data")
    .map((p) => p.replaceAll("-", " "));
  const text = parts.join(": ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
