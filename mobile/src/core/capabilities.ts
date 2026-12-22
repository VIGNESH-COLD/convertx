import { CapabilitiesResponse, CategoryItem, FormatInfo, PopularConversion, SmartPreset, SpecialTool } from "@/types/api";

/**
 * Bundled single source of truth for ConvertX on-device capabilities.
 * Every conversion pair listed in LOCAL_CONVERSION_MATRIX MUST have a real
 * working on-device implementation in src/services/localConverters/.
 */
export const FORMAT_INFO: Record<string, FormatInfo> = {
  // Documents & Text
  pdf: { category: "document", name: "PDF", mime: "application/pdf", ext: ".pdf" },
  txt: { category: "document", name: "Plain Text", mime: "text/plain", ext: ".txt" },
  html: { category: "document", name: "HTML", mime: "text/html", ext: ".html" },
  md: { category: "document", name: "Markdown", mime: "text/markdown", ext: ".md" },
  xlsx: {
    category: "document",
    name: "Excel (XLSX)",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ext: ".xlsx",
  },
  csv: { category: "document", name: "CSV", mime: "text/csv", ext: ".csv" },
  // Images
  jpg: { category: "image", name: "JPEG", mime: "image/jpeg", ext: ".jpg" },
  png: { category: "image", name: "PNG", mime: "image/png", ext: ".png" },
  webp: { category: "image", name: "WebP", mime: "image/webp", ext: ".webp" },
  gif: { category: "image", name: "GIF", mime: "image/gif", ext: ".gif" },
  bmp: { category: "image", name: "BMP", mime: "image/bmp", ext: ".bmp" },
  heic: { category: "image", name: "HEIC", mime: "image/heic", ext: ".heic" },
  svg: { category: "image", name: "SVG", mime: "image/svg+xml", ext: ".svg" },
  // Archives
  zip: { category: "archive", name: "ZIP", mime: "application/zip", ext: ".zip" },
  // Data / Other
  json: { category: "other", name: "JSON", mime: "application/json", ext: ".json" },
  xml: { category: "other", name: "XML", mime: "application/xml", ext: ".xml" },
  // Cloud-optional media formats (surfaced only when Cloud backend is connected)
  docx: {
    category: "document",
    name: "Word (DOCX)",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: ".docx",
  },
  mp4: { category: "video", name: "MP4", mime: "video/mp4", ext: ".mp4" },
  mp3: { category: "audio", name: "MP3", mime: "audio/mpeg", ext: ".mp3" },
};

export const EXTENSION_ALIASES: Record<string, string> = {
  jpeg: "jpg",
  jpe: "jpg",
  htm: "html",
  markdown: "md",
  text: "txt",
  log: "txt",
  heif: "heic",
  xls: "xlsx",
};

/**
 * Strictly supported 100% on-device conversions (Phase 1).
 * No fake buttons or unsupported target formats!
 */
export const LOCAL_CONVERSION_MATRIX: Record<string, string[]> = {
  // Images (expo-image-manipulator + expo-print)
  jpg: ["png", "webp", "pdf"],
  png: ["jpg", "webp", "pdf"],
  webp: ["jpg", "png", "pdf"],
  bmp: ["jpg", "png", "webp", "pdf"],
  heic: ["jpg", "png", "webp", "pdf"],
  gif: ["png", "jpg", "webp", "pdf"],
  // Documents & Text (marked + SheetJS + expo-print)
  md: ["html", "pdf", "txt"],
  txt: ["html", "pdf"],
  html: ["pdf", "txt"],
  xlsx: ["csv", "json", "txt", "html", "pdf"],
  csv: ["xlsx", "json", "xml", "html", "pdf", "txt"],
  // Data (fast-xml-parser + SheetJS)
  json: ["csv", "xml", "xlsx", "txt"],
  xml: ["json", "csv", "txt"],
};

export const LOCAL_LIMITATIONS: Record<string, string> = {
  "heic->jpg": "Decoding depends on Android OS version (native HEIC decoding on Android 10+).",
  "gif->png": "Exports the first frame as a static PNG image.",
  "gif->jpg": "Exports the first frame as a static JPEG image on a white background.",
  "xlsx->pdf": "Renders the active worksheet as a clean HTML table PDF on-device.",
  "csv->pdf": "Renders up to 500 rows cleanly as a paginated PDF table on-device.",
  "html->pdf": "Uses the phone's native print engine; external remote images require internet.",
  "xlsx->json": "Exports the first worksheet using row 1 as column headers.",
};

export const LOCAL_PRESETS: SmartPreset[] = [
  { id: "high_quality", label: "High Quality", description: "Best clarity, larger file" },
  { id: "balanced", label: "Balanced", description: "Recommended quality & speed" },
  { id: "small_size", label: "Small File", description: "Compact size for sharing" },
];

export const LOCAL_CATEGORIES: CategoryItem[] = [
  {
    id: "image",
    title: "Images",
    subtitle: "JPG, PNG, WebP, HEIC → PDF",
    icon: "image",
    color: "#00C2A8",
    formats: ["jpg", "png", "webp", "heic", "bmp", "gif"],
  },
  {
    id: "document",
    title: "Documents",
    subtitle: "MD, HTML, TXT, XLSX, CSV → PDF",
    icon: "file-text",
    color: "#6C63FF",
    formats: ["md", "html", "txt", "xlsx", "csv"],
  },
  {
    id: "other",
    title: "Data & QR",
    subtitle: "JSON ↔ CSV ↔ XML, QR SVG",
    icon: "code",
    color: "#8B5CF6",
    formats: ["json", "xml", "csv"],
  },
  {
    id: "archive",
    title: "Archives",
    subtitle: "Create & Extract ZIP offline",
    icon: "archive",
    color: "#3B82F6",
    formats: ["zip"],
  },
  {
    id: "video",
    title: "Videos",
    subtitle: "Phase 2: Hardware Media3",
    icon: "film",
    color: "#F59E0B",
    formats: ["mp4"],
  },
  {
    id: "audio",
    title: "Audio",
    subtitle: "Phase 2: Native MediaCodec",
    icon: "music",
    color: "#EC4899",
    formats: ["mp3"],
  },
];

