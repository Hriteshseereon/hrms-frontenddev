// Reports > Form XIII: the company's employees (code, name, department, designation) with each one's Form XIII
// (register of workers) as a PDF, the same form as Employees > Form XIII.
// Data: GET /payroll/reports/form-xiii/employees?search= and GET /payroll/reports/form-xiii/{employee_id} (PDF).
import { useEffect, useState } from "react";
import { FileDown, Search } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { payrollRunApi, detailText } from "@/api/payrollRunApi";

/** The error text of a download: a failed blob request carries its JSON body as a Blob. */
async function blobError(e, fallback) {
  const data = e?.response?.data;
  if (data instanceof Blob) {
    try {
      const body = JSON.parse(await data.text());
      if (typeof body?.detail === "string") return body.detail;
    } catch {
      // not JSON: keep the request error
    }
  }
  return detailText(e, fallback);
}

export function FormXiiiPanel() {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      payrollRunApi
        .formXiiiEmployees(search.trim())
        .then((res) => alive && setRows(res?.items ?? []))
        .catch((e) => alive && setError(detailText(e, "Could not load the employees.")))
        .finally(() => alive && setLoading(false));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [search]);

  const download = async (emp) => {
    setBusy(emp.id);
    try {
      await payrollRunApi.downloadFormXiii(emp.id, emp.employee_code);
      toast.success(`Form XIII downloaded for ${emp.name}`);
    } catch (e) {
      toast.error(await blobError(e, "Could not download Form XIII."));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-card">
        <CardContent className="flex flex-wrap items-end gap-4 p-5">
          <div className="relative w-full sm:w-[320px]">
            <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
            <Input
              className="pl-9"
              placeholder="Search by employee code or name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search employees"
            />
          </div>
          <div className="text-muted-foreground text-sm">
            {loading ? "" : `${rows.length} employee${rows.length === 1 ? "" : "s"}`}
          </div>
        </CardContent>
      </Card>
      <Card className="shadow-card overflow-hidden">
        <div className="border-b p-4 text-center font-bold">Form XIII — Register of Workers</div>
        {error && <p className="text-destructive px-4 py-3 text-sm">{error}</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 border-b text-left">
              <tr>
                <th className="w-16 px-4 py-2.5 font-semibold">S.No</th>
                <th className="px-4 py-2.5 font-semibold">Employee Code</th>
                <th className="px-4 py-2.5 font-semibold">Employee Name</th>
                <th className="px-4 py-2.5 font-semibold">Department</th>
                <th className="px-4 py-2.5 font-semibold">Designation</th>
                <th className="px-4 py-2.5 text-right font-semibold">Form XIII</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={6} className="p-4">
                    <Skeleton className="h-16 w-full" />
                  </td>
                </tr>
              )}
              {!loading && !rows.length && !error && (
                <tr>
                  <td colSpan={6} className="text-muted-foreground p-8 text-center">
                    {search.trim() ? "No employee matches the search." : "No employees yet."}
                  </td>
                </tr>
              )}
              {!loading &&
                rows.map((emp, i) => (
                  <tr key={emp.id} className="hover:bg-muted/30 border-b last:border-b-0">
                    <td className="px-4 py-2">{i + 1}</td>
                    <td className="px-4 py-2 font-medium">{emp.employee_code}</td>
                    <td className="px-4 py-2">{emp.name}</td>
                    <td className="px-4 py-2">{emp.department || "-"}</td>
                    <td className="px-4 py-2">{emp.designation || "-"}</td>
                    <td className="px-4 py-2 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === emp.id}
                        onClick={() => download(emp)}
                        aria-label={`Download Form XIII for ${emp.name}`}
                      >
                        <FileDown className="h-4 w-4" />
                        {busy === emp.id ? "Preparing…" : "PDF"}
                      </Button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default FormXiiiPanel;
