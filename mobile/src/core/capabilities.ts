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
  doc: { category: "document", name: "Word 97-2003 (DOC)", mime: "application/msword", ext: ".doc" },
  rtf: { category: "document", name: "Rich Text (RTF)", mime: "application/rtf", ext: ".rtf" },
  odt: {
    category: "document",
    name: "OpenDocument (ODT)",
    mime: "application/vnd.oasis.opendocument.text",
    ext: ".odt",
  },
  pptx: {
    category: "document",
    name: "PowerPoint (PPTX)",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ext: ".pptx",
  },
  ppt: { category: "document", name: "PowerPoint 97-2003 (PPT)", mime: "application/vnd.ms-powerpoint", ext: ".ppt" },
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
  // Archives (Apache Commons Compress + XZ + Junrar)
  zip: { category: "archive", name: "ZIP", mime: "application/zip", ext: ".zip" },
  "7z": { category: "archive", name: "7Z", mime: "application/x-7z-compressed", ext: ".7z" },
  tar: { category: "archive", name: "TAR", mime: "application/x-tar", ext: ".tar" },
  "tar.gz": { category: "archive", name: "TAR.GZ", mime: "application/gzip", ext: ".tar.gz" },
  rar: { category: "archive", name: "RAR", mime: "application/vnd.rar", ext: ".rar" },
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
 * Full 100% on-device conversion matrix (FFmpeg 7.1.5 + Media3 + PDFBox + PdfRenderer
 * + Commons Compress + Junrar + Office/RTF/ODT/PPTX/DOC/PPT).
 */
export const LOCAL_CONVERSION_MATRIX: Record<string, string[]> = {
  // Images
  jpg: ["png", "webp", "avif", "bmp", "ico", "tiff", "pdf"],
  png: ["jpg", "webp", "avif", "bmp", "ico", "tiff", "pdf"],
  webp: ["jpg", "png", "avif", "bmp", "ico", "tiff", "pdf"],
  bmp: ["jpg", "png", "webp", "avif", "ico", "tiff", "pdf"],
  heic: ["jpg", "png", "webp", "avif", "bmp", "ico", "tiff", "pdf"],
  avif: ["jpg", "png", "webp", "bmp", "ico", "tiff", "pdf"],
  tiff: ["jpg", "png", "webp", "avif", "bmp", "pdf"],
  gif: ["png", "jpg", "webp", "bmp", "tiff", "mp4", "pdf"],
  svg: ["png", "jpg", "webp", "bmp", "ico", "tiff", "pdf"],
  ico: ["png", "jpg", "webp", "bmp", "pdf"],
  // PDF (native PdfRenderer + PDFBox-Android + docx/pptx/xlsx/rtf/odt builders)
  pdf: ["docx", "doc", "txt", "html", "rtf", "odt", "pptx", "xlsx", "png", "jpg"],
  // Documents, Presentations & eBooks
  docx: ["pdf", "txt", "html", "rtf", "odt"],
  doc: ["pdf", "docx", "txt", "html", "rtf", "odt"],
  pptx: ["pdf", "jpg", "png", "html", "txt"],
  ppt: ["pdf", "pptx", "jpg", "png", "html", "txt"],
  epub: ["html", "pdf", "txt", "rtf", "odt"],
  md: ["html", "pdf", "docx", "rtf", "odt", "txt"],
  txt: ["html", "pdf", "docx", "rtf", "odt"],
  html: ["pdf", "docx", "rtf", "odt", "txt"],
  xlsx: ["csv", "json", "txt", "html", "pdf"],
  csv: ["xlsx", "json", "xml", "html", "pdf", "txt"],
  // Data
  json: ["csv", "xml", "xlsx", "txt"],
  xml: ["json", "csv", "txt"],
  // Video (Full FFmpeg 7.1.5: libx264, libvpx VP8, mpeg4, palettegen GIF, audio extraction)
  mp4: ["mkv", "avi", "mov", "webm", "gif", "mp3", "wav", "aac", "m4a", "flac", "ogg", "mp4"],
  mkv: ["mp4", "avi", "mov", "webm", "gif", "mp3", "wav", "aac", "m4a", "flac", "ogg"],
  avi: ["mp4", "mkv", "mov", "webm", "gif", "mp3", "wav", "aac", "m4a", "flac", "ogg"],
  mov: ["mp4", "mkv", "avi", "webm", "gif", "mp3", "wav", "aac", "m4a", "flac", "ogg"],
  webm: ["mp4", "mkv", "avi", "mov", "gif", "mp3", "wav", "aac", "m4a", "flac", "ogg"],
  // Audio (Full FFmpeg 7.1.5: libmp3lame, libvorbis, aac, flac, pcm_s16le, waveform MP4)
  mp3: ["wav", "aac", "flac", "ogg", "m4a", "mp4"],
  wav: ["mp3", "aac", "flac", "ogg", "m4a", "mp4"],
  aac: ["mp3", "wav", "flac", "ogg", "m4a", "mp4"],
  m4a: ["mp3", "wav", "aac", "flac", "ogg", "mp4"],
  flac: ["mp3", "wav", "aac", "ogg", "m4a", "mp4"],
  ogg: ["mp3", "wav", "aac", "flac", "m4a", "mp4"],
  // Archives (Native Commons Compress + XZ + Junrar read-only)
  zip: ["7z", "tar", "tar.gz"],
  "7z": ["zip", "tar", "tar.gz"],
  tar: ["zip", "7z", "tar.gz"],
  "tar.gz": ["zip", "7z", "tar"],
  rar: ["zip", "7z", "tar", "tar.gz"],
};

