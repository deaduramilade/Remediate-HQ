"""Shared low-level sanitization and PDF export helpers for RemediateHQ backend services."""

from __future__ import annotations

import io


def sanitize_plain_text(raw: str | None, max_len: int = 240) -> str | None:
    """Strip non-printable control chars and HTML/template delimiters (<>{}) safely."""
    if not raw:
        return None
    cleaned = "".join(ch for ch in raw.strip() if ch.isprintable() and ch not in "<>{}")
    return cleaned[:max_len] or None


def sanitize_csv_cell(value: object) -> str:
    """Neutralize CWE-1236 spreadsheet formula injection triggers (=, +, -, @, tab, CR)."""
    text = "" if value is None else str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def _pdf_escape(text: str) -> str:
    ascii_safe = text.encode("latin-1", "replace").decode("latin-1")
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_simple_pdf(lines: list[str]) -> bytes:
    """Build a valid multi-page PDF 1.4 byte stream using standard Helvetica Type1 font."""
    lines_per_page = 46
    pages_lines = [
        lines[i : i + lines_per_page] for i in range(0, max(1, len(lines)), lines_per_page)
    ]

    objects: list[bytes] = []
    page_obj_ids = [4 + idx * 2 for idx in range(len(pages_lines))]
    kids_ref = " ".join(f"{pid} 0 R" for pid in page_obj_ids)

    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids_ref}] /Count {len(page_obj_ids)} >>\nendobj\n".encode(
            "latin-1"
        )
    )
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")

    for idx, page_lines in enumerate(pages_lines):
        page_id = 4 + idx * 2
        content_id = page_id + 1

        stream_cmds = ["BT", "/F1 9 Tf", "40 760 Td", "14 TL"]
        for line_idx, raw_line in enumerate(page_lines):
            escaped = _pdf_escape(raw_line[:108])
            stream_cmds.append(f"({escaped}) Tj" if line_idx == 0 else f"T* ({escaped}) Tj")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")

        objects.append(
            (
                f"{page_id} 0 obj\n"
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>\n"
                f"endobj\n"
            ).encode("latin-1")
        )
        objects.append(
            f"{content_id} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )

    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(out.tell())
        out.write(obj)

    xref_pos = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    out.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return out.getvalue()
