/**
 * Lightweight on-device offline conversion helpers for text & structured data formats
 * that can execute instantaneously without network round-trips.
 */

export function canConvertOffline(source: string, target: string): boolean {
  const pair = `${source.toLowerCase()}->${target.toLowerCase()}`;
  return ["json->csv", "csv->json", "md->html", "txt->html"].includes(pair);
}

export function convertJsonToCsvOffline(jsonText: string): string {
  const parsed = JSON.parse(jsonText);
  const rows: Record<string, unknown>[] = Array.isArray(parsed) ? parsed : [parsed];
  const keys = Array.from(new Set(rows.flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : []))));
  const esc = (v: unknown) => {
    const s = typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.map(esc).join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
}

export function convertCsvToJsonOffline(csvText: string): string {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return "[]";
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  const headers = splitLine(lines[0]);
  const records = lines.slice(1).map((ln) => {
    const vals = splitLine(ln);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? "";
    });
    return obj;
  });
  return JSON.stringify(records, null, 2);
}

export function convertMarkdownToHtmlOffline(md: string, title = "Document"): string {
  let html = md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h1>$1</h1>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\n\n/g, "</p><p>");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title></head><body><p>${html}</p></body></html>`;
}
