# Локальні шрифти з Google Fonts (woff2 по підмножинах latin/latin-ext/cyrillic/cyrillic-ext, зі змінними осями).
# python _tools/fonts.py "Family:ital,wght@0,300..700;1,300..700" "Other:wght@400;700" ...
# Результат: _shared/fonts/<slug>-<subset>-<n>.woff2 + _shared/fonts/<slug>.css (@font-face з unicode-range).
import sys, re, os, urllib.request, urllib.parse

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "assets", "fonts")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
KEEP = {"latin", "latin-ext", "cyrillic", "cyrillic-ext"}


def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60).read()


for spec in sys.argv[1:]:
    fam = spec.split(":")[0]
    slug = re.sub(r"[^a-z0-9]+", "-", fam.lower()).strip("-")
    q = urllib.parse.quote(fam).replace("%20", "+") + (":" + spec.split(":", 1)[1] if ":" in spec else "")
    try:
        css = get(f"https://fonts.googleapis.com/css2?family={q}&display=swap").decode()
    except Exception as e:  # noqa: BLE001
        print("FAIL", fam, e)
        continue
    out = []
    n = 0
    subs = set()
    for m in re.finditer(r"/\*\s*([\w-]+)\s*\*/\s*(@font-face\s*{[^}]+})", css):
        sub, block = m.group(1), m.group(2)
        if sub not in KEEP:
            continue
        url = re.search(r"url\((https://[^)]+\.woff2)\)", block).group(1)
        fn = f"{slug}-{sub}-{n}.woff2"
        n += 1
        subs.add(sub)
        p = os.path.join(ROOT, fn)
        if not os.path.exists(p):
            open(p, "wb").write(get(url))
        out.append(f"/* {sub} */\n" + block.replace(url, fn))
    open(os.path.join(ROOT, slug + ".css"), "w", encoding="utf-8").write("\n".join(out))
    print(("OK  " if "cyrillic" in subs else "NO-CYR ") + fam, n, "files", sorted(subs))
