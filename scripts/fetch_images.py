"""Download openly licensed food photos from Wikimedia Commons (one per dish type and cuisine).

Only CC0 / public domain / CC BY / CC BY-SA images are accepted; attribution is written to
app/static/media/CREDITS.json and shown in MEDIA_CREDITS.md. Run once: uv run python scripts/fetch_images.py
"""

import json
import re
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "static" / "media"
UA = {"User-Agent": "TwiggyGenieHackathon/1.0 (educational project; image attribution kept)"}
API = "https://commons.wikimedia.org/w/api.php"
OK_LICENSE = re.compile(r"^(cc0|public domain|pd|cc by(-sa)? ?[1-4]\.\d|cc by(-sa)?$)", re.I)

DISHES = {
    "Aloo Paratha": "Aloo paratha", "Bhel Puri": "Bhel puri", "Butter Chicken": "Butter chicken",
    "Chettinad Chicken": "Chettinad chicken", "Chicken Kathi Roll": "Kathi roll", "Chilli Paneer": "Chilli paneer",
    "Chocolate Brownie": "Chocolate brownie", "Chole Bhature": "Chole bhature", "Crab Masala": "Crab curry India",
    "Dabeli": "Dabeli", "Dal Makhani": "Dal makhani", "Egg Biryani": "Egg biryani", "Egg Fried Rice": "Egg fried rice",
    "Fish Fry": "Fish fry Kerala", "Fruit Custard": "Fruit custard", "Grilled Chicken Bowl": "Grilled chicken salad",
    "Gulab Jamun": "Gulab jamun", "Hyderabadi Chicken Biryani": "Hyderabadi biryani", "Idli Sambar": "Idli sambar",
    "Jeera Rice": "Jeera rice", "Kadai Paneer": "Kadai paneer", "Kung Pao Chicken": "Kung pao chicken",
    "Lemon Rice": "Lemon rice", "Masala Dosa": "Masala dosa", "Medu Vada": "Medu vada", "Millet Khichdi": "Khichdi",
    "Mutton Biryani": "Mutton biryani", "Mysore Masala Dosa": "Mysore masala dosa", "Paneer Biryani": "Veg biryani",
    "Paneer Butter Masala": "Paneer butter masala", "Paneer Tikka Salad": "Paneer tikka", "Pani Puri": "Pani puri",
    "Pav Bhaji": "Pav bhaji", "Peanut Chikki": "Chikki", "Prawn Curry": "Prawn curry", "Quinoa Salad": "Quinoa salad",
    "Rasmalai": "Rasmalai", "Rava Upma": "Upma", "Rogan Josh": "Rogan josh", "Schezwan Fried Rice": "Schezwan fried rice",
    "Sprouts Chaat": "Sprouts salad", "Vada Pav": "Vada pav", "Veg Dum Biryani": "Vegetable biryani",
    "Veg Hakka Noodles": "Hakka noodles", "Veg Manchurian": "Gobi manchurian", "Veg Thali (Coastal)": "South Indian thali",
}
CUISINES = {
    "North Indian": "North Indian thali", "South Indian": "Dosa sambar chutney", "Chinese": "Indo-Chinese noodles",
    "Biryani": "Biryani handi", "Street Food": "Indian street food chaat", "Healthy": "Healthy salad bowl",
    "Seafood": "Fish curry Kerala", "Desserts": "Indian sweets",
}


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def search(client: httpx.Client, query: str) -> list[dict]:
    params = {"action": "query", "format": "json", "generator": "search", "gsrsearch": query, "gsrnamespace": 6,
              "gsrlimit": 12, "prop": "imageinfo", "iiprop": "url|extmetadata|mime|size", "iiurlwidth": 640}
    for attempt in range(4):
        try:
            d = client.get(API, params=params).json()
        except (ValueError, httpx.HTTPError):
            d = {}
        if "query" in d:
            pages = sorted(d["query"]["pages"].values(), key=lambda p: p.get("index", 99))
            return pages
        time.sleep(5 + attempt * 10)
    return []


def pick(pages: list[dict], avoid: str = "") -> dict | None:
    for p in pages:
        if p["title"] == avoid:
            continue
        ii = (p.get("imageinfo") or [{}])[0]
        if ii.get("mime") != "image/jpeg" or ii.get("width", 0) < 500:
            continue
        meta = ii.get("extmetadata", {})
        lic = re.sub("<[^>]+>", "", meta.get("LicenseShortName", {}).get("value", "")).strip()
        if not OK_LICENSE.search(lic):
            continue
        artist = re.sub("<[^>]+>", "", meta.get("Artist", {}).get("value", "")).strip()[:120]
        return {"title": p["title"], "thumb": ii["thumburl"], "page": ii.get("descriptionurl"), "license": lic,
                "artist": artist or "Unknown"}
    return None


def main() -> None:
    # Optional overrides: "Dish Name=alternative query" re-fetches just those dishes.
    overrides = dict(a.split("=", 1) for a in sys.argv[1:] if "=" in a)
    only = {a.split("=", 1)[0] for a in sys.argv[1:]}
    (OUT / "dishes").mkdir(parents=True, exist_ok=True)
    (OUT / "cuisines").mkdir(parents=True, exist_ok=True)
    credits_path = OUT / "CREDITS.json"
    credits = json.loads(credits_path.read_text()) if credits_path.exists() else {}
    jobs = [("dishes", k, v) for k, v in DISHES.items()] + [("cuisines", k, v) for k, v in CUISINES.items()]
    with httpx.Client(headers=UA, timeout=30, follow_redirects=True) as client:
        for kind, name, query in jobs:
            key = f"{kind}/{slug(name)}.jpg"
            if only and name not in only:
                continue
            if not only and (OUT / key).exists():
                continue
            choice = pick(search(client, overrides.get(name, query)), avoid=credits.get(key, {}).get("title", ""))
            if not choice:
                print("MISS", name, "|", query)
                continue
            img = client.get(choice["thumb"])
            if img.status_code != 200:
                print("FAIL", name, img.status_code)
                continue
            (OUT / key).write_bytes(img.content)
            credits[key] = {"name": name, **{k: choice[k] for k in ("title", "page", "license", "artist")}}
            print("OK  ", name, "<-", choice["title"], f"({choice['license']})", flush=True)
            credits_path.write_text(json.dumps(credits, indent=1, ensure_ascii=False))
            time.sleep(3.0)
    credits_path.write_text(json.dumps(credits, indent=1, ensure_ascii=False))
    lines = ["# Media credits", "", "Food photos are from Wikimedia Commons under open licences.", "",
             "| Image | Source | Author | Licence |", "|---|---|---|---|"]
    for key, c in sorted(credits.items()):
        lines.append(f"| `{key}` | [{c['title']}]({c['page']}) | {c['artist']} | {c['license']} |")
    (ROOT / "MEDIA_CREDITS.md").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
