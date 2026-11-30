"""Налаштування збирача: шляхи, мови, розміри зображень, пороги розпізнавання.

Усі числа й шляхи, від яких залежить результат, зібрані тут, щоб у решті модулів
не було «магічних» значень. Змінюєте поведінку збирача — починайте з цього файла.
"""

from pathlib import Path

# ---------- шляхи ----------
ROOT = Path(__file__).resolve().parents[2]
CONTENT_DIR = ROOT / "content"  # тексти й перелік творів (править упорядниця в адмінці)
MEDIA_DIR = ROOT / "media"  # PDF, mp3, обкладинка
SOURCE_DIR = ROOT / "src"  # шаблони, стилі, скрипти
TEMPLATES_DIR = SOURCE_DIR / "templates"
STYLES_DIR = SOURCE_DIR / "styles"
SCRIPTS_DIR = SOURCE_DIR / "scripts"
STATIC_DIR = SOURCE_DIR / "static"
OUTPUT_DIR = ROOT / "_site"  # готовий сайт (публікує GitHub Pages)
CACHE_DIR = ROOT / "_cache"  # відрендерені сторінки нот і хвилі записів між збірками

# ---------- адреса й мови ----------
# Справжню адресу передає GitHub Actions у змінній SITE_URL; це значення — для локальної збірки.
DEFAULT_SITE_URL = "https://klezmer-kyiv.github.io"
LANGUAGES = ("uk", "en")
DEFAULT_LANGUAGE = "uk"  # її сторінка лежить у корені сайту, решта — у /<мова>/
KYIV_UTC_OFFSET_HOURS = 2

# ---------- ноти (PDF збірки) ----------
SCORE_PAGE_WIDTHS_PX = {"large": 1400, "small": 760}  # лупа на весь екран / стрічка сторінок
SCORE_PAGE_GRAY_LEVELS = 16  # ноти чорно-білі: 16 відтінків дають малий PNG без втрати чіткості
# Наскільки назва твору в змісті має збігатися з рядком на сторінці PDF (0…1).
# 0.78 пропускає різницю в написанні («Freylekhs» / «Freylekchs»), але не плутає різні твори.
TITLE_MATCH_THRESHOLD = 0.78
# Сторінка вважається нотною, якщо на ній є щонайменше стільки окремих номерів тактів.
MIN_BAR_NUMBERS_ON_MUSIC_PAGE = 3

# ---------- записи (mp3) ----------
WAVEFORM_BAR_COUNT = 200  # стовпчиків у «хвилі» запису
WAVEFORM_SAMPLE_RATE_HZ = 4000  # для обвідної гучності вистачає; швидко рахується
# Гучність, прийнята за «повну висоту» хвилі: 96-й перцентиль, щоб поодинокі піки не плющили решту.
WAVEFORM_REFERENCE_PERCENTILE = 0.96
WAVEFORM_CACHE_VERSION = 2  # збільшити, якщо зміниться спосіб обчислення хвилі

# ---------- зображення ----------
# Частка висоти обкладинки, яку займає картина: нижче на обкладинці надрукована назва (з ≈47%),
# і на першому екрані вона дублювала б заголовок сайту.
COVER_PAINTING_HEIGHT_SHARE = 0.465
HERO_WIDTHS_PX = (1600, 900)
COVER_PREVIEW_WIDTH_PX = 700
SOCIAL_IMAGE_SIZE_PX = (1200, 630)  # картинка для посилань у соцмережах і месенджерах
WEBP_QUALITY = 84

# ---------- форма зв'язку ----------
# Web3Forms пересилає повідомлення з форми на пошту без власного сервера.
# Потрібен ключ форми (content/site.yml, contact_form_key): його безкоштовно видають на web3forms.com
# на пошту отримувача. Без ключа форма відкриває поштову програму відвідувача з готовим листом.
CONTACT_FORM_ENDPOINT = "https://api.web3forms.com/submit"
