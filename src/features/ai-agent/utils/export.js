/** CSV and Excel downloads of a table shown in an answer. */
import * as XLSX from "xlsx";

/** Spreadsheet programs run cells that start like a formula; numbers are left alone. */
export function safeCell(value) {
  const text = String(value ?? "");
  return /^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
}

const sheet = (headers, rows) =>
  XLSX.utils.aoa_to_sheet([headers, ...rows].map((row) => row.map(safeCell)));

function save(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function downloadCsv(headers, rows, name = "hrms-data") {
  const csv = XLSX.utils.sheet_to_csv(sheet(headers, rows));
  save(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
}

export function downloadExcel(headers, rows, name = "hrms-data") {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet(headers, rows), "Data");
  XLSX.writeFile(book, `${name}.xlsx`);
}
