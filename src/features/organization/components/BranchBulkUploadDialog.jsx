// Bulk upload of branches for one company from an Excel file (.xlsx / .xls).
//
// Flow: choose file -> rows are checked in the browser and shown with any errors -> "Create" sends the valid rows in one
// POST /super-admin/branches/bulk call (each row is checked and saved on its own server-side),
// and shows which rows were created and which failed (with the server's reason).
// Branch admin logins are not created here: the password is shown once per admin, so add them from the branch.
import { useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Upload, Download, FileSpreadsheet, AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import Branch_api from "@/api/branch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";

const COLUMNS = [
  "Branch Name", "Branch Code", "Branch Head", "Street Address", "City", "State", "PIN Code",
  "Headquarters", "Status",
];
const REQUIRED = ["Branch Name"];
const MAX_FILE_MB = 5;
const MAX_ROWS = 500;

const keyOf = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIASES = {
  "Branch Name": ["name", "branch"],
  "Branch Code": ["code"],
  "Branch Head": ["head", "branchheadlead", "manager", "managername"],
  "Street Address": ["address"],
  "PIN Code": ["pincode", "pin", "zip", "postalcode"],
  Headquarters: ["headquarterslocation", "hq", "headoffice", "isheadquarters"],
};
const columnKey = (row, col) => [keyOf(col), ...(ALIASES[col] ?? [])].find((k) => k in row) ?? keyOf(col);
const text = (v) => String(v ?? "").trim();

function isExcelBinary(buffer) {
  const b = new Uint8Array(buffer.slice(0, 4));
  return (b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0);
}

const autoCode = (company, i) =>
  `BR-${(company?.code || "HQ").slice(0, 4)}-${(Date.now() + i).toString().slice(-5)}`.toUpperCase();

function validateRows(rawRows, company) {
  const seen = new Map();
  let hqSeen = false;
  return rawRows.map((raw, i) => {
    const get = (c) => raw[columnKey(raw, c)];
    const errors = [];
    const name = text(get("Branch Name"));
    const code = (text(get("Branch Code")) || autoCode(company, i)).toUpperCase();
    const hqText = keyOf(get("Headquarters"));
    const isHq = ["yes", "y", "true", "1"].includes(hqText);
    const statusText = keyOf(get("Status"));
    const status = statusText === "inactive" ? "inactive" : "active";
    const pincode = text(get("PIN Code"));

    if (!name) errors.push("Branch name is required");
    if (hqText && !["yes", "y", "true", "1", "no", "n", "false", "0"].includes(hqText))
      errors.push("Headquarters must be Yes or No");
    if (statusText && !["active", "inactive"].includes(statusText)) errors.push("Status must be Active or Inactive");
    if (pincode && !/^\d{4,10}$/.test(pincode)) errors.push("PIN code must be digits only");
    if (seen.has(code)) errors.push(`Branch code repeated (first on row ${seen.get(code)})`);
    else seen.set(code, i + 2);
    if (isHq && hqSeen) errors.push("Only one branch can be the headquarters");
    if (isHq) hqSeen = true;

    return {
      rowNo: i + 2, name, code, head: text(get("Branch Head")), address: text(get("Street Address")),
      city: text(get("City")), state: text(get("State")), pincode, isHq, status, errors,
    };
  });
}

async function parseBranchExcel(file, company) {
  if (!file) throw new Error("Choose an Excel file");
  if (!/\.(xlsx|xls)$/i.test(file.name)) throw new Error("Only Excel files (.xlsx or .xls) can be uploaded");
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`File is larger than ${MAX_FILE_MB} MB`);
  const buffer = await file.arrayBuffer();
  if (!isExcelBinary(buffer)) throw new Error("This is not a valid Excel file. Please upload a .xlsx or .xls file");
  const wb = XLSX.read(buffer, { cellDates: true });
  const json = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
  const raw = json
    .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [keyOf(k), v])))
    .filter((r) => Object.values(r).some((v) => text(v) !== ""));
  if (!raw.length) throw new Error("No data rows found in the first sheet");
  const missing = REQUIRED.filter((c) => !(columnKey(raw[0], c) in raw[0]));
  if (missing.length) throw new Error(`Missing column(s) in row 1: ${missing.join(", ")}`);
  if (raw.length > MAX_ROWS) throw new Error(`Maximum ${MAX_ROWS} rows per upload`);
  return validateRows(raw, company);
}