export const LOCAL_POPULAR: PopularConversion[] = [
  { id: "jpg-webp", source: "jpg", target: "webp", label: "JPG to WebP", category: "image" },
  { id: "png-jpg", source: "png", target: "jpg", label: "PNG to JPG", category: "image" },
  { id: "jpg-pdf", source: "jpg", target: "pdf", label: "Image to PDF", category: "image" },
  { id: "xlsx-csv", source: "xlsx", target: "csv", label: "Excel to CSV", category: "document" },
  { id: "csv-xlsx", source: "csv", target: "xlsx", label: "CSV to Excel", category: "document" },
  { id: "md-pdf", source: "md", target: "pdf", label: "Markdown to PDF", category: "document" },
  { id: "md-html", source: "md", target: "html", label: "Markdown to HTML", category: "document" },
  { id: "json-csv", source: "json", target: "csv", label: "JSON to CSV", category: "other" },
  { id: "csv-json", source: "csv", target: "json", label: "CSV to JSON", category: "other" },
  { id: "xml-json", source: "xml", target: "json", label: "XML to JSON", category: "other" },
  { id: "json-xml", source: "json", target: "xml", label: "JSON to XML", category: "other" },
  { id: "html-pdf", source: "html", target: "pdf", label: "HTML to PDF", category: "document" },
];

export const LOCAL_TOOLS: SpecialTool[] = [
  {
    id: "images_to_pdf",
    title: "Images to PDF",
    description: "Combine one or more photos into a single PDF offline",
    category: "pdf",
    multiple: true,
    accepted: ["jpg", "png", "webp", "bmp", "heic"],
    output: "pdf",
    icon: "file-plus",
  },
  {
    id: "image_compress",
    title: "Compress Image",
    description: "Shrink JPG, PNG, or WebP size right on your phone",
    category: "image",
    multiple: false,
    accepted: ["jpg", "png", "webp"],
    output: "jpg",
    icon: "zap",
  },
  {
    id: "qr_generate",
    title: "QR Code Generator",
    description: "Create crisp vector SVG QR codes instantly offline",
    category: "utility",
    multiple: false,
    accepted: [],
    output: "svg",
    icon: "grid",
  },
  {
    id: "archive_create",
    title: "Create ZIP Archive",
    description: "Bundle multiple files into a single ZIP on-device",
    category: "archive",
    multiple: true,
    accepted: ["*"],
    output: "zip",
    icon: "package",
  },
  {
    id: "archive_extract",
    title: "Extract ZIP Info",
    description: "Safely unpack a ZIP archive with bomb protection",
    category: "archive",
    multiple: false,
    accepted: ["zip"],
    output: "txt",
    icon: "folder-open",
  },
  {
    id: "text_to_pdf",
    title: "Text / MD to PDF",
    description: "Paste notes or Markdown and export a styled PDF",
    category: "pdf",
    multiple: false,
    accepted: [],
    output: "pdf",
    icon: "file-text",
  },
];

export const LOCAL_CAPABILITIES: CapabilitiesResponse = {
  formats: FORMAT_INFO,
  matrix: LOCAL_CONVERSION_MATRIX,
  categories: LOCAL_CATEGORIES,
  popular: LOCAL_POPULAR,
  tools: LOCAL_TOOLS,
  presets: LOCAL_PRESETS,
  limitations: LOCAL_LIMITATIONS,
  offline_pairs: Object.entries(LOCAL_CONVERSION_MATRIX).flatMap(([source, targets]) =>
    targets.map((target) => ({ source, target }))
  ),
  video_resolutions: [
    { id: "original", label: "Original", width: null, height: null },
    { id: "360p", label: "360p", width: 640, height: 360 },
    { id: "480p", label: "480p", width: 854, height: 480 },
    { id: "720p", label: "720p HD", width: 1280, height: 720 },
    { id: "1080p", label: "1080p Full HD", width: 1920, height: 1080 },
    { id: "1440p", label: "1440p 2K", width: 2560, height: 1440 },
    { id: "4k", label: "4K UHD", width: 3840, height: 2160 },
  ],
  aspect_ratios: ["original", "16:9", "9:16", "4:3", "1:1", "21:9"],
};

export function normalizeFormat(fmt: string): string {
  const cleaned = (fmt || "").trim().toLowerCase().replace(/^\./, "");
  return EXTENSION_ALIASES[cleaned] || cleaned;
}

export function getLocalCompatibleTargets(sourceFormat: string): string[] {
  const norm = normalizeFormat(sourceFormat);
  return LOCAL_CONVERSION_MATRIX[norm] ? [...LOCAL_CONVERSION_MATRIX[norm]] : [];
}

export function getLocalLimitation(source: string, target: string): string | null {
  const key = `${normalizeFormat(source)}->${normalizeFormat(target)}`;
  return LOCAL_LIMITATIONS[key] || null;
}

export function getLocalFormatInfo(fmt: string): FormatInfo {
  const norm = normalizeFormat(fmt);
  return (
    FORMAT_INFO[norm] || {
      category: "other",
      name: norm.toUpperCase(),
      mime: "application/octet-stream",
      ext: `.${norm}`,
    }
  );
}
