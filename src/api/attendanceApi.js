import axios from "./SuperAdmin_axios";

const BASE = "/attendance";

/** Drops empty filters so the backend only sees the ones the admin actually set. */
const clean = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== "all"),
  );

/** Admin "Employee Attendance" (all employees in scope): GET /attendance/employee-attendance/* */
export const employeeAttendanceApi = {
  daily: async (params) => {
    const { data } = await axios.get(`${BASE}/employee-attendance/daily`, { params: clean(params) });
    return data;
  },
  weekly: async (params) => {
    const { data } = await axios.get(`${BASE}/employee-attendance/weekly`, { params: clean(params) });
    return data;
  },
  monthly: async (params) => {
    const { data } = await axios.get(`${BASE}/employee-attendance/monthly`, { params: clean(params) });
    return data;
  },
  summary: async (params) => {
    const { data } = await axios.get(`${BASE}/employee-attendance/summary`, { params: clean(params) });
    return data;
  },
  employee: async (employeeId, params) => {
    const { data } = await axios.get(`${BASE}/employee-attendance/employees/${employeeId}`, {
      params: clean(params),
    });
    return data;
  },
};

export const attendanceApi = {
  // 1. Mark Punch In
  punchIn: async (
    payload = {
      source: "MANUAL",
      device_id: null,
      location_name: null,
      note: "",
    },
  ) => {
    const { data } = await axios.post(`${BASE}/punch-in`, payload);
    return data;
  },

  // 2. Mark Punch Out
  punchOut: async (payload = { note: "" }) => {
    const { data } = await axios.post(`${BASE}/punch-out`, payload);
    return data;
  },

  // 3. Get Today's Live Status & Active Punch
  getTodayStatus: async () => {
    const { data } = await axios.get(`${BASE}/today`);
    return data;
  },

  // 4. Get Dashboard KPI Summary (Present, Avg Hours, Overtime, Short hours, Late marks)
  getMySummary: async (month, year) => {
    const params = {};
    if (month) params.month = month;
    if (year) params.year = year;
    const { data } = await axios.get(`${BASE}/my-summary`, { params });
    return data;
  },

  // 5. Get Paginated Punch History Table
  getMyPunches: async ({ month, year, page = 1, limit = 50 } = {}) => {
    const params = { page, limit };
    if (month) params.month = month;
    if (year) params.year = year;
    const { data } = await axios.get(`${BASE}/my-punches`, { params });
    return data;
  },

  // 6. Multi-Month Trend Chart / History
  getMyMonthlyHistory: async (limit = 6) => {
    const { data } = await axios.get(`${BASE}/my-monthly-history`, {
      params: { limit },
    });
    return data;
  },

  // 7. Day-wise Calendar Status Pills (P, A, L, WO, H)
  getMyCalendar: async (month, year) => {
    const params = {};
    if (month) params.month = month;
    if (year) params.year = year;
    const { data } = await axios.get(`${BASE}/my-calendar`, { params });
    return data;
  },

  // 9. Biometric devices for the "Biometric device" marking mode
  getDevices: async () => {
    const { data } = await axios.get(`${BASE}/devices`);
    return data;
  },

  // 10. Missed punch-out regularisation requests (employee side)
  createRegularisation: async (body) => {
    const { data } = await axios.post(`${BASE}/regularisation-requests`, body);
    return data;
  },
  getMyRegularisations: async (params = {}) => {
    const { data } = await axios.get(`${BASE}/regularisation-requests/mine`, { params });
    return data;
  },
  withdrawRegularisation: async (id) => {
    const { data } = await axios.delete(`${BASE}/regularisation-requests/${id}`);
    return data;
  },

  // 11. Approver queue (reporting managers, HR / admin)
  getRegularisationQueue: async (params = {}) => {
    const { data } = await axios.get(`${BASE}/regularisation-requests`, { params });
    return data;
  },
  decideRegularisation: async (id, body) => {
    const { data } = await axios.post(`${BASE}/regularisation-requests/${id}/decision`, body);
    return data;
  },

  // In-app notifications of the signed-in user, newest first: regularisation requests / decisions,
  // attendance added or corrected by HR, promotions. Each: { id, kind, title, message, ref_type, ref_id, read, created_at }.
  getMyNotifications: async (params = {}) => {
    // Asked from the top-bar bell on every page: a refusal must not cover the open screen.
    const { data } = await axios.get(`${BASE}/notifications`, { params, suppressAccessError: true });
    return Array.isArray(data) ? data : (data?.items ?? []);
  },
  markNotificationRead: async (id) => {
    const { data } = await axios.post(`${BASE}/notifications/${encodeURIComponent(id)}/read`);
    return data;
  },

  // 12. HR direct correction
  listPunches: async (params = {}) => {
    const { data } = await axios.get(`${BASE}/punches`, { params });
    return data;
  },
  addPunch: async (body) => {
    const { data } = await axios.post(`${BASE}/punches`, body);
    return data;
  },
  regularisePunch: async (id, body) => {
    const { data } = await axios.post(`${BASE}/punches/${id}/regularise`, body);
    return data;
  },
  /** HR review of a punch that matched no shift: { shift_id (null = accept as is), note }. */
  reviewPunch: async (id, body) => {
    const { data } = await axios.post(`${BASE}/punches/${id}/review`, body);
    return data;
  },

  // Payroll attendance review — reads the persisted monthly register and lock state.
  getPayrollSummary: async (month, requestOptions = {}) => {
    const { data } = await axios.get(`${BASE}/report`, { ...requestOptions, params: { month } });
    return data;
  },
  /** GET /attendance/report with the screen filters (dept, office, shift, empId, band, sort, companyId). */
  getReport: async (params) => {
    const { data } = await axios.get(`${BASE}/report`, { params: clean(params) });
    return data;
  },
  getPayrollRegister: async (month) => {
    const { data } = await axios.get(`${BASE}/register`, {
      params: { month, view: "month" },
    });
    return data;
  },
  getPayrollWorkHours: async (month, requestOptions = {}) => {
    // A string is the month alone (lock panel); an object carries the screen filters too.
    const params = typeof month === "string" ? { month } : clean(month);
    const { data } = await axios.get(`${BASE}/work-hours`, { ...requestOptions, params });
    return data;
  },
  // Monthly summary for the payroll lock, counted from attendance_sheet_updated (the table with HR's corrections):
  // -> { month, locked, lock_on, lock_day, auto_lock_enabled, totals, employees: [{ present, absent, leave,
  //      half_days, overtime_hours, short_hours, working_days, edited_days, days: [...] }] }. No late marks.
  getLockSummary: async (month, requestOptions = {}) => {
    const { data } = await axios.get(`${BASE}/lock-summary`, { ...requestOptions, params: { month } });
    return data;
  },
  // The company comes from the login (or X-Company-Id for a Super Admin); no scope is sent here.
  getLocks: async (requestOptions = {}) => {
    const { data } = await axios.get(`${BASE}/locks`, requestOptions);
    return data;
  },
  lockPayrollMonth: async (period) => {
    const { data } = await axios.post(`${BASE}/locks`, { period });
    return data;
  },
  unlockPayrollMonth: async (period) => {
    const { data } = await axios.delete(`${BASE}/locks/${encodeURIComponent(period)}`);
    return data;
  },
  // Automatic lock: the previous month is locked at 00:00 on `day` of every month. -> { enabled, day, next_lock_at, next_period }
  getAutoLock: async () => {
    const { data } = await axios.get(`${BASE}/auto-lock`);
    return data;
  },
  putAutoLock: async (body) => {
    const { data } = await axios.put(`${BASE}/auto-lock`, body);
    return data;
  },

  // 8. Delete Today's Punch (Mistake correction)
  deleteTodayPunch: async (punchId) => {
    const { data } = await axios.delete(`${BASE}/punches/${punchId}`);
    return data;
  },
};

