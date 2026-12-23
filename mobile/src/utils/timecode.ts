export function formatTimecode(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms || 0));
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const centis = Math.floor((safeMs % 1000) / 10);
  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
    String(seconds).padStart(2, "0"),
  ].join(":") + `.${String(centis).padStart(2, "0")}`;
}

export function parseTimecodeToSeconds(input: string): number {
  const cleaned = (input || "").trim();
  if (!cleaned) return 0;

  const parts = cleaned.split(":");
  if (parts.length === 3) {
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    const seconds = Number(parts[2]);
    if ([hours, minutes, seconds].some((n) => Number.isNaN(n) || n < 0)) return 0;
    return hours * 3600 + minutes * 60 + seconds;
  }
  if (parts.length === 2) {
    const minutes = Number(parts[0]);
    const seconds = Number(parts[1]);
    if ([minutes, seconds].some((n) => Number.isNaN(n) || n < 0)) return 0;
    return minutes * 60 + seconds;
  }
  const single = Number(cleaned);
  return Number.isNaN(single) || single < 0 ? 0 : single;
}
