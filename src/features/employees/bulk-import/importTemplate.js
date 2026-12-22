// The downloadable Excel template: a header + sample row, and a "Valid values" sheet filled from the company's own
// master lists, so the names a user types match the names the server looks up.
import * as XLSX from "xlsx";
import departmentApi from "@/api/departmentApi";
import designationApi from "@/api/designationApi";
import Branch_api from "@/api/branch";
import SuperAdmin_shift from "@/api/shift";
import SuperAdmin_attendancePattern from "@/api/attendance_pattern";
import { getPayGrades } from "@/api/payGradeApi";
import { IMPORT_COLUMNS } from "./bulkImport";

const listOf = (res) => {
  const d = res?.data?.data ?? res?.data ?? res ?? [];
  if (Array.isArray(d)) return d;
  for (const k of ["items", "results", "departments", "designations", "branches", "shifts", "patterns", "pay_grades", "data"])
    if (Array.isArray(d?.[k])) return d[k];
  return [];
};
const first = (o, ...keys) => {
  for (const k of keys) if (o?.[k]) return String(o[k]);
  return "";
};

const SAMPLE = {
  employee_code: "EMP-0001", first_name: "Asha", last_name: "Patel", date_of_birth: "1995-04-12", gender: "Female",
  marital_status: "married", blood_group: "B+", nationality: "Indian", religion: "Hindu",
  father_spouse_name: "Ramesh Patel", place_of_birth: "Ahmedabad", identification_mark: "Mole on left cheek",
  personal_email: "asha.patel@example.com", phone: "9876543210", whatsapp_number: "9876543210",
  emergency_contact_name: "Ramesh Patel", emergency_contact_phone: "9876500001", emergency_contact_relationship: "Father",
  current_address: "12 Main Road, Ahmedabad, Gujarat 380001", permanent_address: "Same as current",
  linkedin_url: "linkedin.com/in/asha-patel", qualification: "B.Tech - Computer Science", institution: "IIT Bombay",
  year_of_passing: 2019, education_score: "8.4",
  aadhaar_number: "123412341234", pan_number: "ABCDE1234F", driving_license_number: "GJ01 20220001234",
  passport_number: "M1234567", uan_number: "100012345678", esic_number: "1234567890", pf_member_id: "GJAHD0012345/000/0001234",
  nominee_name: "Meena Patel", pension_scheme: "EPS", service_book_number: "100006", biometric_code: "100006",
  family_details: "Meena Patel; Karan Patel",
  bank_account_holder_name: "Asha Patel", bank_name: "HDFC Bank", bank_account_number: "50100123456789",
  ifsc_code: "HDFC0001234", bank_branch: "Navrangpura, Ahmedabad", bank_account_type: "savings", payment_mode: "NEFT",
  date_of_joining: "2026-12-01", employment_type: "Full-time", notice_period_days: 60, work_mode: "office",
  wage_type: "Monthly", ctc: 600000, probation_months: 3, pf_applicable: "Yes", esi_applicable: "No",
};

const FIXED_VALUES = {
  gender: ["Male", "Female", "Other", "Prefer not to say"],
  marital_status: ["single", "married", "divorced", "widowed"],
  blood_group: ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"],
  pension_scheme: ["EPS", "NPS"],
  bank_account_type: ["savings", "current", "salary"],
  payment_mode: ["NEFT", "IMPS", "RTGS", "UPI", "Cheque"],
  employment_type: ["Full-time", "Part-time", "Contract", "Intern"],
  work_mode: ["office", "remote", "hybrid"],
  notice_period_days: ["30", "60", "90"],
  wage_type: ["Monthly", "Daily"],
  probation_months: ["0", "3", "6"],
  skill_category: ["Unskilled", "Semi-skilled", "Skilled", "Highly skilled"],
  pf_applicable: ["Yes", "No"],
  esi_applicable: ["Yes", "No"],
};