/**
 * Attendance sheet upload — original vs updated attendance (backend: app/api/v1/attendance_sheet.py).
 * An upload stores every row in BOTH tables (attendance_sheet_original and attendance_sheet_updated). An edit only
 * changes the updated table; the original table is written by uploads alone. Each edit / revert is appended to the
 * updated row's `history`. Company scope comes from the login, like the rest of /attendance.
 *
 *   POST /attendance/sheet-uploads                  <- multipart/form-data, field `file` (.xlsx / .txt / .csv)
 *                                                   -> { format, punches, rows, created, replaced, dates, rejected: [{ line, raw, reason }] }
 *   GET  /attendance/sheet-uploads/dates            -> { dates: ["2026-11-28", ...] }
 *   GET  /attendance/sheet-uploads/original?date=   -> { items: [Row] }
 *   GET  /attendance/sheet-uploads/updated?date=    -> { items: [Row + { is_edited, edit_reason, edited_by, edited_at, history }] }
 *   PUT  /attendance/sheet-uploads/updated/{id}     <- { in_time, out_time, reason }   -> updated Row
 *   POST /attendance/sheet-uploads/updated/{id}/revert                                 -> updated Row
 *   GET  /attendance/sheet-uploads/employee/{id}?from=&to=  -> { employee, original: [Row], updated: [Row] }
 * The file is read and paired into day rows on the server (app/services/attendance_sheet_parser.py).
 */
export const attendanceSheetApi = {
  // `period` is what the file holds: "day" | "week" | "month"; `date` is a date inside it (yyyy-mm-dd).
  // For a week, `date` is the from date and `to` the to date (at most 7 days).
  // The server refuses a file that has attendance outside that period.
  upload: async (file, period, date, to) => {
    const form = new FormData();
    form.append("file", file);
    if (period) form.append("period", period);
    if (date) form.append("date", date);
    if (period === "week" && to) form.append("to", to);
    const { data } = await axios.post(`${BASE}/sheet-uploads`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
  listDates: async () => {
    const { data } = await axios.get(`${BASE}/sheet-uploads/dates`);
    return data;
  },
  getOriginal: async (date) => {
    const { data } = await axios.get(`${BASE}/sheet-uploads/original`, { params: { date } });
    return data;
  },
  getUpdated: async (date) => {
    const { data } = await axios.get(`${BASE}/sheet-uploads/updated`, { params: { date } });
    return data;
  },
  // Overwrites the updated data of a day or a month with the file ("day" | "month", `date` inside it).
  // Original data is not touched. -> { updated, unchanged, skipped, rejected: [{ raw, reason }], dates }
  uploadUpdated: async (file, period, date) => {
    const form = new FormData();
    form.append("file", file);
    form.append("period", period);
    form.append("date", date);
    const { data } = await axios.post(`${BASE}/sheet-uploads/updated/upload`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
  editRow: async (id, body) => {
    const { data } = await axios.put(`${BASE}/sheet-uploads/updated/${id}`, body);
    return data;
  },
  revertRow: async (id) => {
    const { data } = await axios.post(`${BASE}/sheet-uploads/updated/${id}/revert`, {});
    return data;
  },
  // One employee, both tables, for a period (a day, a week or a month).
  getEmployee: async (employeeId, from, to) => {
    const { data } = await axios.get(`${BASE}/sheet-uploads/employee/${employeeId}`, { params: { from, to } });
    return data;
  },
};

export default attendanceApi;
