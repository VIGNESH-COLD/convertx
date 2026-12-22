import { CapabilitiesResponse, CategoryItem, FormatInfo, PopularConversion, SmartPreset, SpecialTool } from "@/types/api";

/**
 * Bundled single source of truth for ConvertX 100% on-device capabilities (Phases 1–3).
 * Every conversion pair listed in LOCAL_CONVERSION_MATRIX maps to a real working
 * local engine (JS/Expo or native Kotlin Media3 / PDFBox-Android / PdfRenderer / Commons Compress).
 */
export const FORMAT_INFO: Record<string, FormatInfo> = {
  // Documents & Text
  pdf: { category: "document", name: "PDF", mime: "application/pdf", ext: ".pdf" },
  docx: {
    category: "document",
    name: "Word (DOCX)",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: ".docx",
  },
  epub: { category: "document", name: "EPUB", mime: "application/epub+zip", ext: ".epub" },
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
  avif: { category: "image", name: "AVIF", mime: "image/avif", ext: ".avif" },
  gif: { category: "image", name: "GIF", mime: "image/gif", ext: ".gif" },
  bmp: { category: "image", name: "BMP", mime: "image/bmp", ext: ".bmp" },
  ico: { category: "image", name: "ICO", mime: "image/x-icon", ext: ".ico" },
  tiff: { category: "image", name: "TIFF", mime: "image/tiff", ext: ".tiff" },
  heic: { category: "image", name: "HEIC", mime: "image/heic", ext: ".heic" },
  svg: { category: "image", name: "SVG", mime: "image/svg+xml", ext: ".svg" },
  // Video (Hardware Media3 Transformer)
  mp4: { category: "video", name: "MP4", mime: "video/mp4", ext: ".mp4" },
  mov: { category: "video", name: "MOV", mime: "video/quicktime", ext: ".mov" },
  mkv: { category: "video", name: "MKV", mime: "video/x-matroska", ext: ".mkv" },
  webm: { category: "video", name: "WebM", mime: "video/webm", ext: ".webm" },
  avi: { category: "video", name: "AVI", mime: "video/x-msvideo", ext: ".avi" },
  // Audio
  mp3: { category: "audio", name: "MP3", mime: "audio/mpeg", ext: ".mp3" },
  wav: { category: "audio", name: "WAV", mime: "audio/wav", ext: ".wav" },
  aac: { category: "audio", name: "AAC", mime: "audio/aac", ext: ".aac" },
  m4a: { category: "audio", name: "M4A", mime: "audio/mp4", ext: ".m4a" },
  flac: { category: "audio", name: "FLAC", mime: "audio/flac", ext: ".flac" },
  ogg: { category: "audio", name: "OGG", mime: "audio/ogg", ext: ".ogg" },
  // Archives (Apache Commons Compress + XZ)
  zip: { category: "archive", name: "ZIP", mime: "application/zip", ext: ".zip" },
  "7z": { category: "archive", name: "7Z", mime: "application/x-7z-compressed", ext: ".7z" },
  tar: { category: "archive", name: "TAR", mime: "application/x-tar", ext: ".tar" },
  "tar.gz": { category: "archive", name: "TAR.GZ", mime: "application/gzip", ext: ".tar.gz" },
  // Data / Other
  json: { category: "other", name: "JSON", mime: "application/json", ext: ".json" },
  xml: { category: "other", name: "XML", mime: "application/xml", ext: ".xml" },
};

export const EXTENSION_ALIASES: Record<string, string> = {
  jpeg: "jpg",
  jpe: "jpg",
  tif: "tiff",
  htm: "html",
  markdown: "md",
  text: "txt",
  log: "txt",
  heif: "heic",
  xls: "xlsx",
  wave: "wav",
  mpga: "mp3",
  tgz: "tar.gz",
  gz: "tar.gz",
};

/**
 * Strictly supported 100% on-device conversions (Phases 1–3).
 */
