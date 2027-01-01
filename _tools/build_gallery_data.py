"""홈페이지(index.html)의 앱 소개·스토어 링크·번역을 읽어 gallery/gallery-data.js 를 만든다.
앱 소개 글을 홈페이지에서 고치면 이 스크립트를 다시 돌려 전시관에도 반영한다.
실행: /opt/homebrew/bin/python3.14 -I _tools/build_gallery_data.py   (node 필요)"""
import json, os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "_tools"))
import gallery_strings as gs

html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
# 번역 사전과 스토어 지역 표를 node 로 풀어 JSON 으로 받는다
a = html.index("var I18N = {")
b = html.index("function applyLang")
js = html[a:b].replace("var langMenu = document.getElementById('langMenu');", "").replace("var langToggle = document.getElementById('langToggle');", "").replace("var langCurrent = document.getElementById('langCurrent');", "") + "\nprocess.stdout.write(JSON.stringify({I18N: I18N, APPLE_CC: APPLE_CC, MS_HL: MS_HL, PLAY_HL: PLAY_HL}));"
out = subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout
src = json.loads(out)

ORDER = [("workschedule", "calendar"), ("roomforge", "roomforge"), ("galpirok", "galpirok"), ("standboard", "standboard"),
         ("geonne", "geonne"), ("handeck", "tabdeck"), ("caregiver", "caregiver"), ("diskhealth", "diskhealth"), ("hubnote", "hubnote")]
NEED = ["name", "status", "desc"]
apps = []
for icon, aid in ORDER:
    m = re.search(r'<article class="app[^"]*" id="%s".*?</article>' % aid, html, re.S)
    art = m.group(0)
    keys = re.findall(r'data-i18n="([^"]+)"', art)
    nk = next(k for k in keys if k.endswith("Name"))
    sk = next((k for k in keys if k in ("released", "soon") or k.endswith("Status")), None)
    dk = next(k for k in keys if k.endswith("Desc"))
    links = []
    for lm in re.finditer(r'<a class="(?:btn|more)[^"]*"([^>]*)>', art):
        attrs = lm.group(1)
        href = re.search(r'href="([^"]+)"', attrs).group(1)
        lk = re.search(r'data-i18n="([^"]+)"', attrs)
        if not lk or href.startswith("caregiver/"):
            continue
        per = dict(re.findall(r'data-href-([a-z]+)="([^"]+)"', attrs))
        links.append({"k": lk.group(1), "href": href, "per": per, "fixed": "data-fixed-store" in attrs})
    apps.append({"icon": icon, "id": aid, "keys": {"name": nk, "status": sk, "desc": dk}, "links": links})

langs = gs.LANGS
need_keys = set()
for ap in apps:
    need_keys |= {v for v in ap["keys"].values() if v}
    need_keys |= {l["k"] for l in ap["links"]}
text = {}
for i, lg in enumerate(langs):
    d = src["I18N"][lg]
    t = {k: d[k] for k in sorted(need_keys) if k in d}
    t.update(gs.for_lang(i))
    t["htmlLang"] = d["htmlLang"]
    text[lg] = t
data = {"langs": langs, "apps": apps, "text": text, "APPLE_CC": src["APPLE_CC"], "MS_HL": src["MS_HL"], "PLAY_HL": src["PLAY_HL"]}
dest = os.path.join(ROOT, "gallery", "gallery-data.js")
with open(dest, "w", encoding="utf-8") as f:
    f.write("/* 자동 생성 — _tools/build_gallery_data.py. 손으로 고치지 말 것. */\nwindow.GALLERY_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("만듦", dest, os.path.getsize(dest) // 1024, "KB", "앱", len(apps))
for ap in apps:
    print(ap["icon"], ap["keys"], [l["k"] for l in ap["links"]])
