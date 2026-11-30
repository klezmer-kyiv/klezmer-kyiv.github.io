"""Ноти: PDF збірки → картинки сторінок для переглядача та «карта» збірки.

Збірка — один PDF від упорядниці: обкладинка, вступ, партитура десяти творів,
потім партії скрипки й кларнета, вихідні дані. Сайту треба знати:

  • з якої сторінки починається кожен твір (кнопка «Ноти» і мітки над стрічкою);
  • де закінчується партитура й починаються партії.

Номери сторінок ніде не записані вручну: збирач знаходить їх за текстом PDF.
Тож коли упорядниця надішле виправлену збірку, досить замінити файл.
Якщо автоматика помилиться, у змісті (collection.yml) є поле start_page — воно має пріоритет.
"""

import difflib
import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path

import pymupdf
from PIL import Image

from . import config
from .content import file_sha1

# На першій сторінці твору в партитурі інструменти підписані повністю (Violin, Piano),
# на решті — скорочено (Vln., Pno.). У партіях скорочень немає взагалі.
_FULL_INSTRUMENT_NAMES = (re.compile(r"\bViolin\b"), re.compile(r"\bPiano\b"))
_ABBREVIATED_VIOLIN = re.compile(r"\bVln\b")
_BAR_NUMBER_LINE = re.compile(r"^\d{1,3}$")
_LOOKS_LIKE_TITLE = re.compile(r"[A-Za-zА-Яа-яІіЇїЄєҐґ]{3}|\d\.\d")  # слово або «7.40»

_UKRAINIAN_TO_LATIN = str.maketrans({
    "а": "a", "б": "b", "в": "v", "г": "h", "ґ": "g", "д": "d", "е": "e", "є": "ie", "ж": "zh",
    "з": "z", "и": "y", "і": "i", "ї": "i", "й": "i", "к": "k", "л": "l", "м": "m", "н": "n",
    "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "shch", "ь": "", "ю": "iu", "я": "ia",
})  # fmt: skip


@dataclass
class ScorePage:
    """Одна сторінка збірки в переглядачі."""

    number: int  # номер сторінки PDF, рахунок від 1
    small_url: str  # картинка для стрічки
    large_url: str  # картинка для лупи
    width: int  # розміри малої картинки — щоб браузер зарезервував місце до завантаження
    height: int


@dataclass
class Score:
    """Збірка, підготовлена для сайту."""

    url: str
    size_bytes: int
    pages: list[ScorePage] = field(default_factory=list)
    last_score_page: int = 0  # остання сторінка партитури
    parts_first_page: int = 0  # перша й остання сторінки партій; 0 — партій у PDF немає
    parts_last_page: int = 0
    title_lines: list[tuple[int, str]] = field(default_factory=list)  # (сторінка, рядок-кандидат назви)

    @property
    def page_count(self) -> int:
        return len(self.pages)


def load_score(pdf_path: Path, url: str, output_dir: Path) -> Score:
    """Рендерить сторінки PDF і складає карту збірки."""
    score = Score(url=url, size_bytes=pdf_path.stat().st_size)
    with pymupdf.open(pdf_path) as document:
        score.pages = _render_pages(document, file_sha1(pdf_path), output_dir)
        page_texts = [page.get_text() for page in document]
    score.title_lines = _collect_title_lines(page_texts)
    score.last_score_page = _find_last_score_page(page_texts)
    score.parts_first_page, score.parts_last_page = _find_parts_range(page_texts, score.last_score_page)
    return score


def find_piece_start_pages(score: Score, pieces: dict[int, dict], taken_pages: set[int]) -> dict[int, int]:
    """Зіставляє твори зі змісту з їхніми першими сторінками в партитурі.

    pieces — {індекс твору: запис зі змісту}; taken_pages — сторінки, уже зайняті іншими творами
    (вказані вручну), їх автоматика не чіпає. Повертає {індекс твору: номер сторінки}; твору,
    якого не знайдено, у результаті немає.

    Порівнюються назви українською й англійською (українська — через транслітерацію) з кожним
    рядком стартових сторінок. Найкращі збіги розбираються першими, одна сторінка дістається
    лише одному твору.
    """
    candidates = []
    for piece_index, piece in pieces.items():
        names = {_normalize_title(piece.get("title_uk")), _normalize_title(piece.get("title_en"))} - {""}
        for page_number, line in score.title_lines:
            similarity = max(
                (difflib.SequenceMatcher(None, name, _normalize_title(line)).ratio() for name in names),
                default=0,
            )
            if similarity >= config.TITLE_MATCH_THRESHOLD:
                candidates.append((similarity, piece_index, page_number))

    start_pages: dict[int, int] = {}
    taken = set(taken_pages)
    # Спершу найсхожіші назви; за однакової схожості — твір і сторінка, що йдуть раніше.
    by_best_match = sorted(candidates, key=lambda candidate: (-candidate[0], candidate[1], candidate[2]))
    for _, piece_index, page_number in by_best_match:
        if piece_index not in start_pages and page_number not in taken:
            start_pages[piece_index] = page_number
            taken.add(page_number)
    return start_pages