export const LOCAL_LIMITATIONS: Record<string, string> = {
  "pdf->docx": "On-device text reconstruction preserves selectable text & paragraphs. Complex multi-column layouts/tables may differ from desktop LibreOffice.",
  "pdf->doc": "Exports Word-compatible rich text saved as .doc; complex PDF layouts/columns may shift.",
  "pdf->pptx": "Each PDF page is rendered as a crisp full-bleed slide image inside a standard .pptx presentation.",
  "pdf->xlsx": "Splits extracted PDF text lines/tabs into worksheet rows; merged cells or scanned PDFs need manual review.",
  "pdf->html": "Generates clean readable HTML from selectable PDF text.",
  "pdf->rtf": "Exports selectable text as standard RTF 1.5.",
  "pdf->odt": "Exports selectable text as standard OpenDocument Text (.odt).",
  "docx->pdf": "Converts headings, formatting, lists, and tables via mammoth + Android print engine; exact page breaks/custom fonts may vary.",
  "docx->rtf": "Preserves headings, bold text, lists, and paragraphs as standard RTF 1.5.",
  "docx->odt": "Exports headings, lists, and paragraphs as standard OpenDocument Text (.odt).",
  "doc->pdf": "Extracts text from legacy Word 97-2003 (.doc) OLE2 binary streams; complex tables/embedded objects are simplified.",
  "doc->docx": "Extracts text from legacy .doc OLE2 binary streams into a modern .docx document.",
  "pptx->pdf": "Renders slide text, bullets, and embedded images into a clean landscape PDF deck.",
  "pptx->jpg": "Renders slide 1 as a crisp JPG image.",
  "pptx->png": "Renders slide 1 as a crisp PNG image.",
  "ppt->pdf": "Extracts text slides from legacy PowerPoint 97-2003 (.ppt) OLE2 files into a styled PDF deck.",
  "ppt->pptx": "Exports extracted legacy .ppt slide text into editable .pptx slides.",
  "html->docx": "Exports readable text paragraphs; complex CSS styling is simplified.",
  "heic->jpg": "Uses Android native ImageDecoder (Android 10+ recommended).",
  "avif->jpg": "Uses Android native ImageDecoder / FFmpeg libaom decoder.",
  "jpg->avif": "Encoded offline via FFmpeg libaom-av1 still-picture mode; larger photos take a few seconds.",
  "png->avif": "Encoded offline via FFmpeg libaom-av1 still-picture mode; larger photos take a few seconds.",
  "gif->png": "Exports the first frame as a static PNG image.",
  "gif->jpg": "Exports the first frame as a static JPEG image on a white background.",
  "gif->mp4": "Converts animated GIF frames to H.264 MP4 (even dimensions, yuv420p) via FFmpeg.",
  "svg->png": "Rendered natively via AndroidSVG (max 1024px edge by default; external linked fonts/images are skipped).",
  "pdf->png": "Renders page 1 as PNG. Use Tools → PDF to images to export all pages into a ZIP.",
  "pdf->jpg": "Renders page 1 as JPG. Use Tools → PDF to images to export all pages into a ZIP.",
  "pdf->txt": "Extracts selectable text via PDFBox-Android; scanned image-only PDFs automatically fall back to bundled offline Tesseract 5 OCR (English).",
  "mp4->mp4": "Re-encodes/compresses offline using FFmpeg libx264 (or hardware Media3).",
  "mp4->webm": "Encoded offline with FFmpeg VP8 (libvpx) + Opus for broad mobile compatibility.",
  "mp4->avi": "Encoded offline with FFmpeg MPEG-4 + MP3 (LAME) for broad legacy player compatibility.",
  "mp4->gif": "Exports high-quality palettegen/paletteuse GIF (up to 60s, configurable width & FPS).",
  "mp3->mp4": "Generates a ConvertX waveform card video paired with your audio track.",
  "wav->mp4": "Generates a ConvertX waveform card video paired with your audio track.",
  "mp3->flac": "Lossless FLAC container (larger file size; quality matches decoded source).",
  "xlsx->pdf": "Renders the active worksheet as a clean HTML table PDF on-device.",
  "csv->pdf": "Renders up to 500 rows cleanly as a paginated PDF table on-device.",
  "zip->7z": "7Z compression uses pure-Java LZMA2; very large archives may take longer on mobile CPUs.",
  "rar->zip": "Offline RAR extraction supports unencrypted RAR4 archives via Junrar 8.1.2 (RAR5/password-protected RAR is not supported on device).",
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
    subtitle: "PDF, DOCX, DOC, PPTX, ODT, RTF",
    icon: "file-text",
    color: "#0F6B4A",
    formats: ["pdf", "docx", "doc", "pptx", "ppt", "odt", "rtf", "epub", "xlsx", "csv", "md", "html", "txt"],
  },
  {
    id: "image",
    title: "Images",
    subtitle: "JPG, PNG, WebP, AVIF, TIFF, ICO",
    icon: "image",
    color: "#0F6B4A",
    formats: ["jpg", "png", "webp", "heic", "avif", "tiff", "svg", "bmp", "ico", "gif"],
  },
  {
    id: "video",
    title: "Videos",
    subtitle: "MP4, MKV, AVI, MOV, WebM, GIF",
    icon: "film",
    color: "#0E3B2C",
    formats: ["mp4", "mkv", "avi", "mov", "webm"],
  },
  {
    id: "audio",
    title: "Audio",
    subtitle: "MP3, WAV, AAC, FLAC, OGG, M4A",
    icon: "music",
    color: "#0F6B4A",
    formats: ["mp3", "wav", "aac", "m4a", "flac", "ogg"],
  },
  {
    id: "archive",
    title: "Archives",
    subtitle: "ZIP, 7Z, TAR, TAR.GZ, RAR4",
    icon: "archive",
    color: "#0E3B2C",
    formats: ["zip", "7z", "tar", "tar.gz", "rar"],
  },
  {
    id: "other",
    title: "Other tools",
    subtitle: "Data, QR, AI",
    icon: "code",
    color: "#0F6B4A",
    formats: ["json", "xml", "csv"],
  },
];

