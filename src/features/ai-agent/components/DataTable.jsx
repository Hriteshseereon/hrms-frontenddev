import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download } from "lucide-react";
import { downloadCsv, downloadExcel } from "../utils/export";

const compare = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** A table from an answer: sortable columns and CSV / Excel export. */
export function DataTable({ headers, rows }) {
  const [sort, setSort] = useState(null); // { column, dir }
  const sorted = useMemo(() => {
    if (!sort) return rows;
    return [...rows].sort((a, b) => compare(a[sort.column] ?? "", b[sort.column] ?? "") * sort.dir);
  }, [rows, sort]);

  const toggle = (column) =>
    setSort((s) =>
      s?.column === column ? (s.dir === 1 ? { column, dir: -1 } : null) : { column, dir: 1 },
    );

  return (
    <div className="my-2 overflow-hidden rounded-lg border">
      <div className="max-h-80 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className={headers.some(Boolean) ? "bg-muted sticky top-0" : "sr-only"}>
            <tr>
              {headers.map((header, column) => {
                const active = sort?.column === column;
                const Icon = active ? (sort.dir === 1 ? ArrowUp : ArrowDown) : ChevronsUpDown;
                return (
                  <th
                    key={column}
                    scope="col"
                    aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                    className="border-b px-2 py-1.5 font-semibold whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => toggle(column)}
                      className="inline-flex items-center gap-1"
                    >
                      {header}
                      <Icon aria-hidden className="size-3 opacity-60" />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row, i) => (
              <tr key={i} className="even:bg-muted/40 border-b last:border-0">
                {headers.map((_, column) => (
                  <td key={column} className="px-2 py-1.5 align-top">
                    {row[column]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-muted-foreground flex items-center justify-end gap-3 border-t px-2 py-1 text-[11px]">
        <span className="mr-auto">
          {rows.length} row{rows.length === 1 ? "" : "s"}
        </span>
        <button
          type="button"
          className="hover:text-foreground inline-flex items-center gap-1"
          onClick={() => downloadCsv(headers, rows)}
        >
          <Download aria-hidden className="size-3" /> CSV
        </button>
        <button
          type="button"
          className="hover:text-foreground inline-flex items-center gap-1"
          onClick={() => downloadExcel(headers, rows)}
        >
          <Download aria-hidden className="size-3" /> Excel
        </button>
      </div>
    </div>
  );
}
