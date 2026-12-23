# ConvertX — Universal File Converter

A modern, cross-platform mobile application (**React Native + Expo + TypeScript + NativeWind**) that runs **100% offline on Android 24/7** using **4 custom Kotlin native modules** (**AndroidX Media3**, **PDFBox-Android / PdfRenderer**, **Apache Commons Compress + XZ + Junrar**, **ONNX Runtime**), plus an optional self-hosted **Python FastAPI** backend for desktop-grade LibreOffice/FFmpeg/RAR5 conversions.

### Direct Android Download (No Computer Required)
- **Version 1.0.1:** https://github.com/VIGNESH-COLD/convertx/releases/tag/v1.0.1
- **Latest APK (`arm64-v8a`, `x86_64`):** https://github.com/VIGNESH-COLD/convertx/releases/latest/download/convertx.apk
- **Release Notes & SHA-256:** https://github.com/VIGNESH-COLD/convertx/releases/tag/latest

---

## UI Preview

The app follows the supplied ConvertX redesign: Plus Jakarta Sans, red accents,
light and dark themes, and Home, Tools, History, and Settings navigation.
These captures show the running Expo web preview at 390 × 844; native conversion
engines require the Android APK.

| Light | Dark |
| --- | --- |
| ![ConvertX home in light mode](docs/previews/home-light.png) | ![ConvertX home in dark mode](docs/previews/home-dark.png) |

To run the UI locally, use `cd mobile`, `npm ci --legacy-peer-deps`, then `npm run web`.
Use the standalone APK for on-device conversion; Expo Go does not include the four custom native modules.

---

## Project Structure

```text
convertx/
├── .github/workflows/
│   └── build-android.yml     # Typecheck + offline tests + signed APK + SHA-256 release
├── backend/                  # Optional FastAPI + Celery + Redis + PostgreSQL + R2
│   ├── app/
│   │   ├── main.py           # API entrypoint, CORS, SlowAPI rate limiting, /health
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── capabilities.py     # Single source of truth for ALL supported conversions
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
│   │   ├── configure.tsx     # Smart target selector, presets, advanced options, size estimate
│   │   ├── progress.tsx      # Real-time WebSocket progress ring + ETA + cancel
│   │   └── result.tsx        # Preview, download, native share, temp cleanup
│   └── src/
│       ├── components/       # Logo, FormatBadge, ProgressRing, FilePreviewer
│       ├── context/          # Theme, Auth, Conversion contexts
│       ├── services/         # REST API, WebSocket subscriber, offline helpers
│       └── types/ utils/
├── docker-compose.yml        # API + Celery Worker + Beat + PostgreSQL + Redis
└── render.yaml               # Free-tier-compatible Render blueprint
```

---

## Quick Start (Local Development)

### 1. Backend (FastAPI)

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

### 2. Full Production Stack (Docker Compose)

```bash
docker compose up --build
```

This launches FastAPI, Celery worker, Celery Beat (hourly expired-file cleanup), PostgreSQL 16, and Redis 7.

### 3. Mobile App (Expo)

```bash
cd mobile
npm install
npx expo start
```

> On Android emulators, `localhost` automatically maps to `10.0.2.2`. On a physical phone, set your backend URL in **Settings → Backend Server URL**.

---

## Supported Conversion Categories

- **Documents:** PDF ↔ DOCX/DOC/TXT/HTML/PPTX/XLSX/PNG/JPG, PPTX ↔ PDF/PPT/JPG/PNG, XLSX ↔ PDF/CSV/TXT/JSON, CSV ↔ XLSX/JSON/PDF/TXT, TXT ↔ PDF/DOCX/HTML, HTML ↔ PDF/DOCX/TXT, EPUB → PDF/TXT, Markdown → PDF/HTML/DOCX/TXT
- **Images:** JPG, PNG, WEBP, AVIF, BMP, ICO, SVG, HEIC, GIF, TIFF, Images → PDF (with quality, compression, resizing, optional `rembg` background removal)
- **Videos:** MP4, MKV, AVI, MOV, WEBM, Video → GIF (palette-optimized), Video → MP3/WAV/AAC, compression (360p–4K, FPS, bitrates, aspect ratio, CRF)
- **Audio:** MP3, WAV, AAC, FLAC, OGG, M4A, Audio → MP4 (with generated waveform cover card), configurable bitrate, sample rate, channels
- **Archives:** ZIP, 7Z, TAR, TAR.GZ, RAR (extract + create + convert with zip-bomb and path traversal protection)
- **Utility Tools:** Merge PDFs, Split PDF (page range or all pages ZIP), Compress PDF (Ghostscript), Protect PDF (AES-256), Unlock PDF, PDF → Images ZIP, Images → Single PDF, QR Code Generator (PNG/JPG/SVG), JSON ↔ CSV ↔ XML ↔ XLSX

---

## Security & Reliability

- **Magic-byte & container inspection** (never trusts file extensions alone)
- **Executable binary & script blocking** (ELF, PE/MZ, Mach-O, shebang scripts)
- **Malware scanning hook** (EICAR test blocking, PDF `/Launch` action blocking, optional ClamAV `clamd`)
- **Archive bomb defenses** (max uncompressed size, file count limit, compression ratio guard, symlink/path-traversal rejection)
- **Safe XML parsing** (`defusedxml` prevents XXE / billion laughs)
- **Shell-free subprocess execution** (`shell=False`) with timeout and user cancellation
- **Output integrity validation** before any job can report `completed`
- **Automatic expiration & temp directory cleanup** (startup + hourly Celery Beat reaper)
- **Rate limiting** via `slowapi`

---

## Known Limitations

- **PDF → DOCX / DOC / XLSX / PPTX:** Complex multi-column layouts, embedded fonts, or scanned PDFs may require minor manual adjustments.
- **RAR Extraction:** Uses `rarfile`, `7z`, or `unrar-free`. Newer RAR5 or encrypted archives may require full `unrar` on the host.
- **AI Background Removal:** Optional to keep container images free-tier friendly. Install `rembg onnxruntime` and set `ENABLE_BG_REMOVAL=true` to enable.

---

## Running Backend Tests

```bash
cd backend
PYTHONPATH=. .venv/bin/pytest -v tests/test_conversions.py
```
