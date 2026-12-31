import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserPlus, Check, ChevronDown, ShieldCheck, Building2, MapPin, Loader2, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import { initials } from "@/features/employees/data/employee-directory";
import { useSessionStore } from "@/features/auth/data/session-store";
import { useBranchScope } from "@/features/auth/data/module-access";
import {
  CompanyScopeSelect,
  useCompanyScope,
} from "@/features/organization/components/CompanyScopeSelect";
import { rbacApi, extractErrorMessage } from "@/api/rbacApi";
import { getEmployees } from "@/api/employeeApi";
import Branch_api from "@/api/branch";

/** Unwraps `{ data: [...] }`, `{ items: [...] }` or a bare array. */
function listOf(res) {
  const body = res?.data !== undefined && !Array.isArray(res) ? res.data : res;
  if (Array.isArray(body)) return body;
  for (const key of ["items", "employees", "branches", "roles", "assignments", "data"]) {
    if (Array.isArray(body?.[key])) return body[key];
    if (Array.isArray(body?.data?.[key])) return body.data[key];
  }
  return [];
}

const employeeName = (e) =>
  e.full_name || [e.first_name, e.last_name].filter(Boolean).join(" ") || e.name || e.work_email || e.email || "Employee";

/** Every employee of the company: the API returns at most 100 per page. */
async function getAllEmployees(company_id) {
  const first = await getEmployees({ page: 1, limit: 100, company_id });
  const pages = Math.ceil((first?.total ?? 0) / 100);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => getEmployees({ page: i + 2, limit: 100, company_id })),
  );
  return [first, ...rest].flatMap(listOf);
}

const employeeLabel = (e) =>
  `${employeeName(e)} (${[e.employee_code, e.work_email || e.email].filter(Boolean).join(" · ")})`;

const FIELD_ERROR_KEYS = ["company_id", "employee_id", "role_id", "branch_ids"];

/** 422 → { field: message } using detail[0].loc[1]; other errors → null (shown as a toast). */
function fieldErrorOf(err) {
  const detail = err?.response?.data?.detail;
  if (err?.response?.status !== 422 || !Array.isArray(detail) || !detail.length) return null;
  const field = detail[0]?.loc?.[1];
  return FIELD_ERROR_KEYS.includes(field) ? { [field]: detail[0].msg } : null;
}

