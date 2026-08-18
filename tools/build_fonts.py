import re, subprocess, base64, os, urllib.request
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
BLOCK = re.compile(r"@font-face\s*{(.*?)}", re.S)

FIGURE_CHARS = "0123456789.,%+- KSh"
LATIN = "U+0020-007E,U+00A0,U+00A3,U+00D7,U+2013,U+2014,U+2019,U+201C,U+201D,U+2192,U+2212,U+20AC"


def latin_blocks(path):
    """Latin-subset @font-face blocks from a Google Fonts css2 response."""
    out = []
    for m in BLOCK.finditer(open(path).read()):
        b = m.group(1)
        ur = re.search(r"unicode-range:\s*([^;]+);", b)
        if not ur or "U+0000-00FF" not in ur.group(1).replace(" ", ""):
            continue
        out.append({
            "fam": re.search(r"font-family:\s*'([^']+)'", b).group(1),
            "wt": re.search(r"font-weight:\s*([\d ]+);", b).group(1).strip(),
            "url": re.search(r"url\((https://[^)]+)\)", b).group(1),
        })
    return out


def fetch(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req) as r, open(dest, "wb") as f:
        f.write(r.read())


def subset(url, slug, mode):
    raw, sub = os.path.join(HERE, slug + ".woff2"), os.path.join(HERE, slug + ".sub.woff2")
    fetch(url, raw)
    cmd = ["python3", "-m", "fontTools.subset", raw, "--output-file=" + sub,
           "--flavor=woff2", "--layout-features=kern,liga,tnum,lnum", "--desubroutinize"]
    cmd += (["--text=" + FIGURE_CHARS, "--unicodes=U+0024,U+00A3,U+20AC,U+2212"]
            if mode == "text" else ["--unicodes=" + LATIN])
    subprocess.run(cmd, check=True)
    return sub


def face(fam, weight, path):
    data = open(path, "rb").read()
    fmt = "woff2-variations" if "fvar" in TTFont(path) else "woff2"
    return len(data), (
        "@font-face{font-family:'%s';font-style:normal;font-weight:%s;font-display:block;"
        "src:url(data:font/woff2;base64,%s) format('%s');}"
        % (fam, weight, base64.b64encode(data).decode(), fmt)
    )


families = {}
for src, mode in (("plex.css", "latin"),):
    for b in latin_blocks(os.path.join(HERE, src)):
        families.setdefault(b["fam"], {"mode": mode, "blocks": []})["blocks"].append(b)

css, total = [], 0
for fam, info in families.items():
    slug = fam.lower().replace(" ", "-")
    blocks = info["blocks"]
    probe = subset(blocks[0]["url"], slug + "-probe", info["mode"])
    axes = TTFont(probe)["fvar"].axes if "fvar" in TTFont(probe) else None

    if axes:  # one variable file covers every weight we need
        lo, hi = next((a.minValue, a.maxValue) for a in axes if a.axisTag == "wght")
        n, rule = face(fam, "%d %d" % (lo, hi), probe)
        total += n
        css.append(rule)
        print("%-18s variable wght %d-%d  %6.1f KB" % (fam, lo, hi, n / 1024))
    else:  # static: one file per weight
        for b in blocks:
            p = subset(b["url"], "%s-%s" % (slug, b["wt"]), info["mode"])
            n, rule = face(fam, b["wt"], p)
            total += n
            css.append(rule)
            print("%-18s static %-4s          %6.1f KB" % (fam, b["wt"], n / 1024))

open(os.path.join(HERE, os.pardir, "src", "fonts.css"), "w").write("\n".join(css) + "\n")
print("TOTAL %.1f KB raw -> %.1f KB base64" % (total / 1024, total * 4 / 3 / 1024))
