"""Motorwise photo agent: puts every outside shot into the Motorwise studio without ever changing the car.

For each photo the Desk marks Exterior (and the old 'Coming soon' cards):
  1. studio.compose(): the car is cut out exactly as photographed and placed on the turntable of
     tools/photos/studio-master.jpg, below the logo, with a basic shadow. Free.
  2. The AI (Google Nano Banana on Replicate, about 4p) is asked ONLY to add realistic floor shadows and
     reflection around the car, keeping everything else where it is.
  3. The untouched cut-out car is pasted back on top of the AI result, so the car is always the real photo.
  4. Checks: the AI kept the wall, logo, floor and car position (it did not move or redraw the scene).
     If it did not, the free version from step 1 is used instead, and that is noted in the report.

Settings (environment):
  REPLICATE_API_TOKEN   GitHub secret; without it only step 1 runs (free).
  PHOTO_AGENT_ONLY      comma-separated photo paths to process (testing); empty = all new photos.
  PHOTO_AGENT_APPLY     "0" = save results to tools/photos/review/ only, do not touch the listings.
  PHOTO_AGENT_MAX       safety cap on paid calls per run (default 60).
On/off: the agent only runs on its own when tools/photos/ENABLED exists (a test run with PHOTO_AGENT_ONLY always runs).
Records: tools/photos/agent.json (what was done), tools/photos/report.md (latest run).
"""
import base64, io, json, os, re, sys, time
import numpy as np
import requests
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio

ROOT = os.getcwd()
HERE = os.path.join(ROOT, "tools", "photos")
STOCK = os.path.join(ROOT, "data", "stock.json")
LOG = os.path.join(HERE, "agent.json")
REPORT = os.path.join(HERE, "report.md")
REVIEW = os.path.join(HERE, "review")
HINTS = json.load(open(os.path.join(HERE, "hints.json"))) if os.path.exists(os.path.join(HERE, "hints.json")) else {}
TOKEN = os.environ.get("REPLICATE_API_TOKEN", "")
ONLY = [p.strip().lstrip("/") for p in os.environ.get("PHOTO_AGENT_ONLY", "").split(",") if p.strip()]
APPLY = os.environ.get("PHOTO_AGENT_APPLY", "1") != "0"
MAX_PAID = int(os.environ.get("PHOTO_AGENT_MAX", "60"))
MODEL = "google/nano-banana-2.1"
VERSION = 4   # bump when the method changes, so earlier results are redone

PROMPT = (
    "This is a photo of a car standing in our car dealership photo studio. Keep the image exactly as it is: "
    "the same car in the same position, size and angle with every detail unchanged, the same wall, the same "
    "logo and lettering, the same teal light strip, the same floor and turntable, the same framing. "
    "Only add realistic grounding: soft dark contact shadows on the floor directly under each tyre and under "
    "the body, and a gentle ambient shadow spreading a little around the car on the turntable, as in a "
    "professional dealership studio photo. No reflection of the car in the floor: the floor stays matt. Do not move, resize, "
    "redraw, repaint, clean or alter the car in any way, do not add any text, objects or number plates, and do "
    "not change the background. 4:3 landscape."
)


