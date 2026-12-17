// Shared task form + detail popup — used by the Tasks module, Projects & Assignments, My Team and the
// employee portal. Tasks live on the server; see task-data.js.
import { useEffect, useState } from "react";
import { Check, ChevronsUpDown, ClipboardList, Download, Eye, Paperclip, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import { DocPreviewDialog } from "@/features/employees/components/DocPreviewDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { findEmployee } from "@/features/employees/data/employee-directory";
import { useProjects } from "@/features/projects/data/project-data";
import {
  TASK_PRIORITIES,
  completeTask,
  createServerTask,
  deleteServerTask,
  downloadTaskFile,
  fetchTaskFile,
  fetchTask,
  isDelayed,
  priorityClass,
  reassignTask,
  removeTaskFile,
  startTask,
  statusToneClass,
  submitTask,
  taskErrorText,
  taskPeopleStore,
  todayIso,
  updateServerTask,
} from "@/features/projects/data/task-data";
import { Field, KV } from "@/features/employees/components/CasePieces";
import { useAssignableStaff } from "@/features/employees/data/useEmployeeJobOptions";

export const nameOf = (id) => findEmployee(id)?.name ?? taskPeopleStore.get()[id] ?? id;
/** Only web links — a free-text URL rendered as <a href> must not be a javascript: / data: URI. */
export const isWebUrl = (u) => /^https?:\/\/[^\s]+$/i.test(u.trim());

export const blankTaskDraft = (projectId = null) => ({
  name: "",
  description: "",
  projectId,
  assignees: [],
  priority: "Medium",
  startDate: "",
  dueDate: "",
  files: [],
});
/** Field-level problems of a task draft (empty object = valid). Used for the inline error messages. */
export function taskDraftErrors(d) {
  const e = {};
  const name = d.name.trim();
  if (!name) e.name = "Task title is required";
  else if (name.length < 3) e.name = "Task title must be at least 3 characters";
  if (d.description.length > 3000) e.description = "Keep the description under 3000 characters";
  if (d.assignees.length === 0) e.assignees = "Select at least one person";
  if (!d.dueDate) e.dueDate = "Due date is required";
  else if (d.dueDate !== d.savedDueDate && d.dueDate < todayIso())
    e.dueDate = "Due date cannot be in the past";
  return e;
}
export const taskDraftValid = (d) => Object.keys(taskDraftErrors(d)).length === 0;

/** Saves a draft as a new task. Failures are shown here, so callers that create several need no handling. */
export async function createTaskFromDraft(d) {
  try {
    const made = await createServerTask(d);
    const what = made.codes.length > 1 ? `${made.codes.length} tasks` : made.codes[0];
    if (made.fileError) toast.error(`Created ${what}. ${made.fileError}`);
    else toast.success(`Created and assigned ${what}`);
    return made.id;
  } catch (err) {
    toast.error(taskErrorText(err, "The task could not be created."));
    return null;
  }
}

/* ---------------- Form fields (embeddable) ---------------- */
export function TaskFields({ d, set, lockProject, hideProject, compact, single, showErrors = false }) {
  // Inline errors appear only after the first submit attempt (showErrors).
  const errs = showErrors ? taskDraftErrors(d) : {};
  const bad = (k) => (errs[k] ? "border-destructive focus-visible:ring-destructive/30" : "");
  const projects = useProjects();
  // The company's departments and designations, and the employees this user may assign to.
  const { staff: people, departments, designations, loading, error } = useAssignableStaff();
  const [open, setOpen] = useState(false);
  const [dept, setDept] = useState("all");
  const [designation, setDesignation] = useState("all");
  // Designations follow the chosen department, so the two filters never contradict each other.
  const designationOptions = designations.filter(
    (x) => dept === "all" || x.departmentId === dept,
  );
  // Older employee records carry only the name of their department / designation, not its id.
  const isOf = (option, id, name) =>
    !!option && (id === option.id || name.toLowerCase() === option.name.toLowerCase());
  const deptOption = departments.find((x) => x.id === dept);
  const designationOption = designations.find((x) => x.id === designation);
  const shown = people.filter(
    (e) =>
      (dept === "all" || isOf(deptOption, e.departmentId, e.department)) &&
      (designation === "all" || isOf(designationOption, e.designationId, e.designation)),
  );
  const project = projects.find((p) => p.id === d.projectId);
  const toggleAssignee = (id, on) => {
    const picked = people.find((e) => e.id === id);
    if (picked) taskPeopleStore.set((p) => ({ ...p, [id]: picked.name }));
    // An existing task is for one person, so picking another replaces the current one.
    const added = single ? [id] : [...d.assignees, id];
    set({ assignees: on ? added : d.assignees.filter((x) => x !== id) });
  };

  return (
    <div className="space-y-4">
      <Field label="Task title" required error={errs.name}>
        <Input
          className={bad("name")}
          maxLength={120}
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="e.g. Inspect the inverters at site 2"
        />
      </Field>
      <Field label="Description" error={errs.description}>
        <Textarea
          className={bad("description")}
          rows={compact ? 2 : 3}
          value={d.description}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="What needs to be done"
        />
      </Field>

      <div className="space-y-2">
        <Label className="text-muted-foreground flex items-center gap-2 text-xs">
          <Users className="h-3.5 w-3.5" /> Assign to <span className="text-destructive">*</span>
        </Label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Select
            value={dept}
            onValueChange={(v) => {
              setDept(v);
              setDesignation("all");
            }}
          >
            <SelectTrigger className="h-8" aria-label="Department">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All departments</SelectItem>
              {departments.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={designation} onValueChange={setDesignation}>
            <SelectTrigger className="h-8" aria-label="Designation">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All designations</SelectItem>
              {designationOptions.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {/* modal: lets the list scroll with the mouse wheel while the task dialog is open */}
        <Popover open={open} onOpenChange={setOpen} modal>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className={cn(
                "w-full justify-between font-normal",
                errs.assignees && "border-destructive",
              )}
            >
              <span className={cn("truncate", !d.assignees.length && "text-muted-foreground")}>
                {d.assignees.length ? `${d.assignees.length} selected` : "Select employee"}
              </span>
              <ChevronsUpDown className="h-4 w-4 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
            <Command>
              <CommandInput placeholder="Search by name or ID…" />
              <CommandList className="max-h-60">
                <CommandEmpty>{loading ? "Loading employees…" : error || "No one matches."}</CommandEmpty>
                {shown.map((e) => (
                  <CommandItem
                    key={e.id}
                    value={`${e.name} ${e.code}`}
                    onSelect={() => toggleAssignee(e.id, !d.assignees.includes(e.id))}
                  >
                    <Check className={d.assignees.includes(e.id) ? "opacity-100" : "opacity-0"} />
                    <span className="min-w-0 truncate">
                      {e.name}{" "}
                      <span className="text-muted-foreground text-xs">
                        · {[e.designation, e.department].filter(Boolean).join(", ") || e.code}
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {d.assignees.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {d.assignees.map((id) => (
              <Badge key={id} variant="outline" className="gap-1 font-normal">
                {nameOf(id)}
                <button
                  type="button"
                  aria-label={`Remove ${nameOf(id)}`}
                  onClick={() => toggleAssignee(id, false)}
                >
                  <XCircle className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        {errs.assignees && <div className="text-destructive text-xs">{errs.assignees}</div>}
        {!single && d.assignees.length > 1 && (
          <div className="text-muted-foreground text-xs">
            Each person gets a separate task, with its own status.
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Due date" required error={errs.dueDate}>
          <Input
            className={bad("dueDate")}
            type="date"
            value={d.dueDate}
            min={d.startDate || todayIso()}
            onChange={(e) => set({ dueDate: e.target.value })}
          />
        </Field>
        <Field label="Priority" required>
          <Select value={d.priority} onValueChange={(v) => set({ priority: v })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TASK_PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {!hideProject && (
        <Field label="Project">
          {lockProject ? (
            <Input
              value={project ? `${project.code} · ${project.name}` : "This project (being created)"}
              disabled
            />
          ) : (
            <Select
              value={d.projectId ?? "none"}
              onValueChange={(v) =>
                set({
                  projectId: v === "none" ? null : v,
                  client: projects.find((p) => p.id === v)?.client ?? "",
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No project</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}

      <Field label="Attachments" hint="PDF, images, Word, Excel, CSV or text · up to 10 MB each">
        <Input
          type="file"
          multiple
          onChange={(e) => {
            set({ files: [...d.files, ...Array.from(e.target.files ?? [])] });
            e.target.value = ""; // the chosen files are listed below; allows picking more
          }}
        />
        <ChosenFiles files={d.files} onChange={(files) => set({ files })} />
      </Field>
    </div>
  );
}

/* ---------------- Files ---------------- */
// What the browser can show by itself; Word and Excel files can only be downloaded.
const PREVIEW_TYPES = ["application/pdf", "image/png", "image/jpeg", "text/plain"];

/** `show(name, type, load)` opens the preview; render `dialog` next to the list. */
function useFilePreview() {
  const [preview, setPreview] = useState(null);
  useEffect(() => () => preview && URL.revokeObjectURL(preview.src), [preview]);
  const show = async (name, type, load) => {
    try {
      const blob = await load();
      setPreview({ name, type, src: URL.createObjectURL(blob) });
    } catch (err) {
      toast.error(taskErrorText(err, "The file could not be opened."));
    }
  };
  const dialog = (
    <DocPreviewDialog
      open={!!preview}
      onClose={() => setPreview(null)}
      title={preview?.name}
      src={preview?.src}
      isPdf={!preview?.type.startsWith("image/")}
    />
  );
  return { show, dialog };
}

/** Files picked in the form, not uploaded yet. */
function ChosenFiles({ files, onChange }) {
  const { show, dialog } = useFilePreview();
  if (!files.length) return null;
  return (
    <div className="space-y-1.5 pt-1.5">
      {files.map((file, i) => (
        <div
          key={`${file.name}-${i}`}
          className="border-border flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm"
        >
          <Paperclip className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{file.name}</span>
          {PREVIEW_TYPES.includes(file.type) && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={() => show(file.name, file.type, () => file)}
            >
              <Eye className="h-3.5 w-3.5" /> Preview
            </Button>
          )}
          <button
            type="button"
            aria-label={`Remove ${file.name}`}
            onClick={() => onChange(files.filter((_, n) => n !== i))}
          >
            <XCircle className="text-muted-foreground h-4 w-4" />
          </button>
        </div>
      ))}
      {dialog}
    </div>
  );
}

/** Stand-alone create dialog body (wrap in <DialogContent>). */
export function TaskForm({ projectId, presetAssignees, onDone }) {
  const [d, setD] = useState({
    ...blankTaskDraft(projectId ?? null),
    // Only real employee ids can be assigned (the sample roster's ids cannot).
    assignees: (presetAssignees ?? []).filter((id) => /^[0-9a-f-]{36}$/i.test(id)),
  });
  const set = (patch) => setD((p) => ({ ...p, ...patch }));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Create task</DialogTitle>
        <DialogDescription>Fill in the work, who will do it and by when.</DialogDescription>
      </DialogHeader>
      <TaskFields d={d} set={set} hideProject showErrors={submitted} />
      <DialogFooter className="border-border border-t pt-4">
        <Button variant="outline" onClick={() => onDone()}>
          Cancel
        </Button>
        <Button
          className="bg-gradient-emerald shadow-premium text-white"
          disabled={saving}
          onClick={async () => {
            if (!taskDraftValid(d)) {
              setSubmitted(true);
              toast.error("Please fix the highlighted fields");
              return;
            }
            setSaving(true);
            const id = await createTaskFromDraft(d);
            setSaving(false);
            if (id) onDone(id);
          }}
        >
          {saving ? "Creating…" : "Create & assign"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Edit dialog body (wrap in <DialogContent>) — same fields as create. */
export function TaskEditForm({ task, onDone }) {
  const [d, setD] = useState({
    name: task.name,
    description: task.description,
    projectId: task.projectId,
    assignees: task.assignees,
    priority: task.priority,
    dueDate: task.dueDate,
    savedDueDate: task.dueDate,
    startDate: "",
    files: [],
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (patch) => setD((p) => ({ ...p, ...patch }));
  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit task {task.code}</DialogTitle>
        <DialogDescription>The assignees see the changes.</DialogDescription>
      </DialogHeader>
      <TaskFields d={d} set={set} single showErrors={submitted} />
      <DialogFooter className="border-border border-t pt-4">
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          className="bg-gradient-emerald shadow-premium text-white"
          disabled={saving}
          onClick={async () => {
            if (!taskDraftValid(d)) {
              setSubmitted(true);
              toast.error("Please fix the highlighted fields");
              return;
            }
            setSaving(true);
            try {
              await updateServerTask(task.id, d);
              toast.success("Task updated");
              onDone();
            } catch (err) {
              toast.error(taskErrorText(err, "The task could not be saved."));
            }
            setSaving(false);
          }}
        >
          Save changes
        </Button>
      </DialogFooter>
    </>
  );
}

/* ---------------- Reassign ---------------- */
function ReassignForm({ task, onDone }) {
  const { staff } = useAssignableStaff();
  const [reason, setReason] = useState("");
  const [person, setPerson] = useState("same");
  const [due, setDue] = useState(task.dueDate);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const picked = staff.find((e) => e.id === person);
    if (picked) taskPeopleStore.set((p) => ({ ...p, [picked.id]: picked.name }));
    try {
      await reassignTask(task.id, {
        reason,
        ...(picked ? { assignee_ids: [picked.id] } : {}),
        ...(due !== task.dueDate ? { due_date: due } : {}),
      });
      toast.success("Task reassigned");
      onDone();
    } catch (err) {
      toast.error(taskErrorText(err, "The task could not be reassigned."));
    }
    setBusy(false);
  };

  return (
    <div className="space-y-3">
      <Field label="What has to be done again" required>
        <Textarea rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Assign to">
          <Select value={person} onValueChange={setPerson}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="same">Same: {task.assignees.map(nameOf).join(", ")}</SelectItem>
              {staff
                .filter((e) => !task.assignees.includes(e.id))
                .map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Due date">
          <Input type="date" value={due} min={todayIso()} onChange={(e) => setDue(e.target.value)} />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" disabled={busy || !reason.trim() || !due} onClick={save}>
          Reassign task
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Detail ---------------- */
export function TaskDetail({ task, mineOnly }) {
  const projects = useProjects();
  const project = projects.find((p) => p.id === task.projectId);
  const [note, setNote] = useState("");
  const [reassigning, setReassigning] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { show, dialog: filePreview } = useFilePreview();
  const [busy, setBusy] = useState(false);
  // Sample tasks never reach here; `can` is what the server allows this user to do.
  const can = task.can;

  // View by id: open with the latest copy, not only what the list had.
  useEffect(() => {
    fetchTask(task.id).catch((err) => toast.error(taskErrorText(err, "The task could not be loaded.")));
  }, [task.id]);

  const run = async (action, done) => {
    setBusy(true);
    try {
      await action();
      if (done) toast.success(done);
      setNote("");
    } catch (err) {
      toast.error(taskErrorText(err));
    }
    setBusy(false);
  };

  if (editing) return <TaskEditForm task={task} onDone={() => setEditing(false)} />;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ClipboardList className="text-primary h-5 w-5" /> {task.name}
        </DialogTitle>
        <DialogDescription>
          {task.code} · assigned by {task.createdBy} on {task.createdOn}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={priorityClass(task.priority)}>
            {task.priority}
          </Badge>
          <Badge variant="outline" className={statusToneClass(task)}>
            {task.status}
          </Badge>
          {isDelayed(task) && (
            <Badge variant="outline" className="text-destructive">
              Overdue
            </Badge>
          )}
        </div>
        {task.description && <p className="text-sm whitespace-pre-wrap">{task.description}</p>}
        <KV
          items={[
            ["Assigned to", mineOnly ? task.myName : task.assignees.map(nameOf).join(", ")],
            ["Assigned by", task.createdBy],
            ["Due date", task.dueDate],
            ["Project", project ? `${project.code} · ${project.name}` : "No project"],
          ]}
        />
        {task.submissionNote && (
          <div className="bg-muted/40 rounded-lg p-3 text-sm">
            <b>Submitted:</b> {task.submissionNote}
          </div>
        )}
        {task.reviewNote && (
          <div className="border-destructive/30 bg-destructive/5 rounded-lg border p-3 text-sm">
            <b>Reassigned:</b> {task.reviewNote}
          </div>
        )}
        {task.files.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {task.files.map((f) => (
              <Badge key={f.id} variant="outline" className="gap-1 font-normal">
                <Paperclip className="h-3 w-3" />
                {f.name}
                {PREVIEW_TYPES.includes(f.content_type) && (
                  <button
                    type="button"
                    aria-label={`Preview ${f.name}`}
                    title="Preview"
                    onClick={() => show(f.name, f.content_type, () => fetchTaskFile(task.id, f.id))}
                  >
                    <Eye className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Download ${f.name}`}
                  title="Download"
                  onClick={() => run(() => downloadTaskFile(task.id, f))}
                >
                  <Download className="h-3 w-3" />
                </button>
                {can.edit && (
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    onClick={() => run(() => removeTaskFile(task.id, f.id), "File removed")}
                  >
                    <XCircle className="h-3 w-3" />
                  </button>
                )}
              </Badge>
            ))}
          </div>
        )}

        {can.submit && (
          <div className="border-border space-y-2 rounded-xl border p-4">
            <Textarea
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What did you do? (optional)"
            />
            <div className="flex justify-end gap-2">
              {can.start && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => run(() => startTask(task.id), "Task started")}
                >
                  Start
                </Button>
              )}
              <Button
                size="sm"
                className="bg-gradient-emerald text-white"
                disabled={busy}
                onClick={() => run(() => submitTask(task.id, note), "Task submitted for approval")}
              >
                Submit
              </Button>
            </div>
          </div>
        )}
        {task.status === "Submitted" && !can.review && (
          <div className="bg-muted/40 rounded-lg p-3 text-sm">
            Waiting for {task.createdBy} to verify.
          </div>
        )}
        {can.review && (
          <div className="border-gold/40 bg-gold/5 space-y-3 rounded-xl border p-4">
            <div className="text-sm font-semibold">Verify this task</div>
            {reassigning ? (
              <ReassignForm task={task} onDone={() => setReassigning(false)} />
            ) : (
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => setReassigning(true)}>
                  Reassign
                </Button>
                <Button
                  size="sm"
                  className="bg-gradient-emerald text-white"
                  disabled={busy}
                  onClick={() => run(() => completeTask(task.id), "Task completed")}
                >
                  Mark completed
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="space-y-1">
          <Label className="text-muted-foreground text-[11px] tracking-wider uppercase">
            Activity
          </Label>
          {task.updates.map((u, i) => (
            <div key={i} className="text-muted-foreground text-xs">
              {u.at} · {u.by} · {u.note}
            </div>
          ))}
        </div>
      </div>
      {(can.edit || can.delete) && (
        <DialogFooter>
          {can.delete && (
            <Button
              variant="outline"
              className="text-destructive"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              Delete
            </Button>
          )}
          {can.edit && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
        </DialogFooter>
      )}
      {filePreview}
      <ConfirmDeleteDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${task.code}?`}
        description={`"${task.name}" and its attachments will be removed. This action cannot be undone.`}
        onConfirm={() => {
          setConfirming(false);
          run(() => deleteServerTask(task.id), "Task deleted");
        }}
      />
    </>
  );
}
