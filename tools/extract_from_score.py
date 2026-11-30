"""Одноразові витяги з повного PDF збірки: партії інструментів та обкладинка.

Упорядниця надсилає один файл — повну збірку (партитура + партії + обкладинки).
Сайту потрібні ще окремі PDF партій і картинка обкладинки. Цей скрипт дістає їх
із повного PDF, щоб не просити в неї окремі файли й не розійтися з версією збірки.

Запуск (з кореня репозиторію), після кожної заміни повного PDF:

    uv run --with-requirements requirements.txt python tools/extract_from_score.py

Сторінки партій записані нижче в PART_PAGES; якщо у новій версії збірки
нумерація зсунулась — оновіть їх за змістом збірки (стор. 4 PDF) і запустіть знову.
"""

import io
import os
import sys

import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCORE_PDF = os.path.join(ROOT, "media", "pdf", "klezmer-music-in-contemporary-kyiv.pdf")
PDF_DIR = os.path.join(ROOT, "media", "pdf")
COVER_OUT = os.path.join(ROOT, "media", "img", "cover.jpg")

# Сторінки PDF (рахунок від 1), на яких надруковано партію кожного інструмента.
# У збірці партії йдуть упереміш: скрипка твору 1, кларнет твору 1, скрипка твору 2…
PART_PAGES = {
    "klezmer-kyiv-violin.pdf": "92-94, 97-98, 101-102, 105, 107-108, 111-112, 115, 117-118, 122-123, 126-127",
    "klezmer-kyiv-clarinet-bb.pdf": "95-96, 99-100, 103-104, 106, 109-110, 113-114, 116, 119-121, 124-125, 128-129",
}

COVER_PAGE = 1  # перша сторінка PDF — обкладинка одним зображенням
COVER_WIDTH_PX = 1654  # A4 при 200 dpi: досить для героя сайту й не роздуває репозиторій
COVER_JPEG_QUALITY = 90


def parse_page_ranges(text):
    """'92-94, 97' → [92, 93, 94, 97] (номери сторінок від 1)."""
    pages = []
    for chunk in text.split(","):
        first, _, last = chunk.strip().partition("-")
        pages.extend(range(int(first), int(last or first) + 1))
    return pages


def extract_part(score, page_numbers, out_path):
    """Збирає окремий PDF із вибраних сторінок збірки."""
    part = pymupdf.open()
    for number in page_numbers:
        part.insert_pdf(score, from_page=number - 1, to_page=number - 1)
    part.save(out_path, garbage=4, deflate=True)
    return part.page_count


def extract_cover(score, out_path):
    """Дістає зображення обкладинки з першої сторінки та зменшує до ширини для сайту."""
    images = score[COVER_PAGE - 1].get_images()
    if not images:
        raise SystemExit("На першій сторінці PDF немає зображення обкладинки")
    raw = score.extract_image(images[0][0])["image"]
    cover = Image.open(io.BytesIO(raw)).convert("RGB")
    height = round(cover.height * COVER_WIDTH_PX / cover.width)
    cover.resize((COVER_WIDTH_PX, height), Image.LANCZOS).save(
        out_path, "JPEG", quality=COVER_JPEG_QUALITY, optimize=True, progressive=True
    )
    return cover.size


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    score = pymupdf.open(SCORE_PDF)
    print(f"Збірка: {score.page_count} стор.")
    for file_name, ranges in PART_PAGES.items():
        count = extract_part(score, parse_page_ranges(ranges), os.path.join(PDF_DIR, file_name))
        print(f"  партія {file_name}: {count} стор.")
    original_size = extract_cover(score, COVER_OUT)
    print(f"  обкладинка: {original_size[0]}×{original_size[1]} → ширина {COVER_WIDTH_PX}px")


if __name__ == "__main__":
    main()
