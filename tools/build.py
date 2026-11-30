"""Збирає сайт із content/ і media/ в теку _site/.

Запуск із кореня репозиторію:

    uv run --with-requirements requirements.txt python tools/build.py

На GitHub цей скрипт запускається сам після кожної зміни в гілці main
(зокрема після «Save» в адмінці Pages CMS) — див. .github/workflows/deploy.yml.

Кроки збірки йдуть у main() згори донизу; подробиці кожного — у модулях tools/sitebuilder/.
"""

import os
import shutil
import sys
from pathlib import Path

from sitebuilder import assets, catalog, config, images, pages
from sitebuilder.content import load_yaml, media_file
from sitebuilder.score import load_score


def log(message: str) -> None:
    print("·", message, flush=True)


def empty_directory(directory: Path) -> None:
    """Очищає теку, не видаляючи її саму: локальний сервер перегляду може тримати її відкритою."""
    directory.mkdir(exist_ok=True)
    for item in directory.iterdir():
        if item.is_dir():
            shutil.rmtree(item)
        else:
            item.unlink()


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    site_url = (os.environ.get("SITE_URL") or config.DEFAULT_SITE_URL).rstrip("/")

    # 1. Зміст: тексти сайту, перелік творів, підписи інтерфейсу
    site = load_yaml(config.CONTENT_DIR / "site.yml")
    collection = load_yaml(config.CONTENT_DIR / "collection.yml")
    strings = load_yaml(config.SOURCE_DIR / "strings.yml")

    # 2. Чиста тека результату та статичні файли
    empty_directory(config.OUTPUT_DIR)
    assets.copy_assets(config.OUTPUT_DIR)

    # 3. Ноти: сторінки PDF → картинки, карта збірки
    score = None
    score_pdf = media_file(collection.get("score_pdf"))
    if score_pdf:
        score = load_score(score_pdf, collection["score_pdf"], config.OUTPUT_DIR)
        log(
            f"збірка: {score.page_count} стор.; партитура до с. {score.last_score_page}; "
            f"партії с. {score.parts_first_page}–{score.parts_last_page}"
        )
    else:
        log("УВАГА: немає PDF збірки — розділ «Ноти» не буде показано")

    # 4. Твори (ноти + записи) і окремі партії
    pieces = catalog.build_pieces(collection, score, log)
    parts = catalog.build_parts(collection)
    for piece in pieces:
        recordings = "+".join(kind for kind in catalog.RECORDING_KINDS if piece[kind]) or "без запису"
        log(f"  {piece['number']:>2}. {piece['title_en']}: с. {piece['start_page']}–{piece['end_page']}, {recordings}")

    # 5. Зображення з обкладинки
    cover = media_file(site.get("cover"))
    if not cover:
        raise SystemExit("Немає обкладинки: перевірте поле cover у content/site.yml")
    cover_images = images.build_cover_images(cover, config.OUTPUT_DIR)

    # 6. Сторінки та службові файли
    pages.render_pages(site, strings, pieces, parts, score, cover_images, site_url, config.OUTPUT_DIR, log)
    pages.write_service_files(site_url, config.OUTPUT_DIR)

    total_bytes = sum(file.stat().st_size for file in config.OUTPUT_DIR.rglob("*") if file.is_file())
    log(f"готово: _site/ {total_bytes / 1_048_576:.1f} МБ, адреса {site_url}")


if __name__ == "__main__":
    main()
