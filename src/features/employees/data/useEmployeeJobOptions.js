import { useEffect, useState } from "react";
import departmentApi from "@/api/departmentApi";
import designationApi from "@/api/designationApi";
import { rbacApi } from "@/api/rbacApi";
import SuperAdmin_shift from "@/api/shift";
import { getEmployees } from "@/api/employeeApi";
import SuperAdmin_axios from "@/api/SuperAdmin_axios";

export const isUuid = (x) =>
  typeof x === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);

/** Pulls the row array out of any of the backend's list envelopes ([..], {items}, {data}, {data:{items}}). */
export function listOf(res, keys = ["items", "results", "data"]) {
  const data = res?.data ?? res;
  if (Array.isArray(data)) return data;
  for (const k of keys) {
    if (Array.isArray(data?.[k])) return data[k];
    if (Array.isArray(data?.data?.[k])) return data.data[k];
  }
  return [];
}

/** Name only — the Reporting Manager / HR / HOD pickers. */
export const staffName = (e) =>
  [e.first_name, e.last_name].filter(Boolean).join(" ") || e.work_email || e.employee_code || "";

/** Every page of the employee list (the backend caps a page at 100 rows). */
async function getAllEmployees(params) {
  const rows = [];
  for (let page = 1; ; page += 1) {
    const res = await getEmployees({ ...params, page, limit: 100 });
    const batch = listOf(res, ["items", "employees", "data"]);
    rows.push(...batch);
    if (batch.length < 100 || rows.length >= Number(res?.total ?? Infinity)) return rows;
  }
}

/** Every page of the department list (the backend returns 10 a page by default and caps it at 100). */
async function getAllDepartments(params) {
  const rows = [];
  for (let page = 1; page <= 50; page += 1) {
    const res = await departmentApi.getDepartments({ ...params, page, page_size: 100 });
    const batch = listOf(res, ["items", "departments", "data"]);
    rows.push(...batch);
    const total = Number((res?.data ?? res)?.total ?? Infinity);
    if (batch.length < 100 || rows.length >= total) break;
  }
  return rows;
}

const NO_ROWS = [];

/** Active employees of one department, optionally only the HR / HOD designation holders. */
export function useDepartmentStaff({ deptId, companyId, designationType }) {
  const company_id = isUuid(companyId) ? companyId : "";
  const key = `${company_id}|${deptId}`;
  const [found, setFound] = useState({ key: "", rows: NO_ROWS });
  useEffect(() => {
    if (!deptId) return undefined;
    let alive = true;
    getAllEmployees({
      company_id,
      department_id: String(deptId),
      ...(designationType ? { designation_type: designationType } : {}),
    })
      .then((rows) => alive && setFound({ key, rows: rows.filter((e) => e.is_active !== false) }))
      .catch((err) => {
        console.warn("Employee list load failed:", err);
        if (alive) setFound({ key, rows: NO_ROWS });
      });
    return () => {
      alive = false;
    };
  }, [company_id, deptId, designationType, key]);
  // Until the new department's list has arrived, nothing of the previous one is shown.
  const ready = Boolean(deptId) && found.key === key;
  return { rows: ready ? found.rows : NO_ROWS, ready };
}

/**
 * Dropdown data for the employee Add / Edit forms, all from the backend masters.
 * `departments` is the full company list; `designations` are those of the selected department.
 * `staff` is everyone in `companyId` (the whole organisation when none is given).
 */
