// Payroll runs (server-side calculation + approval flow): /payroll/*. Every action returns the refreshed run.
import axios from "./SuperAdmin_axios";

const clean = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== "all"),
  );
const run = (id) => `/payroll/runs/${encodeURIComponent(id)}`;
const unwrap = (res) => res.data;

/** Readable message from {"detail": "<message>"} or FastAPI's {"detail":[{"msg": "..."}]}. */
export function detailText(err, fallback = "Something went wrong.") {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return err?.message || fallback;
}

/** Fetch with the auth header and save the response as a file (a plain link would not send the token). */
export async function downloadFile(url, params, filename) {
  const res = await axios.get(url, { params: clean(params), responseType: "blob" });
  const href = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

/**
 * Save the ECR (bank payment) workbook of a payroll month: Sl No., Employee Code, Employee Name, Bank Name, IFSC,
 * Account No, Net Amount. `rows`: [{ employee_code, name, bank_name, ifsc, account_no, net }]. Used by the run's
 * "ECR Format" button and by Reports > ECR, so both give the same file.
 */
export async function saveEcrWorkbook(rows, period) {
  const [year, month] = String(period ?? "").split("-");
  const monthName = month
    ? new Date(Date.UTC(Number(year), Number(month) - 1, 1)).toLocaleString("en-US", {
        month: "long",
        timeZone: "UTC",
      })
    : "Unknown-Month";
  const XLSX = await import("xlsx");
  const header = ["Sl No.", "Employee Code", "Employee Name", "Bank Name", "IFSC", "Account No", "Net Amount"];
  const body = rows.map((r, i) => [
    i + 1,
    String(r.employee_code ?? ""),
    r.name ?? "",
    r.bank_name ?? "",
    r.ifsc ?? "",
    // as text: a long account number would otherwise lose digits (Excel keeps 15) or show as 1.23E+15
    String(r.account_no ?? ""),
    Number(r.net ?? 0),
  ]);
  const sheet = XLSX.utils.aoa_to_sheet([header, ...body]);
  body.forEach((_, i) => {
    const net = sheet[XLSX.utils.encode_cell({ r: i + 1, c: 6 })];
    if (net) net.z = "#,##0.00";
  });
  sheet["!cols"] = [{ wch: 7 }, { wch: 15 }, { wch: 28 }, { wch: 24 }, { wch: 14 }, { wch: 22 }, { wch: 15 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "ECR");
  XLSX.writeFile(book, `Payroll-${monthName}-${year || "unknown"}.xlsx`);
}

export const payrollRunApi = {
  list: (params) => axios.get("/payroll/runs", { params: clean(params) }).then(unwrap),
  create: (body) => axios.post("/payroll/runs", clean(body)).then(unwrap),
  get: (id, params) => axios.get(run(id), { params: clean(params) }).then(unwrap),
  line: (id, employeeId) =>
    axios.get(`${run(id)}/lines/${encodeURIComponent(employeeId)}`).then(unwrap),
  /** List employees by payment status for a payroll month. */
  paymentRecords: (id, month, status) =>
    axios.get(`${run(id)}/payment-records`, { params: clean({ month, status }) }).then(unwrap),

  /** Add an amount to ("earning") or take one from ("deduction") an employee's salary of the run; returns the run. */
  addAdjustment: (id, employeeId, body) =>
    axios.post(`${run(id)}/lines/${encodeURIComponent(employeeId)}/adjustments`, body).then(unwrap),
  removeAdjustment: (id, adjustmentId) =>
    axios.delete(`${run(id)}/adjustments/${encodeURIComponent(adjustmentId)}`).then(unwrap),

  runChecks: (id) => axios.post(`${run(id)}/checks`).then(unwrap),
  resolveCheck: (id, checkId, body) =>
    axios.post(`${run(id)}/checks/${encodeURIComponent(checkId)}/resolve`, body).then(unwrap),
  escalateCheck: (id, checkId, body = {}) =>
    axios.post(`${run(id)}/checks/${encodeURIComponent(checkId)}/escalate`, body).then(unwrap),
  submit: (id) => axios.post(`${run(id)}/submit`).then(unwrap),
  decide: (id, decision, remarks = "") =>
    axios.post(`${run(id)}/approvals`, { decision, remarks }).then(unwrap),
  sendBack: (id, remark) => axios.post(`${run(id)}/send-back`, { remark }).then(unwrap),
  process: (id) => axios.post(`${run(id)}/process`).then(unwrap),
  salaryProcessed: (id, remark) => axios.post(`${run(id)}/salary-processed`, { remark }).then(unwrap),
  pay: (id, reference) => axios.post(`${run(id)}/payment`, { reference: reference || null }).then(unwrap),
  /** Upload a bank payment advice workbook; the server validates rows and marks the run paid on success. */
  uploadPaymentAdvice: (id, month, file) => {
    const form = new FormData();
    form.append("month", month);
    form.append("file", file);
    return axios.post(`${run(id)}/payment-upload`, form).then(unwrap);
  },
  publishPayslips: (id) =>
    axios.post(`${run(id)}/payslips/publish`, undefined, { responseType: "blob" }).then((response) => response.data),
  /** Download one generated payslip from its payroll run. */
  payslipPdf: (runId, employeeId) =>
    axios.get(`${run(runId)}/payslips/pdf`, {
      params: { employee_id: employeeId },
      responseType: "blob",
    }).then((response) => response.data),
  myPayslipMonths: (employeeId) =>
    axios.get("/me/payslips/months", { params: employeeId ? { employee_id: employeeId } : {} }).then(unwrap),
  /** GET /me/payslips?month=YYYY-MM — one published payslip: earnings, deductions, attendance, bank, totals. */
  myPayslip: (month, employeeId) =>
    axios
      .get("/me/payslips", { params: { month, ...(employeeId ? { employee_id: employeeId } : {}) } })
      .then(unwrap),
  downloadMyPayslip: (month, employeeId) =>
    downloadFile("/me/payslips/download", {
      month,
      ...(employeeId ? { employee_id: employeeId } : {}),
    }, `payslip-${month}.pdf`),
  reopen: (id) => axios.post(`${run(id)}/reopen`).then(unwrap),

  downloadRegister: async (id, period) => {
    const data = await payrollRunApi.get(id);
    const rows = (data?.lines ?? []).map((line) => ({
      employee_code: line.employee_code,
      name: line.employee_name,
      bank_name: line.bank?.bank_name ?? line.bank?.bankName ?? "",
      ifsc: line.bank?.ifsc ?? line.bank?.ifsc_code ?? line.bank?.ifscCode ?? "",
      account_no: line.bank?.account_no ?? line.bank?.account_number ?? line.bank?.accountNo ?? "",
      net: line.net,
    }));
    await saveEcrWorkbook(rows, period);
  },
  /**
   * Reports > ECR: the month's bank payment rows (period "YYYY-MM").
   * { run: { id, status } | null, rows: [{ sno, employee_code, name, bank_name, ifsc, account_no, net }], total }
   */
  ecrReport: (period) => axios.get("/payroll/reports/ecr", { params: { period } }).then(unwrap),
  /**
   * Reports > Payment Report: the salary register of the month's payroll (period "YYYY-MM").
   * { company, subtitle, month_label, date, rows: [...], totals, run: { id, status } } — run is null when the month
   * has no submitted payroll.
   */
  paymentRegister: (period) =>
    axios.get("/payroll/reports/payment-register", { params: { period } }).then(unwrap),
  /** The month's salary register as a file: "pdf" (printable register) or "xlsx". */
  downloadPaymentRegister: (period, format) =>
    downloadFile("/payroll/reports/payment-register", { period, format }, `salary-pay-report-${period}.${format}`),
  /**
   * Reports > Payslips: the employees of the month's payroll (period "YYYY-MM").
   * { run: { id, status } | null, ready, items: [{ employee_id, employee_code, name, department, designation, net }] }
   */
  payslipReport: (period) =>
    axios.get("/payroll/reports/payslips", { params: { period } }).then(unwrap),
  /** The month's salary slips as one PDF, or one employee's slip when employeeId is given. */
  downloadPayslipReport: (period, employeeId, code) =>
    downloadFile(
      "/payroll/reports/payslips/pdf",
      { period, employee_id: employeeId },
      employeeId ? `payslip-${code || employeeId}-${period}.pdf` : `payslips-${period}.pdf`,
    ),
  /** Reports > Form XIII: the company's employees { items: [{ id, employee_code, name, department, designation, status }] }. */
  formXiiiEmployees: (search) =>
    axios
      .get("/payroll/reports/form-xiii/employees", { params: clean({ search }) })
      .then(unwrap),
  /** One employee's Form XIII (register of workers) as a PDF. */
  downloadFormXiii: (employeeId, code) =>
    downloadFile(
      `/payroll/reports/form-xiii/${encodeURIComponent(employeeId)}`,
      {},
      `Form_XIII_${code || employeeId}.pdf`,
    ),
  downloadPayslips: (id, period) =>
    downloadFile(`${run(id)}/payslips/export`, { format: "csv" }, `payslips-${period}.csv`),


  getPolicy: () => axios.get("/payroll/policy").then(unwrap),
  updatePolicy: (body) => axios.put("/payroll/policy", body).then(unwrap),
  /** One-month estimate at full attendance, from the same calculation a run uses. Needs payroll.view. */
  salaryPreview: (body) => axios.post("/payroll/salary-preview", body).then(unwrap),
  /** A month's salary from the salary structure and attendance (daily rate = salary ÷ days of the month). Nothing is saved. */
  salaryCalculation: (period, employeeId) =>
    axios
      .get("/payroll/salary-calculation", { params: { period, ...(employeeId ? { employee_id: employeeId } : {}) } })
      .then(unwrap),
  getSalaryComponents: (employeeId) =>
    axios.get(`/payroll/employees/${encodeURIComponent(employeeId)}/salary-components`).then(unwrap),
  saveSalaryComponents: (employeeId, components) =>
    axios.put(`/payroll/employees/${encodeURIComponent(employeeId)}/salary-components`, components).then(unwrap),
};
