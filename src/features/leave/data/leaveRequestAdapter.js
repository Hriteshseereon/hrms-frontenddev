
import Employee_leaveRequest from "@/api/leave_request";

const PAGE_SIZE = 100;

const clean = (v) => String(v ?? "").trim();

/**
 * Handles Axios responses and nested API response formats.
 */
const unwrap = (res) => {
  let data = res?.data ?? res;

  if (data?.data != null) {
    data = data.data;
  }

  return data;
};

/**
 * Reads arrays from different backend response keys.
 */
const readItems = (res) => {
  const d = unwrap(res);

  if (Array.isArray(d)) return d;

  // Common response formats
  if (Array.isArray(d?.items)) return d.items;
  if (Array.isArray(d?.results)) return d.results;
  if (Array.isArray(d?.applications)) return d.applications;

  // Employee Leave Request dropdown responses
  if (Array.isArray(d?.leave_types)) return d.leave_types;
  if (Array.isArray(d?.reason_categories)) return d.reason_categories;
  if (Array.isArray(d?.team_members)) return d.team_members;

  return [];
};

const statusLabel = (s) => {
  const v = clean(s).toLowerCase();
  return v ? v[0].toUpperCase() + v.slice(1) : "";
};

const optionName = (o) =>
  typeof o === "string"
    ? o
    : o?.label ??
      o?.name ??
      o?.value ??
      o?.full_name ??
      "";

/**
 * Convert backend leave request into the existing My Leave row format.
 */
export const fromApi = (r = {}) => {
  const docs = Array.isArray(r.supporting_documents)
    ? r.supporting_documents
    : [];

  const docNames = docs
    .map((d) => d?.document_name ?? d?.name ?? "")
    .filter(Boolean);

  return {
    id: r.request_id ?? String(r.id ?? ""),
    _apiId: r.id,

    leaveType: r.leave_type?.name ?? r.leave_type ?? "",

    from: r.from_date ?? "",
    to: r.to_date ?? "",
    days: Number(r.days ?? 0),

    dayPart: r.day_part_label ?? r.day_part ?? "",

    reasonCategory:
      r.reason_category?.label ??
      r.reason_category?.value ??
      r.reason_category ??
      "",

    description: r.description ?? "",

    contactDuringLeave: r.contact_during_leave ?? "",
    locationDuringLeave: r.location_during_leave ?? "",

    handoverTo: r.handover_to?.name ?? r.handover_to ?? "",
    handoverNotes: r.handover_notes ?? "",

    appliedOn: r.applied_on ?? "",
    status: statusLabel(r.status),

    decisionReason: r.decision_reason ?? "",
    decidedBy: r.decided_by?.name ?? r.decided_by ?? "",
    decidedOn: r.decided_on ?? "",

    attachment: docNames[0] ?? "",
    documents: docNames,
    // Name + link of each supporting document, so it can be opened.
    files: docs
      .map((d) => ({ name: d?.document_name ?? d?.name ?? "", url: d?.file_url ?? "" }))
      .filter((f) => f.name),

    canCancel: Boolean(r.actions?.can_cancel),

    // Where each approval step stands: approved / rejected (by whom, when), pending, or skipped. Empty from a server
    // that does not send `approval_steps` yet.
    approvalSteps: approvalStepsOf(r.approval_steps),

    // Set when this request is one part of a clubbed leave (CL + EL + LOP).
    ...clubbingFields(r.clubbing),
  };
};

/**
 * A request's `approval_steps`: each step's own outcome, who approved or rejected it ("you" in the approvals lists),
 * when, and their remark; a pending step names who it is pending with (any one of them decides it).
 */
export const approvalStepsOf = (steps) =>
  (Array.isArray(steps) ? steps : []).map((s) => ({
    key: s?.key ?? "",
    label: s?.label ?? "",
    status: s?.status ?? "",
    by: s?.decided_by ?? "",
    on: s?.decided_on ?? "",
    remarks: s?.remarks ?? "",
    pendingWith: Array.isArray(s?.pending_with) ? s.pending_with.filter(Boolean) : [],
    byYou: Boolean(s?.by_you),
  }));

