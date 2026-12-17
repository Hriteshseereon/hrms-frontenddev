// -----------------------------------------------------------------------------
// Tasks — ONE store for every task in the system. A task may belong to a project
// (projectId) or stand alone (Miscellaneous); the Projects workspace, the Tasks
// module, My Team and the employee portal all read from here, so a task added
// under a project appears in every list and vice-versa.
// -----------------------------------------------------------------------------
import { useEffect, useSyncExternalStore } from "react";
import SuperAdmin_axios from "@/api/SuperAdmin_axios";
import { createPersistentStore } from "@/lib/persist";
import { ORGANIZATION } from "@/features/auth/data/auth-session";
/** Entity a project record belongs to (older records without orgId are the Seereon entity's). */
export const orgOfRecord = (r) => r.orgId ?? ORGANIZATION.id;

export const TASK_PRIORITIES = ["Low", "Medium", "High", "Critical"];
export const TASK_STATUSES = ["To Do", "In Progress", "Submitted", "Completed"];
export const TASK_CATEGORIES = [
  "Development",
  "Testing / QA",
  "Design",
  "Documentation",
  "Client deliverable",
  "Support / maintenance",
  "Data / reporting",
  "Compliance",
  "Internal / admin",
  "Research",
];
export const TASK_PURPOSES = [
  "Client deliverable",
  "Internal improvement",
  "Bug fix / incident",
  "Compliance / statutory",
  "Onboarding / enablement",
  "Sales / pre-sales",
  "Research / POC",
  "Operations",
];

/**
 * @typedef {(typeof TASK_PRIORITIES)[number]} TaskPriority
 */
/**
 * @typedef {(typeof TASK_STATUSES)[number]} TaskStatus
 */
/**
 * @typedef {"Pending" | "Approved" | "Rejected" | "Not Submitted"} ApprovalState
 */

/**
 * @typedef {Object} TaskUpdate
 * @property {string} at
 * @property {string} by
 * @property {string} note
 * @property {number} [hours]
 * @property {number} [progress]
 * @property {TaskStatus} [status]
 */
/**
 * @typedef {Object} TaskLink
 * @property {string} label
 * @property {string} url
 */
/**
 * @typedef {Object} TaskChecklistItem
 * @property {string} id
 * @property {string} title
 * @property {boolean} done
 */

/**
 * @typedef {Object} Task
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {string | null} projectId - null → miscellaneous task not tied to a project
 * @property {string[]} assignees
 * @property {TaskPriority} priority
 * @property {TaskStatus} status
 * @property {number} estimatedHours
 * @property {number} loggedHours
 * @property {string} startDate
 * @property {string} endDate
 * @property {string} dueDate
 * @property {string} deadline - Estimated delivery date & time (ISO local, "YYYY-MM-DDTHH:mm")
 * @property {string} [attachment]
 * @property {string} createdBy
 * @property {string} [createdById]
 * @property {number} progress
 * @property {TaskUpdate[]} updates
 * @property {ApprovalState} approval
 * @property {(typeof TASK_PURPOSES)[number] | string} [purpose] - Detailed task (v5)
 * @property {string} [details]
 * @property {(typeof TASK_CATEGORIES)[number] | string} [category]
 * @property {string} [deliverables]
 * @property {string} [acceptanceCriteria]
 * @property {boolean} [teamTask]
 * @property {string} [teamName]
 * @property {string} [concernedManagerId]
 * @property {string} [concernedManager]
 * @property {string} [concernedPersonId]
 * @property {string} [concernedPerson]
 * @property {string} [client]
 * @property {string[]} [tags]
 * @property {TaskLink[]} [links]
 * @property {string[]} [attachments]
 * @property {TaskChecklistItem[]} [checklist]
 * @property {string[]} [dependsOn]
 * @property {boolean} [billable]
 * @property {string} [createdOn]
 * @property {string} [orgId] - Owning entity (company). Seeds without it belong to the Seereon entity.
 */

/* ------------------------------------------------------------------ Backend (/tasks) */

// What the server returned for the signed-in user. Kept in memory only, so one login never sees another's.
let rows = [];
let meta = { loading: false, error: "", canCreate: false };
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const taskStore = {
  get: () => rows,
  set: (next) => {
    rows = typeof next === "function" ? next(rows) : next;
    emit();
  },
  use: () => useSyncExternalStore(subscribe, () => rows, () => rows),
};
/** Loading / error state of the list, and whether this user may assign tasks. */
export const useTaskMeta = () => useSyncExternalStore(subscribe, () => meta, () => meta);

/** Names of backend employees, so tasks can show them instead of their ids. */
export const taskPeopleStore = createPersistentStore("seereon.tasks.people.v1", {});

