"""Motorwise photo agent: puts every outside shot of every car into the Motorwise studio.

Runs on GitHub after the Desk publishes. For each photo marked Exterior (and the old
'Coming soon' cards), it sends the photo plus the master studio (tools/photos/studio-master.jpg)
to Google's Nano Banana model on Replicate, checks the result, and swaps it into the listing.

Checks before a result is used (otherwise the original photo stays and it is flagged):
  1. the image downloads and decodes, and is landscape;
  2. there is a car in it (it differs clearly from the empty studio);
  3. the car's colours match the original photo (so the model has not repainted or swapped the car).

Needs the GitHub secret REPLICATE_API_TOKEN. Without it, nothing happens.
Writes tools/photos/agent.json (what was done) and tools/photos/report.md (latest run).
"""
import io, json, os, sys, time
import numpy as np
import requests
from PIL import Image

ROOT = os.getcwd()
HERE = os.path.join(ROOT, "tools", "photos")
STOCK = os.path.join(ROOT, "data", "stock.json")
LOG = os.path.join(HERE, "agent.json")
REPORT = os.path.join(HERE, "report.md")
STUDIO = os.path.join(HERE, "studio-master.jpg")
TOKEN = os.environ.get("REPLICATE_API_TOKEN", "")
REPO = os.environ.get("GITHUB_REPOSITORY", "Jay3262/motorwise-website")
SHA = os.environ.get("GITHUB_SHA", "main")
MAX_PHOTOS = int(os.environ.get("PHOTO_AGENT_MAX", "60"))   # safety cap per run (about 5p each)
MODEL = "google/nano-banana-2.1"
TW, TH = 1448, 1086

PROMPT = (
    "Image 1 is a photo of a used car for sale. Image 2 is our empty dealership photo studio. "
    "Produce a photorealistic dealer listing photo of the EXACT car from image 1 standing on the turntable "
    "in the studio from image 2. The car must be identical to image 1: same camera angle and perspective, "
    "same paint colour, wheels, tyres, badges, number plate text, and every mark, dent, scratch and "
    "imperfection exactly as photographed. Do not repair, clean, restyle, add or remove anything on the car. "
    "The studio must be exactly image 2: the same wall, the same flat logo on the wall in the same place and "
    "size with the same spelling, the same mint-teal LED strip, the same diamond-tile floor and turntable, the "
    "same lighting. Do not add any other text, signs or objects. The tyres sit on the turntable with soft "
    "contact shadows under each tyre and a faint reflection in the floor; studio lighting matching image 2; "
    "remove outdoor sky and yard reflections from the windows and paint. Car centred and large, filling about "
    "85% of the width for side and three-quarter views and about 65% for straight front or rear views. "
    "4:3 landscape."
)


def raw_url(rel):
    return f"https://raw.githubusercontent.com/{REPO}/{SHA}/{rel}"


def run_model(src_rel):
    h = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json", "Prefer": "wait=60"}
    body = {"input": {"prompt": PROMPT, "image_input": [raw_url(src_rel), raw_url("tools/photos/studio-master.jpg")],
                      "resolution": "2K", "aspect_ratio": "4:3", "output_format": "jpg"}}
    r = requests.post(f"https://api.replicate.com/v1/models/{MODEL}/predictions", json=body, headers=h, timeout=90)
    r.raise_for_status()
    p = r.json()
    for _ in range(60):
        if p.get("status") in ("succeeded", "failed", "canceled"):
            break
        time.sleep(3)
        p = requests.get(p["urls"]["get"], headers=h, timeout=30).json()
    if p.get("status") != "succeeded" or not p.get("output"):
        raise RuntimeError(f"model {p.get('status')}: {p.get('error')}")
    out = p["output"][0] if isinstance(p["output"], list) else p["output"]
    img = requests.get(out, timeout=60)
    img.raise_for_status()
    return Image.open(io.BytesIO(img.content)).convert("RGB")


def to_43(im):
    w, h = im.size
    target = TW / TH
    if w / h > target:
        nw = int(h * target); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    elif w / h < target:
        nh = int(w / target); im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    return im.resize((TW, TH), Image.LANCZOS)


def car_mask(out, studio):
    """Pixels where the result differs clearly from the empty studio = the car (and its shadow)."""
    a = np.asarray(out.resize((240, 180))).astype(float)
    b = np.asarray(studio.resize((240, 180))).astype(float)
    return np.abs(a - b).max(axis=2) > 40