export function UserAssignmentTab() {
  const scope = useCompanyScope();
  const { isSuper, companyId } = scope;
  const role = useSessionStore((s) => s.role);
  const companyName = useSessionStore((s) => s.scopeCompanyName);
  // Branch Admins and employees get 403 on these endpoints, so they never see the assign UI.
  const canAssign = isSuper || String(role ?? "").toUpperCase() === "COMPANY_ADMIN";
  const allowedBranchIds = useBranchScope();

  const [loading, setLoading] = useState(false);
  const [assignments, setAssignments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [roles, setRoles] = useState([]);
  const [branches, setBranches] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const [revokeTarget, setRevokeTarget] = useState(null);

  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [empId, setEmpId] = useState("");
  const [chosenEmp, setChosenEmp] = useState(null); // stays listed when a later search no longer returns it
  const [empQuery, setEmpQuery] = useState("");
  const [empResults, setEmpResults] = useState(null); // null = not searching, show the default list
  const [empSearching, setEmpSearching] = useState(false);
  const [empListOpen, setEmpListOpen] = useState(false);
  const empSearchId = useRef(0); // only the newest search may set the results
  const [roleId, setRoleId] = useState("");
  const [branchIds, setBranchIds] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});

  // Company Admins act inside their own company (the backend reads it from the token); the Super Admin needs a company.
  const needsCompany = isSuper && !companyId;

  const loadAssignments = useCallback(async () => {
    if (!canAssign) return;
    setLoading(true);
    try {
      const res = await rbacApi.getUserRoleAssignments(isSuper && companyId ? { company_id: companyId } : undefined);
      setAssignments(listOf(res));
    } catch (err) {
      setAssignments([]);
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [canAssign, isSuper, companyId]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  // Employees, Active roles and branches of the chosen company, for the dialog.
  useEffect(() => {
    if (!canAssign || needsCompany) {
      setEmployees([]);
      setRoles([]);
      setBranches([]);
      return undefined;
    }
    let alive = true;
    const params = isSuper ? { company_id: companyId } : undefined;
    getAllEmployees(isSuper ? companyId : "")
      .then((list) => alive && setEmployees(list))
      .catch(() => alive && setEmployees([]));
    rbacApi
      .getRoles(params)
      .then((res) => alive && setRoles(listOf(res).filter((r) => r.status === "Active")))
      .catch(() => alive && setRoles([]));
    Branch_api.getBranches(isSuper ? companyId : null)
      .then((res) => alive && setBranches(listOf(res)))
      .catch(() => alive && setBranches([]));
    return () => {
      alive = false;
    };
  }, [canAssign, needsCompany, isSuper, companyId]);

  const branchOptions = useMemo(
    () =>
      branches
        .map((b) => ({ id: String(b.id), name: b.name || b.branch_name || b.city || String(b.id) }))
        .filter((b) => !allowedBranchIds || allowedBranchIds.includes(b.id)),
    [branches, allowedBranchIds],
  );
  const chosenBranchIds = useMemo(
    () => Object.keys(branchIds).filter((id) => branchIds[id]),
    [branchIds],
  );

  const filteredAssignments = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return assignments;
    return assignments.filter((a) =>
      [a.employee_name, a.employee_code, a.email, a.role_name, a.company_name].some((v) =>
        String(v ?? "").toLowerCase().includes(q),
      ),
    );
  }, [assignments, userSearch]);

  const clearEmpSearch = () => {
    empSearchId.current += 1;
    setEmpQuery("");
    setEmpResults(null);
    setEmpSearching(false);
  };

  // A search of one company must not stay listed after switching to another.
  useEffect(() => {
    clearEmpSearch();
    setEmpId("");
    setChosenEmp(null);
  }, [companyId]);

  // Searched on the server, so it finds employees beyond the first 100 in the default list.
  const searchEmployees = async () => {
    const q = empQuery.trim();
    if (!q) {
      clearEmpSearch();
      return;
    }
    const id = (empSearchId.current += 1);
    setEmpSearching(true);
    try {
      const res = await getEmployees({ search: q, limit: 100, company_id: isSuper ? companyId : "" });
      if (id !== empSearchId.current) return;
      const found = listOf(res);
      setEmpResults(found);
    } catch (err) {
      if (id === empSearchId.current) toast.error(extractErrorMessage(err));
    } finally {
      if (id === empSearchId.current) setEmpSearching(false);
    }
  };

  const listed = empResults ?? employees;

  const chooseEmployee = (e) => {
    setEmpId(String(e.id));
    setChosenEmp(e);
    setEmpListOpen(false);
  };

  const resetForm = () => {
    clearEmpSearch();
    setEmpListOpen(false);
    setChosenEmp(null);
    setEmpId("");
    setRoleId("");
    setBranchIds({});
    setFieldErrors({});
  };

  const handleAssign = async () => {
    if (!empId || !roleId) {
      toast.error("Please select an employee and a role.");
      return;
    }
    setSubmitting(true);
    setFieldErrors({});
    try {
      // Empty branch_ids = all branches of the company.
      await rbacApi.assignUserRole({
        employee_id: empId,
        role_id: roleId,
        branch_ids: chosenBranchIds,
        ...(isSuper ? { company_id: companyId } : {}),
      });
      const who = chosenEmp;
      const what = roles.find((r) => String(r.id) === roleId);
      toast.success(`Assigned "${what?.name ?? "role"}" to ${who ? employeeName(who) : "employee"}`);
      resetForm();
      setOpen(false);
      loadAssignments();
    } catch (err) {
      const fields = fieldErrorOf(err);
      if (fields) setFieldErrors(fields);
      else toast.error(extractErrorMessage(err)); // 409 "Already assigned", 403, 404
    } finally {
      setSubmitting(false);
    }
  };

  const confirmRevoke = async () => {
    const a = revokeTarget;
    if (!a) return;
    setRevokeTarget(null); // close at once so the request can't be sent twice
    try {
      await rbacApi.revokeAssignment(a.id);
      setAssignments((prev) => prev.filter((x) => x.id !== a.id));
      toast.success("Role assignment revoked.");
    } catch (err) {
      if (err?.response?.status === 404) loadAssignments(); // already gone
      toast.error(extractErrorMessage(err));
    }
  };

  if (!canAssign) {
    return (
      <Card className="shadow-card">
        <CardContent className="text-muted-foreground p-6 text-sm">
          Only the Super Admin and Company Admins can assign roles to employees.
        </CardContent>
      </Card>
    );
  }

  const FieldError = ({ name }) =>
    fieldErrors[name] ? <p className="text-destructive text-xs">{fieldErrors[name]}</p> : null;

  return (
    <div className="space-y-4">
      <Card className="shadow-card overflow-hidden">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <div className="font-semibold">User Role Assignments</div>
            <p className="text-muted-foreground text-sm">
              Assign employees to roles. A role with no branch selected applies to all branches.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CompanyScopeSelect scope={scope} />
            <div className="relative">
              <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-3.5 w-3.5" />
              <Input
                placeholder="Search assigned users..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="h-8 w-48 pl-8 text-xs sm:w-64"
              />
            </div>
            <Button
              size="sm"
              className="bg-gradient-emerald shadow-premium text-xs text-white"
              onClick={() => {
                resetForm();
                setOpen(true);
              }}
            >
              <UserPlus className="mr-1.5 h-4 w-4" /> Assign Role to Employee
            </Button>
          </div>
        </CardContent>

        <div className="border-border overflow-x-auto border-t">
          {loading && assignments.length === 0 ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="text-primary h-6 w-6 animate-spin" />
            </div>
          ) : filteredAssignments.length === 0 ? (
            <div className="text-muted-foreground p-8 text-center text-sm">
              {assignments.length === 0 ? "No roles have been assigned yet." : "No assignments match your search."}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                <tr>
                  <th className="p-3 text-left">Employee</th>
                  <th className="p-3 text-left">Company</th>
                  <th className="p-3 text-left">Role</th>
                  <th className="p-3 text-left">Branches</th>
                  <th className="p-3 text-left">Assigned on</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {filteredAssignments.map((a) => (
                  <tr key={a.id} className="hover:bg-muted/20 transition-colors">
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="border-gold/30 h-8 w-8 border">
                          <AvatarFallback className="bg-gradient-emerald text-xs font-semibold text-white">
                            {initials(a.employee_name || "U")}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="font-semibold">{a.employee_name}</div>
                          <div className="text-muted-foreground text-xs font-normal">{a.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-xs font-medium">{a.company_name}</td>
                    <td className="p-3">
                      <Badge
                        variant="outline"
                        className="border-primary/30 bg-primary/10 text-primary text-xs font-medium"
                      >
                        {a.role_name}
                      </Badge>
                    </td>
                    <td className="text-muted-foreground p-3 text-xs">
                      {a.all_branches ? "All branches" : (a.branch_names ?? []).join(", ")}
                    </td>
                    <td className="text-muted-foreground p-3 text-xs">
                      {a.created_at ? new Date(a.created_at).toLocaleDateString() : "—"}
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive h-7 w-7"
                        title="Revoke role assignment"
                        onClick={() => setRevokeTarget(a)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
          onEscapeKeyDown={(e) => {
            if (!empListOpen) return;
            e.preventDefault(); // Escape closes the employee list first, not the dialog.
            setEmpListOpen(false);
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="text-primary h-5 w-5" /> Assign Role to Employee
            </DialogTitle>
            <DialogDescription>
              Choose the employee, the role and, optionally, the branches it applies to.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {isSuper && (
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5 text-xs font-medium">
                  <Building2 className="text-primary h-3.5 w-3.5" /> Company{" "}
                  <span className="text-destructive">*</span>
                </Label>
                {/* The company is the one chosen in the header switcher; it is sent as company_id. */}
                <div className="bg-muted/40 rounded-md border px-3 py-2 text-xs font-medium">
                  {companyName || "No company selected"}
                </div>
                <FieldError name="company_id" />
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Employee <span className="text-destructive">*</span>
              </Label>
              {/* Drawn inside the dialog (no portal), so the list scrolls and the search box keeps the focus. */}
              <div
                className="relative"
                onBlur={(e) => {
                  if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setEmpListOpen(false);
                }}
              >
                <button
                  type="button"
                  className="border-input bg-background flex h-9 w-full items-center justify-between gap-2 rounded-md border px-3 text-left text-xs disabled:cursor-not-allowed disabled:opacity-50"
                  aria-haspopup="listbox"
                  aria-expanded={empListOpen}
                  disabled={needsCompany}
                  onClick={() => setEmpListOpen((v) => !v)}
                >
                  <span className={chosenEmp ? "truncate" : "text-muted-foreground truncate"}>
                    {chosenEmp
                      ? employeeLabel(chosenEmp)
                      : needsCompany
                        ? "Select a company first"
                        : "Choose an employee..."}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                </button>

                {empListOpen && !needsCompany && (
                  <div className="bg-popover text-popover-foreground absolute top-full right-0 left-0 z-50 mt-1 rounded-md border shadow-md">
                    <div className="flex gap-2 border-b p-2">
                      <Input
                        autoFocus
                        placeholder="Search by name, code or email..."
                        aria-label="Search employee"
                        value={empQuery}
                        onChange={(e) => {
                          if (e.target.value) setEmpQuery(e.target.value);
                          else clearEmpSearch();
                        }}
                        onKeyDown={(e) => {
                          if (e.key !== "Enter") return;
                          e.preventDefault();
                          searchEmployees();
                        }}
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onMouseDown={(ev) => ev.preventDefault()} // keep focus, or the list closes before the click
                        onClick={searchEmployees}
                        disabled={empSearching || !empQuery.trim()}
                      >
                        {empSearching ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Search className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Search
                      </Button>
                    </div>
                    <div role="listbox" aria-label="Employees" className="max-h-52 overflow-y-auto p-1">
                      {listed.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          role="option"
                          aria-selected={String(e.id) === empId}
                          className="hover:bg-accent focus:bg-accent flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-xs outline-none"
                          onMouseDown={(ev) => ev.preventDefault()} // keep focus, or the list closes before the click
                          onClick={() => chooseEmployee(e)}
                        >
                          <span>{employeeLabel(e)}</span>
                          {String(e.id) === empId && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      ))}
                      {listed.length === 0 && (
                        <p className="text-muted-foreground px-2 py-1.5 text-xs">
                          {empResults ? "No employee matches your search." : "No employees found."}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <FieldError name="employee_id" />
            </div>

            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5 text-xs font-medium">
                <ShieldCheck className="text-primary h-3.5 w-3.5" /> Role <span className="text-destructive">*</span>
              </Label>
              <Select value={roleId} onValueChange={setRoleId} disabled={needsCompany}>
                <SelectTrigger className="text-xs">
                  <SelectValue placeholder="Select role..." />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={String(r.id)} className="text-xs">
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError name="role_id" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-1.5 text-xs font-medium">
                  <MapPin className="text-primary h-3.5 w-3.5" /> Branches{" "}
                  <span className="text-muted-foreground text-[11px] font-normal">
                    (Optional — none selected means all branches)
                  </span>
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-[10px]"
                  onClick={() => setBranchIds({})}
                >
                  Clear
                </Button>
              </div>
              <div className="bg-muted/20 grid max-h-40 grid-cols-1 gap-2 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2">
                {branchOptions.length === 0 && (
                  <span className="text-muted-foreground text-xs">
                    No branches for this company. The role will apply company-wide.
                  </span>
                )}
                {branchOptions.map((b) => (
                  <label
                    key={b.id}
                    className="hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded p-1 text-xs"
                  >
                    <Checkbox
                      checked={Boolean(branchIds[b.id])}
                      onCheckedChange={(val) => setBranchIds((prev) => ({ ...prev, [b.id]: Boolean(val) }))}
                    />
                    <span className="truncate">{b.name}</span>
                  </label>
                ))}
              </div>
              <FieldError name="branch_ids" />
            </div>
          </div>

          <DialogFooter className="border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-gradient-emerald shadow-premium text-xs text-white"
              onClick={handleAssign}
              disabled={submitting || !empId || !roleId}
            >
              {submitting ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="mr-1.5 h-3.5 w-3.5" />
              )}
              Assign Role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={revokeTarget !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRevokeTarget(null);
        }}
        title="Revoke role?"
        description={`Are you sure you want to revoke "${revokeTarget?.role_name ?? ""}" from ${revokeTarget?.employee_name ?? ""}?`}
        confirmLabel="Revoke"
        onConfirm={confirmRevoke}
      />
    </div>
  );
}

export default UserAssignmentTab;
