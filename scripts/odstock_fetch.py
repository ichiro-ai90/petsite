"""ジャンルごとのイメージ写真を Pexels から取り込み、一覧用に縮小する（GitHub Actions で実行。サンドボックスからは Pexels に届かないため）
使い方: python scripts/odstock_fetch.py  → assets/travel/odstock/<名前>.jpg（正方形360px）と CREDITS.md
"""
import io, os, urllib.request
from PIL import Image, ImageOps

D = "assets/travel/odstock"
rows = [l.split() for l in open(os.path.join(D, "list.txt"), encoding="utf-8") if l.strip() and not l.startswith("#")]
cred = ["# イメージ写真の出典（すべて Pexels・Pexels ライセンス：無料・商用利用可・クレジット不要。縮小・切り抜きのみ）"]
for name, pid, genre in rows:
    out = os.path.join(D, name + ".jpg")
    if not os.path.exists(out):
        url = f"https://images.pexels.com/photos/{pid}/pexels-photo-{pid}.jpeg?auto=compress&cs=tinysrgb&w=800"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (petnavi)"})
        try:
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=30).read()))).convert("RGB")
        except Exception as e:
            print("NG", name, pid, e); continue
        w, h = im.size; s = min(w, h)
        im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)).resize((360, 360)).save(out, quality=80)
        print("OK", name, pid)
    cred.append(f"- {name}.jpg（{genre}） … https://www.pexels.com/photo/{pid}/")
open(os.path.join(D, "CREDITS.md"), "w", encoding="utf-8").write("\n".join(cred) + "\n")