def hue_hist(px):
    hsv = np.asarray(Image.fromarray(px.reshape(-1, 1, 3).astype("uint8")).convert("HSV")).reshape(-1, 3).astype(float)
    keep = (hsv[:, 1] > 60) & (hsv[:, 2] > 50)          # clearly coloured paint only
    if keep.mean() < 0.15:
        return None                                     # black, white, grey or silver car: no hue to compare
    hist, _ = np.histogram(hsv[keep, 0], bins=18, range=(0, 256))
    return hist / hist.sum()


def checks(orig, out, studio):
    if out.width < out.height:
        return "result is not landscape"
    m = car_mask(out, studio)
    if m.mean() < 0.08:
        return "no car in the result"
    o = np.asarray(out.resize((240, 180))).astype(float)
    g = np.asarray(orig.resize((240, 180))).astype(float)[40:160, 30:210]   # middle of the original photo
    a, b = hue_hist(g.reshape(-1, 3)), hue_hist(o[m])
    if a is not None and b is not None and np.minimum(a, b).sum() < 0.3:
        return "car colour looks different"
    return None


def main():
    global MAX_PHOTOS
    if not TOKEN or not os.path.exists(STUDIO):
        print("No token or no master studio: only re-applying earlier results")
        MAX_PHOTOS = 0
    studio = Image.open(STUDIO).convert("RGB") if os.path.exists(STUDIO) else None
    stock = json.load(open(STOCK))
    log = json.load(open(LOG)) if os.path.exists(LOG) else {}
    lines, done_now, changed = [], 0, False
    for car in stock.get("cars", []):
        kinds = car.get("photoKinds") or []
        title = f"{car.get('id')} {car.get('make', '')} {car.get('model', '')}".strip()
        for i, p in enumerate(list(car.get("photos", []))):
            kind = kinds[i] if i < len(kinds) else ""
            rel = p.lstrip("/")
            if kind not in ("exterior", "graphic") or os.path.basename(rel).startswith("ai-"):
                continue
            if rel in log:                               # already handled: re-apply the result
                res = log[rel].get("result")
                if res and os.path.exists(os.path.join(ROOT, res)) and car["photos"][i] != "/" + res:
                    car["photos"][i] = "/" + res; changed = True
                continue
            if done_now >= MAX_PHOTOS:
                continue
            done_now += 1
            orig = Image.open(os.path.join(ROOT, rel)).convert("RGB")
            try:
                out = to_43(run_model(rel))
                problem = checks(orig, out, studio)
            except Exception as e:
                out, problem = None, f"failed: {e}"
            name = os.path.splitext(os.path.basename(rel))[0].replace("fit-", "")
            if problem:
                review = None
                if out is not None:
                    review = os.path.join(os.path.dirname(rel), f"review-{name}.jpg")
                    out.save(os.path.join(ROOT, review), quality=88, optimize=True)
                log[rel] = {"result": None, "review": review, "flag": problem, "at": time.strftime("%Y-%m-%d %H:%M")}
                lines.append(f"- FLAGGED {title}: {os.path.basename(rel)} kept as taken ({problem})")
                continue
            res = os.path.join(os.path.dirname(rel), f"ai-{name}.jpg")
            out.save(os.path.join(ROOT, res), quality=88, optimize=True)
            car["photos"][i] = "/" + res; changed = True
            log[rel] = {"result": res, "at": time.strftime("%Y-%m-%d %H:%M")}
            lines.append(f"- OK {title}: {os.path.basename(rel)} put in the studio")
    json.dump(log, open(LOG, "w"), indent=1, sort_keys=True)
    if changed:
        with open(STOCK, "w") as f:
            json.dump(stock, f, indent=2, ensure_ascii=False); f.write("\n")
    if done_now == 0 and not lines:
        print("nothing new"); return
    with open(REPORT, "w") as f:
        f.write(f"# Photo agent: last run {time.strftime('%Y-%m-%d %H:%M')} UTC\n\n")
        f.write(f"Photos processed this run: {done_now} (about {done_now * 5}p)\n\n")
        f.write("\n".join(lines) if lines else "Nothing new.")
        f.write("\n")
    print("\n".join(lines) or "nothing new")


if __name__ == "__main__":
    main()
