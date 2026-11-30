"""Робота з текстом: Markdown → HTML, типографіка, множина, розміри файлів."""

import re

import markdown

NON_BREAKING_SPACE = " "
TYPOGRAPHIC_APOSTROPHE = "’"
BYTES_IN_MEGABYTE = 1_048_576

# Однолітерні слова, які не можна лишати в кінці рядка («в Києві», «і фортепіано»).
_SHORT_WORD = re.compile(r"(?:(?<=^)|(?<=[\s(«> ]))([вузіїйаояВУЗІЇЙАОЯ])\s")
_APOSTROPHE_INSIDE_WORD = re.compile(r"(?<=\w)'(?=\w)")


def polish_typography(text: str) -> str:
    """Друкарський апостроф (пов’язане) і нерозривний пробіл після однолітерних слів."""
    text = _APOSTROPHE_INSIDE_WORD.sub(TYPOGRAPHIC_APOSTROPHE, text)
    return _SHORT_WORD.sub(rf"\1{NON_BREAKING_SPACE}", text)


def markdown_to_html(text: str | None) -> str:
    """Текст з адмінки (абзаци через порожній рядок) → HTML з абзацами."""
    text = (text or "").strip()
    if not text:
        return ""
    already_html = re.search(r"<p[\s>]", text) is not None
    html = text if already_html else markdown.markdown(text, output_format="html")
    return polish_typography(html)


def parse_credits(text: str | None) -> list[dict]:
    """Вихідні дані видання: кожен рядок «Роль: Ім'я» → {'role': ..., 'name': ...}."""
    credits = []
    for line in (text or "").splitlines():
        role, separator, name = line.partition(":")
        if separator and name.strip():
            credits.append({"role": role.strip(), "name": polish_typography(name.strip())})
    return credits


def plural_uk(count: int, one: str, few: str, many: str) -> str:
    """Українська множина: 1 твір · 2 твори · 5 творів · 21 твір."""
    count = abs(int(count))
    if count % 10 == 1 and count % 100 != 11:
        return one
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return few
    return many


def format_megabytes(size_bytes: int, language: str) -> str:
    """Розмір файла в мегабайтах: «15,2» українською, «15.2» англійською."""
    megabytes = size_bytes / BYTES_IN_MEGABYTE
    text = f"{megabytes:.1f}" if megabytes >= 1 else f"{megabytes:.2f}"
    return text.replace(".", ",") if language == "uk" else text


def format_duration(seconds: float | None) -> str:
    """Тривалість запису: 212.9 → «3:33»."""
    if not seconds:
        return ""
    total = int(round(seconds))
    return f"{total // 60}:{total % 60:02d}"