export function useEmployeeJobOptions({ deptId, companyId, orgId }) {
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [staff, setStaff] = useState([]);
  // Departments, designations and roles are per company: follow the company chosen on the form.
  const companyParams = isUuid(companyId) ? { company_id: companyId } : {};

  useEffect(() => {
    let alive = true;
    const safe = (fn) =>
      fn().catch((err) => {
        console.warn("Job & Role option load failed:", err);
        return null;
      });
    (async () => {
      const [dRes, rRes, sRes] = await Promise.all([
        safe(() => getAllDepartments(companyParams)),
        safe(() => rbacApi.getRoles(companyParams)),
        safe(() =>
          SuperAdmin_shift.getAll({
            ...(isUuid(orgId) ? { organization_id: orgId } : {}),
            page: 1,
            page_size: 100,
          }),
        ),
      ]);
      if (!alive) return;
      setDepartments(
        listOf(dRes, ["items", "departments", "data"]).map((d) => ({
          id: d.id,
          name: d.department_name ?? d.name ?? "",
        })),
      );
      setRoles(
        (Array.isArray(rRes) ? rRes : listOf(rRes, ["data", "items", "roles"]))
          .map((r) => ({ id: r.id, name: r.role_name ?? r.name ?? "", status: r.status }))
          .filter((r) => r.name && (!r.status || String(r.status).toLowerCase() === "active")),
      );
      setShifts(
        listOf(sRes).map((x) => ({
          id: x.id,
          name: x.shift_name ?? x.name ?? "",
          start: String(x.start_time ?? "").slice(0, 5),
          end: String(x.end_time ?? "").slice(0, 5),
        })),
      );
    })();
    return () => {
      alive = false;
    };
  }, [orgId, companyParams.company_id]);

  // The designations of the chosen department only (the backend filters them; 200 is its page limit).
  const [found, setFound] = useState({ deptId: "", rows: [] });
  useEffect(() => {
    if (!deptId) return undefined;
    let alive = true;
    designationApi
      .getDesignations({ ...companyParams, department_id: String(deptId), page_size: 200 })
      .then((res) => {
        if (!alive) return;
        setFound({
          deptId,
          rows: listOf(res, ["items", "results", "designations", "data"]).map((d) => ({
            id: d.id,
            name: d.designation_name ?? d.name ?? "",
          })),
        });
      })
      .catch((err) => console.warn("Designation load failed:", err));
    return () => {
      alive = false;
    };
  }, [companyParams.company_id, deptId]);
  // Until the new department's list has arrived, nothing of the previous one is shown.
  const designationsReady = Boolean(deptId) && found.deptId === deptId;
  const designations = designationsReady ? found.rows : NO_ROWS;

  // The whole company: to show the saved manager / HR / HOD on edit, and which department each sits in.
  useEffect(() => {
    let alive = true;
    getAllEmployees({ company_id: isUuid(companyId) ? companyId : "" })
      .then((rows) => alive && setStaff(rows.filter((e) => e.is_active !== false)))
      .catch((err) => {
        console.warn("Employee list load failed:", err);
        if (alive) setStaff([]);
      });
    return () => {
      alive = false;
    };
  }, [companyId]);

  return { departments, designations, designationsReady, roles, shifts, staff };
}

/* ------------------------------------------------------------------ Task assignment */

/**
 * Departments, designations and the employees this user may assign to, for the task "Assign to" picker.
 * The company scope is attached to each call by the axios interceptor.
 */
export function useAssignableStaff() {
  const [state, setState] = useState({
    loading: true,
    error: "",
    departments: [],
    designations: [],
    staff: [],
  });
  useEffect(() => {
    let alive = true;
    Promise.allSettled([
      departmentApi.getDepartments({ page_size: 100 }),
      designationApi.getDesignations({ page_size: 200, is_active: true }),
      SuperAdmin_axios.get("/tasks/assignable"),
    ]).then(([departments, designations, staff]) => {
      if (!alive) return;
      const rows = (r, keys) => (r.status === "fulfilled" ? listOf(r.value, keys) : []);
      setState({
        loading: false,
        // Without the employee list nobody can be picked; a missing master only loses its filter.
        error: staff.status === "rejected" ? "The employee list could not be loaded." : "",
        departments: rows(departments, ["items", "departments", "data"])
          .filter((d) => d.is_active !== false)
          .map((d) => ({ id: String(d.id), name: d.department_name ?? d.name ?? "" })),
        designations: rows(designations, ["items", "results", "designations", "data"]).map((d) => ({
          id: String(d.id),
          name: d.designation_name ?? d.name ?? "",
          departmentId: String(d.department_id ?? ""),
        })),
        staff: (staff.status === "fulfilled" ? staff.value.data : []).map((e) => ({
            id: String(e.id),
            code: e.employee_code ?? "",
            name: e.name,
            departmentId: String(e.department_id ?? ""),
            department: e.department ?? "",
            designationId: String(e.designation_id ?? ""),
            designation: e.designation ?? "",
          })),
      });
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
