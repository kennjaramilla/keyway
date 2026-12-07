export type CsvCell = string | number;

// Spreadsheets run cells starting with these as formulas, so text cells get a leading quote.
const FORMULA_START = /^[=+\-@\t\r]/;

function escapeCell(cell: CsvCell) {
  if (typeof cell === "number") return String(cell);
  const text = FORMULA_START.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** RFC 4180 CSV: a header row, then one line per row, CRLF line endings. */
export function toCsv(columns: string[], rows: CsvCell[][]) {
  return [columns, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}

/** "Request volume, last 7 days" -> "keyway-request-volume-last-7-days.csv" */
export function csvFileName(title: string) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `keyway-${slug || "export"}.csv`;
}
