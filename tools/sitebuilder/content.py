"""Читання змісту сайту: YAML-файли та посилання на файли в media/."""

import hashlib
from pathlib import Path
from urllib.parse import unquote

import yaml

from . import config


def load_yaml(path: Path) -> dict:
    """Читає YAML-файл; порожній файл дає порожній словник."""
    with open(path, encoding="utf-8") as file:
        return yaml.safe_load(file) or {}


def media_file(url: str | None) -> Path | None:
    """Перетворює адресу з адмінки ('/media/pdf/x.pdf') на шлях до файла.

    Повертає None, якщо адреса порожня, файла немає або він лежить поза media/
    (у готовий сайт копіюється лише ця тека), — тоді сайт просто не показує
    відповідну кнопку, а збірка не падає.
    """
    if not url or not isinstance(url, str):
        return None
    relative = unquote(url.split("?")[0]).lstrip("/")
    path = (config.ROOT / relative).resolve()
    inside_media = config.MEDIA_DIR.resolve() in path.parents
    return path if inside_media and path.is_file() else None


def file_sha1(path: Path) -> str:
    """Відбиток файла: за ним кешуються відрендерені сторінки й хвилі записів."""
    digest = hashlib.sha1()
    with open(path, "rb") as file:
        for chunk in iter(lambda: file.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def localized(data: dict, key: str, language: str) -> str:
    """Поле потрібною мовою ('title_en'); якщо його не заповнено — українською."""
    value = data.get(f"{key}_{language}") or data.get(f"{key}_{config.DEFAULT_LANGUAGE}") or ""
    return value.strip() if isinstance(value, str) else value