/** "A", "A or B", "A, B or C". */
export const namesText = (names = []) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

const clubbingPart = (p = {}) => ({
  requestId: p.request_id ?? "",
  leaveType: p.leave_type ?? "",
  code: p.code ?? "",
  paid: p.paid !== false,
  days: num(p.days),
  from: p.from_date ?? "",
  to: p.to_date ?? "",
});

/** The split of a clubbed leave, e.g. { summary: "3 CL + 2 EL + 1 LOP", parts: [...] } (null when not clubbed). */
export function clubbingFromApi(c) {
  if (!c || typeof c !== "object" || !Array.isArray(c.parts)) return null;
  return {
    requestedLeaveType: c.requested_leave_type ?? "",
    totalDays: num(c.total_days),
    summary: c.summary ?? "",
    parts: c.parts.map(clubbingPart),
  };
}

// `clubbing` is the structured split; `deductedAs` is the same as one readable line for the detail view.
function clubbingFields(raw) {
  const clubbing = clubbingFromApi(raw);
  if (!clubbing) return {};
  const ids = clubbing.parts.map((p) => p.requestId).filter(Boolean).join(", ");
  return {
    clubbing,
    deductedAs: `${clubbing.summary} — ${clubbing.totalDays} day(s) applied as ${clubbing.requestedLeaveType}${ids ? ` (${ids})` : ""}`,
  };
}

/**
 * GET /leave-requests/clubbing
 * The employee's CL / EL clubbing position: Casual Leave first, then Earned Leave, then Loss of Pay.
 */
export async function loadMyClubbing() {
  const d = unwrap(await Employee_leaveRequest.getClubbing()) ?? {};
  return {
    enabled: Boolean(d.enabled),
    rule: d.rule ?? "",
    note: d.note ?? "",
    order: (Array.isArray(d.order) ? d.order : []).map((b) => ({
      code: b.code ?? "",
      leaveType: b.leave_type ?? "",
      total: num(b.total),
      used: num(b.used),
      pending: num(b.pending),
      remaining: num(b.remaining),
    })),
    lopUsed: num(d.lop_used),
    lopPending: num(d.lop_pending),
    lopAvailable: d.lop_available !== false,
    // the unpaid type extra days go to: Loss of Pay, or the company's Leave Without Pay
    lopLeaveType: d.lop_leave_type ?? "",
  };
}

/**
 * GET /leave-requests/clubbing/preview
 * How the selected dates would be deducted (nothing is saved). Throws when the leave cannot be applied.
 */
export async function previewLeaveClubbing({ leaveType, from, to, dayPart }) {
  const d =
    unwrap(
      await Employee_leaveRequest.previewClubbing({
        leave_type: clean(leaveType),
        from_date: from,
        to_date: to,
        day_part: dayPartToApi(dayPart),
      }),
    ) ?? {};
  return {
    days: num(d.days),
    clubbed: Boolean(d.clubbed),
    summary: d.summary ?? "",
    lopDays: num(d.lop_days),
    parts: (Array.isArray(d.parts) ? d.parts : []).map(clubbingPart),
    // false when these dates cannot be applied for; `message` says why (shown as a note, not an error)
    canApply: d.can_apply !== false,
    // more days at a time than the type allows: fine with a supporting document, so the form asks for one
    needsDocument: Boolean(d.needs_document),
    message: d.message ?? "",
  };
}

/**
 * GET /leave-requests
 * Fetch logged-in employee's own leave requests.
 */
export async function listMyLeaveRequests() {
  // Every page (newest first), up to 1,000 requests.
  const all = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await Employee_leaveRequest.getAll({ page, page_size: PAGE_SIZE });
    const items = readItems(res);
    all.push(...items);
    const body = unwrap(res);
    if (!body?.has_next || items.length < PAGE_SIZE) break;
  }

  return mergeClubbed(all.filter((r) => r && typeof r === "object").map(fromApi));
}

