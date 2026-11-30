"""Завантажує шрифти з Google Fonts у репозиторій, щоб сайт не залежав від чужого сервера.

Потрібен лише тоді, коли міняється гарнітура або її накреслення. Запуск із кореня репозиторію:

    python tools/fonts.py "Cormorant:ital,wght@0,300..700;1,300..700" "Montserrat:wght@400..700"

Аргумент — назва родини й осі в тому вигляді, як їх пише Google Fonts в адресі css2.
Для кожної родини в src/static/fonts/ з'являються:
    <родина>-<набір символів>-<номер>.woff2   файли шрифту
    <родина>.css                              правила @font-face з unicode-range
Браузер завантажує лише ті файли, символи з яких є на сторінці.

Після запуску перевірте рядок <link rel="preload"> у src/templates/page.html:
там названо конкретний файл (номер у назві), і після зміни шрифту номер може стати іншим.
"""

import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

FONTS_DIR = Path(__file__).resolve().parents[1] / "src" / "static" / "fonts"
# Набори символів, потрібні сайту: українська й англійська. Решту (грецька, в'єтнамська…) пропускаємо.
WANTED_SUBSETS = {"latin", "latin-ext", "cyrillic", "cyrillic-ext"}
# Google Fonts віддає сучасний формат woff2 лише браузерам, тому представляємось браузером.
BROWSER_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
)
REQUEST_TIMEOUT_SEC = 60

_FONT_FACE_BLOCK = re.compile(r"/\*\s*([\w-]+)\s*\*/\s*(@font-face\s*{[^}]+})")  # «/* cyrillic */ @font-face {…}»
_WOFF2_URL = re.compile(r"url\((https://[^)]+\.woff2)\)")


def download(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": BROWSER_USER_AGENT})
    return urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SEC).read()


def stylesheet_url(specification: str) -> str:
    """'Cormorant:wght@300..700' → адреса CSS цієї родини на Google Fonts."""
    family, _, axes = specification.partition(":")
    query = urllib.parse.quote(family).replace("%20", "+")
    if axes:
        query += f":{axes}"
    return f"https://fonts.googleapis.com/css2?family={query}&display=swap"


def save_family(specification: str) -> None:
    """Завантажує одну родину: файли woff2 і CSS, у якому адреси Google замінено на локальні."""
    family = specification.split(":")[0]
    slug = re.sub(r"[^a-z0-9]+", "-", family.lower()).strip("-")
    google_css = download(stylesheet_url(specification)).decode()
    # Старі файли родини видаляємо: назви будуються за порядковим номером, і після зміни накреслень
    # під тим самим номером може виявитись інший шрифт.
    for old_file in FONTS_DIR.glob(f"{slug}-*.woff2"):
        old_file.unlink()

    local_blocks = []
    saved_subsets = set()
    for subset, block in _FONT_FACE_BLOCK.findall(google_css):
        if subset not in WANTED_SUBSETS:
            continue
        remote_url = _WOFF2_URL.search(block).group(1)
        file_name = f"{slug}-{subset}-{len(local_blocks)}.woff2"
        (FONTS_DIR / file_name).write_bytes(download(remote_url))
        local_blocks.append(f"/* {subset} */\n" + block.replace(remote_url, file_name))
        saved_subsets.add(subset)

    (FONTS_DIR / f"{slug}.css").write_text("\n".join(local_blocks), encoding="utf-8")
    note = "" if "cyrillic" in saved_subsets else "  УВАГА: у родині немає кирилиці"
    print(f"{family}: {len(local_blocks)} файлів, набори {sorted(saved_subsets)}{note}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    for specification in sys.argv[1:]:
        save_family(specification)


if __name__ == "__main__":
    main()
