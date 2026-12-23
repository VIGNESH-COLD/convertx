# ConvertX — Universal File Converter

A modern, cross-platform mobile application (**React Native + Expo + TypeScript + NativeWind**) that runs **100% offline on Android** using **4 custom Kotlin native modules** (**FFmpeg 7.1.5 + AndroidX Media3**, **PDFBox-Android / PdfRenderer**, **Apache Commons Compress + XZ + Junrar**, **ONNX Runtime**). No server, no login, and no internet connection required for conversions.

An optional self-hosted **Python FastAPI** backend is also included in `backend/` for desktop-grade LibreOffice/FFmpeg/RAR5 workflows.

### Direct Android Download (No Computer Required)
- **Version 1.0.9 (latest):** https://github.com/VIGNESH-COLD/convertx/releases/tag/v1.0.9
- **Direct APK (`185.0 MB`, `arm64-v8a`, `x86_64`):** https://github.com/VIGNESH-COLD/convertx/releases/download/v1.0.9/convertx.apk
- **Checksum (SHA-256):** https://github.com/VIGNESH-COLD/convertx/releases/download/v1.0.9/convertx.apk.sha256
- **Latest Tag Page:** https://github.com/VIGNESH-COLD/convertx/releases/tag/latest

---

## UI Preview

The app follows the supplied ConvertX redesign: Plus Jakarta Sans, red accents,
light and dark themes, and Home, Convert, Tools, History, and Settings navigation.
These captures are from the running **Android APK** on BlueStacks (`Pie64`, Android 9).

| Home (Light) | Convert + GIF Options | Tools | History |
| --- | --- | --- | --- |
| ![ConvertX home in light mode](docs/previews/home-light.png) | ![ConvertX convert screen with GIF options](docs/previews/convert.png) | ![ConvertX tools screen](docs/previews/tools-light.png) | ![ConvertX history screen](docs/previews/history-light.png) |

To run the UI locally, use `cd mobile`, `npm ci --legacy-peer-deps`, then `npm run web`.
Use the standalone APK for on-device conversion; Expo Go does not include the four custom native modules.

---

## Architecture

```mermaid
flowchart TB
  subgraph UI["Mobile App — React Native + Expo Router"]
    Tabs["Tabs: Home · Convert · Tools · History · Settings"]
    Flows["Modals & Screens: Advanced · Configure · Progress · Result"]
  end

  subgraph Core["TypeScript Core & Services"]
    Caps["capabilities.ts (247 offline pairs)"]
    Valid["fileValidation.ts (magic-byte checks)"]
    Orch["localConverters orchestrator"]
    Store["localStorage & preferences"]
  end

  subgraph Native["4 Custom Kotlin Native Modules (100% Offline)"]
    Media["convertx-media — FFmpeg 7.1.5 · Media3 · AndroidSVG"]
    Pdf["convertx-pdf — PDFBox-Android · PdfRenderer"]
    Arch["convertx-archive — Commons Compress · XZ · Junrar"]
    Ai["convertx-ai — ONNX Runtime (u2netp.onnx)"]
  end

  subgraph Device["Android Device"]
    FS["Document Picker / SAF / Cache"]
    Hist["Local History & Saved Files"]
  end

  subgraph Opt["Optional Self-Hosted Backend (backend/)"]
    API["FastAPI + Celery + Redis + PostgreSQL + R2"]
  end

  Tabs --> Flows
  Flows --> Caps
  Flows --> Valid
  Flows --> Orch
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
```

*The mobile app executes all conversions locally inside the four Kotlin native modules — the `backend/` service is optional and not required by the Android APK.*

---

## Project Structure

```text
convertx/
├── .github/workflows/
│   └── build-android.yml     # Typecheck + offline tests + APK build + tagged GitHub Releases
├── backend/                  # Optional self-hosted FastAPI + Celery + Redis + PostgreSQL + R2
│   ├── app/
│   │   ├── main.py           # API entrypoint, CORS, SlowAPI rate limiting, /health
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── capabilities.py     # Conversion matrix for the backend
│   │   │   ├── file_validation.py  # Magic-byte detection + zip-bomb + executable blocking
│   │   │   ├── security.py         # Supabase Auth JWT + Guest JWT verification
│   │   │   └── progress.py         # Redis Pub/Sub + in-memory WebSocket progress hub
│   │   ├── models/           # SQLAlchemy ORM (PostgreSQL / SQLite dev fallback)
│   │   ├── schemas/          # Pydantic request/response contracts
│   │   ├── storage/          # Cloudflare R2 (S3-compatible) + local disk adapter
│   │   ├── services/         # Dedicated module per conversion category
│   │   │   ├── document_converter.py
│   │   │   ├── image_converter.py
│   │   │   ├── video_converter.py
│   │   │   ├── audio_converter.py
│   │   │   ├── archive_converter.py
│   │   │   ├── tools_converter.py
│   │   │   ├── malware_scanner.py
│   │   │   └── dispatcher.py
│   │   ├── workers/          # Celery + Redis worker + Beat cleanup + ThreadPool fallback
│   │   ├── api/routes/       # formats, upload (chunked), convert (WS), history, preview, auth
│   │   └── utils/            # Safe shell-free subprocess runner + size estimator
│   ├── tests/test_conversions.py
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
├── mobile/                   # React Native + Expo Router + TypeScript + NativeWind
│   ├── app/
│   │   ├── (tabs)/           # Home, Convert, Tools, History, Settings
│   │   ├── advanced.tsx      # Image, Video, Audio, and GIF advanced settings
│   │   ├── configure.tsx     # Target selector, presets, and options
│   │   ├── progress.tsx      # Real-time conversion progress + cancel
│   │   └── result.tsx        # Preview, save, native share, and history link
│   ├── modules/              # 4 custom local Expo native modules (Kotlin / Android)
│   │   ├── convertx-ai/      # ONNX Runtime background removal (u2netp.onnx)
│   │   ├── convertx-archive/ # Commons Compress + XZ + Junrar (ZIP/7Z/TAR/TAR.GZ/RAR4)
│   │   ├── convertx-media/   # FFmpeg 7.1.5 + Media3 Transformer + Image/SVG encoding
│   │   └── convertx-pdf/     # PDFBox-Android + PdfRenderer
│   ├── src/
│   │   ├── components/       # UI primitives, FormatBadge, GifOptionsCard, previews
│   │   ├── context/          # Theme & Conversion contexts
│   │   ├── core/             # Offline capabilities matrix & file validation
│   │   ├── services/         # Local storage, preferences, offline converters
│   │   └── theme/ types/ utils/
│   └── tests/offlineEngines.test.mjs
├── docker-compose.yml        # Optional API + Celery Worker + Beat + PostgreSQL + Redis
└── render.yaml               # Free-tier-compatible Render blueprint
```