export const LOCAL_CONVERSION_MATRIX: Record<string, string[]> = {
  // Images
  jpg: ["png", "webp", "bmp", "ico", "pdf"],
  png: ["jpg", "webp", "bmp", "ico", "pdf"],
  webp: ["jpg", "png", "bmp", "ico", "pdf"],
  bmp: ["jpg", "png", "webp", "ico", "pdf"],
  heic: ["jpg", "png", "webp", "bmp", "ico", "pdf"],
  avif: ["jpg", "png", "webp", "bmp", "ico", "pdf"],
  tiff: ["jpg", "png", "webp", "pdf"],
  gif: ["png", "jpg", "webp", "bmp", "pdf"],
  // PDF (native PdfRenderer + PDFBox-Android + docx builder)
  pdf: ["png", "jpg", "txt", "docx"],
  // Documents & eBooks
  docx: ["html", "pdf", "txt"],
  epub: ["html", "pdf", "txt"],
  md: ["html", "pdf", "docx", "txt"],
  txt: ["html", "pdf", "docx"],
  html: ["pdf", "docx", "txt"],
  xlsx: ["csv", "json", "txt", "html", "pdf"],
  csv: ["xlsx", "json", "xml", "html", "pdf", "txt"],
  // Data
  json: ["csv", "xml", "xlsx", "txt"],
  xml: ["json", "csv", "txt"],
  // Video (Hardware Media3 Transformer)
  mp4: ["mp4", "m4a", "aac"],
  mov: ["mp4", "m4a", "aac"],
  mkv: ["mp4", "m4a", "aac"],
  webm: ["mp4", "m4a", "aac"],
  avi: ["mp4", "m4a", "aac"],
  // Audio
  mp3: ["m4a", "mp4"],
  wav: ["m4a", "mp4"],
  aac: ["m4a", "mp4"],
  m4a: ["mp4"],
  flac: ["m4a", "mp4"],
  ogg: ["m4a", "mp4"],
  // Archives (Native Commons Compress + XZ)
  zip: ["7z", "tar", "tar.gz"],
  "7z": ["zip", "tar", "tar.gz"],
  tar: ["zip", "7z", "tar.gz"],
  "tar.gz": ["zip", "7z", "tar"],
};

export const LOCAL_LIMITATIONS: Record<string, string> = {
  "pdf->docx": "On-device text reconstruction preserves selectable text & paragraphs. Complex multi-column layouts/tables may differ from desktop LibreOffice.",
  "docx->pdf": "Converts headings, formatting, lists, and tables via mammoth + Android print engine; exact page breaks/custom fonts may vary.",
  "html->docx": "Exports readable text paragraphs; complex CSS styling is simplified.",
  "heic->jpg": "Uses Android native ImageDecoder (Android 10+ recommended).",
  "avif->jpg": "Uses Android native ImageDecoder (Android 12+ recommended).",
  "gif->png": "Exports the first frame as a static PNG image.",
  "gif->jpg": "Exports the first frame as a static JPEG image on a white background.",
  "pdf->png": "Renders page 1 as PNG. Use Tools → PDF to Images to export all pages into a ZIP.",
  "pdf->jpg": "Renders page 1 as JPG. Use Tools → PDF to Images to export all pages into a ZIP.",
  "pdf->txt": "Extracts selectable text. Scanned image-only PDFs require OCR.",
  "mp4->mp4": "Re-encodes/compresses using your phone's hardware H.264 encoder (Media3).",
  "mkv->mp4": "Depends on codecs supported by your device's hardware MediaCodec decoder.",
  "avi->mp4": "Legacy AVI codecs vary by device; H.264/AAC works best on Media3.",
  "mp3->mp4": "Generates a ConvertX waveform card video paired with your audio track.",
  "wav->mp4": "Generates a ConvertX waveform card video paired with your audio track.",
  "xlsx->pdf": "Renders the active worksheet as a clean HTML table PDF on-device.",
  "csv->pdf": "Renders up to 500 rows cleanly as a paginated PDF table on-device.",
  "zip->7z": "7Z compression uses pure-Java LZMA2; very large archives may take longer on mobile CPUs.",
};

export const LOCAL_PRESETS: SmartPreset[] = [
  { id: "high_quality", label: "High Quality", description: "Best clarity, larger file" },
  { id: "balanced", label: "Balanced", description: "Recommended quality & speed" },
  { id: "small_size", label: "Small File", description: "Compact size for sharing" },
];

export const LOCAL_CATEGORIES: CategoryItem[] = [
  {
    id: "document",
    title: "Documents",
    subtitle: "PDF, DOCX, EPUB, XLSX, MD",
    icon: "file-text",
    color: "#6C63FF",
    formats: ["pdf", "docx", "epub", "xlsx", "csv", "md", "html", "txt"],
  },
  {
    id: "image",
    title: "Images",
    subtitle: "JPG, PNG, WebP, HEIC, BMP, ICO",
    icon: "image",
    color: "#00C2A8",
    formats: ["jpg", "png", "webp", "heic", "avif", "bmp", "ico", "gif"],
  },
  {
    id: "video",
    title: "Videos",
    subtitle: "Hardware Media3 → MP4 / M4A",
    icon: "film",
    color: "#F59E0B",
    formats: ["mp4", "mov", "mkv", "webm", "avi"],
  },
  {
    id: "audio",
    title: "Audio",
    subtitle: "MP3, WAV, FLAC → M4A / MP4",
    icon: "music",
    color: "#EC4899",
    formats: ["mp3", "wav", "aac", "m4a", "flac", "ogg"],
  },
  {
    id: "archive",
    title: "Archives",
    subtitle: "ZIP ↔ 7Z ↔ TAR ↔ TAR.GZ",
    icon: "archive",
    color: "#3B82F6",
    formats: ["zip", "7z", "tar", "tar.gz"],
  },
  {
    id: "other",
    title: "Data & QR",
    subtitle: "JSON ↔ CSV ↔ XML, QR SVG",
    icon: "code",
    color: "#8B5CF6",
    formats: ["json", "xml", "csv"],
  },
];

