// Adapters between the Exit, cases & grievance master APIs (Termination Types, Warning Types,
// Complaint Types)
// and MasterTable (MastersView.jsx).
// API files only call endpoints; all field mapping lives here.
// MasterTable fields (name, description) match the API field names, so no renaming is needed.
import SuperAdmin_terminationType from "@/api/termination_type";
import SuperAdmin_warningType from "@/api/warning_type";
import SuperAdmin_complaintType from "@/api/complaint_type";

// Safe page size used on other endpoints; change it if the list returns a 422 naming another limit.
const LIST_PAGE_SIZE = 100;

const clean = (v) => String(v ?? "").trim();

// organizationId is optional: the backend resolves scope from the logged-in user's token.
export function createTerminationTypeApi(organizationId) {
  const service = SuperAdmin_terminationType;
  const scope = organizationId ? { organization_id: organizationId } : undefined;

  return {
    // Show the server's own code in the Code column.
    useServerCode: true,

    // GET /termination-types
    list: () => service.getAll({ ...scope, page: 1, page_size: LIST_PAGE_SIZE }),

    // GET /termination-types/{id}
    getById: (id) => service.getById(id, scope),

    // POST /termination-types
    create: (p) =>
      service.create({ name: clean(p.name), description: clean(p.description) }, scope),

    // PUT /termination-types/{id}
    update: (id, p) =>
      service.update(id, { name: clean(p.name), description: clean(p.description) }, scope),

    // PATCH /termination-types/{id}  (MasterTable sends only the one changed field)
    patch: (id, p) => {
      const body = {};
      if ("name" in p) body.name = clean(p.name);
      if ("description" in p) body.description = clean(p.description);
      return service.patch(id, body, scope);
    },

    // DELETE /termination-types/{id}
    remove: (id) => service.remove(id, scope),
  };
}

// Warning Type master: what a warning of the type is issued with (WarningTypeMaster.jsx).
export const WARNING_SEVERITIES = ["Level 1", "Level 2", "Level 3 (final)"];
export const WARNING_CATEGORIES = [
  "Late arrival / unplanned absence",
  "Missed deliverables",
  "Unprofessional communication",
  "Dress code / discipline",
  "Unauthorised data sharing",
  "Repeated timesheet non-compliance",
  "Client escalation",
  "Refusal of reasonable instruction",
  "Other",
];

// API record -> form / table row (and back). Blank text goes to the API as null.
export function toWarningTypeRow(r = {}) {
  return {
    id: r.id,
    code: r.code ?? "",
    name: r.name ?? "",
    description: r.description ?? "",
    category: r.category ?? "",
    severity: r.severity || "Level 1",
    improvementPlan: r.improvement_plan ?? "",
    reviewPeriodDays: r.review_period_days ?? 30,
    validityMonths: r.validity_months ?? 6,
    evidenceRequired: Boolean(r.evidence_required),
    isActive: r.is_active ?? true,
  };
}

function toWarningTypeBody(p) {
  return {
    name: clean(p.name),
    description: clean(p.description) || null,
    category: clean(p.category) || null,
    severity: p.severity || "Level 1",
    improvement_plan: clean(p.improvementPlan) || null,
    review_period_days: Number(p.reviewPeriodDays),
    validity_months: Number(p.validityMonths),
    evidence_required: Boolean(p.evidenceRequired),
    is_active: Boolean(p.isActive),
  };
}

// organizationId is optional: the backend resolves scope from the logged-in user's token.
export function createWarningTypeApi(organizationId) {
  const service = SuperAdmin_warningType;
  const scope = organizationId ? { organization_id: organizationId } : undefined;

  return {
    // Show the server's own code in the Code column.
    useServerCode: true,

    // GET /warning-types
    list: () => service.getAll({ ...scope, page: 1, page_size: LIST_PAGE_SIZE }),

    // GET /warning-types/{id}
    getById: (id) => service.getById(id, scope),

    // POST /warning-types (every field of the form)
    create: (p) => service.create(toWarningTypeBody(p), scope),

    // PUT /warning-types/{id} (every field of the form)
    update: (id, p) => service.update(id, toWarningTypeBody(p), scope),

    // PATCH /warning-types/{id}: the active switch in the table
    setActive: (id, isActive) => service.patch(id, { is_active: Boolean(isActive) }, scope),

    // DELETE /warning-types/{id}
    remove: (id) => service.remove(id, scope),
  };
}

// organizationId is optional: the backend resolves scope from the logged-in user's token.
export function createComplaintTypeApi(organizationId) {
  const service = SuperAdmin_complaintType;
  const scope = organizationId ? { organization_id: organizationId } : undefined;

  return {
    // Show the server's own code in the Code column.
    useServerCode: true,

    // GET /complaint-types
    list: () => service.getAll({ ...scope, page: 1, page_size: LIST_PAGE_SIZE }),

    // GET /complaint-types/{id}
    getById: (id) => service.getById(id, scope),

    // POST /complaint-types
    create: (p) =>
      service.create({ name: clean(p.name), description: clean(p.description) }, scope),

    // PUT /complaint-types/{id}
    update: (id, p) =>
      service.update(id, { name: clean(p.name), description: clean(p.description) }, scope),

    // PATCH /complaint-types/{id}  (MasterTable sends only the one changed field)
    patch: (id, p) => {
      const body = {};
      if ("name" in p) body.name = clean(p.name);
      if ("description" in p) body.description = clean(p.description);
      return service.patch(id, body, scope);
    },

    // DELETE /complaint-types/{id}
    remove: (id) => service.remove(id, scope),
  };
}