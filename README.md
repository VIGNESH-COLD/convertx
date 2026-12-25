# ConvertX — Offline Universal File Converter

A modern, **100% offline Android application** (**React Native + Expo + TypeScript + NativeWind**) powered by **4 custom Kotlin native modules** (**FFmpeg 7.1.5 + AndroidX Media3**, **PDFBox-Android / PdfRenderer**, **Apache Commons Compress + XZ + Junrar**, **ONNX Runtime**).

**No FastAPI backend. No server. No login. No cloud API. No internet connection required.**

### Direct Android Download (No Computer Required)
- **Version 1.1.0 (latest):** https://github.com/VIGNESH-COLD/convertx/releases/tag/v1.1.0
- **Direct APK (`204.8 MB`, `arm64-v8a`, `x86_64`):** https://github.com/VIGNESH-COLD/convertx/releases/download/v1.1.0/convertx.apk
- **Checksum (SHA-256):** https://github.com/VIGNESH-COLD/convertx/releases/download/v1.1.0/convertx.apk.sha256
- **Latest Tag Page:** https://github.com/VIGNESH-COLD/convertx/releases/tag/latest

---

## UI Preview

The app follows the supplied ConvertX redesign: Plus Jakarta Sans, red accents,
light and dark themes, and Home, Convert, Tools, History, and Settings navigation.
These captures are from the running **Android APK**.

| Home (Light) | Convert + GIF Options | Tools | History |
| --- | --- | --- | --- |
| ![ConvertX home in light mode](docs/previews/home-light.png) | ![ConvertX convert screen with GIF options](docs/previews/convert.png) | ![ConvertX tools screen](docs/previews/tools-light.png) | ![ConvertX history screen](docs/previews/history-light.png) |

---

## 100% Local Offline Architecture

```mermaid
flowchart TB
  subgraph UI["Mobile App — React Native + Expo Router"]
    Tabs["Tabs: Home · Convert · Tools · History · Settings"]
    Flows["Modals & Screens: Advanced · Configure · Progress · Result"]
  end

  subgraph Core["TypeScript Core & Local Services (Zero Network)"]
    Caps["capabilities.ts (247 offline pairs)"]
    Valid["fileValidation.ts (magic-byte detection)"]
    Jobs["localJobManager.ts (progress & cancellation)"]
    Orch["localConverters orchestrator"]
    OutVal["outputValidator.ts (magic-byte integrity checks)"]
    Store["localDb (SQLite) · localStorage · preferences"]
  end

  subgraph Native["4 Custom Kotlin Native Modules (100% On-Device)"]
    Media["convertx-media — FFmpeg 7.1.5 · Media3 · AndroidSVG"]
    Pdf["convertx-pdf — PDFBox-Android · PdfRenderer"]
    Arch["convertx-archive — Commons Compress · XZ · Junrar"]
    Ai["convertx-ai — ONNX Runtime (bundled/local u2netp.onnx)"]
  end

  subgraph Device["Android Device"]
    FS["Document Picker / SAF / App Storage"]
    Hist["Local History & Saved Files"]
  end

  Tabs --> Flows
  Flows --> Caps
  Flows --> Valid
  Flows --> Jobs
  Flows --> Orch
  Orch --> OutVal
  Orch --> Media
  Orch --> Pdf
  Orch --> Arch
  Orch --> Ai
  Media --> FS
  Pdf --> FS
  Arch --> FS
  Ai --> FS
  Store --> Hist
  Orch --> Store
  Orch --> Jobs
```

---

## Project Structure

```text
convertx/
├── .github/workflows/
│   └── build-android.yml     # Typecheck + offline tests + APK build + tagged GitHub Releases
├── docs/previews/            # Android UI preview screenshots
├── mobile/                   # React Native + Expo Router + TypeScript + NativeWind
│   ├── app/
│   │   ├── (tabs)/           # Home, Convert, Tools, History, Settings
│   │   ├── advanced.tsx      # Image, Video, Audio, and GIF advanced settings
│   │   ├── configure.tsx     # Target selector, presets, and options
│   │   ├── progress.tsx      # Real-time local job progress + cancel
│   │   └── result.tsx        # Preview, save, native share, and history link
│   ├── modules/              # 4 custom local Expo native modules (Kotlin / Android)
│   │   ├── convertx-ai/      # ONNX Runtime background removal (local/bundled u2netp.onnx)
│   │   ├── convertx-archive/ # Commons Compress + XZ + Junrar (ZIP/7Z/TAR/TAR.GZ/RAR4)
│   │   ├── convertx-media/   # FFmpeg 7.1.5 + Media3 Transformer + Image/SVG encoding
│   │   └── convertx-pdf/     # PDFBox-Android + PdfRenderer
│   ├── src/
│   │   ├── components/       # UI primitives, FormatBadge, GifOptionsCard, previews
│   │   ├── context/          # Theme, Local Identity, & Conversion contexts
│   │   ├── core/             # Offline capabilities matrix (247 pairs) & file validation
│   │   ├── services/         # Local SQLite DB, local job manager, local storage, converters
│   │   │   └── localConverters/ # Orchestrator, outputValidator, office/data/image/archive engines
│   │   └── theme/ types/ utils/
│   └── tests/offlineEngines.test.mjs
└── tests/                    # Android offline smoke tests & fixtures
```

