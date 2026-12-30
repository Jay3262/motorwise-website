"""Branded 1080x1350 Facebook/Instagram cards for Motorwise Hereford.
Usage: python3 tools/social/make_cards.py MW007:new MW005:soon MW004:new   (kinds: new, soon, price, reserved, sold, bump)
Writes images/social/<id>-<kind>.jpg (public via raw.githubusercontent.com)."""
import json, sys, os, html, base64, io
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CARS = {c["id"]: c for c in json.load(open(os.path.join(ROOT, "data/stock.json")))["cars"]}
TAGS = {"new": ("New in", "#A9E6D8", "#0B2A26"), "soon": ("Coming soon", "#FFFFFF", "#101F32"), "price": ("Just reduced", "#F2B33D", "#2B1D02"),
        "reserved": ("Reserved", "#F2B33D", "#2B1D02"), "sold": ("Sold", "#E5484D", "#FFFFFF"), "bump": ("Still available", "#A9E6D8", "#0B2A26"), "xmas": ("Christmas Sale", "#B3122E", "#FFFFFF")}
e = html.escape
SCALE = 2048 / 1080  # output 2048x2560: the largest size Facebook keeps without re-compressing
def prep_photo(path, crop=False):
    box = None
    if "@" in path:  # path@x0,y0,x1,y1 = exact pixel crop so cars sit at the same scale
        path, b = path.split("@"); box = tuple(int(v) for v in b.split(","))
    raw = path.replace("/fit-", "/")  # a padded fit- copy of a "Coming soon" card: use the card itself, never the blurred padding
    if raw != path and not box and os.path.exists(os.path.join(ROOT, raw.lstrip("/"))): path = raw
    im = Image.open(os.path.join(ROOT, path.lstrip("/"))).convert("RGB")
    if box: im = im.crop(box)
    w, h = im.size
    if not box and (crop or h > w * 1.05):  # our designed "Coming soon" graphics: keep just the car
        im = im.crop((0, int(h * .12), w, int(h * .56))); w, h = im.size
    if w < 2048:
        im = im.resize((2048, round(h * 2048 / w)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.6, percent=70, threshold=2))
    global LAST_RATIO; LAST_RATIO = im.size[0] / im.size[1]
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=95, subsampling=0); return base64.b64encode(buf.getvalue()).decode()
LAST_RATIO = 1.4
HOOKS_FILE = os.path.join(ROOT, "tools/social/hooks.json")  # {"MW007": ["£20 road tax", "Apple CarPlay"]} selling points shown as chips
HOOKS = json.load(open(HOOKS_FILE)) if os.path.exists(HOOKS_FILE) else {}
CASE = {"SRI": "SRi", "VVT SRi": "VVT SRi"}
def tidy(t):
    for a, b in CASE.items(): t = t.replace(a, b)
    return t
def hooks(c):
    h = HOOKS.get(c["id"]) or [x for x in (c.get("equip") or []) if len(x) <= 22][:3]
    return h[:3]
def fit(area_w, area_h):  # whole car visible: wide photos fit the width instead of being cropped at the sides
    return "100% auto" if LAST_RATIO > (area_w / area_h) * 1.02 else "cover"
def photo_b64(c):
    p = (c.get("photos") or [None])[0] or "/images/brand/covered-car.webp"  # no photos yet: the website's covered-car image
    return prep_photo(p)
def facts(c):
    f = []
    if c.get("mileage"): f.append(("Mileage", f'{int(c["mileage"]):,}'))
    if c.get("motFull"): f.append(("MOT until", c["motFull"].split(" ", 1)[-1] if c["motFull"][0].isdigit() else c["motFull"]))
    if c.get("fuel"): f.append(("Fuel", c["fuel"]))
    if c.get("trans"): f.append(("Gearbox", c["trans"]))
    if c.get("keys") and len(f) < 4: f.append(("Keys", str(c["keys"])))
    return f[:4]