/**
 * A clubbed leave (e.g. 3 CL + 2 EL + 1 LOP) is stored as one request per leave type, but it is one leave: the server
 * approves, rejects, withdraws and cancels all its parts together. Its parts are shown as one row: the whole leave's
 * type, dates and days, with `clubParts` listing each part. Parts that no longer share a status (decided one by one
 * before parts moved together) stay separate rows.
 */
export function mergeClubbed(rows) {
  const groups = new Map();
  const out = [];
  for (const r of rows) {
    const parts = r?.clubbing?.parts ?? [];
    const key = parts.length > 1 ? parts[0].requestId : "";
    if (!key) {
      out.push(r);
      continue;
    }
    if (!groups.has(key)) {
      groups.set(key, []);
      out.push({ __group: key });
    }
    groups.get(key).push(r);
  }
  return out.flatMap((r) => {
    if (!r.__group) return [r];
    const rows_ = groups.get(r.__group);
    if (new Set(rows_.map((x) => x.status)).size > 1) return rows_;
    const c = rows_[0].clubbing;
    // the copy someone can act on (approve / reject / withdraw) carries the actions for the whole leave
    const lead = rows_.find((x) => x.canApprove || x.canReject || x.canCancel) ?? rows_[0];
    const dates = c.parts
      .flatMap((p) => [p.from, p.to])
      .filter(Boolean)
      .sort();
    return [
      {
        ...lead,
        id: c.parts[0].requestId || lead.id,
        // every leave type of the leave, e.g. "Casual Leave + Earned Leave + Leave Without Pay"
        leaveType:
          [...new Set(c.parts.map((p) => p.leaveType).filter(Boolean))].join(" + ") ||
          c.requestedLeaveType ||
          lead.leaveType,
        from: dates[0] ?? lead.from,
        to: dates[dates.length - 1] ?? lead.to,
        days: c.totalDays,
        clubParts: c.parts,
      },
    ];
  });
}

/**
 * GET /leave-requests/{leave_request_id}
 * Fetch one leave request's details.
 */
export async function getMyLeaveRequest(id) {
  const res = await Employee_leaveRequest.getById(id);
  return fromApi(unwrap(res));
}

/**
 * GET /leave-requests/reason-categories
 * Load reason category dropdown options.
 */
export async function loadReasonCategories() {
  const items = readItems(
    await Employee_leaveRequest.getReasonCategories()
  );

  return items
    .map((o) => {
      if (typeof o === "string") {
        return {
          value: clean(o),
          label: clean(o),
        };
      }

      return {
        value: clean(
          o?.value ??
          o?.code ??
          o?.name ??
          o?.label
        ),
        label: clean(
          o?.label ??
          o?.name ??
          o?.value
        ),
      };
    })
    .filter((o) => o.value && o.label);
}

/**
 * GET /leave-requests/team-members
 * Load employees for the Handover To dropdown.
 */
export async function loadTeamMembers() {
  const items = readItems(
    await Employee_leaveRequest.getTeamMembers()
  );

  return items
    .map((o) => {
      if (typeof o === "string") {
        return {
          id: o,
          name: clean(o),
          department: "",
          designation: "",
        };
      }

      return {
        id:
          o?.id ??
          o?.employee_id ??
          o?.value ??
          optionName(o),

        name: clean(
          o?.name ??
          o?.full_name ??
          o?.label ??
          ""
        ),

        department: o?.department ?? "",
        designation: o?.designation ?? "",
        workEmail: o?.work_email ?? "",
      };
    })
    .filter((o) => o.name);
}

/**
 * POST /leave-requests/{id}/withdraw
 * The employee withdraws their own Pending request with a remark (Pending -> Cancelled, days go back to the
 * balance). The remark is stored as the request's decision_reason, so managers and HR see it too.
 */
