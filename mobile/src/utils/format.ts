export function formatBytes(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return "—";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatEta(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || seconds <= 0) return "";
  if (seconds < 60) return `~${Math.ceil(seconds)}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  return `~${mins}m ${secs}s left`;
}

export function formatRelativeDate(iso: string): string {
  try {
    const dt = new Date(iso);
    const diffMs = Date.now() - dt.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay}d ago`;
    return dt.toLocaleDateString();
  } catch {
    return iso;
  }
}

export function getCategoryColor(category: string): string {
  switch (category) {
    case "document":
      return "#16865B"; // Emerald
    case "image":
      return "#116747"; // Deep Emerald
    case "video":
      return "#F28C45"; // Warm Orange
    case "audio":
      return "#C96A24"; // Deep Amber-Orange
    case "archive":
      return "#5F7143"; // Warm Sage Olive
    default:
      return "#D9772B"; // Soft Burnt Orange
  }
}

export function getFormatBadgeLabel(fmt: string): string {
  return (fmt || "FILE").replace(/^\./, "").toUpperCase();
}

export function isPreviewableImage(fmt: string): boolean {
  return ["jpg", "jpeg", "png", "webp", "gif", "bmp", "svg"].includes(
    (fmt || "").toLowerCase()
  );
}

export function isPreviewableText(fmt: string): boolean {
  return ["txt", "csv", "json", "xml", "md", "html"].includes(
    (fmt || "").toLowerCase()
  );
}