---

## Quick Start (Local Development)

### 1. Mobile App (Expo)

```bash
cd mobile
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run web
```

> Use the standalone Android APK from GitHub Releases (or build via GitHub Actions) for on-device native conversions. Pushing a matching `vX.Y.Z` tag (matching `mobile/app.json`) builds and publishes a new release automatically.

### 2. Optional Backend (FastAPI)

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Interactive OpenAPI docs: `http://localhost:8000/docs`  
Engine health check: `http://localhost:8000/health`

### 3. Full Backend Stack (Docker Compose)

```bash
docker compose up --build
```

This launches FastAPI, Celery worker, Celery Beat (hourly expired-file cleanup), PostgreSQL 16, and Redis 7.

---

## Supported Conversion Categories

- **Documents:** PDF ↔ DOCX/DOC/TXT/HTML/RTF/ODT/PPTX/XLSX/PNG/JPG, PPTX/PPT → PDF/JPG/PNG/HTML/TXT, XLSX ↔ PDF/CSV/TXT/JSON, CSV ↔ XLSX/JSON/XML/PDF/TXT, TXT/MD/HTML → PDF/DOCX/RTF/ODT/HTML/TXT, EPUB → HTML/PDF/TXT/RTF/ODT
- **Images & Vectors:** JPG, PNG, WebP, AVIF (`libaom-av1`), BMP, ICO, SVG (AndroidSVG), HEIC, GIF, TIFF (LZW), Images → PDF, optional on-device AI background removal (`u2netp.onnx`)
- **Video & GIF:** MP4 ↔ MKV ↔ AVI ↔ MOV ↔ WebM (`libvpx` VP8 + `libopus`), Video → GIF (`palettegen`/`paletteuse`, up to 60s with inline video preview & trim/width/loop controls), GIF → MP4, Video → MP3/WAV/AAC/M4A/FLAC/OGG
- **Audio:** MP3 ↔ WAV ↔ AAC ↔ FLAC ↔ OGG ↔ M4A, Audio → MP4 (waveform cover card), configurable bitrate, sample rate, channels
- **Archives:** ZIP ↔ 7Z ↔ TAR ↔ TAR.GZ, RAR4 read-only extract & convert (with zip-bomb and path traversal protection)
- **Utility Tools:** Merge PDFs, Split PDF, Compress PDF, Protect PDF (AES-256), Unlock PDF, PDF → Images ZIP, Images → Single PDF, Text → PDF, Compress Image/Video, Create/Extract Archive, QR Code Generator (SVG/PNG/JPG), JSON ↔ CSV ↔ XML ↔ XLSX

---

## Security & Reliability

- **Magic-byte & container inspection** (never trusts file extensions alone)
- **Executable binary & script blocking** (ELF, PE/MZ, Mach-O, shebang scripts)
- **Malware scanning hook** (optional backend: EICAR test blocking, PDF `/Launch` action blocking, optional ClamAV `clamd`)
- **Archive bomb defenses** (max uncompressed size, file count limit, compression ratio guard, symlink/path-traversal rejection)
- **Safe XML parsing** (`defusedxml` on backend prevents XXE / billion laughs)
- **Shell-free subprocess execution** (`shell=False`) with timeout and user cancellation
- **Output integrity validation** (including post-encode decode verification for WebM)
- **Friendly no-audio / missing-stream error handling** for audio extraction on silent videos
- **Automatic expiration & temp directory cleanup** (mobile auto-cleanup option + backend hourly Celery Beat reaper)
- **Rate limiting** via `slowapi` (optional backend)

---

## Known Limitations

- **PDF → DOCX / DOC / XLSX / PPTX:** Complex multi-column layouts, embedded fonts, or scanned image-only PDFs may differ from desktop LibreOffice or require OCR.
- **RAR Extraction:** Offline Android supports unencrypted **RAR4** archives via Junrar 8.1.2 (RAR5/password-protected archives are not supported on device).
- **WebM Encoding:** Uses FFmpeg VP8 (`libvpx`) + Opus in Constrained Quality mode for broad mobile compatibility.
- **AI Background Removal:** On-device `u2netp.onnx` model (~4.4 MB) is downloaded on demand in **Settings**. On the optional backend, install `rembg onnxruntime` and set `ENABLE_BG_REMOVAL=true`.

---

## Running Tests

### Mobile (Offline Engine Tests & Typecheck)

```bash
cd mobile
npm run typecheck
npm test
```

### Backend

```bash
cd backend
PYTHONPATH=. .venv/bin/pytest -v tests/test_conversions.py
```
