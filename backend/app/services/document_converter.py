"""Document conversion service using LibreOffice headless, Pandoc, pdf2docx, PyMuPDF, openpyxl, python-pptx, and ReportLab."""

import csv
import html
import json
import shutil
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import fitz  # PyMuPDF
import markdown
import openpyxl
from bs4 import BeautifulSoup
from docx import Document as DocxDocument
from ebooklib import epub
from pdf2docx import Converter as Pdf2DocxConverter
from pptx import Presentation
from pptx.util import Inches
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib import colors

from app.core.config import get_settings
from app.utils.subprocess_runner import run_command


def _libreoffice_convert(
    input_path: Path,
    output_dir: Path,
    target_ext: str,
    timeout: int,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Invoke LibreOffice headless with an isolated user profile so concurrent jobs never lock."""
    profile_dir = output_dir / "_lo_profile"
    profile_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        "libreoffice",
        "--headless",
        f"-env:UserInstallation=file://{profile_dir}",
        "--convert-to",
        target_ext,
        "--outdir",
        str(output_dir),
        str(input_path),
    ]
    run_command(cmd, timeout=timeout, is_cancelled=is_cancelled)
    # LibreOffice writes <stem>.<target_ext_prefix>
    base_ext = target_ext.split(":")[0]
    expected = output_dir / f"{input_path.stem}.{base_ext}"
    if expected.exists():
        return expected
    matches = list(output_dir.glob(f"{input_path.stem}*.{base_ext}"))
    if matches:
        return matches[0]
    raise RuntimeError(f"LibreOffice did not produce expected .{base_ext} output.")


def _text_to_pdf(text: str, output_path: Path, title: str = "Document") -> Path:
    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=letter,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title=title,
    )
    styles = getSampleStyleSheet()
    body = styles["BodyText"]
    body.leading = 14
    story = []
    for block in text.splitlines():
        safe = html.escape(block) if block.strip() else "&nbsp;"
        story.append(Paragraph(safe, body))
        story.append(Spacer(1, 3))
    if not story:
        story.append(Paragraph("&nbsp;", body))
    doc.build(story)
    return output_path


def _html_to_pdf(html_content: str, output_path: Path, output_dir: Path, timeout: int, is_cancelled=None) -> Path:
    """Convert HTML to PDF using LibreOffice headless for rich layout support, with ReportLab fallback."""
    tmp_html = output_dir / "_render_source.html"
    if "<html" not in html_content.lower():
        html_content = (
            "<!DOCTYPE html><html><head><meta charset='utf-8'>"
            "<style>body{font-family:DejaVu Sans,sans-serif;font-size:11pt;line-height:1.5;color:#111827;padding:24px;}"
            "table{border-collapse:collapse;width:100%;margin:12px 0;}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left;}"
            "th{background:#f3f4f6;}h1,h2,h3{color:#1f2937;}pre,code{background:#f3f4f6;padding:2px 4px;border-radius:4px;}"
            "</style></head><body>" + html_content + "</body></html>"
        )
    tmp_html.write_text(html_content, encoding="utf-8")
    try:
        produced = _libreoffice_convert(tmp_html, output_dir, "pdf", timeout, is_cancelled=is_cancelled)
        shutil.move(str(produced), str(output_path))
        return output_path
    except Exception:
        soup = BeautifulSoup(html_content, "lxml")
        return _text_to_pdf(soup.get_text("\n"), output_path)


def _rows_to_pdf(rows: List[List[Any]], output_path: Path, title: str = "Table") -> Path:
    doc = SimpleDocTemplate(str(output_path), pagesize=letter, title=title)
    styles = getSampleStyleSheet()
    story = [Paragraph(html.escape(title), styles["Heading2"]), Spacer(1, 10)]
    if rows:
        clean_rows = [[str(c) if c is not None else "" for c in row[:12]] for row in rows[:500]]
        table = Table(clean_rows, repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#6C63FF")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F7F8FC")]),
                ]
            )
        )
        story.append(table)
    else:
        story.append(Paragraph("(Empty table)", styles["BodyText"]))
    doc.build(story)
    return output_path


def _extract_epub_html_and_text(input_path: Path) -> tuple[str, str]:
    book = epub.read_epub(str(input_path))
    html_parts: List[str] = []
    text_parts: List[str] = []
    for item in book.get_items():
        if item.get_type() == 9:  # ebooklib.ITEM_DOCUMENT
            raw = item.get_content().decode("utf-8", errors="ignore")
            soup = BeautifulSoup(raw, "lxml")
            body = soup.find("body")
            html_parts.append(str(body) if body else raw)
            text_parts.append(soup.get_text("\n", strip=True))
    return "\n<hr/>\n".join(html_parts), "\n\n".join(text_parts)


def convert_document(
    input_path: Path,
    output_dir: Path,
    source_format: str,
    target_format: str,
    preset: str = "balanced",
    options: Optional[Dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Convert between document formats using real conversion engines."""
    opts = dict(options or {})
    src = source_format.lower()
    tgt = target_format.lower()
    timeout = get_settings().CONVERSION_TIMEOUT_SECONDS
    output_path = output_dir / f"{input_path.stem}.{tgt}"

    if on_progress:
        on_progress(15, f"Converting {src.upper()} to {tgt.upper()}")

    # === PDF SOURCES ===
    if src == "pdf":
        if tgt == "txt":
            doc = fitz.open(str(input_path))
            pages = [page.get_text("text") for page in doc]
            doc.close()
            output_path.write_text("\n\n".join(pages), encoding="utf-8")
            return output_path

        if tgt == "html":
            doc = fitz.open(str(input_path))
            parts = [page.get_text("html") for page in doc]
            doc.close()
            full_html = (
                "<!DOCTYPE html><html><head><meta charset='utf-8'>"
                f"<title>{html.escape(input_path.stem)}</title></head><body>"
                + "\n<hr/>\n".join(parts)
                + "</body></html>"
            )
            output_path.write_text(full_html, encoding="utf-8")
            return output_path

        if tgt == "docx":
            if on_progress:
                on_progress(35, "Reconstructing DOCX layout from PDF")
            cv = Pdf2DocxConverter(str(input_path))
            try:
                cv.convert(str(output_path))
            finally:
                cv.close()
            return output_path

        if tgt == "doc":
            tmp_docx = output_dir / f"{input_path.stem}.docx"
            cv = Pdf2DocxConverter(str(input_path))
            try:
                cv.convert(str(tmp_docx))
            finally:
                cv.close()
            if on_progress:
                on_progress(70, "Converting reconstructed DOCX to legacy DOC")
            return _libreoffice_convert(tmp_docx, output_dir, "doc", timeout, is_cancelled=is_cancelled)

        if tgt == "pptx":
            doc = fitz.open(str(input_path))
            prs = Presentation()
            prs.slide_width = Inches(13.333)
            prs.slide_height = Inches(7.5)
            blank = prs.slide_layouts[6]
            total = len(doc)
            for idx, page in enumerate(doc):
                pix = page.get_pixmap(dpi=150)
                img_file = output_dir / f"_pdf_slide_{idx}.png"
                pix.save(str(img_file))
                slide = prs.slides.add_slide(blank)
                slide.shapes.add_picture(str(img_file), Inches(0), Inches(0), width=prs.slide_width)
                if on_progress:
                    on_progress(20 + (idx + 1) / max(1, total) * 70, f"Rendering slide {idx + 1}/{total}")
            doc.close()
            prs.save(str(output_path))
            return output_path

        if tgt == "xlsx":
            doc = fitz.open(str(input_path))
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = "Extracted"
            row_idx = 1
            found_tables = False
            for p_idx, page in enumerate(doc):
                try:
                    tabs = page.find_tables()
                    for tab in tabs.tables:
                        found_tables = True
                        for r in tab.extract():
                            ws.append([c if c is not None else "" for c in r])
                            row_idx += 1
                        ws.append([])
                        row_idx += 1
                except Exception:
                    pass
                if not found_tables:
                    ws.append([f"--- Page {p_idx + 1} ---"])
                    for line in page.get_text("text").splitlines():
                        if line.strip():
                            ws.append([line])
            doc.close()
            wb.save(str(output_path))
            return output_path

        if tgt in {"png", "jpg"}:
            # Single-page -> direct image; multi-page -> first page (use pdf_to_images tool for ZIP of all pages)
            doc = fitz.open(str(input_path))
            page_num = max(0, min(len(doc) - 1, int(opts.get("page", 1)) - 1))
            dpi = int(opts.get("dpi", 150))
            pix = doc[page_num].get_pixmap(dpi=dpi)
            if tgt == "png":
                pix.save(str(output_path))
            else:
                pix.save(str(output_path), jpg_quality=int(opts.get("quality", 88)))
            doc.close()
            return output_path

    # === DOCX / DOC SOURCES ===
    if src in {"docx", "doc"}:
        if tgt == "txt" and src == "docx":
            d = DocxDocument(str(input_path))
            lines = [p.text for p in d.paragraphs]
            for table in d.tables:
                for row in table.rows:
                    lines.append("\t".join(cell.text.strip() for cell in row.cells))
            output_path.write_text("\n".join(lines), encoding="utf-8")
            return output_path
        if tgt in {"pdf", "html", "rtf", "odt", "docx", "txt"}:
            return _libreoffice_convert(input_path, output_dir, tgt, timeout, is_cancelled=is_cancelled)

    # === PPTX / PPT SOURCES ===
    if src in {"pptx", "ppt"}:
        if tgt in {"pdf", "ppt", "pptx"}:
            return _libreoffice_convert(input_path, output_dir, tgt, timeout, is_cancelled=is_cancelled)
        if tgt in {"jpg", "png"}:
            tmp_pdf = _libreoffice_convert(input_path, output_dir, "pdf", timeout, is_cancelled=is_cancelled)
            doc = fitz.open(str(tmp_pdf))
            page_num = max(0, min(len(doc) - 1, int(opts.get("page", 1)) - 1))
            pix = doc[page_num].get_pixmap(dpi=150)
            if tgt == "png":
                pix.save(str(output_path))
            else:
                pix.save(str(output_path), jpg_quality=90)
            doc.close()
            return output_path

    # === XLSX SOURCES ===
    if src == "xlsx":
        if tgt == "pdf":
            return _libreoffice_convert(input_path, output_dir, "pdf", timeout, is_cancelled=is_cancelled)
        wb = openpyxl.load_workbook(str(input_path), data_only=True)
        ws = wb.active
        rows = [["" if v is None else v for v in r] for r in ws.iter_rows(values_only=True)]
        if tgt == "csv":
            with open(output_path, "w", newline="", encoding="utf-8") as f:
                csv.writer(f).writerows(rows)
            return output_path
        if tgt == "txt":
            output_path.write_text("\n".join("\t".join(str(c) for c in r) for r in rows), encoding="utf-8")
            return output_path
        if tgt == "json":
            if rows:
                headers = [str(h) if h != "" else f"col_{i}" for i, h in enumerate(rows[0])]
                records = [dict(zip(headers, r)) for r in rows[1:]]
            else:
                records = []
            output_path.write_text(json.dumps(records, indent=2, default=str), encoding="utf-8")
            return output_path

    # === CSV SOURCES ===
    if src == "csv":
        with open(input_path, "r", encoding="utf-8-sig", errors="replace", newline="") as f:
            rows = list(csv.reader(f))
        if tgt == "xlsx":
            wb = openpyxl.Workbook()
            ws = wb.active
            for r in rows:
                ws.append(r)
            wb.save(str(output_path))
            return output_path
        if tgt == "txt":
            output_path.write_text("\n".join("\t".join(r) for r in rows), encoding="utf-8")
            return output_path
        if tgt == "json":
            if rows:
                headers = rows[0]
                records = [dict(zip(headers, r)) for r in rows[1:]]
            else:
                records = []
            output_path.write_text(json.dumps(records, indent=2), encoding="utf-8")
            return output_path
        if tgt == "pdf":
            return _rows_to_pdf(rows, output_path, title=input_path.stem)

    # === TXT SOURCES ===
    if src == "txt":
        text = input_path.read_text(encoding="utf-8", errors="replace")
        if tgt == "pdf":
            return _text_to_pdf(text, output_path, title=input_path.stem)
        if tgt == "docx":
            d = DocxDocument()
            for line in text.splitlines():
                d.add_paragraph(line)
            d.save(str(output_path))
            return output_path
        if tgt == "html":
            body = "<br/>\n".join(html.escape(line) for line in text.splitlines())
            output_path.write_text(
                f"<!DOCTYPE html><html><head><meta charset='utf-8'><title>{html.escape(input_path.stem)}</title></head><body><p>{body}</p></body></html>",
                encoding="utf-8",
            )
            return output_path

    # === HTML SOURCES ===
    if src == "html":
        html_content = input_path.read_text(encoding="utf-8", errors="replace")
        if tgt == "pdf":
            return _html_to_pdf(html_content, output_path, output_dir, timeout, is_cancelled=is_cancelled)
        if tgt == "docx":
            try:
                run_command(
                    ["pandoc", str(input_path), "-o", str(output_path)],
                    timeout=timeout,
                    is_cancelled=is_cancelled,
                )
                return output_path
            except Exception:
                return _libreoffice_convert(input_path, output_dir, "docx", timeout, is_cancelled=is_cancelled)
        if tgt == "txt":
            soup = BeautifulSoup(html_content, "lxml")
            output_path.write_text(soup.get_text("\n"), encoding="utf-8")
            return output_path

    # === MARKDOWN SOURCES ===
    if src == "md":
        md_text = input_path.read_text(encoding="utf-8", errors="replace")
        rendered_html = markdown.markdown(md_text, extensions=["tables", "fenced_code", "toc"])
        if tgt == "html":
            full_html = (
                "<!DOCTYPE html><html><head><meta charset='utf-8'>"
                f"<title>{html.escape(input_path.stem)}</title>"
                "<style>body{font-family:system-ui,sans-serif;max-width:860px;margin:40px auto;padding:0 20px;line-height:1.6;color:#111827;}"
                "pre{background:#111827;color:#f9fafb;padding:14px;border-radius:8px;overflow-x:auto;}"
                "code{background:#f3f4f6;padding:2px 5px;border-radius:4px;}pre code{background:transparent;padding:0;}"
                "table{border-collapse:collapse;width:100%;}th,td{border:1px solid #e5e7eb;padding:8px;text-align:left;}</style>"
                f"</head><body>{rendered_html}</body></html>"
            )
            output_path.write_text(full_html, encoding="utf-8")
            return output_path
        if tgt == "pdf":
            return _html_to_pdf(rendered_html, output_path, output_dir, timeout, is_cancelled=is_cancelled)
        if tgt == "docx":
            run_command(["pandoc", str(input_path), "-o", str(output_path)], timeout=timeout, is_cancelled=is_cancelled)
            return output_path
        if tgt == "txt":
            soup = BeautifulSoup(rendered_html, "lxml")
            output_path.write_text(soup.get_text("\n"), encoding="utf-8")
            return output_path

    # === EPUB SOURCES ===
    if src == "epub":
        epub_html, epub_text = _extract_epub_html_and_text(input_path)
        if tgt == "txt":
            output_path.write_text(epub_text, encoding="utf-8")
            return output_path
        if tgt == "pdf":
            return _html_to_pdf(epub_html, output_path, output_dir, timeout, is_cancelled=is_cancelled)

    raise ValueError(f"Unsupported document conversion: {src} -> {tgt}")
