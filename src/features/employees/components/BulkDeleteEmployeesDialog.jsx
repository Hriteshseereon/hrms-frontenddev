import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteEmployee } from "@/api/employeeApi";
import { companyAdminErrorMessage } from "@/features/employees/data/companyAdmin";

/**
 * Confirm card for deleting the selected employees. `employees` is the list of rows (empty / null = closed).
 * Each one goes through the same single-delete call, so the server's rules (admins only, not your own record,
 * not another admin account) apply to every row. `onDone(deleted, failed)` receives the rows that went and the
 * ones that did not.
 */
export function BulkDeleteEmployeesDialog({ employees, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const list = employees ?? [];

  const confirm = async () => {
    if (!list.length || busy) return;
    setBusy(true);
    const deleted = [];
    const failed = [];
    for (const emp of list) {
      try {
        await deleteEmployee(emp.id);
        deleted.push(emp);
      } catch (error) {
        failed.push({ emp, message: companyAdminErrorMessage(error, "Could not delete the employee.") });
      }
    }
    setBusy(false);
    if (deleted.length) toast.success(`${deleted.length} employee${deleted.length === 1 ? "" : "s"} deleted`);
    if (failed.length) {
      toast.error(
        `${failed.length} could not be deleted: ${failed
          .slice(0, 3)
          .map((f) => `${f.emp.name || f.emp.id} (${f.message})`)
          .join("; ")}${failed.length > 3 ? "…" : ""}`,
        { duration: 10000 },
      );
    }
    onClose();
    onDone?.(deleted, failed.map((f) => f.emp));
  };

  return (
    <AlertDialog open={list.length > 0} onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Delete {list.length} employee{list.length === 1 ? "" : "s"}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the selected employees, their sign-in accounts and everything recorded
            against them: attendance, leave, payroll, documents and cases. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="text-muted-foreground max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs">
          {list.map((e) => (
            <li key={e.id}>
              {e.name || e.work_email || e.id}
              {e.employee_code ? ` (${e.employee_code})` : ""}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={busy} data-testid="bulk-delete-employees-confirm">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Delete {list.length}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