export const LOCAL_POPULAR: PopularConversion[] = [
  { id: "pdf-docx", source: "pdf", target: "docx", label: "PDF to Word", category: "document" },
  { id: "docx-pdf", source: "docx", target: "pdf", label: "Word to PDF", category: "document" },
  { id: "zip-7z", source: "zip", target: "7z", label: "ZIP to 7Z", category: "archive" },
  { id: "epub-pdf", source: "epub", target: "pdf", label: "EPUB to PDF", category: "document" },
  { id: "mp4-m4a", source: "mp4", target: "m4a", label: "Video to Audio", category: "video" },
  { id: "mp4-mp4", source: "mp4", target: "mp4", label: "Compress Video", category: "video" },
  { id: "pdf-png", source: "pdf", target: "png", label: "PDF to PNG", category: "document" },
  { id: "jpg-webp", source: "jpg", target: "webp", label: "JPG to WebP", category: "image" },
  { id: "png-ico", source: "png", target: "ico", label: "PNG to ICO", category: "image" },
  { id: "mp3-mp4", source: "mp3", target: "mp4", label: "Audio to MP4", category: "audio" },
  { id: "xlsx-csv", source: "xlsx", target: "csv", label: "Excel to CSV", category: "document" },
  { id: "json-csv", source: "json", target: "csv", label: "JSON to CSV", category: "other" },
];

export const LOCAL_TOOLS: SpecialTool[] = [
  {
    id: "pdf_merge",
    title: "Merge PDFs",
    description: "Combine multiple PDFs natively with PDFBox-Android",
    category: "pdf",
    multiple: true,
    accepted: ["pdf"],
    output: "pdf",
    icon: "layers",
  },
  {
    id: "pdf_split",
    title: "Split PDF",
    description: "Extract page range (e.g. 1-3, 5) or split all to ZIP",
    category: "pdf",
    multiple: false,
    accepted: ["pdf"],
    output: "pdf",
    icon: "scissors",
  },
  {
    id: "pdf_compress",
    title: "Compress PDF",
    description: "Shrink PDF size offline by optimizing page images",
    category: "pdf",
    multiple: false,
    accepted: ["pdf"],
    output: "pdf",
    icon: "minimize-2",
  },
  {
    id: "pdf_protect",
    title: "Protect PDF",
    description: "Add AES-256 password encryption on device",
    category: "pdf",
    multiple: false,
    accepted: ["pdf"],
    output: "pdf",
    icon: "lock",
  },
  {
    id: "pdf_unlock",
    title: "Unlock PDF",
    description: "Remove PDF password using your current password",
    category: "pdf",
    multiple: false,
    accepted: ["pdf"],
    output: "pdf",
    icon: "unlock",
  },
  {
    id: "pdf_to_images",
    title: "PDF to Images",
    description: "Export every PDF page as PNG or JPG inside a ZIP",
    category: "pdf",
    multiple: false,
    accepted: ["pdf"],
    output: "zip",
    icon: "image",
  },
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
    id: "archive_create",
    title: "Create Archive",
    description: "Bundle files into ZIP, 7Z, or TAR.GZ on device",
    category: "archive",
    multiple: true,
    accepted: ["*"],
    output: "zip",
    icon: "package",
  },
  {
    id: "archive_extract",
    title: "Extract Archive",
    description: "Safely unpack ZIP, 7Z, TAR, or TAR.GZ offline",
    category: "archive",
    multiple: false,
    accepted: ["zip", "7z", "tar", "tar.gz"],
    output: "txt",
    icon: "folder-open",
  },
  {
    id: "video_compress",
    title: "Compress Video",
    description: "Hardware Media3 compression (720p H.264/AAC)",
    category: "video",
    multiple: false,
    accepted: ["mp4", "mov", "mkv", "webm"],
    output: "mp4",
    icon: "minimize",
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
  if (cleaned.endsWith(".gz")) return "tar.gz";
  return EXTENSION_ALIASES[cleaned] || cleaned;
}

export function getLocalCompatibleTargets(sourceFormat: string): string[] {
  const norm = normalizeFormat(sourceFormat);
  return LOCAL_CONVERSION_MATRIX[norm] ? [...LOCAL_CONVERSION_MATRIX[norm]] : [];
}

export function getLocalLimitation(source: string, target: string): string | null {
  const key = `${normalizeFormat(source)}->${normalizeFormat(target)}`;
  if (LOCAL_LIMITATIONS[key]) return LOCAL_LIMITATIONS[key];
  if (["mp3", "wav", "aac", "flac", "ogg"].includes(normalizeFormat(source)) && normalizeFormat(target) === "mp4") {
    return LOCAL_LIMITATIONS["mp3->mp4"];
  }
  return null;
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