def data_uri(img):
    b = io.BytesIO(); img.save(b, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


def harmonise(img):
    h = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json", "Prefer": "wait=60"}
    body = {"input": {"prompt": PROMPT, "image_input": [data_uri(img)], "resolution": "2K",
                      "aspect_ratio": "4:3", "output_format": "jpg"}}
    for attempt in range(6):
        r = requests.post(f"https://api.replicate.com/v1/models/{MODEL}/predictions", json=body, headers=h, timeout=120)
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(15 * (attempt + 1)); continue
        break
    r.raise_for_status(); p = r.json()
    for _ in range(80):
        if p.get("status") in ("succeeded", "failed", "canceled"):
            break
        time.sleep(3)
        p = requests.get(p["urls"]["get"], headers=h, timeout=30).json()
    if p.get("status") != "succeeded" or not p.get("output"):
        raise RuntimeError(f"model {p.get('status')}: {p.get('error')}")
    out = p["output"][0] if isinstance(p["output"], list) else p["output"]
    g = requests.get(out, timeout=60); g.raise_for_status()
    return Image.open(io.BytesIO(g.content)).convert("RGB").resize(img.size, Image.LANCZOS)


def kept_layout(base, ai, car, xy):
    """True if the AI left the scene where it was: wall/logo area and the car area both still match."""
    a = np.asarray(base).astype(float); b = np.asarray(ai).astype(float)
    H = a.shape[0]
    wall = np.abs(a[: int(H * 0.36)] - b[: int(H * 0.36)]).mean()          # logo and wall
    x, y = xy; w, h = car.size
    m = np.asarray(car.split()[-1]) > 128
    cr = np.abs(a[y:y + h, x:x + w][m] - b[y:y + h, x:x + w][m]).mean()     # where the car is
    return wall < 22 and cr < 30, f"wall {wall:.0f}, car {cr:.0f}"


def source_for(rel):
    """Use the photo as taken where we have it (fit- copies are only resized)."""
    d, n = os.path.split(rel)
    if n.startswith("fit-"):
        orig = os.path.join(d, n[4:])
        if os.path.exists(os.path.join(ROOT, orig)):
            return orig
    return rel


def main():
    if not ONLY and not os.path.exists(os.path.join(HERE, "ENABLED")):
        print("Photo agent is switched off (no tools/photos/ENABLED file); nothing done"); return
    stock = json.load(open(STOCK))
    log = json.load(open(LOG)) if os.path.exists(LOG) else {}
    os.makedirs(REVIEW, exist_ok=True)
    lines, paid, changed = [], 0, False
    made_from = {e["result"]: k for k, e in log.items() if e.get("result")}
    for car in stock.get("cars", []):
        kinds = car.get("photoKinds") or []
        title = f"{car.get('id')} {car.get('make', '')} {car.get('model', '')}".strip()
        for i, p in enumerate(list(car.get("photos", []))):
            kind = kinds[i] if i < len(kinds) else ""
            rel = p.lstrip("/")
            if kind not in ("exterior", "graphic"):
                continue
            if re.match(r"ai\d*-", os.path.basename(rel)):
                key = made_from.get(rel)                         # a finished photo: redo it only if its AI step failed
                if not (key and log[key].get("retry") and TOKEN and paid < MAX_PAID):
                    continue
                rel = key
            if ONLY and rel not in ONLY:
                continue
            entry = log.get(rel, {})
            retry = entry.get("retry") and TOKEN and paid < MAX_PAID
            if entry.get("v") == VERSION and not ONLY and not retry:   # already done with this method: re-apply
                res = entry.get("result")
                if APPLY and res and os.path.exists(os.path.join(ROOT, res)) and car["photos"][i] != "/" + res:
                    car["photos"][i] = "/" + res; changed = True
                continue
            hint = HINTS.get(source_for(rel), {}) or HINTS.get(rel, {})
            if kind == "graphic" or hint.get("graphic"):
                src = os.path.join(ROOT, rel)                    # the fit- crop of the old card
            else:
                src = os.path.join(ROOT, source_for(rel))
            if not os.path.exists(src):
                continue
            photo = Image.open(src).convert("RGB")
            if hint.get("graphic") and not os.path.basename(src).startswith("fit-"):
                w0, h0 = photo.size; photo = photo.crop((0, int(h0 * 0.11), w0, int(h0 * 0.58)))
            base, cut, xy = studio.compose(photo, hint.get("erase", ()))
            if base is None:
                lines.append(f"- KEPT {title}: {os.path.basename(rel)} (no car found in the photo)")
                if APPLY:
                    log[rel] = {"v": VERSION, "result": None, "note": "no car found"}
                continue
            final, how = base, "studio (free version)"
            if TOKEN and paid < MAX_PAID:
                paid += 1
                time.sleep(2)                          # pace requests
                try:
                    ai = harmonise(base)
                    ok, why = kept_layout(base, ai, cut, xy)
                    if ok:
                        final, how = studio.paste_car(studio.shadows_only(base, ai, cut, xy), cut, xy), f"studio with AI shadows ({why})"
                    else:
                        how = f"studio (free version; AI moved things: {why})"
                        if not APPLY:
                            ai.save(os.path.join(REVIEW, f"{car.get('id')}-{os.path.basename(rel)}-rejected.jpg"), quality=85)
                except Exception as e:
                    how = f"studio (free version; AI failed: {e})"
            name = os.path.splitext(os.path.basename(rel))[0].replace("fit-", "")
            folder = os.path.dirname(rel)
            if APPLY:
                res = os.path.join(folder, f"ai{VERSION}-{name}.jpg")   # unique per method version
                final.save(os.path.join(ROOT, res), quality=88, optimize=True)
                car["photos"][i] = "/" + res; changed = True
                log[rel] = {"v": VERSION, "result": res, "how": how, "at": time.strftime("%Y-%m-%d %H:%M")}
                if "AI failed" in how:
                    log[rel]["retry"] = True          # free version shown for now; AI shadows tried again next run
            else:
                tag = f"{car.get('id')}-{name}"
                final.save(os.path.join(REVIEW, f"{tag}.jpg"), quality=88, optimize=True)
                base.save(os.path.join(REVIEW, f"{tag}-free.jpg"), quality=88, optimize=True)
            lines.append(f"- {title}: {os.path.basename(rel)} -> {how}")
    if APPLY:
        json.dump(log, open(LOG, "w"), indent=1, sort_keys=True)
        if changed:
            with open(STOCK, "w") as f:
                json.dump(stock, f, indent=2, ensure_ascii=False); f.write("\n")
    if lines:
        with open(REPORT, "w") as f:
            f.write(f"# Photo agent: {time.strftime('%Y-%m-%d %H:%M')} UTC {'(review only)' if not APPLY else ''}\n\n")
            f.write(f"Paid AI calls: {paid} (about {paid * 4}p)\n\n" + "\n".join(lines) + "\n")
    print("\n".join(lines) or "nothing new")


if __name__ == "__main__":
    main()
