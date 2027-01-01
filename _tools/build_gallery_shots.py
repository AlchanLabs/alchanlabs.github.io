"""전시관 소개 카드에 넣을 앱 화면 그림을 만든다. 스토어에 올린 원본을 줄여 gallery/shots/ 에 두고 목록은 gallery/shots-data.js 에 적는다.
실행: /opt/homebrew/bin/python3.14 -I _tools/build_gallery_shots.py [Disk Health 화면 폴더]
Disk Health 화면 폴더는 `DiskHealth --snapshot <폴더>/<언어> -AppleLanguages "(언어)"` 로 만든다(디스크 이름이 나오는 왼쪽 목록은 잘라낸다)."""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, "gallery", "shots")
P = "/Volumes/alchan Dev/Projects/developer/"; LANGS = "ko en ja zh ru es pt fr de id vi th it tr pl".split(); W = 640
DH = sys.argv[1] if len(sys.argv) > 1 else ""
# 아이콘 이름: (폴더, 언어 폴더가 다른 것, 고른 그림)
APPS = {
 "workschedule": (P + "work_schedule_calendar/AppStore/screenshots/apple-{l}", {"pt": "pt-BR"}, ["01-calendar.png", "02-rotation.png", "03-pay.png", "04-day.png", "07-two-jobs.png"]),
 "roomforge": (P + "Projects/room_forge/store/screenshots/ios-iphone-6.9/{l}", {"pt": "pt_br", "zh": "zh_tw"}, ["01_studio.jpg", "02_home.jpg", "03_office.jpg", "04_lab3d.jpg", "08_walk.jpg"]),
 "standboard": (P + "Projects/standboard_app/store/screenshots_1.4.0/ios-iphone-6.9/{l}", {}, ["01_shop.jpg", "02_market.jpg", "03_sns.jpg", "04_hours.jpg", "06_multi.jpg"]),
 "galpirok": (P + "Projects/Galpirok-iOS/Docs/AppStore/1.2/Screenshots/iPhone-6.3/{l}", {}, ["1.png", "2.png", "3.png", "4.png", "5.png"]),
 "handeck": (P + "Projects/tabdeck/design_preview_store/도구/out_110b/iphone69/{l}", {}, ["01_hero.jpg", "02_stream.jpg", "03_work.jpg", "04_multi.jpg", "07_editor.jpg"]),
 "caregiver": (P + "Projects/caregiver_scheduler/tool/store_shots/out/final/apple_6_9", {"only": ["ko"]}, ["1.png", "2.png", "3.png", "4.png", "5.png"]),
 "geonne": (ROOT + "/shots", {}, ["gn-{l}.jpg"]),
 "diskhealth": (DH + "/{l}", {"skip": ["pl"]}, ["main-info-light.png", "main-history-light.png", "main-smart-light.png"]),
}
# 언어 하나만 그림 묶음이 다른 것(건네 한국어: 앱스토어 공개 그림 6장)
MORE = {("geonne", "ko"): (P + "alchanlabs-gallery/assets/geonne_appstore_ko", [f"0{i}.jpg" for i in range(1, 7)])}
def one(job):
    src, dst, app, l = job; im = Image.open(src).convert("RGB")
    if app == "diskhealth": im = im.crop((round(im.width * .283), 0, im.width - 16, round(im.width * .84)))
    if im.width > W: im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
    im.save(dst, quality=78, method=5); return app, l, im.size
def main():
    os.makedirs(OUT, exist_ok=True); jobs, data = [], {}
    for app, (d, o, files) in APPS.items():
        if app == "diskhealth" and not DH: continue
        for l in LANGS:
            if l in o.get("skip", []) or ("only" in o and l not in o["only"]): continue
            src = [os.path.join(d, f).replace("{l}", o.get(l, l)) for f in files]
            more = MORE.get((app, l))
            if more: src = [os.path.join(more[0], f) for f in more[1]]
            if not all(os.path.exists(s) for s in src):
                assert l != "ko", src; print("없음(영어로 대신):", app, l); continue
            data.setdefault(app, {"n": len(files), "langs": []})["langs"].append(l)
            jobs += [(s, f"{OUT}/{app}-{l}-{i + 1}.webp", app, l) for i, s in enumerate(src)]
    with ProcessPoolExecutor(6) as ex:
        for app, l, size in ex.map(one, jobs, chunksize=8):
            d = data[app]
            if (app, l) in MORE: d = d.setdefault("by", {}).setdefault(l, {"n": len(MORE[app, l][1])})
            d["w"], d["h"] = size
    open(ROOT + "/gallery/shots-data.js", "w").write("/* _tools/build_gallery_shots.py 가 만든다 */\nwindow.GALLERY_SHOTS = " + json.dumps(data, separators=(",", ":")) + ";\n")
    fs = [os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)]; print(len(fs), "장", round(sum(fs) / 1e6, 1), "MB, 가장 큰 것", max(fs) // 1000, "KB"); print({k: (v["n"], len(v["langs"]), v["w"], v["h"]) for k, v in data.items()})
if __name__ == "__main__": main()
