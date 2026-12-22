"""Additional conversion & utility tools: PDF tools, QR generation, and structured data converters."""

import csv
import io
import json
import zipfile
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional
from xml.etree.ElementTree import Element, SubElement, tostring
from xml.dom import minidom

import defusedxml.ElementTree as SafeET
import fitz  # PyMuPDF
import openpyxl
import qrcode
from pypdf import PdfReader, PdfWriter

from app.core.capabilities import SMART_PRESETS
from app.core.config import get_settings
from app.utils.subprocess_runner import run_command


# ===================== DATA CONVERTERS =====================

def _xml_element_to_dict(elem: Any) -> Any:
    children = list(elem)
    if not children:
        text = (elem.text or "").strip()
        if elem.attrib:
            return {"@attributes": dict(elem.attrib), "#text": text}
        return text
    result: Dict[str, Any] = {}
    if elem.attrib:
        result["@attributes"] = dict(elem.attrib)
    for child in children:
        val = _xml_element_to_dict(child)
        tag = child.tag
        if tag in result:
            if not isinstance(result[tag], list):
                result[tag] = [result[tag]]
            result[tag].append(val)
        else:
            result[tag] = val
    return result


def _dict_to_xml(tag: str, data: Any, parent: Optional[Element] = None) -> Element:
    elem = Element(tag) if parent is None else SubElement(parent, tag)
    if isinstance(data, dict):
        for k, v in data.items():
            safe_tag = "".join(c if c.isalnum() or c in "_-" else "_" for c in str(k)) or "item"
            if safe_tag[0].isdigit():
                safe_tag = f"item_{safe_tag}"
            if isinstance(v, list):
                for entry in v:
                    _dict_to_xml(safe_tag, entry, elem)
            else:
                _dict_to_xml(safe_tag, v, elem)
    elif isinstance(data, list):
        for entry in data:
            _dict_to_xml("item", entry, elem)
    else:
        elem.text = "" if data is None else str(data)
    return elem


