"""Сторінки сайту: збирає дані для шаблону й рендерить HTML кожною мовою."""

import datetime
import json
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote

import jinja2

from . import config
from .content import localized, media_file
from .score import Score
from .text import format_megabytes, markdown_to_html, parse_credits, plural_uk, polish_typography

# Підписи з src/strings.yml, які потрібні скриптам сторінки (решту шаблон вставляє в HTML сам).
STRINGS_FOR_SCRIPTS = (
    "play",
    "pause",
    "read_more",
    "read_less",
    "address_copied",
)


@dataclass
class SiteData:
    """Усе, з чого складаються сторінки. Збирає tools/build.py, читає цей модуль."""

    site: dict  # content/site.yml — тексти
    strings: dict  # src/strings.yml — підписи інтерфейсу, {мова: {ключ: текст}}
    pieces: list[dict]  # твори (catalog.build_pieces)
    parts: list[dict]  # окремі партії (catalog.build_parts)
    score: Score | None  # ноти; None — PDF збірки немає, розділ «Ноти» не показується
    images: dict  # адреси зображень з обкладинки (images.build_cover_images)
    site_url: str  # адреса сайту без кінцевої скісної риски


def render_pages(data: SiteData, output_dir: Path, log) -> None:
    """Пише index.html для кожної мови: українська в корені, решта — у /<мова>/."""
    environment = _create_environment()
    template = environment.get_template("page.html")
    now = datetime.datetime.now(datetime.UTC)
    grant_logo = _existing_grant_logo(data.site, log)

    for language in config.LANGUAGES:
        context = _build_context(data, language)
        context["grant_logo"] = grant_logo
        context["year"] = now.year
        context["build_stamp"] = now.strftime("%Y%m%d%H%M")  # додається до адрес стилів і скриптів проти кешу
        html = template.render(**context)
        destination = output_dir / _page_path(language).lstrip("/") / "index.html"
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(html, encoding="utf-8")
        log(f"сторінка {language}: {len(html) // 1024} КБ")


def write_service_files(site_url: str, output_dir: Path) -> None:
    """robots.txt, sitemap.xml і позначка для GitHub Pages «не обробляти Jekyll-ом»."""
    urls = "".join(f"<url><loc>{site_url}{_page_path(language)}</loc></url>" for language in config.LANGUAGES)
    (output_dir / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n',
        encoding="utf-8",
    )
    (output_dir / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {site_url}/sitemap.xml\n", encoding="utf-8"
    )
    (output_dir / ".nojekyll").write_text("", encoding="utf-8")


# ---------- внутрішнє ----------


def _page_path(language: str) -> str:
    return "/" if language == config.DEFAULT_LANGUAGE else f"/{language}/"


def _create_environment() -> jinja2.Environment:
    environment = jinja2.Environment(
        loader=jinja2.FileSystemLoader(config.TEMPLATES_DIR),
        autoescape=True,
        trim_blocks=True,
        lstrip_blocks=True,
        undefined=jinja2.StrictUndefined,  # одруківка в назві змінної шаблону зупиняє збірку, а не мовчить
    )
    environment.filters["megabytes"] = format_megabytes
    return environment


def _existing_grant_logo(site: dict, log) -> str:
    """Адреса логотипа грантодавця або порожній рядок, якщо файла немає (тоді блок без картинки)."""
    url = site.get("grant_logo") or ""
    if url and not media_file(url):
        log(f"УВАГА: логотип грантодавця не знайдено: {url} — блок підтримки буде без картинки")
        return ""
    return url


