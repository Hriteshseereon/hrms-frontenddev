// Step 1 · Job posts — create an opening, then manage every opening from one table. Each row's "View applicants"
// opens the candidates of that job only (/org/recruitment/candidates/:jobId, Step 2).
import { useMemo, useRef, useState } from "react";
import {
  Plus,
  Briefcase,
  Link2,
  Download,
  FileUp,
  Users,
  Search,
  MoreHorizontal,
  Eye,
  Pencil,
  Trash2,
  Power,
  PowerOff,
  ExternalLink,
  ClipboardList,
  Globe,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import {
  apiErrorText,
  isoDay,
  jdField,
  statusField,
} from "@/features/recruitment/data/job_posting_adapter";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  applyPageOf,
  copyApplyLink,
  deleteJob,
  downloadJd,
  fetchJob,
  hasApplicants,
  loadJobPostings,
  updateJob,
  useJobPostings,
} from "@/features/recruitment/integration/useJobPostings";
import {
  inr,
  jdProblem,
  JobDialog,
  range,
  ViewJobDialog,
} from "@/features/recruitment/components/JobDialogs";
import {
  companyKeyOf,
  useApplicants,
  useScopedJobPosts,
} from "@/features/recruitment/data/recruitment-engine";
import { careersPagePath } from "@/features/recruitment/data/careers_adapter";
import { useSessionStore } from "@/features/auth/data/session-store";
import Link, { useRouter } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useCanScreen } from "@/features/auth/data/module-access";
import { RECRUITMENT_SCREENS } from "@/features/auth/data/rbac";

const POST_STATUSES = ["Open", "On Hold", "Closed"];

/** Escapes HR-typed text before it is written into the downloadable HTML form (a title like "<script>" ran as code). */
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
function applicationFormHtml(raw) {
  const p = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, typeof v === "string" ? esc(v) : v]),
  );
  return `<!doctype html><html><head><meta charset="utf-8"><title>${p.title} — Application Form</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#14261f}
h1{margin-bottom:4px}label{display:block;margin:14px 0 4px;font-size:13px;font-weight:600}
input,textarea{width:100%;padding:8px;border:1px solid #ccd;border-radius:8px}
.meta{color:#5a6b64;font-size:13px}</style></head><body>
<h1>${p.title}</h1>
<p class="meta">${p.jobType} · ${p.location}${p.branch ? " · " + p.branch : ""} · ${p.positions} position(s) · Priority: ${p.priority}</p>
<p class="meta">Experience ${p.minExp}-${p.maxExp} yrs · Salary ${p.minSalary}-${p.maxSalary} · Apply before ${p.deadline}</p>
<p>${p.description}</p>
<p class="meta"><strong>Required skills:</strong> ${p.skills}</p>
<hr/>
<form><label>Full Name</label><input/><label>Email</label><input type="email"/><label>Phone</label><input/>
<label>Current Company</label><input/><label>Total Experience</label><input/>
<label>Current CTC</label><input/><label>Expected CTC</label><input/>
<label>Skills</label><textarea rows="3"></textarea><label>Cover Note</label><textarea rows="4"></textarea>
<p><button type="submit">Submit Application</button></p></form></body></html>`;
}

const statusTone = (st) =>
  st === "Open"
    ? "border-primary/30 bg-primary/10 text-primary"
    : st === "On Hold"
      ? "border-amber-500/30 bg-amber-500/10 text-amber-600"
      : "border-border bg-muted text-muted-foreground";