export const taskErrorText = (err, fallback = "Something went wrong") => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg.replace(/^Value error, /, "");
  return fallback;
};

const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-CA") : "");

/** A server task in the shape the screens (tasks, projects, team, reports, search) read. */
const fromServer = (t) => ({
  id: t.id,
  code: t.code,
  name: t.title,
  description: t.description,
  projectId: t.project_ref,
  assignees: t.assignees.map((a) => a.id),
  mine: t.assigned_to_me,
  myName: t.my_name,
  priority: t.priority,
  status: t.status,
  dueDate: t.due_date,
  startDate: day(t.created_at),
  endDate: t.due_date,
  deadline: `${t.due_date}T18:00`,
  estimatedHours: 0,
  loggedHours: 0,
  progress: t.status === "Completed" ? 100 : 0,
  approval:
    t.status === "Submitted" ? "Pending" : t.status === "Completed" ? "Approved" : "Not Submitted",
  createdBy: t.created_by_name,
  createdOn: day(t.created_at),
  submissionNote: t.submission_note,
  reviewNote: t.review_note,
  submittedAt: day(t.submitted_at),
  attachments: t.attachments.map((a) => a.name),
  files: t.attachments,
  updates: t.history.map((h) => ({
    at: day(h.at),
    by: h.by,
    note: h.note ? `${h.action}: ${h.note}` : h.action,
  })),
  can: t.can,
});

const rememberPeople = (tasks) => {
  const names = Object.fromEntries(tasks.flatMap((t) => t.assignees.map((a) => [a.id, a.name])));
  if (Object.keys(names).length) taskPeopleStore.set((p) => ({ ...p, ...names }));
};

let pending = null;
let loadedFor = null;
export function loadTasks() {
  const token =
    localStorage.getItem("super_admin_access_token") || localStorage.getItem("access_token");
  if (!token) return Promise.resolve();
  if (pending && loadedFor === token) return pending;
  if (loadedFor !== token) rows = [];
  loadedFor = token;
  meta = { ...meta, loading: true, error: "" };
  emit();
  const read = async () => {
    const all = [];
    for (let page = 1; ; page += 1) {
      const { data } = await SuperAdmin_axios.get("/tasks", { params: { page, page_size: 100 } });
      all.push(...data.items);
      if (!data.items.length || all.length >= data.total) return { all, canCreate: data.can_create };
    }
  };
  const run = read()
    .then(({ all, canCreate }) => {
      if (pending !== run) return;
      rememberPeople(all);
      rows = all.map(fromServer);
      meta = { loading: false, error: "", canCreate };
    })
    .catch((err) => {
      if (pending !== run) return;
      const error = taskErrorText(err, "Tasks could not be loaded.");
      meta = { loading: false, error, canCreate: false };
    })
    .finally(() => {
      if (pending !== run) return;
      pending = null;
      emit();
    });
  pending = run;
  return run;
}

/** Tasks the signed-in user may see (the server does the scoping). */
export const useTasks = () => {
  useEffect(() => {
    loadTasks();
    return keepFresh();
  }, []);
  return taskStore.use();
};

// The assigner and the employee work on different computers: while a screen shows tasks, read them again every
// 30 seconds and when the window is focused. One timer, however many components are using the list.
let watchers = 0;
let timer = null;
const keepFresh = () => {
  if (++watchers === 1) {
    timer = setInterval(loadTasks, 30000);
    window.addEventListener("focus", loadTasks);
  }
  return () => {
    if (--watchers === 0) {
      clearInterval(timer);
      window.removeEventListener("focus", loadTasks);
    }
  };
};

/** GET /tasks/{id}: the latest copy of one task, put into the list. */
export async function fetchTask(id) {
  const { data } = await SuperAdmin_axios.get(`/tasks/${id}`);
  rememberPeople([data]);
  const task = fromServer(data);
  taskStore.set((list) => list.map((t) => (t.id === id ? task : t)));
  return task;
}

/** After any change the list is read again, even if an older read is still on its way. */
const reload = () => {
  pending = null;
  return loadTasks();
};
const change = async (request) => {
  const { data } = await request;
  await reload();
  return data;
};
const toBody = (d) => ({
  title: d.name.trim(),
  description: d.description.trim(),
  assignee_ids: d.assignees,
  due_date: d.dueDate,
  priority: d.priority,
  project_ref: d.projectId || null,
});

const uploadFiles = async (id, files) => {
  for (const file of files) {
    const form = new FormData();
    form.append("file", file);
    await SuperAdmin_axios.post(`/tasks/${id}/attachments`, form);
  }
};

