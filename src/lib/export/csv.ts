/**
 * CSV（Excel でそのまま開けるよう、UTF-8 の BOM 付き・CRLF・必要な値だけ "" で囲む）。
 * 画面にも DB にも依存しない。
 */
function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s: string;
  if (value instanceof Date) s = value.toISOString();
  else if (typeof value === "object") s = JSON.stringify(value);
  else s = String(value);
  // 数式として解釈されないように（CSV インジェクション対策）
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const lines = [columns.map(cell).join(",")];
  for (const row of rows) lines.push(columns.map((c) => cell(row[c])).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