export function downloadBranchTemplate() {
  const sample = [
    ["Bhubaneswar HQ", "BR-BBSR-01", "Anil Kumar", "Plot 12, Infocity", "Bhubaneswar", "Odisha", "751024", "Yes", "Active"],
    ["Keonjhar Mine Site", "", "Gita Behera", "Main Road", "Keonjhar", "Odisha", "758001", "No", "Active"],
  ];
  const ws = XLSX.utils.aoa_to_sheet([COLUMNS, ...sample]);
  ws["!cols"] = COLUMNS.map((c) => ({ wch: Math.max(c.length + 4, 18) }));
  // PIN codes stay text so Excel keeps leading zeros.
  const notes = XLSX.utils.aoa_to_sheet([
    ["How to fill"],
    ["Row 1 is the header: do not rename it. Replace the two sample rows with your branches."],
    ["Required: Branch Name. Branch Code is generated when left blank and must be unique."],
    ["Headquarters: Yes or No (only one Yes). Status: Active or Inactive (blank = Active)."],
    ["PIN Code: digits only; format the column as Text."],
  ]);
  notes["!cols"] = [{ wch: 100 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Branches");
  XLSX.utils.book_append_sheet(wb, notes, "How to fill");
  XLSX.writeFile(wb, "branch_upload_template.xlsx");
}

function errorText(error) {
  const d = error?.response?.data?.detail ?? error?.response?.data?.message;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => x?.msg ?? JSON.stringify(x)).join("; ");
  return error?.message || "Could not create the branch";
}

export function BranchBulkUploadDialog({ company, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState(null); // Map rowNo -> { ok, message }

  const validRows = rows.filter((r) => !r.errors.length);
  const errorRows = rows.filter((r) => r.errors.length);
  const created = results ? [...results.values()].filter((r) => r.ok).length : 0;
  const failed = results ? [...results.values()].filter((r) => !r.ok).length : 0;
  const finished = results && created + failed === validRows.length && !running;

  async function readFile(picked) {
    if (!picked) return;
    try {
      const checked = await parseBranchExcel(picked, company);
      setFile(picked);
      setRows(checked);
      setResults(null);
    } catch (error) {
      toast.error(error?.message || "Unable to read this Excel file");
    }
  }

  async function run() {
    // After a partial run, only the rows that failed are tried again.
    const todo = validRows.filter((r) => !results?.get(r.rowNo)?.ok);
    setRunning(true);
    const next = new Map(results ?? []);
    try {
      const res = await Branch_api.bulkCreateBranches({
        company_id: company?.id,
        rows: todo.map((r) => ({
          name: r.name, code: r.code, branch_head: r.head, address: r.address, city: r.city, state: r.state,
          pincode: r.pincode, is_headquarters: r.isHq, status: r.status,
        })),
      });
      const body = res?.data?.data ?? res?.data ?? {};
      (body.results ?? []).forEach((item) => {
        const r = todo[item.row - 1];
        if (!r) return;
        next.set(r.rowNo, item.ok ? { ok: true } : { ok: false, message: (item.errors ?? []).map((e) => e.msg).join("; ") || "Not created" });
      });
    } catch (error) {
      todo.forEach((r) => next.set(r.rowNo, { ok: false, message: errorText(error) }));
    }
    setResults(new Map(next));
    setRunning(false);
    const ok = [...next.values()].filter((x) => x.ok).length;
    if (ok) toast.success(`${ok} branch(es) created`);
    await onDone?.();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !running && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="text-primary h-5 w-5" /> Bulk upload branches — {company?.name}
          </DialogTitle>
          <DialogDescription>
            One row per branch. Row 1 headings: {COLUMNS.join(", ")}. Only Branch Name is required.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground text-xs">No file yet? Download the template, fill it in and upload it.</span>
            <Button type="button" variant="outline" size="sm" disabled={running} onClick={downloadBranchTemplate}>
              <Download className="mr-1 h-4 w-4" /> Download template
            </Button>
          </div>

          <label className="border-border hover:bg-muted/30 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-4">
            <Upload className="text-primary h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold">Choose Excel file</div>
              <div className="text-muted-foreground truncate text-xs">{file?.name || `.xlsx or .xls · max ${MAX_FILE_MB} MB`}</div>
            </div>
            <input
              type="file" className="hidden" disabled={running}
              accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={(e) => { readFile(e.target.files?.[0]); e.currentTarget.value = ""; }}
            />
          </label>

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline">{rows.length} rows</Badge>
                <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">{validRows.length} valid</Badge>
                {errorRows.length > 0 && (
                  <Badge variant="outline" className="border-destructive/30 bg-destructive/10 text-destructive">
                    {errorRows.length} with errors
                  </Badge>
                )}
                {results && <Badge variant="outline">{created} created · {failed} failed</Badge>}
              </div>

              <div className="border-border max-h-[320px] overflow-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-muted-foreground sticky top-0 tracking-wider uppercase">
                    <tr>
                      {["Row", "Name", "Code", "Head", "City", "State", "PIN", "HQ", "Status", "Result"].map((h) => (
                        <th key={h} className="p-2 text-left">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {rows.map((r) => {
                      const res = results?.get(r.rowNo);
                      return (
                        <tr key={r.rowNo} className={r.errors.length || res?.ok === false ? "bg-destructive/5" : ""}>
                          <td className="text-muted-foreground p-2">{r.rowNo}</td>
                          <td className="p-2">{r.name || "—"}</td>
                          <td className="p-2 font-mono">{r.code}</td>
                          <td className="p-2">{r.head || "—"}</td>
                          <td className="p-2">{r.city || "—"}</td>
                          <td className="p-2">{r.state || "—"}</td>
                          <td className="p-2">{r.pincode || "—"}</td>
                          <td className="p-2">{r.isHq ? "Yes" : "No"}</td>
                          <td className="p-2 capitalize">{r.status}</td>
                          <td className="p-2">
                            {r.errors.length ? (
                              <span className="text-destructive flex items-start gap-1">
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{r.errors.join("; ")}
                              </span>
                            ) : res?.ok ? (
                              <span className="text-primary flex items-center gap-1"><CheckCircle2 className="h-4 w-4" /> Created</span>
                            ) : res ? (
                              <span className="text-destructive flex items-start gap-1">
                                <XCircle className="mt-0.5 h-3 w-3 shrink-0" />{res.message}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Ready</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {errorRows.length > 0 && !results && (
            <div className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border p-3 text-xs">
              Rows marked in red will be skipped. Fix them in your file and choose it again, or create the {validRows.length} valid row(s) now.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={running} onClick={onClose}>{finished && !failed ? "Close" : "Cancel"}</Button>
          {!(finished && !failed) && (
            <Button className="bg-gradient-emerald text-white" disabled={!validRows.length || running} onClick={run}>
              {running ? "Creating..." : failed ? `Retry ${failed} failed` : `Create ${validRows.length} branch(es)`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
