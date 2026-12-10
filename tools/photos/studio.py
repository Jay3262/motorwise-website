"""Put a car photo into the Motorwise studio without changing the car.

The car is cut out of the photo exactly as taken (rembg), scaled and placed on the turntable of
tools/photos/studio-master.jpg so the logo stays clear, and grounded with a contact shadow (no floor
reflection). The car's pixels are never altered.

compose(photo) -> (image, car_rgba, (x, y)) : the studio photo, the cut-out car and where it sits.
paste_car(image, car_rgba, xy)               : puts the untouched car back on top of any image.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
TW, TH = 1448, 1086
ROOF_MIN = 0.40      # car roof never above this line, so the wall logo stays clear
GROUND = 0.895       # where the tyres meet the turntable
MAX_W = {"side": 0.84, "three_quarter": 0.74, "end": 0.54}
_session = None


def _sess():
    global _session
    if _session is None:
        from rembg import new_session
        _session = new_session("isnet-general-use")
    return _session


def studio():
    return Image.open(os.path.join(HERE, "studio-master.jpg")).convert("RGB").resize((TW, TH), Image.LANCZOS)


def cut_car(photo, erase=()):
    """Exact cut-out of the main car: keeps only the biggest object, so other cars in the yard are dropped.
    erase: boxes (x0, y0, x1, y1, in the photo's pixels) of background objects touching the car to leave out."""
    from rembg import remove
    cut = remove(photo, session=_sess())
    a = np.asarray(cut.split()[-1]).copy()
    lum = np.asarray(photo.convert("L"))
    for box in erase:
        x0, y0, x1, y1 = [int(v) for v in box[:4]]
        bright = box[4] if len(box) > 4 else None        # only erase pixels brighter than this (a white car behind ours)
        sub = a[y0:y1, x0:x1]
        sel = np.ones_like(sub, bool) if bright is None else lum[y0:y1, x0:x1] > bright
        sub[sel] = 0
    lab, n = ndimage.label(ndimage.binary_erosion(a > 128, iterations=18))
    if n == 0:
        return None
    sizes = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
    keep = ndimage.binary_dilation(lab == 1 + int(np.argmax(sizes)), iterations=22) & (a > 0)
    a = np.where(keep, a, 0).astype("uint8")
    # tidy the edge: drop faint fringe, soften by under a pixel
    a = np.where(a < 30, 0, a)
    cut.putalpha(Image.fromarray(a).filter(ImageFilter.GaussianBlur(0.5)))
    # drop anything sticking up above the roof (aerials, bits of signs): trim top rows that are much
    # narrower than the car
    m = a > 128
    widths = m.sum(1)
    if widths.max() > 0:
        top = 0
        while top < len(widths) and widths[top] < 0.22 * widths.max():
            top += 1
        a[:max(0, top - 2)] = 0
        cut.putalpha(Image.fromarray(a).filter(ImageFilter.GaussianBlur(0.5)))
    box = Image.fromarray((a > 128).astype("uint8") * 255).getbbox()
    return cut.crop(box) if box else None


def view_of(car):
    r = car.width / car.height
    return "side" if r > 2.0 else "three_quarter" if r > 1.35 else "end"


def place(car):
    """Scale and position: as big as allowed while keeping the roof below the logo and the tyres on the turntable."""
    view = view_of(car)
    max_h = (GROUND - ROOF_MIN) * TH
    w = MAX_W[view] * TW
    h = car.height * w / car.width
    if h > max_h:
        h = max_h; w = car.width * h / car.height
    w, h = int(w), int(h)
    car = car.resize((w, h), Image.LANCZOS)
    x = (TW - w) // 2
    y = int(GROUND * TH) - h
    return car, (x, y)


def ground(img, car, xy):
    """Contact shadow under the tyres and body, a soft ambient shadow, and a faint reflection."""
    x, y = xy; w, h = car.size; yb = y + h
    out = img.copy()
    # ambient shadow: wide soft ellipse
    sh = Image.new("L", img.size, 0)
    ImageDraw.Draw(sh).ellipse((x + w * 0.0, yb - h * 0.12, x + w * 1.0, yb + h * 0.07), fill=205)
    sh = np.asarray(sh.filter(ImageFilter.GaussianBlur(max(10, h * 0.045)))).astype(float)
    # contact shadow: under whatever touches the ground (the bottom 6% of the silhouette)
    a = np.asarray(car.split()[-1]) > 128
    band = a[int(h * 0.94):].any(0)
    cs = np.zeros(img.size[::-1])
    cols = np.where(band)[0]
    if len(cols):
        cs[yb - 7:yb + 6, x + cols] = 255
    cs = np.asarray(Image.fromarray(cs.astype("uint8")).filter(ImageFilter.GaussianBlur(5))).astype(float)
    m = np.clip(np.maximum(sh, cs), 0, 250).astype("uint8")
    out.paste(Image.new("RGB", img.size, (8, 9, 11)), (0, 0), Image.fromarray(m))
    return out


def paste_car(img, car, xy):
    out = img.copy()
    out.paste(car, xy, car)
    return out


def compose(photo, erase=()):
    car = cut_car(photo, erase)
    if car is None:
        return None, None, None
    car, xy = place(car)
    img = paste_car(ground(studio(), car, xy), car, xy)
    return img, car, xy


def shadows_only(base, ai, car, xy):
    """Take only the shadows the AI drew around the car: where its picture is darker than ours, near the
    car's base. Anything it brightened or coloured (floor reflections) and anything elsewhere is ignored."""
    b = np.asarray(base).astype(float); a = np.asarray(ai).astype(float)
    r = np.clip((a.mean(2) + 1) / (b.mean(2) + 1), 0.15, 1.0)
    x, y = xy; w, h = car.size; yb = y + h
    zone = Image.new("L", base.size, 0)
    ImageDraw.Draw(zone).ellipse((x - w * 0.08, yb - h * 0.45, x + w * 1.08, yb + h * 0.22), fill=255)
    z = np.asarray(zone.filter(ImageFilter.GaussianBlur(max(12, h * 0.06)))).astype(float) / 255
    r = 1 - (1 - r) * z
    r = np.asarray(Image.fromarray((r * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(2))).astype(float) / 255
    return Image.fromarray(np.clip(b * r[..., None], 0, 255).astype("uint8"))
