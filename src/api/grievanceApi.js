import axios from "./SuperAdmin_axios";

// Helper to extract clean error message conforming to RFC 7807 Problem Details
export const getErrorMessage = (error, defaultMsg = "An unexpected error occurred") => {
  if (error.response?.data?.detail) {
    if (typeof error.response.data.detail === "string") {
      return error.response.data.detail;
    }
    if (Array.isArray(error.response.data.detail)) {
      return error.response.data.detail.map((e) => e.msg || e.message).join(", ");
    }
  }
  return error.response?.data?.message || error.response?.data?.title || error.message || defaultMsg;
};

const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })
    : "";

/** An API grievance (snake_case) with the field names the complaint screens read. */
const toView = (g) =>
  g && {
    ...g,
    employee: g.display_name,
    empId: g.employee_id,
    dept: g.department,
    anonymous: g.is_anonymous,
    owner: g.owner_name,
    assignedToId: g.assigned_to_id,
    raisedOn: g.raised_on,
    ackDue: g.ack_due,
    resolveDue: g.resolve_due,
    acknowledgedOn: g.acknowledged_on,
    resolvedOn: g.resolved_on,
    closedOn: g.closed_on,
    actionTaken: g.action_taken,
    employeeRating: g.employee_rating,
    employeeFeedback: g.employee_feedback,
    appealReason: g.appeal_reason,
    attachments: (g.attachments ?? []).map((a) => a.file_url?.split("/").pop() || a.file_name),
    investigation: (g.notes ?? []).map((n) => ({
      at: when(n.action_at),
      by: n.action_by,
      note: n.note,
      visibleToEmployee: n.visible_to_employee,
    })),
    history: (g.history ?? []).map((h) => ({ at: when(h.action_at), by: h.action_by, action: h.action })),
  };

/** Every page of a grievance list (the screens filter in the browser). */
async function allPages(url, params, config) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const { data } = await axios.get(url, { ...config, params: { ...params, page, pageSize: 100 } });
    const body = data.data || data;
    items.push(...(body.items ?? []));
    if (!body.items?.length || items.length >= body.total) return items.map(toView);
  }
}

export const grievanceApi = {
  // ==========================================
  // EMPLOYEE SELF-SERVICE ENDPOINTS (/me/grievances)
  // ==========================================

  // 1. List My Grievances
  getMyGrievances: () => allPages("/me/grievances", {}),

  // 2. Submit a New Grievance
  submitGrievance: async (payload) => {
    // payload: { category, severity, subject, description, against, isAnonymous, attachments }
    const { data } = await axios.post("/me/grievances", payload);
    return data.data || data;
  },

  // 3. View Grievance Detail
  getMyGrievanceDetail: async (id) => {
    const { data } = await axios.get(`/me/grievances/${encodeURIComponent(id)}`);
    return toView(data.data || data);
  },

  // 4. Withdraw Grievance
  withdrawGrievance: async (id) => {
    const { data } = await axios.post(`/me/grievances/${encodeURIComponent(id)}/withdraw`, {});
    return data.data || data;
  },

  // 5. Close Grievance (Accept Resolution & Rate CSAT)
  closeGrievance: async (id, { rating, feedback } = {}) => {
    const { data } = await axios.post(`/me/grievances/${encodeURIComponent(id)}/close`, {
      rating: Number(rating),
      feedback: feedback?.trim() || undefined,
    });
    return data.data || data;
  },

  // 6. Appeal Resolution to CHRO
  appealGrievance: async (id, { reason }) => {
    const { data } = await axios.post(`/me/grievances/${encodeURIComponent(id)}/appeal`, {
      reason: reason?.trim(),
    });
    return data.data || data;
  },

  // ==========================================
  // HR ADMIN ENDPOINTS (/grievances)
  // ==========================================

  // 1. Filterable Grievance List
  // What the signed-in user may handle; `assignedToMe`: only the ones given to them.
  getAdminGrievances: ({ assignedToMe = false, quiet = false } = {}) =>
    allPages(
      "/grievances",
      assignedToMe ? { assignedToMe: true } : {},
      quiet ? { suppressAccessError: true } : undefined,
    ),

  // 2. Log Grievance on Behalf of Employee
  logOnBehalf: async (payload) => {
    // payload: { employeeId, category, severity, subject, description, against, isAnonymous, attachments }
    const { data } = await axios.post("/grievances", payload);
    return data.data || data;
  },

  // 3. Metadata Dropdowns
  getMeta: async ({ quiet = false } = {}) => {
    const { data } = await axios.get("/grievances/meta", quiet ? { suppressAccessError: true } : undefined);
    return data.data || data;
  },

  // 4. Master SLA Routing Table
  getRouting: async ({ quiet = false } = {}) => {
    const { data } = await axios.get("/grievances/routing", quiet ? { suppressAccessError: true } : undefined);
    return data.data || data;
  },

  // 5. KPI Dashboard Stats
  getStats: async ({ quiet = false } = {}) => {
    const { data } = await axios.get("/grievances/stats", quiet ? { suppressAccessError: true } : undefined);
    return data.data || data;
  },

  // 6. Admin Detail View
  getAdminGrievanceDetail: async (id) => {
    const { data } = await axios.get(`/grievances/${encodeURIComponent(id)}`);
    return toView(data.data || data);
  },

  // 7. Acknowledge Grievance
  acknowledgeGrievance: async (id, { ownerName, committee } = {}) => {
    const { data } = await axios.post(`/grievances/${encodeURIComponent(id)}/acknowledge`, {
      ownerName: ownerName || undefined,
      committee: committee || undefined,
    });
    return data.data || data;
  },

  // Forward to another authorised person
  getForwardOptions: async (id) => {
    const { data } = await axios.get(`/grievances/${encodeURIComponent(id)}/forward-options`);
    return data.data || data;
  },
  forwardGrievance: async (id, { assignedTo, remark }) => {
    const { data } = await axios.post(`/grievances/${encodeURIComponent(id)}/forward`, { assignedTo, remark });
    return data.data || data;
  },

  // 8. Add Investigation Note
  addInvestigationNote: async (id, { note, visibleToEmployee = true }) => {
    const { data } = await axios.post(`/grievances/${encodeURIComponent(id)}/notes`, {
      note: note.trim(),
      visibleToEmployee: Boolean(visibleToEmployee),
    });
    return data.data || data;
  },

  // 9. Resolve Grievance
  resolveGrievance: async (id, { resolution, actionTaken }) => {
    const { data } = await axios.post(`/grievances/${encodeURIComponent(id)}/resolve`, {
      resolution: resolution.trim(),
      actionTaken: actionTaken?.trim() || undefined,
    });
    return data.data || data;
  },

  // 10. Admin Close (Enforces 7-day confirmation window has elapsed)
  adminCloseGrievance: async (id) => {
    const { data } = await axios.post(`/grievances/${encodeURIComponent(id)}/close`, {});
    return data.data || data;
  },
};

export default grievanceApi;