/** Returns the list of master lists that could not be loaded, so the caller can tell the user. */
export async function downloadImportTemplate() {
  const [departments, designations, branches, shifts, patterns, grades] = await Promise.allSettled([
    departmentApi.getDepartments(),
    designationApi.getDesignations(),
    Branch_api.getBranches(),
    SuperAdmin_shift.getAll({ page: 1, page_size: 100 }),
    SuperAdmin_attendancePattern.getAll(),
    getPayGrades({ status: "Active", page_size: 100 }),
  ]);
  const rows = (r) => (r.status === "fulfilled" ? listOf(r.value) : []);
  const failed = [
    ["departments", departments], ["designations", designations], ["branches", branches],
    ["shifts", shifts], ["attendance patterns", patterns], ["pay grades", grades],
  ].filter(([, r]) => r.status === "rejected").map(([name]) => name);

  const deptName = new Map(rows(departments).map((d) => [String(d.id), first(d, "department_name", "name")]));
  const lists = {
    department: rows(departments).map((d) => first(d, "department_name", "name")),
    designation: rows(designations).map((d) => first(d, "designation_name", "name")),
    designation_department: rows(designations).map((d) => deptName.get(String(d.department_id)) ?? ""),
    branch_name: rows(branches).map((b) => first(b, "branch_name", "name")),
    shift: rows(shifts).map((s) => first(s, "shift_name", "name")),
    attendance_pattern: rows(patterns).map((p) => first(p, "pattern_name", "name", "attendance_pattern_name")),
    grade: rows(grades).filter((g) => g.grade_code).map((g) => String(g.grade_code)),
    ...FIXED_VALUES,
  };
  const columns = Object.keys(lists);
  const depth = Math.max(...columns.map((c) => lists[c].length), 1);
  const valid = [columns, ...Array.from({ length: depth }, (_, i) => columns.map((c) => lists[c][i] ?? ""))];

  const main = XLSX.utils.aoa_to_sheet([IMPORT_COLUMNS, IMPORT_COLUMNS.map((c) => SAMPLE[c] ?? "")]);
  main["!cols"] = IMPORT_COLUMNS.map((c) => ({ wch: Math.max(c.length + 2, 18) }));
  const validSheet = XLSX.utils.aoa_to_sheet(valid);
  validSheet["!cols"] = columns.map((c) => ({ wch: Math.max(c.length + 2, 20) }));
  const notes = XLSX.utils.aoa_to_sheet([
    ["How to fill"],
    ["Row 1 is the header: do not rename or reorder it. Row 2 is a sample: replace it with your first employee. Columns follow the Add Employee form, tab by tab."],
    ["Required on every row: employee_code, first_name, department, gender, and the pay for the wage type (Monthly needs ctc, Daily needs daily_rate)."],
    ["The Add Employee form also asks for last_name, date_of_birth, personal_email, phone, aadhaar_number, pan_number, bank details, designation and date_of_joining: fill them for a complete record."],
    ["department, designation, branch_name, shift, attendance_pattern and grade must match a name on the 'Valid values' sheet."],
    ["A designation must belong to the department on the same row."],
    ["Dropdown columns (gender, marital_status, blood_group, bank_account_type, payment_mode, employment_type, work_mode, notice_period_days, probation_months, skill_category, pension_scheme) take the values on the 'Valid values' sheet."],
    ["Dates are yyyy-mm-dd. Format phone, whatsapp_number, Aadhaar, passport, account numbers, UAN, ESIC and biometric_code columns as Text so Excel keeps every digit."],
    ["uan_number is 12 digits; esic_number is the 10-digit ESIC insurance number. service_book_number and biometric_code are optional."],
    ["father_spouse_name, place_of_birth, identification_mark, nominee_name and family_details are optional free text (family_details: names separated by ;)."],
    ["qualification, institution, year_of_passing and education_score hold the highest qualification. Further qualifications and previous employment are added on the employee's profile."],
    ["manager_employee_code, hr_partner_employee_code and hod_employee_code are employee codes of people in this file or already in the system."],
  ]);
  notes["!cols"] = [{ wch: 130 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, main, "Employees");
  XLSX.utils.book_append_sheet(wb, validSheet, "Valid values");
  XLSX.utils.book_append_sheet(wb, notes, "How to fill");
  XLSX.writeFile(wb, "employee-import-template.xlsx");
  return failed;
}
