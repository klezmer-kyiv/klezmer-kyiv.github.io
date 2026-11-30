"""Статичні файли: стилі, скрипти, шрифти, медіа — копіювання в готовий сайт."""

import shutil
from pathlib import Path

from . import config


def empty_directory(directory: Path) -> None:
    """Очищає теку, не видаляючи її саму: локальний сервер перегляду може тримати її відкритою."""
    directory.mkdir(exist_ok=True)
    for item in directory.iterdir():
        if item.is_dir():
            shutil.rmtree(item)
        else:
            item.unlink()


def copy_assets(output_dir: Path) -> None:
    """Складає теку assets/ і копіює media/ як є."""
    assets_dir = output_dir / "assets"
    shutil.copytree(config.STATIC_DIR, assets_dir)  # шрифти, значок сайту
    shutil.copytree(config.SCRIPTS_DIR, assets_dir / "js")  # модулі JavaScript, без збирання
    (assets_dir / "style.css").write_text(_join_stylesheets(), encoding="utf-8")
    shutil.copytree(config.MEDIA_DIR, output_dir / "media")
    shutil.copyfile(config.SOURCE_DIR / "404.html", output_dir / "404.html")


def _join_stylesheets() -> str:
    """Склеює файли src/styles/*.css в один за алфавітом — тому їхні назви починаються з номера."""
    sheets = sorted(config.STYLES_DIR.glob("*.css"))
    return "\n".join(sheet.read_text(encoding="utf-8") for sheet in sheets)
