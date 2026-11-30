"""Каталог збірки: твори (з нотами й записами) та окремі партії інструментів.

Перетворює записи з content/collection.yml на дані, готові для шаблону:
додає сторінки в нотах, тривалість, хвилю, розміри файлів.
"""

import pymupdf

from . import audio
from .content import media_file
from .score import Score, find_piece_start_pages
from .text import format_duration

RECORDING_KINDS = ("plus", "minus")  # плюс — повне звучання ансамблю, мінус — лише супровід


def build_pieces(collection: dict, score: Score | None, log) -> list[dict]:
    """Твори в порядку збірки."""
    entries = [entry for entry in collection.get("pieces") or [] if entry and _has_title(entry)]
    detected_starts = find_piece_start_pages(score, entries) if score else {}

    pieces = []
    for index, entry in enumerate(entries):
        manual_start = int(entry.get("start_page") or 0)
        piece = {
            "number": index + 1,
            "title_uk": entry.get("title_uk") or entry.get("title_en"),
            "title_en": entry.get("title_en") or entry.get("title_uk"),
            "arranger": (entry.get("arranger") or "").strip(),
            "start_page": manual_start or detected_starts.get(index, 0),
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


def build_parts(collection: dict) -> list[dict]:
    """Окремі партії інструментів, для яких є PDF."""
    parts = []
    for entry in collection.get("parts") or []:
        entry = entry or {}
        path = media_file(entry.get("file"))
        if not path or not (entry.get("name_uk") or entry.get("name_en")):
            continue
        parts.append({
            "name_uk": entry.get("name_uk") or entry.get("name_en"),
            "name_en": entry.get("name_en") or entry.get("name_uk"),
            "url": entry["file"],
            "size_bytes": path.stat().st_size,
            "page_count": pymupdf.open(path).page_count,
        })  # fmt: skip
    return parts


def _has_title(entry: dict) -> bool:
    return bool(entry.get("title_uk") or entry.get("title_en"))


def _load_recordings(entry: dict, log) -> dict:
    """Плюс і мінус твору: адреси, розміри, тривалість і хвиля (хвиля — з плюса, якщо він є)."""
    recordings = {"plus": None, "minus": None, "duration": None, "duration_text": "", "peaks": None}
    for kind in RECORDING_KINDS:
        url = entry.get(kind)
        path = media_file(url)
        if not path:
            if url:
                log(f"УВАГА: файл запису не знайдено: {url}")
            continue
        analysis = audio.analyse(path)
        recordings[kind] = {"url": url, "size_bytes": path.stat().st_size, "duration": analysis["duration"]}
        if recordings["peaks"] is None:  # плюс іде першим, тож хвиля й тривалість — від нього
            recordings["peaks"] = analysis["peaks"]
            recordings["duration"] = analysis["duration"]
    recordings["duration_text"] = format_duration(recordings["duration"])
    return recordings


def _fill_page_ranges(pieces: list[dict], last_score_page: int) -> None:
    """Твір закінчується там, де починається наступний; останній — на останній сторінці партитури."""
    located = sorted((piece for piece in pieces if piece["start_page"]), key=lambda piece: piece["start_page"])
    for position, current in enumerate(located):
        is_last = position == len(located) - 1
        current["end_page"] = last_score_page if is_last else located[position + 1]["start_page"] - 1
        current["page_count"] = current["end_page"] - current["start_page"] + 1
