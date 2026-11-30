# Збирач сайту «Клезмерська музика в сучасному Києві».
# Зміст — content/*.yml (редагує Тетяна в Pages CMS), файли — media/. Результат — _site/ (GitHub Pages).
#   uv run --with pyyaml --with jinja2 --with pymupdf --with pillow --with markdown --with imageio-ffmpeg python tools/build.py
# Що робить сам:
#   • шукає в PDF збірки, з якої сторінки починається кожен твір (сторінка з повними назвами інструментів
#     і рядком «N. Назва»); ручне start_page у змісті має пріоритет;
#   • рендерить усі сторінки збірки в PNG (16 відтінків сірого, 2 ширини) для переглядача;
#   • рахує тривалість і «хвилю» кожного mp3;
#   • збирає /index.html (укр) і /en/index.html (англ), OG-картинки, sitemap, robots, 404.
import os, re, io, sys, json, shutil, hashlib, subprocess, html, datetime
import yaml, jinja2, pymupdf, markdown
from PIL import Image, ImageFilter, ImageDraw

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "_site")
CACHE = os.path.join(ROOT, "_cache")
SITE_URL = os.environ.get("SITE_URL", "https://klezmer.pp.ua").rstrip("/")
BUILD = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d%H%M")


def log(*a):
    print("·", *a, flush=True)


