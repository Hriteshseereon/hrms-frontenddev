// Expenses — asset costs, paid reimbursements and settled tours in one place, with their bills. Nothing is entered
// here: each line comes from the module that owns it.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, IndianRupee, Search } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { expenseApi } from "@/api/expenseApi";
import { useScreenActions } from "@/features/auth/data/module-access";
import { exportReportPdf } from "@/lib/export-utils";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;
const SOURCES = { asset: "Assets", reimbursement: "Reimbursements", tour: "Tours & Travel" };
const EMPTY = { from: "", to: "", source: "", branch_id: "", department: "", search: "" };

const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value ?? 0);
const day = (value) =>
  new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  return typeof detail === "string" && detail ? detail : fallback;
};
/** The filters as query parameters; empty ones are left out. */
const query = (filters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

function Filter({ label, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-muted-foreground text-xs">{label}</Label>
      {children}
    </div>
  );
}

function Pick({ value, onChange, all, items }) {
  return (
    <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{all}</SelectItem>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Expenses() {
  const access = useScreenActions("expense.expenses.expense-register");
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const latest = useRef(0); // only the newest request may update the screen

  const set = (key) => (value) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };

  const load = useCallback(async () => {
    const call = ++latest.current;
    try {
      const next = await expenseApi.list({ ...query(filters), page, page_size: PAGE_SIZE });
      if (call !== latest.current) return;
      setData(next);
      setError("");
    } catch (e) {
      if (call !== latest.current) return;
      setData(null);
      setError(errorText(e, "Could not load the expenses."));
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = setTimeout(load, 250); // lets the search box finish typing
    return () => clearTimeout(timer);
  }, [load]);

  const openBill = (line, index) =>
    expenseApi.openBill(line.source, line.id, index).catch(() => toast.error("Could not open the bill."));

  const exportPdf = async () => {
    try {
      const all = await expenseApi.list({ ...query(filters), page: 1, page_size: 2000 });
      if (all.total > all.items.length) toast.warning(`Only the first ${all.items.length} lines are in the PDF.`);
      exportReportPdf({
        title: "Expenses",
        subtitle: `${filters.from ? day(filters.from) : "Start"} to ${filters.to ? day(filters.to) : "today"}`,
        summary: [
          { label: "Total", value: money(all.totals.all) },
          ...Object.entries(SOURCES).map(([key, label]) => ({ label, value: money(all.totals[key]) })),
        ],
        columns: ["Date", "Type", "Reference", "Details", "Person / vendor", "Department", "Branch", "Amount"],
        rows: all.items.map((l) => [
          day(l.date),
          SOURCES[l.source],
          l.ref,
          l.title,
          l.person ?? "—",
          l.department ?? "—",
          l.branch ?? "—",
          money(l.amount),
        ]),
      });
    } catch (e) {
      toast.error(errorText(e, "Could not export the expenses."));
    }
  };

  const totals = data?.totals;
  const cards = [["", "Total spend", totals?.all], ...Object.entries(SOURCES).map(([k, label]) => [k, label, totals?.[k]])];
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const rows = data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <IndianRupee className="text-primary h-6 w-6" /> Expenses
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Asset costs, paid reimbursements and settled tours, with their bills.
          </p>
        </div>
        {access.can("Export") && (
          <Button variant="outline" size="sm" disabled={!data?.total} onClick={exportPdf}>
            <Download className="h-4 w-4" /> PDF
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map(([key, label, value]) => (
          <button key={label} type="button" aria-pressed={filters.source === key} onClick={() => set("source")(key)}>
            <Card className={cn("shadow-card text-left", filters.source === key && "border-primary")}>
              <CardContent className="p-4">
                <div className="text-muted-foreground text-xs">{label}</div>
                <div className="text-xl font-bold tabular-nums">{money(value)}</div>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>
      {!!totals?.estimated && (
        <p className="text-muted-foreground text-xs">
          Not counted above: {money(totals.estimated)} of assets that have only an estimated cost.
        </p>
      )}

      <Card className="shadow-card">
        <CardContent className="space-y-4 p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Filter label="From">
              <Input type="date" value={filters.from} max={filters.to} onChange={(e) => set("from")(e.target.value)} />
            </Filter>
            <Filter label="To">
              <Input type="date" value={filters.to} min={filters.from} onChange={(e) => set("to")(e.target.value)} />
            </Filter>
            <Filter label="Branch">
              <Pick
                value={filters.branch_id}
                onChange={set("branch_id")}
                all="All branches"
                items={(data?.filters.branches ?? []).map((b) => ({ value: b.id, label: b.name }))}
              />
            </Filter>
            <Filter label="Department">
              <Pick
                value={filters.department}
                onChange={set("department")}
                all="All departments"
                items={(data?.filters.departments ?? []).map((d) => ({ value: d, label: d }))}
              />
            </Filter>
            <Filter label="Search">
              <div className="relative">
                <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-4 w-4" />
                <Input
                  className="pl-8"
                  maxLength={100}
                  value={filters.search}
                  onChange={(e) => set("search")(e.target.value)}
                  placeholder="Reference, name or detail"
                />
              </div>
            </Filter>
          </div>

          {error && <p className="text-destructive text-sm">{error}</p>}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs tracking-wider uppercase">
                <tr>
                  {["Date", "Type", "Details", "Person / vendor", "Department · Branch", "Bills"].map((h) => (
                    <th key={h} className="p-3 text-left">
                      {h}
                    </th>
                  ))}
                  <th className="p-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {data && !rows.length && (
                  <tr>
                    <td colSpan={7} className="text-muted-foreground p-8 text-center">
                      No expenses found.
                    </td>
                  </tr>
                )}
                {rows.map((line) => (
                  <tr key={`${line.source}-${line.id}`} className="hover:bg-muted/30">
                    <td className="p-3 whitespace-nowrap">{day(line.date)}</td>
                    <td className="p-3">
                      <Badge variant="outline" className="whitespace-nowrap">
                        {SOURCES[line.source]}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <div className="font-mono text-xs">{line.ref}</div>
                      <div className="max-w-72 truncate" title={line.title}>
                        {line.title}
                      </div>
                    </td>
                    <td className="p-3">{line.person ?? "—"}</td>
                    <td className="p-3 text-xs">
                      {line.department ?? "—"} · {line.branch ?? "—"}
                    </td>
                    <td className="p-3">
                      {line.files.length ? (
                        <div className="flex flex-wrap gap-1">
                          {line.files.map((file) => (
                            <Button
                              key={file.index}
                              size="sm"
                              variant="outline"
                              className="h-7"
                              title={file.name}
                              onClick={() => openBill(line, file.index)}
                            >
                              <FileText className="h-3.5 w-3.5" /> {file.index + 1}
                            </Button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </td>
                    <td className="p-3 text-right font-medium whitespace-nowrap tabular-nums">
                      {line.amount || !line.estimated ? (
                        money(line.amount)
                      ) : (
                        <span className="text-muted-foreground font-normal">Est. {money(line.estimated)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="text-muted-foreground flex items-center justify-end gap-2 text-xs">
              Page {page} of {pages}
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8"
                aria-label="Next page"
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default Expenses;