# ---------- рендер сторінок ----------


def _render_pages(document: pymupdf.Document, pdf_hash: str, output_dir: Path) -> list[ScorePage]:
    """Кожну сторінку PDF зберігає картинкою двох ширин; готові картинки бере з кешу."""
    version_dir = pdf_hash[:8]  # нова версія PDF → нова тека, старі картинки не лишаються в кеші браузера
    site_dir = output_dir / "score" / version_dir
    # У назві теки кешу — ще й налаштування рендеру: змінили їх у config.py — картинки перемалюються.
    render_settings = f"g{config.SCORE_PAGE_GRAY_LEVELS}-q{config.WEBP_QUALITY}"
    cache_dir = config.CACHE_DIR / "score" / f"{version_dir}-{render_settings}"
    site_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)

    pages = []
    for index, page in enumerate(document):
        number = index + 1
        urls, small_size = {}, (0, 0)
        in_color = bool(page.get_images())  # обкладинки — картинки; нотні сторінки — чистий вектор
        extension = "webp" if in_color else "png"
        for size_name, width in config.SCORE_PAGE_WIDTHS_PX.items():
            file_name = f"p-{number:03d}-{width}.{extension}"
            cached = cache_dir / file_name
            if not cached.exists():
                _render_page(page, width, cached, in_color)
            shutil.copyfile(cached, site_dir / file_name)
            urls[size_name] = f"/score/{version_dir}/{file_name}"
            if size_name == "small":
                with Image.open(cached) as image:
                    small_size = image.size
        pages.append(ScorePage(number, urls["small"], urls["large"], *small_size))
    return pages


def _render_page(page: pymupdf.Page, width_px: int, destination: Path, in_color: bool) -> None:
    """Нотна сторінка → PNG у кількох відтінках сірого (малий файл, чіткі штрихи); обкладинка → кольоровий WebP."""
    zoom = width_px / page.rect.width
    matrix = pymupdf.Matrix(zoom, zoom)
    if in_color:
        pixmap = page.get_pixmap(matrix=matrix, colorspace=pymupdf.csRGB, alpha=False)
        image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
        image.save(destination, "WEBP", quality=config.WEBP_QUALITY, method=6)
    else:
        pixmap = page.get_pixmap(matrix=matrix, colorspace=pymupdf.csGRAY, alpha=False)
        image = Image.frombytes("L", (pixmap.width, pixmap.height), pixmap.samples)
        image.quantize(config.SCORE_PAGE_GRAY_LEVELS).save(destination, "PNG", optimize=True)


# ---------- карта збірки ----------


def _collect_title_lines(page_texts: list[str]) -> list[tuple[int, str]]:
    """Рядки стартових сторінок партитури, серед яких шукатимемо назви творів.

    Стартова сторінка твору має і повні підписи інструментів (перша система), і скорочені (наступні
    системи). Вимога скорочених відсіює титул і вихідні дані, де теж написано «Violin … Piano».
    Обмеження: твір, чия перша сторінка вміщує лише одну систему, так не знайдеться — тоді йому
    треба вказати start_page вручну.
    """
    lines = []
    for index, text in enumerate(page_texts):
        is_start_of_piece = all(pattern.search(text) for pattern in _FULL_INSTRUMENT_NAMES)
        if is_start_of_piece and _ABBREVIATED_VIOLIN.search(text):
            lines.extend((index + 1, line.strip()) for line in text.splitlines() if _LOOKS_LIKE_TITLE.search(line))
    return lines


def _find_last_score_page(page_texts: list[str]) -> int:
    """Остання сторінка зі скороченими підписами інструментів — кінець партитури."""
    score_pages = [index + 1 for index, text in enumerate(page_texts) if _ABBREVIATED_VIOLIN.search(text)]
    return max(score_pages, default=len(page_texts))


def _find_parts_range(page_texts: list[str], last_score_page: int) -> tuple[int, int]:
    """Нотні сторінки після партитури — це партії. Повертає (перша, остання) або (0, 0)."""
    part_pages = [
        index + 1 for index, text in enumerate(page_texts) if index + 1 > last_score_page and is_music_page(text)
    ]
    return (min(part_pages), max(part_pages)) if part_pages else (0, 0)


def is_music_page(text: str) -> bool:
    """На нотній сторінці кілька окремих рядків із номерами тактів; на титулах і в текстах їх немає."""
    bar_numbers = sum(1 for line in text.splitlines() if _BAR_NUMBER_LINE.match(line.strip()))
    return bar_numbers >= config.MIN_BAR_NUMBERS_ON_MUSIC_PAGE


def _normalize_title(title: str | None) -> str:
    """'Одеса булгар' і 'Odessa Bulgar' → рядки, які можна порівнювати: латинка без пробілів і знаків."""
    latin = (title or "").lower().translate(_UKRAINIAN_TO_LATIN)
    latin = re.sub(r"^the\s+", "", latin)
    return re.sub(r"[^a-z0-9]", "", latin)