def load(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def local(url):
    """'/media/x.pdf' → абсолютний шлях, якщо файл існує; інакше None."""
    if not url or not isinstance(url, str):
        return None
    import urllib.parse
    p = os.path.join(ROOT, urllib.parse.unquote(url.split("?")[0]).lstrip("/").replace("/", os.sep))
    return p if os.path.isfile(p) else None


def mb(path):
    n = os.path.getsize(path) / 1_048_576
    return f"{n:.1f}".replace(".", ",") if n >= 1 else f"{n:.2f}".replace(".", ",")


def sha1(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------- аудіо ----------
def ffmpeg_exe():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def audio_info(path, bins=200):
    os.makedirs(CACHE, exist_ok=True)
    key = os.path.join(CACHE, "peaks2-" + sha1(path) + ".json")
    if os.path.exists(key):
        return json.load(open(key, encoding="utf-8"))
    rate = 4000
    raw = subprocess.run([ffmpeg_exe(), "-v", "error", "-i", path, "-ac", "1", "-ar", str(rate), "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    import array
    a = array.array("h"); a.frombytes(raw[: len(raw) // 2 * 2])
    n = len(a)
    step = max(1, n // bins)
    rms = []
    for i in range(bins):
        seg = a[i * step:(i + 1) * step]
        rms.append((sum(x * x for x in seg) / max(1, len(seg))) ** 0.5)
    ref = sorted(rms)[int(len(rms) * 0.96)] or 1  # 96-й перцентиль → поодинокі піки не плющать решту
    peaks = [round(min(1.0, r / ref) ** 0.7, 3) for r in rms]
    info = {"dur": round(n / rate, 2), "peaks": peaks, "v": 2}
    json.dump(info, open(key, "w", encoding="utf-8"))
    return info


def fmt_dur(s):
    s = int(round(s))
    return f"{s // 60}:{s % 60:02d}"


# ---------- збірка (PDF) ----------
START_RE = re.compile(r"^\s*(\d{1,2})\.\s+(\S.*)$", re.M)
TR = str.maketrans({"а": "a", "б": "b", "в": "v", "г": "h", "ґ": "g", "д": "d", "е": "e", "є": "ie", "ж": "zh", "з": "z",
                    "и": "y", "і": "i", "ї": "i", "й": "i", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p",
                    "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh",
                    "щ": "shch", "ь": "", "ю": "iu", "я": "ia", "ы": "y", "э": "e", "ё": "e", "ъ": ""})


def norm(s):
    s = (s or "").lower().translate(TR)
    s = re.sub(r"^the\s+", "", s)
    return re.sub(r"[^a-z0-9]", "", s)


def detect_starts(doc):
    """Сторінки, де починається твір у партитурі: повні назви інструментів (Violin, Piano) поруч зі
    скороченими (Vln.) і рядок із назвою. → [(сторінка, 0, рядок)] — кожен рядок сторінки як кандидат назви."""
    found = []
    for i, page in enumerate(doc):
        t = page.get_text()
        if re.search(r"\bViolin\b", t) and re.search(r"\bPiano\b", t) and re.search(r"\bVln\b", t):
            for line in t.splitlines():
                if re.search(r"[A-Za-zА-Яа-яІіЇїЄє]{3}|\d\.\d", line):
                    found.append((i + 1, 0, line.strip()))
    return found


def score_last_page(doc):
    """Остання сторінка партитури: далі йдуть партії, де немає скорочених назв інструментів (Vln.)."""
    last = 0
    for i, page in enumerate(doc):
        if re.search(r"\bVln\b", page.get_text()):
            last = i + 1
    return last or doc.page_count


def match_starts(pieces_raw, found):
    """Зіставляє твори змісту з початками в PDF за назвою (укр/англ, транслітерація); запасний шлях — номер."""
    import difflib
    pairs = []
    for pi, p in enumerate(pieces_raw):
        names = {norm(p.get("title_uk")), norm(p.get("title_en"))} - {""}
        for fi, (_, _, title) in enumerate(found):
            score = max((difflib.SequenceMatcher(None, n, norm(title)).ratio() for n in names), default=0)
            pairs.append((score, pi, fi))
    res, used_p, used_f = {}, set(), set()
    for score, pi, fi in sorted(pairs, reverse=True):
        if score < 0.78 or pi in used_p or fi in used_f:
            continue
        res[pi] = found[fi][0]; used_p.add(pi); used_f.add(fi)
    if not res and found and len(found) == len(pieces_raw):  # назв не впізнали зовсім — за номером
        res = {pi: found[pi][0] for pi in range(len(found))}
    return res


def render_pages(doc, pdf_hash):
    """Усі сторінки → _site/score/<hash8>/p-NNN-{w}.png; повертає список шляхів і пропорцію."""
    sub = pdf_hash[:8]
    out_dir = os.path.join(OUT, "score", sub)
    cache_dir = os.path.join(CACHE, "score", sub)
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(cache_dir, exist_ok=True)
    pages = []
    for i, page in enumerate(doc):
        names = {}
        for w in (1400, 760):
            fn = f"p-{i + 1:03d}-{w}.png"
            c = os.path.join(cache_dir, fn)
            if not os.path.exists(c):
                z = w / page.rect.width
                pix = page.get_pixmap(matrix=pymupdf.Matrix(z, z), colorspace=pymupdf.csGRAY, alpha=False)
                im = Image.frombytes("L", (pix.width, pix.height), pix.samples)
                im.quantize(16).save(c, "PNG", optimize=True)
            shutil.copyfile(c, os.path.join(out_dir, fn))
            names[w] = f"/score/{sub}/{fn}"
        pages.append({"lg": names[1400], "sm": names[760]})
    r = doc[0].rect
    return pages, round(r.height / r.width, 4)


# ---------- картинки ----------
def hero_images(cover_path):
    """Верх обкладинки (картина) → hero-*.webp; OG 1200×630 для обох мов."""
    im = Image.open(cover_path).convert("RGB")
    W, H = im.size
    paint = im.crop((0, 0, W, int(H * 0.465)))  # картина ВИЩЕ надрукованої назви (назва на обкладинці з ~47% висоти)
    os.makedirs(os.path.join(OUT, "img"), exist_ok=True)
    out = {"srcset": []}
    for w in sorted({min(W, 1600), 900}, reverse=True):
        r = paint.resize((w, round(paint.height * w / paint.width)), Image.LANCZOS) if w < paint.width else paint
        fn = f"/img/hero-{w}.webp"
        r.save(os.path.join(OUT, fn.lstrip("/")), "WEBP", quality=84, method=6)
        out["srcset"].append(f"{fn} {w}w")
        out["sm" if w == 900 else "lg"] = fn
    out["ratio"] = round(paint.height / paint.width, 4)
    # обкладинка цілком (для блоку «Збірка»)
    c = im.resize((700, round(H * 700 / W)), Image.LANCZOS)
    c.save(os.path.join(OUT, "img", "cover-700.webp"), "WEBP", quality=84, method=6)
    out["cover"] = "/img/cover-700.webp"
    # OG: зліва картина, справа обкладинка цілком на графіті
    og = Image.new("RGB", (1200, 630), (84, 84, 84))
    bg = paint.resize((1200, round(paint.height * 1200 / paint.width)), Image.LANCZOS)
    top = max(0, (bg.height - 630) // 2)
    og.paste(bg.crop((0, top, 1200, top + 630)).filter(ImageFilter.GaussianBlur(2)), (0, 0))
    shade = Image.new("L", (1200, 630), 0)
    d = ImageDraw.Draw(shade)
    for x in range(1200):
        d.line([(x, 0), (x, 630)], fill=int(40 + 150 * (x / 1200) ** 1.4))
    og = Image.composite(Image.new("RGB", (1200, 630), (28, 27, 26)), og, shade)
    cv = im.resize((round(W * 560 / H), 560), Image.LANCZOS)
    og.paste(cv, (1200 - cv.width - 70, 35))
    og.save(os.path.join(OUT, "img", "og.jpg"), "JPEG", quality=86, optimize=True, progressive=True)
    out["og"] = "/img/og.jpg"
    return out


# ---------- текст ----------
def md(text):
    text = (text or "").strip()
    if not text:
        return ""
    h = text if re.search(r"<p[\s>]", text) else markdown.markdown(text, extensions=["nl2br"], output_format="html")
    return typo(h)


def typo(s):
    s = re.sub(r"(?<=\w)'(?=\w)", "\u2019", s)  # пов'язане -> пов’язане
    s = re.sub(r"(?:(?<=^)|(?<=[\s(«>\u00a0]))([вузіїйаояВУЗІЇЙАОЯ])\s", "\\1\u00a0", s)  # «в Києві» не розриваємо
    return s


T = {
    "uk": {
        "lang_name": "Українська", "other": "en", "other_label": "EN", "other_href": "/en/",
        "nav_about": "Про збірку", "nav_pieces": "Твори", "nav_score": "Ноти", "nav_dl": "Завантажити",
        "eyebrow": "Нотна збірка",
        "cta_listen": "Слухати", "cta_score": "Гортати ноти",
        "about_k": "Про збірку",
        "pieces_k": "Твори", "pieces_h": "Зміст збірки",
        "pieces_note": "Плюс — повне звучання ансамблю, мінус — супровід для гри разом.",
        "plus": "Плюс", "minus": "Мінус", "play": "Слухати", "pause": "Пауза",
        "notes": "Ноти", "pages_word": "стор.", "audio_soon": "запис готується",
        "score_k": "Ноти", "score_h": "Гортайте збірку",
        "score_all": "Усі сторінки", "prev": "Попередня", "next": "Наступна", "page": "Сторінка", "of": "з",
        "zoom": "Збільшити", "close": "Закрити",
        "dl_k": "Завантажити", "dl_h": "Матеріали у вільному доступі",
        "dl_full": "Повна збірка", "dl_full_d": "Партитура, PDF",
        "dl_parts": "Партії окремо", "dl_part_d": "Партія, PDF",
        "dl_audio": "Мінусовки й записи", "mp3_plus": "плюс", "mp3_minus": "мінус",
        "print_h": "Друкована збірка", "print_p": "Хочете отримати збірку на папері? Напишіть — розповімо, як замовити.",
        "print_btn": "Замовити друковану", "print_subj": "Замовлення друкованої збірки «Клезмерська музика в сучасному Києві»",
        "grant_k": "Підтримка",
        "painting": "Картина на обкладинці",
        "skip": "До змісту", "player": "Програвач", "mb": "МБ",
        "now": "Зараз звучить", "more": "Читати повністю", "less": "Згорнути",
        "menu": "Меню", "soon_both": "ноти й запис — у роботі", "dl_draft": "Збірка — робоча версія", "draft": "Робоча версія",
        "of_pieces": "з", "pieces_w": "творів", "part_soon": "готується", "score_group": "Твори в нотах",
        "status": "У нотах: {n} з {t} · Записів: {a} з {t} · Оновлено {d}",
        "intro_note": "",
        "desc": "Нотна збірка «{title} {subtitle}» {ens}. Упорядник — {author}. Слухати, гортати ноти й завантажувати — безкоштовно.",
    },
    "en": {
        "lang_name": "English", "other": "uk", "other_label": "UA", "other_href": "/",
        "nav_about": "About", "nav_pieces": "Pieces", "nav_score": "Score", "nav_dl": "Download",
        "eyebrow": "Sheet music collection",
        "cta_listen": "Listen", "cta_score": "Browse the score",
        "about_k": "About the collection",
        "pieces_k": "Pieces", "pieces_h": "Contents",
        "pieces_note": "Full mix — the whole ensemble; backing track — accompaniment to play along with.",
        "plus": "Full mix", "minus": "Backing", "play": "Play", "pause": "Pause",
        "notes": "Score", "pages_word": "pp.", "audio_soon": "recording in progress",
        "score_k": "Score", "score_h": "Browse the collection",
        "score_all": "All pages", "prev": "Previous", "next": "Next", "page": "Page", "of": "of",
        "zoom": "Zoom", "close": "Close",
        "dl_k": "Download", "dl_h": "Free to download",
        "dl_full": "Full collection", "dl_full_d": "Full score, PDF",
        "dl_parts": "Individual parts", "dl_part_d": "Part, PDF",
        "dl_audio": "Backing tracks & recordings", "mp3_plus": "full", "mp3_minus": "backing",
        "print_h": "Printed edition", "print_p": "Would you like a printed copy? Write to us and we will tell you how to order.",
        "print_btn": "Order a printed copy", "print_subj": "Printed copy: Klezmer Music in Contemporary Kyiv",
        "grant_k": "Supported by",
        "painting": "Cover painting",
        "skip": "Skip to content", "player": "Player", "mb": "MB",
        "now": "Now playing", "more": "Read in full", "less": "Show less",
        "menu": "Menu", "soon_both": "score and recording in progress", "dl_draft": "Collection — working version", "draft": "Working version",
        "of_pieces": "of", "pieces_w": "pieces", "part_soon": "in preparation", "score_group": "Pieces in the score",
        "status": "In the score: {n} of {t} · Recordings: {a} of {t} · Updated {d}",
        "intro_note": "The English introduction is in preparation. Below is the original Ukrainian text.",
        "desc": "Sheet music collection “{title} {subtitle}” {ens}. Compiled by {author}. Listen, browse the score and download for free.",
    },
}


def main():
    site = load("content/site.yml")
    coll = load("content/collection.yml")
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)

    # статика
    shutil.copytree(os.path.join(ROOT, "src", "assets"), os.path.join(OUT, "assets"))
    shutil.copytree(os.path.join(ROOT, "media"), os.path.join(OUT, "media"))

    # збірка
    score = None
    pdf = local(coll.get("score_pdf"))
    found = []
    if pdf:
        doc = pymupdf.open(pdf)
        h = sha1(pdf)
        pages, ratio = render_pages(doc, h)
        found = detect_starts(doc)
        score = {"url": coll["score_pdf"], "mb": mb(pdf), "pages": pages, "n": len(pages), "ratio": ratio, "last": score_last_page(doc)}
        log(f"збірка: {len(pages)} стор., партитура до с. {score['last']}")
    else:
        log("УВАГА: немає PDF збірки")

    # твори
    pieces = []
    raw = [p for p in (coll.get("pieces") or []) if p and (p.get("title_uk") or p.get("title_en"))]
    starts = match_starts(raw, found) if pdf else {}
    for i, p in enumerate(raw):
        num = i + 1
        sp = int(p.get("start_page") or 0) or starts.get(i) or 0
        if pdf and not sp:
            log(f"   немає в PDF: {num}. {p.get('title_uk')}")
        item = {"num": num, "title_uk": p.get("title_uk") or p.get("title_en"), "title_en": p.get("title_en") or p.get("title_uk"),
                "start": sp, "end": 0, "plus": None, "minus": None, "dur": None, "peaks": None}
        for kind in ("plus", "minus"):
            f = local(p.get(kind))
            if f:
                info = audio_info(f)
                item[kind] = {"url": p[kind], "mb": mb(f), "dur": info["dur"]}
                if kind == "plus" or not item["peaks"]:
                    item["peaks"], item["dur"] = info["peaks"], info["dur"]
            elif p.get(kind):
                log(f"УВАГА: файл не знайдено: {p.get(kind)}")
        pieces.append(item)
    # кінець кожного твору = початок наступного − 1
    if score:
        known = sorted([p for p in pieces if p["start"]], key=lambda x: x["start"])
        for a, b in zip(known, known[1:] + [None]):
            a["end"] = (b["start"] - 1) if b else score["last"]
    for p in pieces:
        p["dur_s"] = fmt_dur(p["dur"]) if p["dur"] else ""
        p["pages_n"] = (p["end"] - p["start"] + 1) if p["start"] and p["end"] else 0

    parts = []
    for part in coll.get("parts") or []:
        part = part or {}
        if not (part.get("name_uk") or part.get("name_en")):
            continue
        f = local(part.get("file"))
        x = {"name_uk": part.get("name_uk") or part.get("name_en"), "name_en": part.get("name_en") or part.get("name_uk"), "soon": not f}
        if f:
            x.update(url=part["file"], mb=mb(f), pages=pymupdf.open(f).page_count)
        parts.append(x)
    status = {"total": len(pieces), "notes": sum(1 for p in pieces if p["start"]),
              "audio": sum(1 for p in pieces if p["plus"] or p["minus"]),
              "date": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2))).strftime("%d.%m.%Y")}
    status["complete"] = status["notes"] == status["total"] and status["audio"] == status["total"]

    imgs = hero_images(local(site.get("cover")) or os.path.join(ROOT, "media", "img", "cover.png"))
    grant_logo = site.get("grant_logo") if local(site.get("grant_logo")) else ""

    env = jinja2.Environment(loader=jinja2.FileSystemLoader(os.path.join(ROOT, "src")), autoescape=True,
                             trim_blocks=True, lstrip_blocks=True)

    def plural(n, one, few, many):  # 1 твір · 2 твори · 5 творів
        n = abs(int(n))
        if n % 10 == 1 and n % 100 != 11:
            return one
        if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
            return few
        return many
    env.globals["plural"] = plural
    tpl = env.get_template("page.html")
    for lang in ("uk", "en"):
        L = lambda k: (site.get(f"{k}_{lang}") or site.get(f"{k}_uk") or "")  # noqa: E731
        data = {
            "lang": lang,
            "t": T[lang],
            "album": f"{L('title')} {L('subtitle')}".strip(), "artist": L("author"), "cover": imgs["cover"],
            "pieces": [{"num": p["num"], "title": p[f"title_{lang}"], "start": p["start"], "end": p["end"],
                        "dur": p["dur"], "peaks": p["peaks"],
                        "plus": p["plus"]["url"] if p["plus"] else None,
                        "minus": p["minus"]["url"] if p["minus"] else None} for p in pieces],
            "score": {"pages": score["pages"], "ratio": score["ratio"]} if score else None,
        }
        alt = "en" if lang == "uk" else "uk"
        A = lambda k: (site.get(f"{k}_{alt}") or "")  # noqa: E731
        ctx = {
            "status": status, "alt_lang": alt, "alt_title": A("title"), "alt_subtitle": A("subtitle"), "alt_ensemble": A("ensemble"),
            "desc": T[lang]["desc"].format(title=L("title"), subtitle=L("subtitle"), ens=L("ensemble"), author=L("author")),
            "lang": lang, "t": T[lang], "site_url": SITE_URL, "build": BUILD,
            "path": "/" if lang == "uk" else "/en/",
            "title": typo(L("title")), "subtitle": typo(L("subtitle")), "ensemble": typo(L("ensemble")),
            "author": L("author"), "author_role": L("author_role"),
            # англ. тексту ще нема → показуємо український з lang="uk", щоб сторінка не була порожньою
            "intro": md((site.get(f"intro_{lang}") or "").strip() or site.get("intro_uk") or ""),
            "intro_lang": lang if (site.get(f"intro_{lang}") or "").strip() else "uk",
            "email": (site.get("email") or "").strip(),
            "painting_credit": L("painting_credit"),
            "grant_logo": grant_logo, "grant_text": md(L("grant_text")),
            "pieces": [dict(p, title=p[f"title_{lang}"]) for p in pieces],
            "score": score, "parts": [dict(x, name=x[f"name_{lang}"]) for x in parts],
            "img": imgs,
            "data_json": json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/"),
        }
        html_out = tpl.render(**ctx)
        dst = os.path.join(OUT, "index.html") if lang == "uk" else os.path.join(OUT, "en", "index.html")
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        open(dst, "w", encoding="utf-8").write(html_out)
        log(f"сторінка {lang}: {len(html_out) // 1024} КБ")

    # службові файли
    open(os.path.join(OUT, "robots.txt"), "w").write(f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}/sitemap.xml\n")
    open(os.path.join(OUT, "sitemap.xml"), "w").write(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        f"<url><loc>{SITE_URL}/</loc></url><url><loc>{SITE_URL}/en/</loc></url></urlset>\n")
    open(os.path.join(OUT, ".nojekyll"), "w").write("")
    shutil.copyfile(os.path.join(ROOT, "src", "404.html"), os.path.join(OUT, "404.html"))
    total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    log(f"готово: _site/ {total / 1_048_576:.1f} МБ")


if __name__ == "__main__":
    main()