export const LOCAL_POPULAR: PopularConversion[] = [
  { id: "mp4-gif", source: "mp4", target: "gif", label: "Video to GIF", category: "video" },
  { id: "svg-png", source: "svg", target: "png", label: "SVG to PNG", category: "image" },
  { id: "mp3-wav", source: "mp3", target: "wav", label: "MP3 to WAV", category: "audio" },
  { id: "wav-flac", source: "wav", target: "flac", label: "WAV to FLAC", category: "audio" },
  { id: "rar-zip", source: "rar", target: "zip", label: "RAR to ZIP", category: "archive" },
  { id: "pdf-docx", source: "pdf", target: "docx", label: "PDF to Word", category: "document" },
  { id: "docx-pdf", source: "docx", target: "pdf", label: "Word to PDF", category: "document" },
  { id: "zip-7z", source: "zip", target: "7z", label: "ZIP to 7Z", category: "archive" },
  { id: "epub-pdf", source: "epub", target: "pdf", label: "EPUB to PDF", category: "document" },
  { id: "mp4-m4a", source: "mp4", target: "m4a", label: "Video to Audio", category: "video" },
  { id: "png-ico", source: "png", target: "ico", label: "PNG to ICO", category: "image" },
  { id: "xlsx-csv", source: "xlsx", target: "csv", label: "Excel to CSV", category: "document" },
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
    id: "remove_bg",
    title: "Remove Background (AI)",
    description: "100% offline U2-Netp cutout (bundled inside APK)",
    category: "image",
    multiple: false,
    accepted: ["jpg", "png", "webp", "bmp", "heic"],
    output: "png",
    icon: "scissors",
  },
  {
    id: "archive_extract",
    title: "Extract Archive",
    description: "Safely unpack ZIP, 7Z, TAR, TAR.GZ, or RAR4 offline",
    category: "archive",
    multiple: false,
    accepted: ["zip", "7z", "tar", "tar.gz", "rar"],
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
  const src = normalizeFormat(source);
  const tgt = normalizeFormat(target);
  const key = `${src}->${tgt}`;
  if (LOCAL_LIMITATIONS[key]) return LOCAL_LIMITATIONS[key];
  if (["mp3", "wav", "aac", "flac", "ogg", "m4a"].includes(src) && tgt === "mp4") {
    return LOCAL_LIMITATIONS["mp3->mp4"];
  }
  if (["mp4", "mov", "mkv", "webm", "avi"].includes(src) && tgt === "gif") {
    return LOCAL_LIMITATIONS["mp4->gif"];
  }
  if (["mp3", "aac", "ogg", "m4a"].includes(src) && tgt === "flac") {
    return LOCAL_LIMITATIONS["mp3->flac"];
  }
  if (src === "rar") {
    return LOCAL_LIMITATIONS["rar->zip"];
  }
  if (src === "svg") {
    return LOCAL_LIMITATIONS["svg->png"];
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
