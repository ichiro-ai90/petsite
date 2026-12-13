"""投稿された写真を一覧用に縮小する（正方形360px・位置情報などのメタデータは消える）
使い方: python scripts/odekake_photo.py <元の写真> <保存先.jpg>
"""
import sys
from PIL import Image, ImageOps

im = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("RGB")
w, h = im.size
s = min(w, h)
im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)).resize((360, 360))
im.save(sys.argv[2], quality=82)
