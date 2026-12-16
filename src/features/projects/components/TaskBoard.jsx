import { useMemo, useState } from "react";
import {
  Plus,
  Paperclip,
  Clock3,
  AlarmClock,
  CheckCircle2,
  ListTodo,
  Download,
  FileText,
  FolderKanban,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  useTasks,
  useTaskMeta,
  priorityClass,
  statusToneClass,
  dueDateClass,
  isDelayed,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "@/features/projects/data/task-data";
import { useProjects } from "@/features/projects/data/project-data";
import { useScreenActions } from "@/features/auth/data/module-access";
import { exportCsv, exportReportPdf } from "@/lib/export-utils";
import { TaskForm, TaskDetail, nameOf } from "@/features/projects/components/TaskPieces";

function Kpi({ label, value, icon: Icon }) {
  return (
    <Card className="shadow-card">
      <CardContent className="p-4">
        <div className="text-muted-foreground flex items-center gap-2 text-[11px] font-semibold tracking-wider uppercase">
          <Icon className="h-3.5 w-3.5" /> {label}
        </div>
        <div className="mt-1.5 text-2xl font-bold tracking-tight">{value}</div>
      </CardContent>
    </Card>
  );
}

/**
 * Task register — one store shared with Projects & Assignments, My Team and the employee portal.
 * `mineOnly` limits the list to the signed-in person's own tasks (employee portal).
 */
export function TaskBoard({
  mineOnly,
  title = "Task Management",
  canCreate = true,
}) {
  const canExportTasks = useScreenActions("workplace.work.tasks").can("Export");
  const all = useTasks();
  const { loading, error, canCreate: serverAllows } = useTaskMeta();
  const projects = useProjects();
  // The server decides who may assign tasks, and which tasks each login sees.
  const mayCreate = canCreate && serverAllows;
  const tasks = useMemo(
    () => (mineOnly ? all.filter((t) => t.mine) : all),
    [all, mineOnly],
  );

  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [project, setProject] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);

  const rows = tasks.filter(
    (t) =>
      (status === "all" || t.status === status) &&
      (priority === "all" || t.priority === priority) &&
      (project === "all" || (project === "none" ? !t.projectId : t.projectId === project)) &&
      (!q ||
        `${t.code} ${t.name} ${t.description} ${mineOnly ? t.createdBy : t.assignees.map(nameOf).join(" ")}`
          .toLowerCase()
          .includes(q.toLowerCase())),
  );

  const kpi = {
    total: tasks.length,
    active: tasks.filter((t) => t.status === "In Progress").length,
    done: tasks.filter((t) => t.status === "Completed").length,
    overdue: tasks.filter(isDelayed).length,
    pending: tasks.filter((t) => t.can.review).length,
  };
  const projectLabel = (t) => {
    const p = projects.find((x) => x.id === t.projectId);
    return p ? `${p.code} · ${p.name}` : "No project";
  };

  // In the employee portal a person sees their own name and who gave them the task, never the others on it.
  const assignedTo = (t) => (mineOnly ? t.myName : t.assignees.map(nameOf).join(", "));
  const columns = [
    "Task",
    "Name",
    "Project",
    "Assigned to",
    ...(mineOnly ? ["Assigned by"] : []),
    "Priority",
    "Due date",
    "Status",
  ];
  const reportRows = rows.map((t) => [
    t.code,
    t.name,
    projectLabel(t),
    assignedTo(t),
    ...(mineOnly ? [t.createdBy] : []),
    t.priority,
    t.dueDate,
    t.status,
  ]);

  function downloadPdf() {
    const ok = exportReportPdf({
      title: `${title} — Register`,
      subtitle: mineOnly
        ? "Tasks assigned to me"
        : "All assigned tasks",
      filters: [
        { label: "Status", value: status === "all" ? "All statuses" : status },
        { label: "Priority", value: priority === "all" ? "All priorities" : priority },
        {
          label: "Project",
          value:
            project === "all"
              ? "All projects"
              : project === "none"
                ? "No project"
                : (projects.find((p) => p.id === project)?.name ?? project),
        },
      ],
      summary: [
        { label: "Total", value: String(kpi.total) },
        { label: "In progress", value: String(kpi.active) },
        { label: "Completed", value: String(kpi.done) },
        { label: "Overdue", value: String(kpi.overdue) },
      ],
      columns,
      rows: reportRows,
    });
    if (ok) toast.success("Task register PDF ready in the print dialog");
    else toast.error("Allow pop-ups to generate the PDF");
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Total Tasks" value={String(kpi.total)} icon={ListTodo} />
        <Kpi label="In Progress" value={String(kpi.active)} icon={Clock3} />
        <Kpi label="Completed" value={String(kpi.done)} icon={CheckCircle2} />
        <Kpi
          label={
            mineOnly
              ? "Overdue"
              : `Overdue · ${kpi.pending} to approve`
          }
          value={String(kpi.overdue)}
          icon={AlarmClock}
        />
      </div>

      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tasks or people…"
            className="h-9 w-full sm:w-56"
          />
          <Select value={project} onValueChange={setProject}>
            <SelectTrigger className="w-full sm:w-[190px]">
              <SelectValue placeholder="Project" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              <SelectItem value="none">No project</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full sm:w-[150px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {TASK_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={priority} onValueChange={setPriority}>
            <SelectTrigger className="w-full sm:w-[150px]">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              {TASK_PRIORITIES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs">
              {rows.length} of {tasks.length}
            </span>
            {canExportTasks && <Button
              size="sm"
              variant="outline"
              onClick={() => {
                exportCsv("tasks", columns, reportRows);
                toast.success("CSV exported");
              }}
            >
              <Download className="h-4 w-4" /> CSV
            </Button>}
            {canExportTasks && <Button size="sm" variant="outline" onClick={downloadPdf}>
              <FileText className="h-4 w-4" /> PDF
            </Button>}
            {mayCreate && (
              <Button
                size="sm"
                className="bg-gradient-emerald shadow-premium text-white"
                onClick={() => setOpen(true)}
              >
                <Plus className="h-4 w-4" /> New Task
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                <th className="p-3 text-left">Task</th>
                <th className="p-3 text-left">Project</th>
                <th className="p-3 text-left">Assigned to</th>
                {mineOnly && <th className="p-3 text-left">Assigned by</th>}
                <th className="p-3 text-left">Priority</th>
                <th className="p-3 text-left">Due date</th>
                <th className="p-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {rows.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => setDetail(t)}
                  className="hover:bg-muted/30 cursor-pointer transition"
                >
                  <td className="max-w-[300px] p-3">
                    <div className="flex items-center gap-2 font-semibold">
                      {t.name}
                      {(t.attachment || (t.attachments?.length ?? 0) > 0) && (
                        <Paperclip className="text-muted-foreground h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="text-muted-foreground truncate text-xs">
                      {t.code} · {t.description}
                    </div>
                  </td>
                  <td className="p-3 text-xs">
                    <span className="inline-flex items-center gap-1">
                      <FolderKanban className="text-muted-foreground h-3.5 w-3.5" />
                      {projectLabel(t)}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {(mineOnly ? [] : t.assignees.slice(0, 3)).map((a) => (
                        <Badge key={a} variant="outline" className="text-[10px]">
                          {nameOf(a)}
                        </Badge>
                      ))}
                      {mineOnly && (
                        <Badge variant="outline" className="text-[10px]">
                          {t.myName}
                        </Badge>
                      )}
                      {!mineOnly && t.assignees.length > 3 && (
                        <Badge variant="outline" className="text-[10px]">
                          +{t.assignees.length - 3}
                        </Badge>
                      )}
                    </div>
                  </td>
                  {mineOnly && <td className="p-3 text-xs">{t.createdBy}</td>}
                  <td className="p-3">
                    <Badge variant="outline" className={priorityClass(t.priority)}>
                      {t.priority}
                    </Badge>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <div className={dueDateClass(t)}>
                      <span className="whitespace-nowrap">{t.dueDate}</span>
                      {isDelayed(t) ? " · delayed" : ""}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-col items-start gap-1">
                      <Badge variant="outline" className={statusToneClass(t)}>
                        {t.status}
                      </Badge>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={mineOnly ? 7 : 6} className="text-muted-foreground p-8 text-center text-sm">
                    {error || (loading ? "Loading tasks…" : "No tasks match the current filters.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {open && <TaskForm onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={all.some((t) => t.id === detail?.id)} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {all.some((t) => t.id === detail?.id) && (
            <TaskDetail task={all.find((t) => t.id === detail.id)} mineOnly={mineOnly} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
