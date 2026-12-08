import { useEffect, useState } from "react";
import departmentApi from "@/api/departmentApi";
import designationApi from "@/api/designationApi";
import { rbacApi } from "@/api/rbacApi";
import SuperAdmin_shift from "@/api/shift";
import { getEmployees } from "@/api/employeeApi";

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

/**
 * Dropdown data for the employee Add / Edit forms, all from the backend masters.
 * `departments` is the full company list; `designations` are those of the selected department. Employees are scoped to `companyId` when given:
 *   managers — everyone in the selected department, any designation
 *   hrs      — HR-type employees of the selected department
 *   hods     — HODs of the selected department
 */
const NO_ROWS = [];

export function useEmployeeJobOptions({ deptId, companyId, orgId }) {
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [staff, setStaff] = useState([]);
  const [managers, setManagers] = useState([]);
  const [hrs, setHrs] = useState([]);
  const [hods, setHods] = useState([]);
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
        safe(() => departmentApi.getDepartments(companyParams)),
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

  useEffect(() => {
    let alive = true;
    const load = (params, set) =>
      getAllEmployees({ company_id: isUuid(companyId) ? companyId : "", ...params })
        .then((rows) => alive && set(rows.filter((e) => e.is_active !== false)))
        .catch((err) => {
          console.warn("Employee list load failed:", err);
          if (alive) set([]);
        });
    // The whole company: only to show the saved manager / HR / HOD on edit when outside the department.
    load({}, setStaff);
    setManagers([]);
    setHrs([]);
    setHods([]);
    if (deptId) {
      const department_id = String(deptId);
      load({ department_id }, setManagers);
      load({ department_id, designation_type: "hr" }, setHrs);
      load({ department_id, designation_type: "hod" }, setHods);
    }
    return () => {
      alive = false;
    };
  }, [companyId, deptId]);

  return { departments, designations, designationsReady, roles, shifts, staff, managers, hrs, hods };
}