def convert_data_format(
    input_path: Path,
    output_dir: Path,
    source_format: str,
    target_format: str,
    on_progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    """Convert between JSON, CSV, XML, and XLSX safely."""
    src = source_format.lower()
    tgt = target_format.lower()
    output_path = output_dir / f"{input_path.stem}.{tgt}"

    if on_progress:
        on_progress(25, f"Parsing {src.upper()} data")

    if src == "json":
        data = json.loads(input_path.read_text(encoding="utf-8-sig"))
        records = data if isinstance(data, list) else [data]
        if tgt == "csv":
            keys: List[str] = []
            for r in records:
                if isinstance(r, dict):
                    for k in r.keys():
                        if k not in keys:
                            keys.append(k)
            with open(output_path, "w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                if keys:
                    writer.writerow(keys)
                    for r in records:
                        if isinstance(r, dict):
                            writer.writerow([json.dumps(r[k]) if isinstance(r.get(k), (dict, list)) else r.get(k, "") for k in keys])
                        else:
                            writer.writerow([r])
                else:
                    writer.writerow(["value"])
                    for r in records:
                        writer.writerow([r])
            return output_path

        if tgt == "xml":
            root = _dict_to_xml("root", data)
            pretty = minidom.parseString(tostring(root, encoding="utf-8")).toprettyxml(indent="  ")
            output_path.write_text(pretty, encoding="utf-8")
            return output_path

        if tgt == "xlsx":
            wb = openpyxl.Workbook()
            ws = wb.active
            if records and isinstance(records[0], dict):
                headers = list(records[0].keys())
                ws.append(headers)
                for r in records:
                    ws.append([json.dumps(r.get(h)) if isinstance(r.get(h), (dict, list)) else r.get(h, "") for h in headers])
            else:
                for r in records:
                    ws.append([str(r)])
            wb.save(str(output_path))
            return output_path

    if src == "xml":
        # Safe XML parsing via defusedxml blocks XXE / billion laughs attacks
        tree = SafeET.parse(str(input_path))
        root = tree.getroot()
        obj = {root.tag: _xml_element_to_dict(root)}
        if tgt == "json":
            output_path.write_text(json.dumps(obj, indent=2), encoding="utf-8")
            return output_path
        if tgt == "csv":
            children = list(root)
            rows = []
            for ch in children:
                val = _xml_element_to_dict(ch)
                rows.append(val if isinstance(val, dict) else {"value": val})
            keys = []
            for r in rows:
                for k in r.keys():
                    if k not in keys:
                        keys.append(k)
            with open(output_path, "w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(keys or ["value"])
                for r in rows:
                    writer.writerow([r.get(k, "") for k in (keys or ["value"])])
            return output_path

    raise ValueError(f"Unsupported data conversion: {src} -> {tgt}")


# ===================== PDF UTILITIES =====================

def merge_pdfs(
    input_paths: List[Path],
    output_dir: Path,
    output_name: str = "merged.pdf",
    on_progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    if len(input_paths) < 2:
        raise ValueError("Please select at least 2 PDF files to merge.")
    writer = PdfWriter()
    for idx, p in enumerate(input_paths):
        reader = PdfReader(str(p))
        for page in reader.pages:
            writer.add_page(page)
        if on_progress:
            on_progress(15 + (idx + 1) / len(input_paths) * 75, f"Merged {idx + 1}/{len(input_paths)} PDFs")
    out = output_dir / output_name
    with open(out, "wb") as f:
        writer.write(f)
    return out


def _parse_page_range(page_spec: str, max_pages: int) -> List[int]:
    """Parse '1-3, 5' into 0-based page indices."""
    indices: List[int] = []
    for part in page_spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            start_s, end_s = part.split("-", 1)
            start = max(1, int(start_s.strip()))
            end = min(max_pages, int(end_s.strip()))
            indices.extend(range(start - 1, end))
        else:
            num = int(part)
            if 1 <= num <= max_pages:
                indices.append(num - 1)
    return indices


def split_pdf(
    input_path: Path,
    output_dir: Path,
    page_range: Optional[str] = None,
    on_progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    """Extract specified page range to a PDF, or split every page into a ZIP."""
    reader = PdfReader(str(input_path))
    total = len(reader.pages)
    if total == 0:
        raise ValueError("PDF has no pages to split.")

    if page_range and page_range.strip():
        indices = _parse_page_range(page_range, total)
        if not indices:
            raise ValueError(f"Page range '{page_range}' matched no pages (document has {total} pages).")
        writer = PdfWriter()
        for i in indices:
            writer.add_page(reader.pages[i])
        out = output_dir / f"{input_path.stem}_pages.pdf"
        with open(out, "wb") as f:
            writer.write(f)
        return out

    # Split every page into a separate PDF packaged as ZIP
    out_zip = output_dir / f"{input_path.stem}_split_pages.zip"
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, page in enumerate(reader.pages):
            writer = PdfWriter()
            writer.add_page(page)
            buf = io.BytesIO()
            writer.write(buf)
            zf.writestr(f"{input_path.stem}_page_{idx + 1}.pdf", buf.getvalue())
            if on_progress:
                on_progress(15 + (idx + 1) / total * 75, f"Split page {idx + 1}/{total}")
    return out_zip


def compress_pdf(
    input_path: Path,
    output_dir: Path,
    preset: str = "balanced",
    options: Optional[Dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Path:
    """Compress PDF using Ghostscript pdfwrite presets."""
    opts = dict(options or {})
    level = str(opts.get("compression_level", SMART_PRESETS.get(preset, SMART_PRESETS["balanced"])["pdf"]["compression_level"]))
    gs_preset = {"high": "/screen", "medium": "/ebook", "low": "/printer"}.get(level, "/ebook")
    output_path = output_dir / f"{input_path.stem}_compressed.pdf"
    if on_progress:
        on_progress(30, f"Optimizing PDF streams ({level} compression)")
    run_command(
        [
            "gs",
            "-sDEVICE=pdfwrite",
            "-dCompatibilityLevel=1.4",
            f"-dPDFSETTINGS={gs_preset}",
            "-dNOPAUSE",
            "-dQUIET",
            "-dBATCH",
            f"-sOutputFile={output_path}",
            str(input_path),
        ],
        timeout=get_settings().CONVERSION_TIMEOUT_SECONDS,
        is_cancelled=is_cancelled,
    )
    return output_path


def protect_pdf(input_path: Path, output_dir: Path, password: str) -> Path:
    """Encrypt a PDF with AES-256 password protection."""
    if not password or len(password) < 1:
        raise ValueError("A password is required to protect this PDF.")
    reader = PdfReader(str(input_path))
    if reader.is_encrypted:
        raise ValueError("This PDF is already password-protected.")
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.encrypt(user_password=password, owner_password=password, algorithm="AES-256")
    out = output_dir / f"{input_path.stem}_protected.pdf"
    with open(out, "wb") as f:
        writer.write(f)
    return out


def unlock_pdf(input_path: Path, output_dir: Path, password: str) -> Path:
    """Remove password protection when the user supplies the correct password."""
    if not password:
        raise ValueError("Please provide the PDF's current password to unlock it.")
    reader = PdfReader(str(input_path))
    if not reader.is_encrypted:
        out = output_dir / f"{input_path.stem}_unlocked.pdf"
        out.write_bytes(input_path.read_bytes())
        return out
    res = reader.decrypt(password)
    if res == 0:
        raise ValueError("Incorrect password. Unable to decrypt this PDF.")
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    out = output_dir / f"{input_path.stem}_unlocked.pdf"
    with open(out, "wb") as f:
        writer.write(f)
    return out


def pdf_to_images_zip(
    input_path: Path,
    output_dir: Path,
    image_format: str = "png",
    dpi: int = 150,
    on_progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    """Render every page of a PDF as PNG or JPG images bundled into a ZIP."""
    fmt = "jpg" if image_format.lower() in {"jpg", "jpeg"} else "png"
    dpi = max(72, min(300, int(dpi)))
    doc = fitz.open(str(input_path))
    total = len(doc)
    out_zip = output_dir / f"{input_path.stem}_images.zip"
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, page in enumerate(doc):
            pix = page.get_pixmap(dpi=dpi)
            img_bytes = pix.tobytes("png" if fmt == "png" else "jpeg")
            zf.writestr(f"{input_path.stem}_page_{idx + 1}.{fmt}", img_bytes)
            if on_progress:
                on_progress(15 + (idx + 1) / max(1, total) * 75, f"Rendered page {idx + 1}/{total}")
    doc.close()
    return out_zip


# ===================== QR CODE GENERATOR =====================

def generate_qr_code(
    content: str,
    output_dir: Path,
    target_format: str = "png",
    options: Optional[Dict[str, Any]] = None,
) -> Path:
    """Generate a high-resolution QR code image (PNG, JPG, or SVG)."""
    if not content or not content.strip():
        raise ValueError("Please enter text or a URL to encode in the QR code.")
    opts = dict(options or {})
    fmt = target_format.lower()
    box_size = max(4, min(24, int(opts.get("box_size", 10))))
    border = max(1, min(10, int(opts.get("border", 4))))
    fg = str(opts.get("fill_color", "#111827"))
    bg = str(opts.get("back_color", "#FFFFFF"))

    if fmt == "svg":
        from qrcode.image.svg import SvgImage

        img = qrcode.make(content.strip(), image_factory=SvgImage, box_size=box_size, border=border)
        out = output_dir / "convertx_qr.svg"
        img.save(str(out))
        return out

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=box_size,
        border=border,
    )
    qr.add_data(content.strip())
    qr.make(fit=True)
    img = qr.make_image(fill_color=fg, back_color=bg).convert("RGB")
    if fmt == "jpg":
        out = output_dir / "convertx_qr.jpg"
        img.save(out, format="JPEG", quality=95)
        return out
    out = output_dir / "convertx_qr.png"
    img.save(out, format="PNG")
    return out
