from pathlib import Path

import fitz  # PyMuPDF
from docx import Document


class ScannedFileError(Exception): ...

def extract_text(path: Path) -> str:
    if path.suffix.lower() == ".pdf":
        with fitz.open(path) as doc:
            text = "\n".join(page.get_text() for page in doc)
            page_count = max(len(doc), 1)
        if len(text.strip()) < 50 * page_count:
            raise ScannedFileError("This PDF looks scanned. Scanned files are not supported yet.")
        return text
    d = Document(str(path))
    parts = [p.text for p in d.paragraphs]
    for table in d.tables:
        for row in table.rows:
            parts.append(" | ".join(c.text for c in row.cells))
    return "\n".join(parts)