/**
 * Creates one task for each selected person, then uploads the files to each. `fileError` is set when the tasks exist
 * but a file did not go up.
 */
export async function createServerTask(d) {
  const { data } = await SuperAdmin_axios.post("/tasks", toBody(d));
  let fileError = "";
  try {
    for (const task of data) await uploadFiles(task.id, d.files ?? []);
  } catch (err) {
    fileError = taskErrorText(err, "A file could not be uploaded.");
  }
  await reload();
  return { id: data[0].id, codes: data.map((t) => t.code), fileError };
}

export async function updateServerTask(id, d) {
  await SuperAdmin_axios.patch(`/tasks/${id}`, toBody(d));
  try {
    await uploadFiles(id, d.files ?? []);
  } finally {
    await reload();
  }
}

export const deleteServerTask = (id) => change(SuperAdmin_axios.delete(`/tasks/${id}`));
export const startTask = (id) => change(SuperAdmin_axios.post(`/tasks/${id}/start`));
export const submitTask = (id, note) =>
  change(SuperAdmin_axios.post(`/tasks/${id}/submit`, { note }));
export const completeTask = (id) => change(SuperAdmin_axios.post(`/tasks/${id}/complete`));
/** `changes` = { reason, assignee_ids?, due_date? } */
export const reassignTask = (id, changes) =>
  change(SuperAdmin_axios.post(`/tasks/${id}/reassign`, changes));
export const removeTaskFile = (id, fileId) =>
  change(SuperAdmin_axios.delete(`/tasks/${id}/attachments/${fileId}`));

export async function fetchTaskFile(id, fileId) {
  const { data } = await SuperAdmin_axios.get(`/tasks/${id}/attachments/${fileId}`, {
    responseType: "blob",
  });
  return data;
}

export async function downloadTaskFile(id, file) {
  const data = await fetchTaskFile(id, file.id);
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

const pad = (n) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** Local calendar date (YYYY-MM-DD). `toISOString()` is UTC and is a day behind in IST before 05:30. */
export const todayIso = today;

/* The Projects screen's "Updates" tab: a submitted task is what waits for a decision. */
export const pendingUpdateOf = (t) =>
  t.status === "Submitted"
    ? { at: t.submittedAt, by: t.updates[0]?.by, note: t.submissionNote || "Submitted for approval" }
    : undefined;
export const canDecideTaskUpdate = (task) => !!task?.can?.review;
export const approveTaskUpdate = (id) => completeTask(id);
export const rejectTaskUpdate = (id, _by, reason) => reassignTask(id, { reason });

export const priorityClass = (p) =>
  p === "Critical"
    ? "border-destructive/40 bg-destructive/10 text-destructive"
    : p === "High"
      ? "border-gold/40 bg-gold/15 text-gold"
      : p === "Medium"
        ? "border-primary/30 bg-primary/10 text-primary"
        : "border-border bg-muted text-muted-foreground";

export const statusClass = (s) =>
  s === "Completed"
    ? "border-primary/30 bg-primary/10 text-primary"
    : s === "In Progress" || s === "Submitted"
      ? "border-gold/40 bg-gold/15 text-gold"
      : s === "On Hold"
        ? "border-destructive/30 bg-destructive/10 text-destructive"
        : "border-border bg-muted text-muted-foreground";

export const approvalClass = (a) =>
  a === "Approved"
    ? "border-primary/30 bg-primary/10 text-primary"
    : a === "Pending"
      ? "border-gold/40 bg-gold/15 text-gold"
      : a === "Rejected"
        ? "border-destructive/30 bg-destructive/10 text-destructive"
        : "border-border bg-muted text-muted-foreground";

/** A task is delayed when its due date has passed and it is not completed. */
export const isDelayed = (t) => t.status !== "Completed" && !!t.dueDate && t.dueDate < today();

export const dueDateClass = (t) =>
  isDelayed(t)
    ? "text-destructive font-semibold"
    : t.status === "Completed"
      ? "text-primary font-semibold"
      : t.status === "In Progress"
        ? "text-[oklch(0.62_0.16_55)] font-semibold"
        : "text-muted-foreground";

export const statusToneClass = (t) =>
  isDelayed(t)
    ? "border-destructive/40 bg-destructive/10 text-destructive"
    : t.status === "Submitted"
      ? "border-gold/40 bg-gold/15 text-gold"
      : t.status === "Completed"
      ? "border-primary/30 bg-primary/10 text-primary"
      : t.status === "In Progress"
        ? "border-[oklch(0.62_0.16_55)]/40 bg-[oklch(0.62_0.16_55)]/12 text-[oklch(0.5_0.16_55)]"
        : "border-border bg-muted text-muted-foreground";