def card_html(c, kind):
    tag, tbg, tfg = TAGS[kind]
    PH = photo_b64(c); FIT = fit(1080, 690)
    title = f'{c["make"]} {c["model"]}'
    eng = (c.get("engine") or "").split(" (")[0].replace(" litre", "L")
    tr = c.get("trim") or ""
    if eng and tr and eng.split("L")[0] in tr: tr = tr.replace(eng.split("L")[0], "").strip()
    trim = tidy(" · ".join(x for x in [tr, eng] if x))
    hk = "".join(f'<span>{e(x)}</span>' for x in hooks(c)) if kind != "sold" else ""
    price = "Sold" if kind == "sold" else (f'£{int(c["price"]):,}' if c.get("price") else "Call us")
    sub = f'{c.get("year","")} · {c.get("colour","")}'.strip(" ·")
    fonts = "".join(f'@font-face{{font-family:A;src:url(data:font/woff2;base64,{base64.b64encode(open(os.path.join(ROOT, "fonts", f"ahn-{w}.woff2"), "rb").read()).decode()}) format("woff2");font-weight:{w}}}' for w in (400, 500, 700, 800))
    fx = "".join(f'<div class="fact"><span>{e(a)}</span><b>{e(b)}</b></div>' for a, b in facts(c))
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{fonts}
*{{margin:0;box-sizing:border-box}} body{{width:1080px;height:1350px;font-family:A;background:#101F32;color:#fff;overflow:hidden;position:relative}}
.ph{{position:absolute;left:0;right:0;top:168px;height:690px;-webkit-mask-image:linear-gradient(transparent 0,#000 7%,#000 58%,transparent 97%);background:#101F32 url(data:image/jpeg;base64,{PH}) no-repeat center {'12%' if LAST_RATIO > 1.6 else '70%'}/{FIT}}}
.tag{{position:absolute;z-index:2;top:64px;left:64px;background:{tbg};color:{tfg};font-weight:800;font-size:34px;letter-spacing:.01em;padding:14px 26px;border-radius:999px}}
.logo{{position:absolute;z-index:2;top:52px;right:52px;display:flex;align-items:center;gap:14px;background:rgba(16,31,50,.78);padding:10px 22px 10px 10px;border-radius:22px}}
.logo i{{width:66px;height:66px;border-radius:16px;background:#fff;display:grid;place-items:center}}
.logo b{{font-size:36px;font-weight:800;line-height:1}} .logo small{{display:block;font-size:22px;color:#A9E6D8;font-weight:700;margin-top:3px}}
.panel{{position:absolute;left:72px;right:72px;top:{740 if kind=='sold' else (730 if trim and not hk else 790)}px}}
.sub{{font-size:30px;color:#A9E6D8;font-weight:700;letter-spacing:.02em}}
h1{{font-size:{96 if len(title) < 15 else 80}px;font-weight:800;letter-spacing:-.025em;line-height:1;margin-top:10px}}
.trim{{font-size:34px;color:#C9D6E2;font-weight:500;margin-top:12px}}
.hooks{{display:flex;flex-wrap:wrap;gap:12px;margin-top:22px}} .hooks span{{background:#087C70;color:#fff;font-weight:800;font-size:27px;padding:10px 20px;border-radius:12px;letter-spacing:.005em}}
.prow{{display:flex;align-items:flex-end;gap:22px;margin-top:26px}}
.price{{font-size:{150 if kind != "sold" else 130}px;font-weight:800;letter-spacing:-.04em;line-height:.85;color:{"#E5484D" if kind=="sold" else "#A9E6D8"}}}
.nofee{{font-size:26px;font-weight:700;color:#fff;border:2px solid rgba(169,230,216,.55);border-radius:999px;padding:9px 18px;margin-bottom:10px}}
.facts{{display:grid;grid-template-columns:repeat({max(1,len(facts(c)))},1fr);gap:12px;margin-top:{26 if kind=='sold' else 38}px}}
.fact{{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:16px 20px}}
.fact span{{display:block;font-size:22px;color:#9FB2C4;font-weight:500}} .fact b{{display:block;font-size:31px;font-weight:800;margin-top:4px;white-space:nowrap}}
.foot{{position:absolute;left:0;right:0;bottom:0;height:104px;background:{"#B3122E" if kind=="xmas" else "#087C70"};display:flex;align-items:center;justify-content:space-between;padding:0 72px;font-size:31px;font-weight:800}}
.foot span{{font-weight:500;color:#F3E3E6}}
.wasb{{display:flex;flex-direction:column;gap:8px;margin-bottom:6px}} .wasb s{{font-size:44px;font-weight:700;color:#9FB2C4;text-decoration-thickness:4px}}
.wasb span{{background:#B3122E;color:#fff;font-size:28px;font-weight:800;padding:8px 16px;border-radius:999px}}
</style></head><body>
<div class="ph"></div><div class="tag">{e(tag)}</div>
<div class="logo"><i><svg width="46" height="46" viewBox="0 0 40 40"><path d="M9.5 27.5V13l6 8.2 4.5-5.6 4.5 5.6 6-8.2v14.5" stroke="#101F32" stroke-width="4.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></i><div><b>Motorwise</b><small>Hereford</small></div></div>
<div class="panel"><div class="sub">{e(sub)}</div><h1>{e(title)}</h1>{f'<div class="trim">{e(trim)}</div>' if trim else ""}
<div class="prow"><div class="price">{e(price)}</div>{f'<div class="wasb"><s>£{int(c["was"]):,}</s><span>Save £{int(c["was"])-int(c["price"]):,}</span></div>' if kind!="sold" and c.get("was") and c.get("price") and c["was"]>c["price"] else (('<div class="nofee">3-month warranty included</div>' if int(c.get("price") or 0) > 1500 else '<div class="nofee">No admin fees</div>') if kind!="sold" else "")}</div>
{f'<div class="hooks">{hk}</div>' if hk else f'<div class="facts">{fx}</div>'}</div>
<div class="foot"><div>WhatsApp 07424 947219</div><span>{"Sale ends Christmas Eve" if kind=="xmas" else "Mortimer Road Trading Centre, Hereford"}</span></div>
</body></html>'''
def main(args):
    out = os.path.join(ROOT, "images/social"); os.makedirs(out, exist_ok=True); done = []
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1080, "height": 1350}, device_scale_factor=SCALE)
        for a in args:
            sid, kind = a.split(":"); c = CARS[sid]
            pg.set_content(card_html(c, kind), wait_until="load"); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
            path = os.path.join(out, f"{sid.lower()}-{kind}.jpg"); pg.screenshot(path=path, type="jpeg", quality=93); done.append(path)
        b.close()
    print("\n".join(done))

# ---- brand cards (non-car posts): python3 tools/social/make_cards.py --brand slug "Tag" "Headline" "Sub line" images/path.jpg [crop]
def brand_html(tag, head, sub, photo, crop=False):
    b64 = prep_photo(photo, crop); FIT = fit(1080, 720)
    fonts = "".join(f'@font-face{{font-family:A;src:url(data:font/woff2;base64,{base64.b64encode(open(os.path.join(ROOT, "fonts", f"ahn-{w}.woff2"), "rb").read()).decode()}) format("woff2");font-weight:{w}}}' for w in (400, 500, 700, 800))
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{fonts}
*{{margin:0;box-sizing:border-box}} body{{width:1080px;height:1350px;font-family:A;background:#101F32;color:#fff;overflow:hidden;position:relative}}
.ph{{position:absolute;left:0;right:0;top:168px;height:720px;-webkit-mask-image:linear-gradient(transparent 0,#000 7%,#000 62%,transparent 98%);background:#101F32 url(data:image/jpeg;base64,{b64}) no-repeat center 72%/{FIT}}}
.tag{{position:absolute;z-index:2;top:64px;left:64px;background:#A9E6D8;color:#0B2A26;font-weight:800;font-size:34px;padding:14px 26px;border-radius:999px}}
.logo{{position:absolute;z-index:2;top:52px;right:52px;display:flex;align-items:center;gap:14px;background:rgba(16,31,50,.78);padding:10px 22px 10px 10px;border-radius:22px}}
.logo i{{width:66px;height:66px;border-radius:16px;background:#fff;display:grid;place-items:center}}
.logo b{{font-size:36px;font-weight:800;line-height:1}} .logo small{{display:block;font-size:22px;color:#A9E6D8;font-weight:700;margin-top:3px}}
.panel{{position:absolute;left:72px;right:72px;top:870px;bottom:120px;display:flex;flex-direction:column;justify-content:center}}
h1{{font-size:{104 if len(head) < 34 else 86}px;font-weight:800;letter-spacing:-.03em;line-height:1.02;text-wrap:balance}}
h1 em{{font-style:normal;color:#A9E6D8}}
p{{font-size:38px;color:#C9D6E2;font-weight:500;margin-top:22px;line-height:1.25}}
.foot{{position:absolute;left:0;right:0;bottom:0;height:104px;background:#087C70;display:flex;align-items:center;justify-content:space-between;padding:0 72px;font-size:31px;font-weight:800}}
.foot span{{font-weight:500;color:#DDF5EF}}
</style></head><body><div class="ph"></div><div class="tag">{e(tag)}</div>
<div class="logo"><i><svg width="46" height="46" viewBox="0 0 40 40"><path d="M9.5 27.5V13l6 8.2 4.5-5.6 4.5 5.6 6-8.2v14.5" stroke="#101F32" stroke-width="4.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></i><div><b>Motorwise</b><small>Hereford</small></div></div>
<div class="panel"><h1>{head}</h1><p>{e(sub)}</p></div>
<div class="foot"><div>WhatsApp 07424 947219</div><span>Mortimer Road Trading Centre, Hereford</span></div></body></html>'''
def brand(slug, tag, head, sub, photo, crop=""):
    out = os.path.join(ROOT, "images/social"); os.makedirs(out, exist_ok=True); path = os.path.join(out, f"{slug}.jpg")
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1080, "height": 1350}, device_scale_factor=SCALE)
        pg.set_content(brand_html(tag, head, sub, photo, bool(crop)), wait_until="load"); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.screenshot(path=path, type="jpeg", quality=93); b.close()
    print(path)


# ---- showcase: python3 tools/social/make_cards.py --showcase slug "Head line 1" "Head line 2 (mint)" "sub" photo1 photo2 photo3
def showcase(slug, h1, h2, sub, *photos):
    grid4 = len(photos) >= 4; grid6 = len(photos) >= 6
    tiles = "".join(f'<div class="t{"" if grid4 else f" t{i}"}" style="background-image:url(data:image/jpeg;base64,{prep_photo(p)})"></div>' for i, p in enumerate(photos[:6 if grid6 else 4]))
    fonts = "".join(f'@font-face{{font-family:A;src:url(data:font/woff2;base64,{base64.b64encode(open(os.path.join(ROOT, "fonts", f"ahn-{w}.woff2"), "rb").read()).decode()}) format("woff2");font-weight:{w}}}' for w in (400, 500, 700, 800))
    doc = f'''<!doctype html><html><head><meta charset="utf-8"><style>{fonts}
*{{margin:0;box-sizing:border-box}}
body{{width:1080px;height:1350px;font-family:A;background:#101F32;color:#fff;overflow:hidden;display:flex;flex-direction:column;padding:80px 64px 40px}}
.brand{{display:flex;align-items:center;gap:18px;font-size:40px;font-weight:800;line-height:1}}
.brand i{{width:72px;height:72px;border-radius:18px;background:#fff;display:grid;place-items:center}}
h1{{font-size:{80 if grid6 else 96}px;font-weight:800;letter-spacing:-.035em;line-height:1.02;margin-top:{36 if grid6 else 46}px;white-space:nowrap}} h1 span{{display:block;color:#A9E6D8}}
p{{font-size:40px;color:#C9D6E2;margin-top:22px;font-weight:500;line-height:1.2}}
.rule{{height:6px;background:#A9E6D8;margin:{30 if grid6 else 44}px -64px 0}}
.strip{{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:{"1fr 1fr 1fr" if grid6 else "1fr 1fr" if grid4 else "1.3fr 1fr"};gap:14px;margin-top:20px}}
.t{{background-size:cover;background-position:center center;border-radius:14px}} .t0{{grid-column:1/-1;background-position:center 55%}}
.url{{margin-top:32px;height:96px;flex:none;border-radius:20px;background:#A9E6D8;color:#101F32;display:grid;place-items:center;font-size:50px;font-weight:800;letter-spacing:-.01em}}
.foot{{margin-top:24px;text-align:center;font-size:25px;color:#C9D6E2}}
</style></head><body><div class="brand"><i><svg width="52" height="52" viewBox="0 0 40 40"><path d="M9.5 27.5V13l6 8.2 4.5-5.6 4.5 5.6 6-8.2v14.5" stroke="#101F32" stroke-width="4.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></i>Motorwise Hereford</div>
<h1>{e(h1)}<span>{e(h2)}</span></h1><p>{e(sub)}</p>
<div class="rule"></div><div class="strip">{tiles}</div><div class="url">motorwisehereford.co.uk</div>
<div class="foot">Mortimer Road Trading Centre, Hereford · Viewings by appointment · WhatsApp 07424 947219</div></body></html>'''
    out = os.path.join(ROOT, "images/social"); path = os.path.join(out, f"{slug}.jpg")
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1080, "height": 1350}, device_scale_factor=SCALE)
        pg.set_content(doc, wait_until="load"); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.screenshot(path=path, type="jpeg", quality=93); b.close()
    print(path)


# ---- story version (1080x1920, 9:16) of any finished card: python3 tools/social/make_cards.py --story images/social/<card>.jpg
def story(card_path):
    card = Image.open(os.path.join(ROOT, card_path.lstrip("/"))).convert("RGB").resize((1080, 1350), Image.LANCZOS)
    buf = io.BytesIO(); card.save(buf, "JPEG", quality=95); b64 = base64.b64encode(buf.getvalue()).decode()
    fonts = "".join(f'@font-face{{font-family:A;src:url(data:font/woff2;base64,{base64.b64encode(open(os.path.join(ROOT, "fonts", f"ahn-{w}.woff2"), "rb").read()).decode()}) format("woff2");font-weight:{w}}}' for w in (500, 800))
    doc = f'''<!doctype html><html><head><meta charset="utf-8"><style>{fonts}
*{{margin:0;box-sizing:border-box}} body{{width:1080px;height:1920px;font-family:A;background:#101F32;color:#fff;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:64px;padding-top:40px}}
.top{{font-size:40px;font-weight:800;color:#A9E6D8}} img{{width:1000px;border-radius:28px;box-shadow:0 30px 80px rgba(0,0,0,.45)}}
.cta{{background:#A9E6D8;color:#101F32;font-weight:800;font-size:44px;padding:24px 44px;border-radius:999px}} .sub{{font-size:32px;color:#C9D6E2;margin-top:-28px}}
</style></head><body><img src="data:image/jpeg;base64,{b64}"><div class="cta">💬 WhatsApp 07424 947219</div></body></html>'''
    out = os.path.join(ROOT, "images/social/story"); os.makedirs(out, exist_ok=True)
    path = os.path.join(out, os.path.basename(card_path))
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1080, "height": 1920})
        pg.set_content(doc, wait_until="load"); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.screenshot(path=path, type="jpeg", quality=92); b.close()
    print(path)

# ---- versus: python3 tools/social/make_cards.py --versus slug "Tag" "Headline (may use <em>)" ID1 ID2
# Two available cars side by side with name and price, for "Which would you pick?" posts.
def versus(slug, tag, head, id1, id2):
    fonts = "".join(f'@font-face{{font-family:A;src:url(data:font/woff2;base64,{base64.b64encode(open(os.path.join(ROOT, "fonts", f"ahn-{w}.woff2"), "rb").read()).decode()}) format("woff2");font-weight:{w}}}' for w in (400, 500, 700, 800))
    def tile(c, letter):
        b = photo_b64(c); sz = fit(560, 380)
        return f'''<div class="car"><div class="ph" style="background-image:url(data:image/jpeg;base64,{b});background-size:{sz}"><i>{letter}</i></div>
<div><div class="nm">{e(c["make"])} {e(c["model"])}</div><div class="tr">{e(" · ".join(x for x in [str(c.get("year","")), c.get("fuel") or "", c.get("trans") or ""] if x))}</div><div class="pr">£{int(c["price"]):,}{f' <s style="font-size:40px;color:#9FB2C4;font-weight:700;letter-spacing:0">£{int(c["was"]):,}</s>' if c.get("was") and c["was"]>c["price"] else ""}</div></div></div>'''
    doc = f'''<!doctype html><html><head><meta charset="utf-8"><style>{fonts}
*{{margin:0;box-sizing:border-box}} body{{width:1080px;height:1350px;font-family:A;background:#101F32;color:#fff;overflow:hidden;position:relative;padding:64px 64px 0}}
.top{{display:flex;justify-content:space-between;align-items:center}}
.tag{{background:#A9E6D8;color:#0B2A26;font-weight:800;font-size:34px;padding:14px 26px;border-radius:999px}}
.logo{{display:flex;align-items:center;gap:14px}} .logo i{{width:66px;height:66px;border-radius:16px;background:#fff;display:grid;place-items:center}}
.logo b{{font-size:36px;font-weight:800;line-height:1}} .logo small{{display:block;font-size:22px;color:#A9E6D8;font-weight:700;margin-top:3px}}
h1{{font-size:{96 if len(head) < 30 else 82}px;font-weight:800;letter-spacing:-.03em;line-height:1.02;margin-top:56px}} h1 em{{font-style:normal;color:#A9E6D8}}
.row{{display:grid;grid-template-rows:1fr 1fr;gap:30px;margin-top:48px;position:relative}} .car{{display:grid;grid-template-columns:560px 1fr;gap:36px;align-items:center}}
.vs{{position:absolute;left:50%;top:50%;left:280px;transform:translate(-50%,-50%);width:96px;height:96px;border-radius:50%;background:#087C70;border:6px solid #101F32;display:grid;place-items:center;font-size:36px;font-weight:800;z-index:2}}
.ph{{height:380px;border-radius:22px;background:#0c1828 no-repeat center 60%/cover;position:relative}}
.ph i{{position:absolute;top:18px;left:18px;width:62px;height:62px;border-radius:50%;background:#A9E6D8;color:#101F32;font-style:normal;font-weight:800;font-size:34px;display:grid;place-items:center}}
.nm{{font-size:50px;font-weight:800;margin-top:0;letter-spacing:-.02em}} .tr{{font-size:27px;color:#9FB2C4;margin-top:6px;font-weight:500}}
.pr{{font-size:96px;font-weight:800;color:#A9E6D8;letter-spacing:-.04em;margin-top:14px;line-height:1}}
.foot{{position:absolute;left:0;right:0;bottom:0;height:104px;background:#087C70;display:flex;align-items:center;justify-content:space-between;padding:0 72px;font-size:31px;font-weight:800}}
.foot span{{font-weight:500;color:#DDF5EF}}
</style></head><body><div class="top"><div class="tag">{e(tag)}</div>
<div class="logo"><i><svg width="46" height="46" viewBox="0 0 40 40"><path d="M9.5 27.5V13l6 8.2 4.5-5.6 4.5 5.6 6-8.2v14.5" stroke="#101F32" stroke-width="4.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></i><div><b>Motorwise</b><small>Hereford</small></div></div></div>
<h1>{head}</h1><div class="row">{tile(CARS[id1], "A")}<div class="vs">or</div>{tile(CARS[id2], "B")}</div>
<div class="foot"><div>WhatsApp 07424 947219</div><span>No admin fees</span></div></body></html>'''
    out = os.path.join(ROOT, "images/social"); path = os.path.join(out, f"{slug}.jpg")
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1080, "height": 1350}, device_scale_factor=SCALE)
        pg.set_content(doc, wait_until="load"); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.screenshot(path=path, type="jpeg", quality=93); b.close()
    print(path)
if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--brand": brand(*sys.argv[2:])   # headline may use <em>..</em> for the mint highlight
    elif len(sys.argv) > 1 and sys.argv[1] == "--showcase": showcase(*sys.argv[2:])
    elif len(sys.argv) > 1 and sys.argv[1] == "--versus": versus(*sys.argv[2:])
    elif len(sys.argv) > 1 and sys.argv[1] == "--story": [story(x) for x in sys.argv[2:]]
    else: main(sys.argv[1:])