export function PostingsWorkspace() {
  const router = useRouter();
  const canOn = useCanScreen();
  const canEdit = canOn(RECRUITMENT_SCREENS.postings, "Edit");
  const canDelete = canOn(RECRUITMENT_SCREENS.postings, "Delete");
  const { loading, error } = useJobPostings();
  const rows = useScopedJobPosts();
  const applicants = useApplicants();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const jdInput = useRef(null);
  const [jdTarget, setJdTarget] = useState(null);
  const [viewId, setViewId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const viewing = rows.find((p) => p.id === viewId);

  const [deactivating, setDeactivating] = useState(null);
  // Row whose call is running: its buttons wait, so a double click cannot send it twice.
  const [busyId, setBusyId] = useState(null);

  async function run(p, fn, fallback) {
    if (busyId) return;
    setBusyId(p.id);
    try {
      await fn();
    } catch (err) {
      toast.error(apiErrorText(err, fallback));
    } finally {
      setBusyId(null);
    }
  }
  // View and edit need the full record (the list has no skills, grade, summary or JD).
  const openFull = (p, show) =>
    run(p, async () => show(await fetchJob(p.id)), "Could not open the job.");

  const [extending, setExtending] = useState(null); // job to activate whose deadline is over
  const save = (p, fields) =>
    run(
      p,
      async () => {
        const row = await updateJob(p.id, fields);
        toast.success(`${row.title} is now ${row.status.toLowerCase()}`);
      },
      "The status could not be changed.",
    );
  const setStatusOf = (p, next) => {
    // Activating after the deadline asks for a new one first.
    if (next === "Open" && p.deadline && p.deadline < isoDay()) return setExtending(p);
    return save(p, statusField(next));
  };

  const confirmDelete = (p) =>
    run(
      p,
      async () => {
        const r = await deleteJob(p.id);
        if (!r.deleted) toast.error(`${p.code} has applicants. Deactivate it instead.`);
        else if (r.archived) toast.success(`${p.code} had related records, so it was archived`);
        else toast.success(`${p.code} · ${p.title} deleted`);
      },
      "The job could not be deleted.",
    );

  const filtered = useMemo(
    () =>
      rows.filter(
        (p) =>
          (status === "all" || (p.status ?? "Open") === status) &&
          (!q ||
            [p.code, p.title, p.department, p.location, p.jobType]
              .join(" ")
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [rows, q, status],
  );
  const countOf = (st) =>
    st === "all" ? rows.length : rows.filter((p) => (p.status ?? "Open") === st).length;
  const applicantsOf = (id) => applicants.filter((a) => a.jobId === id && a.stage !== "Rejected");
  const company = useSessionStore(companyKeyOf);

  function download(p) {
    const blob = new Blob([applicationFormHtml(p)], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${p.code}-application-form.html`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Application form downloaded");
  }

  async function copyLink(p, form) {
    try {
      await copyApplyLink(p.id, form);
      toast.success(form ? "Google Form apply link copied" : "Career page apply link copied");
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 sm:flex sm:justify-between">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">Step 1 · Job posts</h2>
          <p className="text-muted-foreground text-sm">
            Create an opening, then open its applicants from the row.
          </p>
        </div>
        {canEdit && (
          <Button className="bg-gradient-emerald shrink-0 text-white" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Create job
          </Button>
        )}
      </div>

      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-center gap-3 p-3">
          <div className="border-border bg-muted/40 flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3">
            <Search className="text-muted-foreground h-4 w-4" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search job ID, title, department, location…"
              className="h-7 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
            />
          </div>
          {/* The public page that lists every open job; candidates open a job there and apply. */}
          <Button
            size="sm"
            variant="outline"
            disabled={!company}
            title="Open the public career page: every open job, each with its apply page"
            onClick={() => window.open(careersPagePath(company), "_blank", "noopener")}
          >
            <Globe className="h-4 w-4" /> Career page
          </Button>
          <div className="flex flex-wrap gap-1">
            {["all", ...POST_STATUSES].map((st) => (
              <Button
                key={st}
                size="sm"
                variant={status === st ? "default" : "outline"}
                className={status === st ? "bg-gradient-emerald text-white" : ""}
                onClick={() => setStatus(st)}
              >
                {st === "all" ? "All" : st} ({countOf(st)})
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-card">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
              <tr>
                {[
                  "Job ID",
                  "Job title",
                  "Type · Location",
                  "Experience · Salary",
                  "Deadline",
                  "Applicants",
                  "Status",
                  "",
                ].map((h, i) => (
                  <th key={i} className="p-3 text-left whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-muted-foreground p-10 text-center">
                    {loading ? (
                      "Loading job posts…"
                    ) : error ? (
                      <div className="space-y-3">
                        <div className="text-destructive">{error}</div>
                        <Button size="sm" variant="outline" onClick={loadJobPostings}>
                          Try again
                        </Button>
                      </div>
                    ) : rows.length === 0 ? (
                      <div className="space-y-3">
                        <Briefcase className="mx-auto h-8 w-8 opacity-40" />
                        <div>No job posts yet{canEdit && " — create the first opening"}.</div>
                        {canEdit && (
                          <Button
                            size="sm"
                            className="bg-gradient-emerald text-white"
                            onClick={() => setOpen(true)}
                          >
                            <Plus className="h-4 w-4" /> Create job
                          </Button>
                        )}
                      </div>
                    ) : (
                      "No job posts match this filter."
                    )}
                  </td>
                </tr>
              )}
              {filtered.map((p) => {
                const list = applicantsOf(p.id);
                const fresh = list.filter((a) => a.stage === "Applied").length;
                const st = p.status;
                const applied = hasApplicants(p, applicants);
                return (
                  <tr key={p.id} className="hover:bg-muted/30" aria-busy={busyId === p.id}>
                    <td className="p-3 font-mono text-xs font-medium whitespace-nowrap">
                      {p.code}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{p.title}</span>
                        {p.priority && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "h-5 text-[10px]",
                              p.priority === "Urgent" || p.priority === "High"
                                ? "border-destructive/30 bg-destructive/10 text-destructive"
                                : "",
                            )}
                          >
                            {p.priority}
                          </Badge>
                        )}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {[
                          p.department,
                          p.grade && `Grade ${p.grade}`,
                          p.positions && `${p.positions} position(s)`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </div>
                    </td>
                    <td className="max-w-[220px] min-w-[150px] p-3 text-xs">
                      {p.jobType}
                      <div className="text-muted-foreground">
                        {p.location}
                        {p.branch ? ` · ${p.branch}` : ""}
                      </div>
                    </td>
                    <td className="p-3 text-xs whitespace-nowrap">
                      {range(p.minExp, p.maxExp)}
                      {(p.minExp !== "" || p.maxExp !== "") && " yrs"}
                      <div className="text-muted-foreground">
                        {range(p.minSalary, p.maxSalary, inr)}
                      </div>
                    </td>
                    <td className="p-3 text-xs whitespace-nowrap">{p.deadline || "—"}</td>
                    <td className="p-3 whitespace-nowrap">
                      <span className="font-semibold">
                        {Math.max(list.length, p.applicantCount)}
                      </span>
                      {fresh > 0 && (
                        <Badge
                          variant="outline"
                          className="border-primary/30 bg-primary/10 text-primary ml-2 h-5 text-[10px]"
                        >
                          {fresh} new
                        </Badge>
                      )}
                    </td>
                    <td className="p-3">
                      <Select
                        value={st}
                        disabled={!canEdit || busyId === p.id}
                        onValueChange={(v) => setStatusOf(p, v)}
                      >
                        <SelectTrigger className={cn("h-7 w-[100px] text-xs", statusTone(st))}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {POST_STATUSES.map((s) => (
                            <SelectItem key={s} value={s}>
                              {s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="bg-card right-0 w-[184px] p-3 md:sticky">
                      <div className="flex w-40 flex-wrap items-center gap-y-1">
                        <Button
                          asChild
                          size="sm"
                          className="bg-gradient-emerald h-8 w-full text-xs whitespace-nowrap text-white"
                        >
                          <Link href={`/org/recruitment/candidates/${encodeURIComponent(p.id)}`}>
                            <Users className="h-3.5 w-3.5" /> View applicants
                          </Link>
                        </Button>
                        {canEdit && (
                          <IconButton
                            asChild
                            label={`Application form of ${p.code}`}
                            title="Application form"
                          >
                            <Link href={`/org/recruitment/postings/${encodeURIComponent(p.id)}/form`}>
                              <ClipboardList className="h-4 w-4" />
                            </Link>
                          </IconButton>
                        )}
                        <IconButton
                          label={`View ${p.code}`}
                          title="View"
                          onClick={() => openFull(p, (row) => setViewId(row.id))}
                        >
                          <Eye className="h-4 w-4" />
                        </IconButton>
                        {canEdit && (
                          <IconButton
                            label={`Edit ${p.code}`}
                            title="Edit"
                            onClick={() => openFull(p, setEditing)}
                          >
                            <Pencil className="h-4 w-4" />
                          </IconButton>
                        )}
                        {st === "Closed" && applied ? (
                          canEdit && (
                          <IconButton
                            label={`Activate ${p.code}`}
                            title="Activate"
                            className="text-primary hover:text-primary"
                            onClick={() => setStatusOf(p, "Open")}
                          >
                            <Power className="h-4 w-4" />
                          </IconButton>
                          )
                        ) : applied ? (
                          canEdit && (
                          <IconButton
                            label={`Deactivate ${p.code}`}
                            title="Deactivate"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeactivating(p)}
                          >
                            <PowerOff className="h-4 w-4" />
                          </IconButton>
                          )
                        ) : (
                          canDelete && (
                          <IconButton
                            label={`Delete ${p.code}`}
                            title="Delete"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleting(p)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </IconButton>
                          )
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              aria-label="More"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => copyLink(p, false)}>
                              <Link2 className="h-4 w-4" /> Copy career page apply link
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => copyLink(p, true)}>
                              <Link2 className="h-4 w-4" /> Copy Google Form apply link
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => window.open(applyPageOf(p), "_blank", "noopener")}
                            >
                              <ExternalLink className="h-4 w-4" /> Open apply page
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => download(p)}>
                              <Download className="h-4 w-4" /> Download application form
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {canEdit && (
                              <DropdownMenuItem
                                onSelect={() => {
                                  setJdTarget(p);
                                  jdInput.current?.click();
                                }}
                              >
                                <FileUp className="h-4 w-4" />{" "}
                                {p.jdFile ? `Replace JD (${p.jdFile})` : "Upload JD"}
                              </DropdownMenuItem>
                            )}
                            {p.jdFile && (
                              <DropdownMenuItem
                                onSelect={() =>
                                  run(p, () => downloadJd(p), "Could not download the JD.")
                                }
                              >
                                <Download className="h-4 w-4" /> Download JD
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <input
        ref={jdInput}
        type="file"
        accept=".pdf,.docx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const target = jdTarget;
          if (f && target) {
            const problem = jdProblem(f);
            if (problem) toast.error(problem);
            else
              run(
                target,
                async () => {
                  await updateJob(target.id, jdField(f));
                  toast.success(`JD ${f.name} attached to ${target.code}`);
                },
                "The JD could not be uploaded.",
              );
          }
          e.target.value = "";
          setJdTarget(null);
        }}
      />

      {open && (
        <JobDialog
          onClose={() => setOpen(false)}
          onSaved={(row) => {
            setOpen(false);
            toast.success(`${row.code} · ${row.title} created. Set up its application form.`);
            router.push(`/org/recruitment/postings/${encodeURIComponent(row.id)}/form`);
          }}
        />
      )}
      {editing && (
        <JobDialog
          key={editing.id}
          job={editing}
          onClose={() => setEditing(null)}
          onSaved={(row) => {
            setEditing(null);
            toast.success(`${row.code} · ${row.title} updated`);
          }}
        />
      )}
      {viewing && (
        <ViewJobDialog
          job={viewing}
          onClose={() => setViewId(null)}
          onEdit={
            canEdit
              ? () => {
                  setEditing(viewing);
                  setViewId(null);
                }
              : undefined
          }
        />
      )}
      <ConfirmDeleteDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.code} · ${deleting?.title}?`}
        description="The job and its application form are removed, and its apply link stops working."
        onConfirm={() => {
          confirmDelete(deleting);
          setDeleting(null);
        }}
      />
      {extending && (
        <ExtendDeadlineDialog
          key={extending.id}
          job={extending}
          onClose={() => setExtending(null)}
          onActivate={(deadline) => {
            save(extending, { ...statusField("Open"), application_deadline: deadline });
            setExtending(null);
          }}
        />
      )}
      <ConfirmDeleteDialog
        open={Boolean(deactivating)}
        onOpenChange={(o) => !o && setDeactivating(null)}
        title={`Deactivate ${deactivating?.code} · ${deactivating?.title}?`}
        description="Its status becomes Closed, so no one can apply until it is activated again. The job and its applicants are kept."
        confirmLabel="Deactivate"
        onConfirm={() => {
          setStatusOf(deactivating, "Closed");
          setDeactivating(null);
        }}
      />
    </div>
  );
}

function ExtendDeadlineDialog({ job, onClose, onActivate }) {
  const [deadline, setDeadline] = useState("");
  const future = deadline >= isoDay(1);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Activate {job.code} · {job.title}
          </DialogTitle>
          <DialogDescription>
            Please extend the application deadline. It ended on {job.deadline}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <label htmlFor="new-deadline" className="text-xs font-medium">
            New application deadline
          </label>
          <Input
            id="new-deadline"
            type="date"
            min={isoDay(1)}
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
          {deadline && !future && (
            <p className="text-destructive text-xs">Choose a future date.</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="bg-gradient-emerald text-white"
            disabled={!future}
            onClick={() => onActivate(deadline)}
          >
            <Power className="h-4 w-4" /> Activate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IconButton({ label, className, ...props }) {
  return (
    <Button
      size="icon"
      variant="ghost"
      className={cn("h-8 w-8", className)}
      aria-label={label}
      {...props}
    />
  );
}