export async function withdrawLeaveRequest(id, remarks, mail) {
  const res = await Employee_leaveRequest.withdraw(id, {
    remarks: clean(remarks),
    email_subject: mail?.subject,
    email_message: mail?.body,
  });
  return fromApi(unwrap(res));
}

/**
 * GET /leave-requests/leave-types
 * Active leave types created by the company admin (read-only for employees).
 * Works with plain names or full leave-type objects.
 */
export async function loadEmployeeLeaveTypes() {
  const items = readItems(await Employee_leaveRequest.getLeaveTypes());
  const seen = new Set();

  return items
    .map((o) => {
      if (typeof o === "string") {
        return { id: clean(o), name: clean(o), code: "", paid: null, annual: null, creditFrequency: "", applicableTo: "", maxConsecutive: 0, attachmentAfterDays: 0, active: true };
      }

      const annual = Number(o?.annual_days ?? o?.annual);
      const rawBalance = o?.leave_balance;
      const leaveBalance =
        rawBalance === null || rawBalance === undefined || rawBalance === ""
          ? NaN
          : Number(rawBalance);
      const maxConsecutive = Number(o?.max_consecutive);
      const attachmentAfterDays = Number(o?.attachment_after_days);

      return {
        id: clean(o?.id ?? o?.code ?? optionName(o)),
        name: clean(optionName(o)),
        code: clean(o?.code),
        paid: o?.paid_leave ?? o?.paid ?? null,
        annual: Number.isFinite(annual) ? annual : null,
        leaveBalance: Number.isFinite(leaveBalance) ? leaveBalance : null,
        creditFrequency: o?.credit ?? o?.credit_frequency ?? "",
        applicableTo: o?.applicable_to ?? "",
        maxConsecutive: Number.isFinite(maxConsecutive) ? maxConsecutive : 0,
        attachmentAfterDays: Number.isFinite(attachmentAfterDays) ? attachmentAfterDays : 0,
        active: o?.active,
      };
    })
    .filter((t) => {
      if (!t.name || t.active === false) return false;
      const key = t.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Leave type names only (the POST /leave-requests body takes the name). */
export async function loadLeaveTypeOptions() {
  return (await loadEmployeeLeaveTypes()).map((t) => t.name);
}

/**
 * Convert frontend day part values into backend enum values.
 */
const DAY_PARTS = {
  "full day": "FULL_DAY",
  full_day: "FULL_DAY",

  "first half": "FIRST_HALF",
  first_half: "FIRST_HALF",

  "second half": "SECOND_HALF",
  second_half: "SECOND_HALF",
};

export const dayPartToApi = (v) =>
  DAY_PARTS[clean(v).toLowerCase()] ?? "FULL_DAY";

/**
 * POST /leave-requests
 * Sends actual File objects using multipart/form-data.
 */
export async function applyForLeave(form, files = [], mail) {
  const fd = new FormData();

  if (mail?.subject) fd.append("email_subject", mail.subject);
  if (mail?.body) fd.append("email_message", mail.body);

  fd.append("leave_type", clean(form.leaveType));
  fd.append("from_date", form.from);
  fd.append("to_date", form.to);
  fd.append("day_part", dayPartToApi(form.dayPart));
  fd.append("reason_category", clean(form.reasonCategory));
  fd.append("description", clean(form.description));

  if (clean(form.contactDuringLeave)) {
    fd.append(
      "contact_during_leave",
      clean(form.contactDuringLeave)
    );
  }

  if (clean(form.locationDuringLeave)) {
    fd.append(
      "location_during_leave",
      clean(form.locationDuringLeave)
    );
  }

  if (clean(form.handoverTo)) {
    fd.append(
      "handover_to_employee",
      clean(form.handoverTo)
    );
  }

  if (clean(form.handoverNotes)) {
    fd.append(
      "handover_notes",
      clean(form.handoverNotes)
    );
  }

  // Multiple files use the same field name.
  files.forEach((file) => {
    fd.append("supporting_documents", file);
  });

  const res = await Employee_leaveRequest.create(fd);

  return fromApi(unwrap(res));
}
