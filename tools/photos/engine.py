"""Photo engine: makes every listing photo the same 4:3 size (1448 x 1086).

Showroom backgrounds come from the car-photo app before upload; this engine never
changes a background. It only:
  - resizes photos that are already 4:3,
  - fits any other shape into 4:3 without cutting anything off (a blurred, darkened
    copy of the photo fills the gaps),
  - turns the old 'Coming soon' cards into a 4:3 photo of just the car.

Run from the repo root:  python tools/photos/engine.py [--dry]
tools/photos/done.json records what was done, so each photo is handled once and the
result is re-applied if the Desk republishes a car with its original paths.
"""
import json, os, sys
from PIL import Image, ImageFilter

ROOT = os.getcwd()
HERE = os.path.join(ROOT, "tools", "photos")
DONE = os.path.join(HERE, "done.json")
STOCK = os.path.join(ROOT, "data", "stock.json")
DRY = "--dry" in sys.argv
TW, TH = 1448, 1086


def fit(im):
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


def from_graphic(im):
    """Old 'Coming soon' cards: keep the car photo from the top part, cropped to 4:3."""
    w, h = im.size
    top, bottom = int(h * 0.11), int(h * 0.58)
    ch = bottom - top
    cw = min(w, int(ch * TW / TH))
    x = (w - cw) // 2
    return im.crop((x, top, x + cw, bottom))


def main():
    stock = json.load(open(STOCK))
    done = json.load(open(DONE)) if os.path.exists(DONE) else {}
    changed = False
    for car in stock.get("cars", []):
        kinds = car.get("photoKinds") or []
        new = []
        for i, p in enumerate(car.get("photos", [])):
            kind = kinds[i] if i < len(kinds) else ""
            rel = p.lstrip("/"); name = os.path.basename(rel); folder = os.path.dirname(rel)
            if name.startswith("fit-"):
                new.append(p); continue
            if rel in done:
                res = done[rel]
                new.append("/" + res if res and os.path.exists(os.path.join(ROOT, res)) else p); continue
            src = os.path.join(ROOT, rel)
            if not os.path.exists(src):
                new.append(p); continue
            im = Image.open(src).convert("RGB")
            out = None
            if kind == "graphic":
                out = fit(from_graphic(im))
            elif im.size != (TW, TH):
                out = fit(im)
            res = None
            if out is not None:
                res = os.path.join(folder, "fit-" + os.path.splitext(name)[0] + ".jpg")
                if not DRY:
                    out.save(os.path.join(ROOT, res), quality=86, optimize=True)
            print(f"{car.get('id')} {rel}: {'resized to 4:3' if res else 'already right'}")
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