---

## Quick Start (Local Development)

```bash
cd mobile
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run web
```

> Use the standalone Android APK from GitHub Releases (or build via GitHub Actions) for on-device native conversions. Expo Go does not include the four custom Kotlin native modules.

---

## Supported Conversion Categories (247 Pairs)

- **Documents:** PDF → DOCX/DOC/TXT/HTML/RTF/ODT/PPTX/XLSX/PNG/JPG, DOCX/DOC → PDF/TXT/HTML/RTF/ODT (and DOC → DOCX), PPTX/PPT → PDF/JPG/PNG/HTML/TXT (and PPT → PPTX), XLSX ↔ CSV/JSON/TXT/HTML/PDF (multi-sheet aware), CSV ↔ XLSX/JSON/XML/HTML/PDF/TXT, TXT/MD/HTML → PDF/DOCX/RTF/ODT/HTML/TXT, EPUB → HTML/PDF/TXT/RTF/ODT
- **Images & Vectors:** JPG, PNG, WebP, AVIF (`libaom-av1`), BMP, ICO, SVG (AndroidSVG), HEIC, GIF, TIFF (LZW), Images → PDF, offline AI background removal (with bundled/local `u2netp.onnx`)
- **Video & GIF:** MP4 ↔ MKV ↔ AVI ↔ MOV ↔ WebM (`libvpx` VP8 + `libopus`), silent video conversion supported, MKV subtitle copy, Video → GIF (`palettegen`/`paletteuse`, up to 60s with inline video preview & trim/width/loop controls), GIF → MP4, Video → MP3/WAV/AAC/M4A/FLAC/OGG
- **Audio:** MP3 ↔ WAV ↔ AAC ↔ FLAC ↔ OGG ↔ M4A, Audio → MP4 (waveform cover card), metadata preservation, configurable bitrate, sample rate, channels
- **Archives:** ZIP ↔ 7Z ↔ TAR ↔ TAR.GZ, RAR4 read-only extract & convert (with zip-bomb, symlink, and path traversal protection)
- **Utility Tools:** Merge PDFs, Split PDF, Compress PDF, Protect PDF (AES-256), Unlock PDF, PDF → Images ZIP, Images → Single PDF, Text/MD → PDF, Compress Image/Video, Create/Extract Archive, QR Code Generator (SVG/PNG/JPG), JSON ↔ CSV ↔ XML ↔ XLSX

---

## Security & Integrity

- **Zero backend / zero network calls** for conversion, history, preview, or progress tracking
- **Magic-byte & container inspection** on both input (`fileValidation.ts`) and output (`outputValidator.ts`)
- **Executable binary blocking** (ELF, PE/MZ)
- **Archive bomb defenses** (150 MB uncompressed cap, 1000 entry limit, symlink/device/path-traversal rejection)
- **Metadata preservation** via FFmpeg `-map_metadata 0` for video and audio conversions
- **Output integrity validation** verifying existence, non-zero byte size, and magic-byte header match (plus decode frame check for WebM)
- **Temp file cleanup** (including audio-to-MP4 cover image cleanup and stale cache cleanup)

---

## Known Limitations

- **PDF → DOCX / DOC / XLSX / PPTX:** On-device text reconstruction preserves selectable text; complex multi-column layouts, embedded fonts, or scanned image-only PDFs differ from desktop LibreOffice and scanned PDFs require OCR.
- **RAR Extraction:** Offline Android supports unencrypted **RAR4** archives via Junrar 8.1.2 (RAR5 and password-protected RAR archives are not supported on device).
- **WebM Encoding:** Uses FFmpeg VP8 (`libvpx`) + Opus in Constrained Quality mode for broad mobile compatibility.
- **AI Background Removal:** Runs 100% offline via ONNX Runtime using a bundled or locally provisioned `u2netp.onnx` model (`assets/models/u2netp.onnx`); no remote download is performed.
