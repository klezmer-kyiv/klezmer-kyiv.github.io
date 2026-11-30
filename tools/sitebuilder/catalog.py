"""Каталог збірки: твори (з нотами й записами) та окремі партії інструментів.

Перетворює записи з content/collection.yml на дані, готові для шаблону:
додає сторінки в нотах, тривалість, хвилю, розміри файлів.

Жодна помилка в окремому записі не зупиняє збірку: твір без запису чи без сторінки
просто показується без програвача чи кнопки «Ноти», а в лог іде рядок «УВАГА».
"""

import subprocess

import pymupdf

from . import audio
from .content import media_file
from .score import Score, find_piece_start_pages
from .text import format_duration

RECORDING_KINDS = ("plus", "minus")  # плюс — повне звучання ансамблю, мінус — лише супровід


def build_pieces(collection: dict, score: Score | None, log) -> list[dict]:
    """Твори в порядку збірки.

    Кожен твір — словник: number, title_uk, title_en, arranger, start_page, end_page, page_count,
    plus, minus (словники {url, size_bytes} або None), has_audio, duration, duration_text, peaks.
    Без score (немає PDF збірки) сторінки всіх творів дорівнюють 0.
    """
    entries = [entry for entry in collection.get("pieces") or [] if entry and _has_title(entry)]
    start_pages = _resolve_start_pages(entries, score, log)

    pieces = []
    for index, entry in enumerate(entries):
        piece = {
            "number": index + 1,
            "title_uk": entry.get("title_uk") or entry.get("title_en"),
            "title_en": entry.get("title_en") or entry.get("title_uk"),
            "arranger": (entry.get("arranger") or "").strip(),
            "start_page": start_pages.get(index, 0),
            "end_page": 0,
            "page_count": 0,
        }
        piece.update(_load_recordings(entry, log))
        if score and not piece["start_page"]:
            log(f"УВАГА: не знайдено в нотах: {piece['number']}. {piece['title_uk']} — вкажіть start_page")
        pieces.append(piece)

    if score:
        _fill_page_ranges(pieces, score.last_score_page)
    return pieces


def build_parts(collection: dict, log) -> list[dict]:
    """Окремі партії інструментів, для яких є PDF: name_uk, name_en, url, size_bytes, page_count."""
    parts = []
    for entry in collection.get("parts") or []:
        entry = entry or {}
        name = entry.get("name_uk") or entry.get("name_en")
        if not name:
            continue
        path = media_file(entry.get("file"))
        if not path:
            log(f"УВАГА: партію «{name}» пропущено — файл не знайдено: {entry.get('file') or '(не вказано)'}")
            continue
        with pymupdf.open(path) as document:
            page_count = document.page_count
        parts.append({
            "name_uk": name,
            "name_en": entry.get("name_en") or name,
            "url": entry["file"],
            "size_bytes": path.stat().st_size,
            "page_count": page_count,
        })  # fmt: skip
    return parts


def describe_piece(piece: dict) -> str:
    """Рядок для логу збірки: «3. Odessa Bulgar: с. 30–39, plus+minus»."""
    recordings = "+".join(kind for kind in RECORDING_KINDS if piece[kind]) or "без запису"
    return f"{piece['number']:>2}. {piece['title_en']}: с. {piece['start_page']}–{piece['end_page']}, {recordings}"


def _has_title(entry: dict) -> bool:
    return bool(entry.get("title_uk") or entry.get("title_en"))


def _resolve_start_pages(entries: list[dict], score: Score | None, log) -> dict[int, int]:
    """Перша сторінка кожного твору: {індекс твору: сторінка}.

    Сторінка, вказана вручну (start_page), має пріоритет. Решту творів шукаємо в PDF автоматично,
    причому вручну зайняті сторінки автоматиці вже не дістаються — інакше виправлення одного
    твору зсувало б інший.
    """
    if not score:
        return {}
    manual: dict[int, int] = {}
    for index, entry in enumerate(entries):
        page = _valid_manual_page(entry, score.page_count, log)
        if not page:
            continue
        if page in manual.values():
            log(f"УВАГА: сторінку {page} вказано для двох творів — другий ({index + 1}) шукаємо автоматично")
            continue
        manual[index] = page

    automatic_entries = {index: entry for index, entry in enumerate(entries) if index not in manual}
    detected = find_piece_start_pages(score, automatic_entries, taken_pages=set(manual.values()))
    return {**detected, **manual}


def _valid_manual_page(entry: dict, page_count: int, log) -> int:
    """Число з поля start_page або 0, якщо поле порожнє чи значення не є номером сторінки збірки."""
    raw = entry.get("start_page")
    if raw in (None, "", 0):
        return 0
    try:
        page = int(raw)
    except (TypeError, ValueError):
        page = 0
    if not 1 <= page <= page_count:
        title = entry.get("title_uk") or entry.get("title_en")
        log(f"УВАГА: start_page «{raw}» у творі «{title}» — не сторінка збірки (1…{page_count}); ігноруємо")
        return 0
    return page


def _load_recordings(entry: dict, log) -> dict:
    """Плюс і мінус твору: адреси, розміри, тривалість і хвиля (хвиля — з плюса, якщо він є)."""
    recordings = {"plus": None, "minus": None, "has_audio": False, "duration": None, "peaks": None}
    for kind in RECORDING_KINDS:
        url = entry.get(kind)
        path = media_file(url)
        if not path:
            if url:
                log(f"УВАГА: файл запису не знайдено: {url}")
            continue
        recordings[kind] = {"url": url, "size_bytes": path.stat().st_size}
        recordings["has_audio"] = True
        if recordings["peaks"] is not None:
            continue  # плюс іде першим, тож хвиля й тривалість уже взяті з нього
        try:
            analysis = audio.analyse(path)
        except (subprocess.CalledProcessError, OSError) as error:
            # Пошкоджений файл не має зупиняти збірку: запис можна завантажити, просто без хвилі.
            log(f"УВАГА: не вдалося прочитати запис {url} ({error}) — показуємо без хвилі")
            continue
        recordings["peaks"] = analysis["peaks"]
        recordings["duration"] = analysis["duration"]
    recordings["duration_text"] = format_duration(recordings["duration"])
    return recordings


def _fill_page_ranges(pieces: list[dict], last_score_page: int) -> None:
    """Твір закінчується там, де починається наступний; останній — на останній сторінці партитури."""
    located = sorted((piece for piece in pieces if piece["start_page"]), key=lambda piece: piece["start_page"])
    for position, current in enumerate(located):
        is_last = position == len(located) - 1
        end_page = last_score_page if is_last else located[position + 1]["start_page"] - 1
        # Якщо вручну вказано сторінку поза партитурою, діапазон вийшов би від'ємним — лишаємо одну сторінку.
        current["end_page"] = max(end_page, current["start_page"])
        current["page_count"] = current["end_page"] - current["start_page"] + 1