def _build_context(data: SiteData, language: str) -> dict:
    """Усе, що потрібно шаблону page.html для однієї мови."""
    site, pieces, score, images = data.site, data.pieces, data.score, data.images
    # Сайт двомовний: «інша мова» — та, на яку веде перемикач у шапці.
    other_language = next(code for code in config.LANGUAGES if code != language)
    ui = data.strings[language]
    text = lambda key: localized(site, key, language)  # noqa: E731 — коротке ім'я для десятка викликів нижче

    title, subtitle, ensemble, author = text("title"), text("subtitle"), text("ensemble"), text("author")
    email = (site.get("email") or "").strip()
    localized_pieces = [dict(piece, title=piece[f"title_{language}"]) for piece in pieces]

    return {
        "language": language,
        "ui": ui,
        "site_url": data.site_url,
        "page_path": _page_path(language),
        "page_paths": {code: _page_path(code) for code in config.LANGUAGES},
        "other_language": other_language,
        "other_page_path": _page_path(other_language),
        # заголовки
        "title": polish_typography(title),
        "subtitle": polish_typography(subtitle),
        "ensemble": polish_typography(ensemble),
        "other_title": localized(site, "title", other_language),
        "other_subtitle": localized(site, "subtitle", other_language),
        "other_ensemble": localized(site, "ensemble", other_language),
        "description": ui["description"].format(title=title, subtitle=subtitle, ensemble=ensemble, author=author),
        # про збірку
        "annotation_html": markdown_to_html(text("annotation")),
        "intro_html": markdown_to_html(text("intro")),
        "author": author,
        "author_role": text("author_role"),
        "painting_credit": text("painting_credit"),
        "facts": _facts(ui, len(pieces), score.page_count if score else 0, language),
        # твори, ноти, файли
        "pieces": localized_pieces,
        "parts": [dict(part, name=part[f"name_{language}"]) for part in data.parts],
        "score": score,
        "images": images,
        # зв'язок і вихідні дані
        "email": email,
        "mail_app_link": _mail_app_link(email, ui["mail_subject"]),
        "gmail_link": _gmail_link(email, ui["mail_subject"]),
        "credits": parse_credits(text("credits")),
        "grant_html": markdown_to_html(text("grant_text")),
        # дані для скриптів сторінки
        "page_data_json": _page_data_json(ui, title, subtitle, author, images, localized_pieces),
    }


def _mail_app_link(email: str, subject: str) -> str:
    """Посилання, що відкриває новий лист у поштовій програмі відвідувача."""
    return f"mailto:{email}?subject={quote(subject)}" if email else ""


def _gmail_link(email: str, subject: str) -> str:
    """Посилання, що відкриває новий лист у Gmail (у браузері)."""
    return f"{config.GMAIL_COMPOSE_URL}&to={quote(email)}&su={quote(subject)}" if email else ""


def _facts(ui: dict, piece_count: int, page_count: int, language: str) -> list[dict]:
    """Три числа під обкладинкою: «10 творів · 131 сторінка · 3 інструменти»."""
    facts = [{"value": piece_count, "label": _counted_word(piece_count, ui["fact_pieces"], language)}]
    if page_count:
        facts.append({"value": page_count, "label": _counted_word(page_count, ui["fact_pages"], language)})
    facts.append({"value": 3, "label": ui["fact_instruments"]})
    return facts


def _counted_word(count: int, forms: list[str], language: str) -> str:
    """Слово у формі, що відповідає числу; forms = [одна, кілька, багато]."""
    if language == "uk":
        return plural_uk(count, *forms)
    return forms[0] if count == 1 else forms[1]


def _page_data_json(ui: dict, title: str, subtitle: str, author: str, images: dict, pieces: list[dict]) -> str:
    """JSON, який читають скрипти сторінки: тексти кнопок і список записів для програвача."""
    data = {
        "strings": {key: ui[key] for key in STRINGS_FOR_SCRIPTS},
        "album": f"{title} {subtitle}".strip(),
        "artist": author,
        "cover": images["cover"],
        "pieces": [
            {
                "title": piece["title"],
                "duration": piece["duration"],
                "peaks": piece["peaks"],
                "plus": piece["plus"]["url"] if piece["plus"] else None,
                "minus": piece["minus"]["url"] if piece["minus"] else None,
            }
            for piece in pieces
        ],
    }  # fmt: skip
    # «</» екранується, щоб текст не міг закрити тег <script>, у який вставлено JSON
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
