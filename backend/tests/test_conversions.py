"""Real end-to-end conversion tests for ConvertX backend across ALL categories & security checks."""

import io
import json
import subprocess
import time
import zipfile
from pathlib import Path

import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from PIL import Image
from reportlab.pdfgen import canvas

from app.main import app
from app.models.database import init_db

client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def _setup_db():
    init_db()


def _wait_for_job(job_id: str, timeout: float = 45.0) -> dict:
    start = time.monotonic()
    while time.monotonic() - start < timeout:
        res = client.get(f"/api/jobs/{job_id}")
        assert res.status_code == 200, res.text
        data = res.json()
        if data["status"] in {"completed", "failed", "cancelled"}:
            return data
        time.sleep(0.25)
    raise AssertionError(f"Job {job_id} did not finish within {timeout}s")


def _make_png(width: int = 120, height: int = 90) -> bytes:
    img = Image.new("RGBA", (width, height), (108, 99, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_pdf(text: str = "Hello ConvertX PDF") -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    c.drawString(100, 750, text)
    c.showPage()
    c.drawString(100, 750, "Second page content")
    c.save()
    return buf.getvalue()


def _make_docx(text: str = "Hello ConvertX DOCX") -> bytes:
    doc = DocxDocument()
    doc.add_heading("ConvertX Test", level=1)
    doc.add_paragraph(text)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_audio_wav(tmp_path: Path) -> bytes:
    wav_path = tmp_path / "tone.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", str(wav_path)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return wav_path.read_bytes()


def _make_video_mp4(tmp_path: Path) -> bytes:
    mp4_path = tmp_path / "sample.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=1:size=320x240:rate=10",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            str(mp4_path),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return mp4_path.read_bytes()


def _make_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("hello.txt", "ConvertX archive test!")
        zf.writestr("nested/data.json", json.dumps({"ok": True}))
    return buf.getvalue()


def test_health_and_capabilities():
    h = client.get("/health")
    assert h.status_code == 200
    body = h.json()
    assert body["status"] == "ok"
    assert body["engines"]["ffmpeg"] is True
    assert body["engines"]["libreoffice"] is True
    assert body["engines"]["pandoc"] is True

    caps = client.get("/api/formats/capabilities")
    assert caps.status_code == 200
    data = caps.json()
    assert "pdf" in data["matrix"]
    assert "mp4" in data["matrix"]
    assert len(data["categories"]) == 6


def test_security_blocks_fake_executable_and_eicar():
    # Executable disguised as .png
    res = client.post(
        "/api/upload",
        files={"file": ("evil.png", b"\x7fELF\x02\x01\x01\x00" + b"\x00" * 64, "image/png")},
    )
    assert res.status_code == 400
    assert "executable" in res.json()["detail"].lower()

    # EICAR test signature
    eicar = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
    res2 = client.post(
        "/api/upload",
        files={"file": ("doc.txt", eicar, "text/plain")},
    )
    assert res2.status_code == 400
    assert "malware" in res2.json()["detail"].lower()


def test_image_conversions():
    png_bytes = _make_png()
    up = client.post("/api/upload", files={"file": ("sample.png", png_bytes, "image/png")})
    assert up.status_code == 200
    file_id = up.json()["id"]
    assert up.json()["detected_format"] == "png"

    for tgt in ("jpg", "webp", "bmp", "ico", "pdf"):
        job_res = client.post(
            "/api/convert",
            json={"source_file_id": file_id, "target_format": tgt, "preset": "balanced"},
        )
        assert job_res.status_code == 202, job_res.text
        done = _wait_for_job(job_res.json()["id"])
        assert done["status"] == "completed", f"PNG->{tgt} failed: {done}"
        dl = client.get(done["download_url"])
        assert dl.status_code == 200
        assert len(dl.content) > 0

    # Unsupported conversion must return 400
    bad = client.post("/api/convert", json={"source_file_id": file_id, "target_format": "mp3"})
    assert bad.status_code == 400


def test_svg_to_png_conversion():
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="35" fill="#6C63FF"/></svg>'
    up = client.post("/api/upload", files={"file": ("icon.svg", svg, "image/svg+xml")})
    assert up.status_code == 200
    assert up.json()["detected_format"] == "svg"
    job = client.post("/api/convert", json={"source_file_id": up.json()["id"], "target_format": "png"})
    done = _wait_for_job(job.json()["id"])
    assert done["status"] == "completed", done


def test_document_conversions():
    # PDF -> TXT, DOCX, HTML, PNG
    pdf_bytes = _make_pdf()
    up_pdf = client.post("/api/upload", files={"file": ("test.pdf", pdf_bytes, "application/pdf")})
    assert up_pdf.status_code == 200
    pdf_id = up_pdf.json()["id"]
    for tgt in ("txt", "html", "docx", "png"):
        job = client.post("/api/convert", json={"source_file_id": pdf_id, "target_format": tgt})
        done = _wait_for_job(job.json()["id"])
        assert done["status"] == "completed", f"PDF->{tgt} failed: {done}"

    # DOCX -> PDF, TXT
    docx_bytes = _make_docx()
    up_docx = client.post(
        "/api/upload",
        files={"file": ("report.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert up_docx.status_code == 200
    assert up_docx.json()["detected_format"] == "docx"
    for tgt in ("pdf", "txt"):
        job = client.post("/api/convert", json={"source_file_id": up_docx.json()["id"], "target_format": tgt})
        done = _wait_for_job(job.json()["id"])
        assert done["status"] == "completed", f"DOCX->{tgt} failed: {done}"

    # Markdown -> HTML & PDF
    md = b"# ConvertX\n\n**Universal** file converter.\n\n- Fast\n- Secure\n"
    up_md = client.post("/api/upload", files={"file": ("notes.md", md, "text/markdown")})
    assert up_md.status_code == 200
    for tgt in ("html", "pdf"):
        job = client.post("/api/convert", json={"source_file_id": up_md.json()["id"], "target_format": tgt})
        done = _wait_for_job(job.json()["id"])
        assert done["status"] == "completed", f"MD->{tgt} failed: {done}"


def test_audio_conversions(tmp_path: Path):
    wav_bytes = _make_audio_wav(tmp_path)
    up = client.post("/api/upload", files={"file": ("tone.wav", wav_bytes, "audio/wav")})
    assert up.status_code == 200
    assert up.json()["detected_format"] == "wav"
    for tgt in ("mp3", "flac", "ogg", "mp4"):
        job = client.post("/api/convert", json={"source_file_id": up.json()["id"], "target_format": tgt})
        done = _wait_for_job(job.json()["id"])
        assert done["status"] == "completed", f"WAV->{tgt} failed: {done}"


def test_video_conversions(tmp_path: Path):
    mp4_bytes = _make_video_mp4(tmp_path)
    up = client.post("/api/upload", files={"file": ("clip.mp4", mp4_bytes, "video/mp4")})
    assert up.status_code == 200
    assert up.json()["detected_format"] == "mp4"
    for tgt in ("mkv", "gif", "mp3"):
        job = client.post(
            "/api/convert",
            json={"source_file_id": up.json()["id"], "target_format": tgt, "options": {"resolution": "360p"}},
        )
        done = _wait_for_job(job.json()["id"])
        assert done["status"] == "completed", f"MP4->{tgt} failed: {done}"


def test_archive_conversions():
    zip_bytes = _make_zip()
    up = client.post("/api/upload", files={"file": ("bundle.zip", zip_bytes, "application/zip")})
    assert up.status_code == 200
    assert up.json()["detected_format"] == "zip"
    for tgt in ("7z", "tar", "tar.gz"):
        job = client.post("/api/convert", json={"source_file_id": up.json()["id"], "target_format": tgt})
        done = _wait_for_job(job.json()["id"])
        assert done["status"] == "completed", f"ZIP->{tgt} failed: {done}"


def test_data_and_pdf_tools_and_qr():
    # JSON -> CSV & XML
    data = json.dumps([{"name": "Alice", "score": 95}, {"name": "Bob", "score": 88}]).encode()
    up_json = client.post("/api/upload", files={"file": ("scores.json", data, "application/json")})
    assert up_json.status_code == 200
    assert up_json.json()["detected_format"] == "json"
    for tgt in ("csv", "xml", "xlsx"):
        job = client.post("/api/convert", json={"source_file_id": up_json.json()["id"], "target_format": tgt})
        done = _wait_for_job(job.json()["id"])
        assert done["status"] == "completed", f"JSON->{tgt} failed: {done}"

    # PDF Merge + Compress + Protect + Unlock + Split + To Images
    p1 = client.post("/api/upload", files={"file": ("a.pdf", _make_pdf("Doc A"), "application/pdf")}).json()["id"]
    p2 = client.post("/api/upload", files={"file": ("b.pdf", _make_pdf("Doc B"), "application/pdf")}).json()["id"]

    merge_job = client.post("/api/tools/run", json={"tool_id": "pdf_merge", "file_ids": [p1, p2]})
    merged = _wait_for_job(merge_job.json()["id"])
    assert merged["status"] == "completed", merged

    comp_job = client.post("/api/tools/run", json={"tool_id": "pdf_compress", "file_ids": [p1]})
    assert _wait_for_job(comp_job.json()["id"])["status"] == "completed"

    prot_job = client.post("/api/tools/run", json={"tool_id": "pdf_protect", "file_ids": [p1], "options": {"password": "secret"}})
    prot_done = _wait_for_job(prot_job.json()["id"])
    assert prot_done["status"] == "completed", prot_done

    # Re-upload protected PDF and unlock it with password
    prot_bytes = client.get(prot_done["download_url"]).content
    p_locked = client.post("/api/upload", files={"file": ("locked.pdf", prot_bytes, "application/pdf")}).json()["id"]
    unlock_job = client.post("/api/tools/run", json={"tool_id": "pdf_unlock", "file_ids": [p_locked], "options": {"password": "secret"}})
    assert _wait_for_job(unlock_job.json()["id"])["status"] == "completed"

    split_job = client.post("/api/tools/run", json={"tool_id": "pdf_split", "file_ids": [p1], "options": {"page_range": "1"}})
    assert _wait_for_job(split_job.json()["id"])["status"] == "completed"

    pdf_img_job = client.post("/api/tools/run", json={"tool_id": "pdf_to_images", "file_ids": [p1], "options": {"image_format": "png"}})
    assert _wait_for_job(pdf_img_job.json()["id"])["status"] == "completed"

    # QR Code -> PNG & SVG
    qr_job = client.post("/api/tools/run", json={"tool_id": "qr_generate", "options": {"content": "https://convertx.app", "target_format": "png"}})
    assert _wait_for_job(qr_job.json()["id"])["status"] == "completed"
    qr_svg = client.post("/api/tools/run", json={"tool_id": "qr_generate", "options": {"content": "https://convertx.app", "target_format": "svg"}})
    assert _wait_for_job(qr_svg.json()["id"])["status"] == "completed"
