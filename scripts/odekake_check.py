"""おでかけ一覧の自動更新（.github/workflows/odekake-ai.yml）で、AIの変更が決まりの範囲か確かめる。
使い方: python scripts/odekake_check.py <変更前の odekake_shops.json> <issue番号>
- 変わったお店が1軒以内（追加なら id が u<issue番号> の1軒だけ）
- 変えてよい欄だけが変わっている。URL・アカウント名の形が正しい
問題があれば理由を出して終了コード1（そのときは反映しない）
"""
import json, os, re, sys

PREFS = set("北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県".split())
KEYS = set("id p n a c k b m s t g i e d u x ph v".split())
EDITABLE = set("a k b m s t g i e u x ph v".split())
URL = {"s": r"https?://[^\s\"'<>]{4,300}", "t": r"https://tabelog\.com/[a-z]+/A\d{4}/A\d{6}/\d+/?", "g": r"https://r\.gnavi\.co\.jp/[0-9a-z]+/?", "i": r"[A-Za-z0-9._]{1,30}"}
DATE = r"\d{4}-\d{2}-\d{2}"


def bad(msg):
    print("NG:", msg)
    sys.exit(1)


def check_rec(r):
    if set(r) - KEYS: bad(f"知らない欄 {sorted(set(r) - KEYS)}")
    for k, pat in URL.items():
        if r.get(k) and not re.fullmatch(pat, r[k]): bad(f"{k} の形が正しくない: {r[k]!r}")
    if r.get("ph") and (not re.fullmatch(r"[0-9a-f]{12}\.jpg", r["ph"]) or not os.path.exists("assets/travel/odp/" + r["ph"])): bad("写真のファイル名が正しくないか、ファイルがない")
    for k in ("u", "d"):
        if r.get(k) and not re.fullmatch(DATE, r[k]): bad(f"{k} が日付でない")
    v = r.get("v")
    if v is not None:
        if not isinstance(v, list) or len(v) > 12: bad("v（みんなの投稿）は12件までのリスト")
        for x in v:
            if not isinstance(x, dict) or set(x) - {"p", "c", "d"}: bad("v の形が正しくない")
            if not re.fullmatch(r"[0-9a-f]{12}\.jpg", x.get("p", "")) or not os.path.exists("assets/travel/odp/" + x["p"]): bad("v の写真がない")
            if len(x.get("c", "")) > 120 or re.search(r"[<>]", x.get("c", "")): bad("v のひとことが長すぎるか記号を含む")
            if x.get("d") and not re.fullmatch(DATE, x["d"]): bad("v の日付が正しくない")
    for k, v in r.items():
        if isinstance(v, str) and (len(v) > 400 or re.search(r"[<>]", v)): bad(f"{k} が長すぎるか記号を含む")


def main(before_path, issue):
    before = {str(r["id"]): r for r in json.load(open(before_path, encoding="utf-8"))["shops"]}
    after_l = json.load(open("odekake_shops.json", encoding="utf-8"))["shops"]
    after = {str(r["id"]): r for r in after_l}
    if len(after) != len(after_l): bad("id が重複")
    removed = set(before) - set(after)
    if removed: bad(f"お店が消えている {sorted(removed)[:5]}（止めるときは x を使う）")
    added = set(after) - set(before)
    changed = [k for k in before if before[k] != after[k]]
    if len(added) + len(changed) > 1: bad(f"変わったお店が多すぎる（追加{len(added)}・変更{len(changed)}）")
    for k in added:
        r = after[k]
        if k != f"u{issue}": bad(f"追加のidが u{issue} でない: {k}")
        if r.get("p") not in PREFS or not r.get("n") or not r.get("a"): bad("追加したお店の都道府県・店名・住所が足りない")
        if not (r.get("s") or r.get("t") or r.get("i")): bad("追加したお店に公式・食べログ・Instagramのどれもない")
        if not r.get("e") or not r.get("u"): bad("追加したお店に根拠(e)・更新日(u)がない")
        check_rec(r)
    for k in changed:
        b, a = before[k], after[k]
        diff = {x for x in set(a) | set(b) if a.get(x) != b.get(x)}
        if diff - EDITABLE: bad(f"変えてはいけない欄が変わった {sorted(diff - EDITABLE)}")
        if not a.get("u"): bad("更新日(u)がない")
        check_rec(a)
    pend = json.load(open("data/odekake_pending.json", encoding="utf-8"))
    if not isinstance(pend.get("items"), list): bad("pending の形が正しくない")
    print(f"OK 追加{len(added)}・変更{len(changed)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
