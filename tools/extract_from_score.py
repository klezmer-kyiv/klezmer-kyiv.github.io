"""Дістає з повного PDF збірки окремі партії інструментів та обкладинку.

Упорядниця надсилає один файл — повну збірку (партитура + партії + обкладинки).
Сайту потрібні ще окремі PDF партій і картинка обкладинки. Цей скрипт дістає їх
із повного PDF, щоб не просити в неї окремі файли й не розійтися з версією збірки.

Запускати після кожної заміни повного PDF, з кореня репозиторію:

    uv run --with-requirements requirements.txt python tools/extract_from_score.py

УВАГА: сторінки партій записані нижче вручну (PART_PAGES), бо в збірці партії скрипки
й кларнета йдуть упереміш. Якщо в новій версії збірки нумерація зсунулась, оновіть їх
за змістом збірки (стор. 4 PDF). Скрипт сам перевіряє кожну сторінку й зупиняється,
якщо на ній немає нот або перша сторінка твору підписана іншим інструментом, —
тож переплутані сторінки на сайт не потраплять.
"""

import io
import sys
from pathlib import Path

import pymupdf
from PIL import Image

from sitebuilder import config
from sitebuilder.content import load_yaml, media_file
from sitebuilder.score import is_music_page

# Файл партії → інструмент, яким підписано її сторінки, і сторінки PDF (рахунок від 1).
PART_PAGES = {
    "klezmer-kyiv-violin.pdf": {
        "instrument": "Violin",
        "pages": "92-94, 97-98, 101-102, 105, 107-108, 111-112, 115, 117-118, 122-123, 126-127",
    },
    "klezmer-kyiv-clarinet-bb.pdf": {
        "instrument": "Clarinet",
        "pages": "95-96, 99-100, 103-104, 106, 109-110, 113-114, 116, 119-121, 124-125, 128-129",
    },
}
INSTRUMENTS = tuple(part["instrument"] for part in PART_PAGES.values())

PDF_DIR = config.MEDIA_DIR / "pdf"
COVER_FILE = config.MEDIA_DIR / "img" / "cover.jpg"
COVER_PAGE = 1  # перша сторінка PDF — обкладинка одним зображенням
COVER_WIDTH_PX = 1654  # A4 при 200 dpi: досить для першого екрана сайту й не роздуває репозиторій
COVER_JPEG_QUALITY = 90


def parse_page_ranges(text: str) -> list[int]:
    """'92-94, 97' → [92, 93, 94, 97] (номери сторінок від 1)."""
    pages = []
    for chunk in text.split(","):
        first, _, last = chunk.strip().partition("-")
        pages.extend(range(int(first), int(last or first) + 1))
    return pages


def check_part_pages(score: pymupdf.Document, instrument: str, page_numbers: list[int]) -> None:
    """Зупиняє скрипт, якщо серед сторінок партії є чужа: без нот або підписана іншим інструментом."""
    other_instruments = [name for name in INSTRUMENTS if name != instrument]
    for number in page_numbers:
        if not 1 <= number <= score.page_count:
            raise SystemExit(f"Сторінки {number} у збірці немає (усього {score.page_count}) — оновіть PART_PAGES")
        text = score[number - 1].get_text()
        if not is_music_page(text):
            raise SystemExit(f"Сторінка {number} не нотна — оновіть PART_PAGES за змістом збірки")
        # Назва інструмента надрукована лише на першій сторінці кожного твору в партії.
        if instrument not in text and any(name in text for name in other_instruments):
            raise SystemExit(
                f"Сторінка {number} підписана іншим інструментом, а не «{instrument}» — оновіть PART_PAGES"
            )


def extract_part(score: pymupdf.Document, page_numbers: list[int], destination: Path) -> int:
    """Збирає окремий PDF із вибраних сторінок збірки; повертає кількість сторінок."""
    with pymupdf.open() as part:
        for number in page_numbers:
            part.insert_pdf(score, from_page=number - 1, to_page=number - 1)
        part.save(destination, garbage=4, deflate=True)
        return part.page_count


def extract_cover(score: pymupdf.Document, destination: Path) -> tuple[int, int]:
    """Дістає зображення обкладинки з першої сторінки та зменшує до ширини для сайту."""
    images = score[COVER_PAGE - 1].get_images()
    if not images:
        raise SystemExit("На першій сторінці PDF немає зображення обкладинки")
    raw = score.extract_image(images[0][0])["image"]
    cover = Image.open(io.BytesIO(raw)).convert("RGB")
    height = round(cover.height * COVER_WIDTH_PX / cover.width)
    cover.resize((COVER_WIDTH_PX, height), Image.LANCZOS).save(
        destination, "JPEG", quality=COVER_JPEG_QUALITY, optimize=True, progressive=True
    )
    return cover.size


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    collection = load_yaml(config.CONTENT_DIR / "collection.yml")
    score_path = media_file(collection.get("score_pdf"))
    if not score_path:
        raise SystemExit("Немає повного PDF збірки: перевірте поле score_pdf у content/collection.yml")

    with pymupdf.open(score_path) as score:
        print(f"Збірка: {score_path.name}, {score.page_count} стор.")
        for file_name, part in PART_PAGES.items():
            page_numbers = parse_page_ranges(part["pages"])
            check_part_pages(score, part["instrument"], page_numbers)
            count = extract_part(score, page_numbers, PDF_DIR / file_name)
            print(f"  партія {file_name}: {count} стор.")
        width, height = extract_cover(score, COVER_FILE)
        print(f"  обкладинка: {width}×{height} → ширина {COVER_WIDTH_PX}px")


if __name__ == "__main__":
    main()
