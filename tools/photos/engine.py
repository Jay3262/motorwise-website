"""Showroom photo engine.

For every car on the website, each new outside photo is cut out and placed in the
Motorwise showroom (tools/photos/plate.jpg), so every listing looks the same.
Only photos the Desk marks as Exterior are changed. Interiors, dash, boot and damage photos,
and photos already on a studio background, are left exactly as taken.

Run from the repo root:  python tools/photos/engine.py [--dry]
Keeps a record in tools/photos/done.json so each photo is only processed once,
and re-applies earlier results if the Desk republishes a car with its original paths.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

ROOT = os.getcwd()
HERE = os.path.join(ROOT, "tools", "photos")
DONE = os.path.join(HERE, "done.json")
STOCK = os.path.join(ROOT, "data", "stock.json")
DRY = "--dry" in sys.argv
_session = None

def session():
    global _session
    if _session is None:
        from rembg import new_session
        _session = new_session("isnet-general-use")
    return _session

def already_studio(im):
    """Dark, even border all round = already a studio/showroom shot or a graphic."""
    a = np.asarray(im.convert("L").resize((200, 150))).astype(float)
    return a[:22].mean() < 100   # outdoor shots have bright sky or buildings across the top

def cut_out(im):
    from rembg import remove
    cut = remove(im, session=session())
    a = np.asarray(cut.split()[-1])
    lab, n = ndimage.label(ndimage.binary_erosion(a > 128, iterations=14))
    if n == 0:
        return None, 0, {}
    sizes = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
    keep = ndimage.binary_dilation(lab == 1 + int(np.argmax(sizes)), iterations=20)
    a = np.where(keep, a, 0).astype("uint8")
    cut.putalpha(Image.fromarray(a))
    m = a > 128
    H, W = m.shape
    cover = m.mean()
    edge = {"left": m[:, :max(2, W // 100)].mean(), "right": m[:, -max(2, W // 100):].mean(),
            "top": m[:max(2, H // 100)].mean(), "bottom": m[-max(2, H // 100):].mean()}
    return cut, cover, edge

def compose(cut, label=None):
    plate = Image.open(os.path.join(HERE, "plate.jpg")).convert("RGB")
    W, H = plate.size
    a = cut.split()[-1]
    car = cut.crop(a.point(lambda v: 255 if v > 128 else 0).getbbox())
    r, g, b, aa = car.split()
    car.putalpha(aa.point(lambda v: 0 if v < 40 else v).filter(ImageFilter.GaussianBlur(0.6)))
    ratio = car.width / car.height
    tw = int(W * (0.66 if ratio > 1.25 else 0.53))
    th = int(car.height * tw / car.width)
    if th > H * 0.62:
        th = int(H * 0.62); tw = int(car.width * th / car.height)
    car = car.resize((tw, th), Image.LANCZOS)
    x = (W - tw) // 2; yb = int(H * 0.88); y = yb - th
    sh = Image.new("L", (W, H), 0)
    ImageDraw.Draw(sh).ellipse((x + 10, yb - 45, x + tw - 10, yb + 18), fill=210)
    sh = sh.filter(ImageFilter.GaussianBlur(18))
    out = plate.copy()
    out.paste(Image.new("RGB", (W, H), (4, 5, 8)), (0, 0), sh)
    out.paste(car, (x, y), car)
    if label:
        d = ImageDraw.Draw(out)
        try:
            f = ImageFont.truetype("DejaVuSans-Bold.ttf", 22)
        except OSError:
            f = ImageFont.load_default()
        tw2 = d.textlength(label, font=f)
        d.rounded_rectangle((16, 16, 16 + tw2 + 24, 52), radius=6, fill=(17, 31, 50))
        d.text((28, 22), label, fill="white", font=f)
    return out

TW, TH = 1448, 1086   # every photo on the site ends up this size (4:3)

def fit(im):
    """Make any photo 4:3 without cutting anything off: a blurred, darkened copy fills the gaps."""
    w, h = im.size
    if abs(w / h - TW / TH) < 0.02:
        return im.resize((TW, TH), Image.LANCZOS)
    sc = max(TW / w, TH / h)
    bg = im.resize((int(w * sc) + 1, int(h * sc) + 1)).crop((0, 0, TW, TH)).filter(ImageFilter.GaussianBlur(40))
    bg = Image.blend(bg, Image.new("RGB", (TW, TH), (11, 13, 17)), 0.55)
    sc = min(TW / w, TH / h)
    fg = im.resize((int(w * sc), int(h * sc)), Image.LANCZOS)
    bg.paste(fg, ((TW - fg.width) // 2, (TH - fg.height) // 2))
    return bg

def in_our_showroom(im):
    """Already shot against our own wall (same top strip as the plate)."""
    plate = Image.open(os.path.join(HERE, "plate.jpg")).convert("L").resize((200, 150))
    a = np.asarray(im.convert("L").resize((200, 150))).astype(float)[:28]
    b = np.asarray(plate).astype(float)[:28]
    return np.abs(a - b).mean() < 22

def from_graphic(im):
    """The old 'Coming soon' cards: keep just the car photo from the top half."""
    w, h = im.size
    return im.crop((0, int(h * 0.11), w, int(h * 0.58)))

def main():
    stock = json.load(open(STOCK))
    done = json.load(open(DONE)) if os.path.exists(DONE) else {}
    changed = False
    for car in stock.get("cars", []):
        label = "POST-VALET PREVIEW · ILLUSTRATIVE" if car.get("valetPreview") else None
        kinds = car.get("photoKinds") or []
        new = []
        for i, p in enumerate(car.get("photos", [])):
            kind = kinds[i] if i < len(kinds) else ""
            rel = p.lstrip("/"); name = os.path.basename(rel); folder = os.path.dirname(rel)
            if name.startswith(("studio-", "fit-")):
                new.append(p); continue
            if rel in done:
                res = done[rel]
                new.append("/" + res if res and os.path.exists(os.path.join(ROOT, res)) else p); continue
            src = os.path.join(ROOT, rel)
            if not os.path.exists(src):
                new.append(p); continue
            im = Image.open(src).convert("RGB")
            base = os.path.splitext(name)[0]
            out, how = None, "kept"
            if kind in ("exterior", "graphic"):
                pic = from_graphic(im) if kind == "graphic" else im
                if kind == "exterior" and in_our_showroom(pic):
                    out, how = (None if pic.size == (TW, TH) else fit(pic)), "already in showroom"
                else:
                    cut, cover, edge = cut_out(pic)
                    if cut is not None and 0.05 <= cover <= 0.75:
                        out, how = compose(cut, label), "showroom"
                    else:
                        out, how = fit(pic), "fitted (car not found)"
            elif im.size != (TW, TH):
                out, how = fit(im), "fitted"
            res = None
            if out is not None:
                res = os.path.join(folder, ("studio-" if how == "showroom" else "fit-") + base + ".jpg")
                if not DRY:
                    out.save(os.path.join(ROOT, res), quality=86, optimize=True)
            print(f"{car.get('id')} {rel} [{kind or '-'}]: {how}")
            done[rel] = res
            new.append("/" + res if res else p)
        if new != car.get("photos"):
            car["photos"] = new; changed = True
    if not DRY:
        json.dump(done, open(DONE, "w"), indent=1, sort_keys=True)
        if changed:
            with open(STOCK, "w") as f:
                json.dump(stock, f, indent=2, ensure_ascii=False); f.write("\n")
    print("stock.json changed" if changed else "nothing to change")

if __name__ == "__main__":
    main()
