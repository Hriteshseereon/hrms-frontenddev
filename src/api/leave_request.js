import SuperAdmin_axios from "./SuperAdmin_axios";

const BASE = "/leave-requests";

const Employee_leaveRequest = {
  getReasonCategories: (params) =>
    SuperAdmin_axios.get(`${BASE}/reason-categories`, { params }),

  getTeamMembers: (params) =>
    SuperAdmin_axios.get(`${BASE}/team-members`, { params }),

  // Read-only list of the active leave types the company admin created.
  getLeaveTypes: (params) =>
    SuperAdmin_axios.get(`${BASE}/leave-types`, {
      params: { active: true, page: 1, page_size: 100, ...params },
    }),

  // CL / EL clubbing of the logged-in employee (e.g. "3 CL + 2 EL", then Loss of Pay).
  getClubbing: (params) =>
    SuperAdmin_axios.get(`${BASE}/clubbing`, { params }),

  // Which leave types the selected dates would be deducted from. Nothing is saved.
  previewClubbing: (params) =>
    SuperAdmin_axios.get(`${BASE}/clubbing/preview`, { params }),

  create: (formData, params) =>
    SuperAdmin_axios.post(BASE, formData, { params }),

  getAll: (params) =>
    SuperAdmin_axios.get(BASE, { params }),

  getById: (id, params) =>
    SuperAdmin_axios.get(`${BASE}/${id}`, { params }),

  // Employee withdraws their own Pending request. Body: { remarks }.
  withdraw: (id, payload, params) =>
    SuperAdmin_axios.post(`${BASE}/${encodeURIComponent(id)}/withdraw`, payload, { params }),
};

export default Employee_leaveRequest;