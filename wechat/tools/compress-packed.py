"""Rewrite packed copies so the phone can actually read them.

public/ originals stay byte-for-byte and are never rewritten or deleted.

Why this file exists
--------------------
The mini program upload whitelist has no `.webp`. WeChat DevTools `cli preview`
drops every `.webp` (and `.ttf`) from the package, so a packed `.webp` is not
"smaller", it is *absent*: `shippableImage()` in pages/game/port.js rejects it
and the bitmap never arrives. Evidence: evidence/w13-preview-package.json.

So there are three rules, and they are not the same rule:

1. MUST_SHIP addresses must be uploaded as .png (real alpha) or .jpg (opaque).
   These are the boot set (`asset-plan.js` -> base) and all character art
   (`assets/classes/`): the village hero, the profile picker and the battle
   sprites are built from them. They are never rewritten as WebP.
2. BATTLE_ART addresses (boss atlases, minion atlases, exam UI atlas) are
   uploaded as a 256-colour palette PNG. They have real alpha, so JPEG is out,
   and a full RGBA re-encode of the whole set measures 27.1MB — that alone
   pushes the package past the 30MB personal-subject ceiling. Palette
   quantisation measures 8.45MB for the same 179 files, with a median
   composited PSNR of 45.9dB and a worst case of 36.3dB, i.e. no visible
   banding on the sprites. This set is regenerated from `public/` on every run:
   pack-public re-copies the originals, so "already .png" must not be read as
   "already converted".
3. Everything else keeps the old behaviour: art-ui / art-world PNGs become
   lossless WebP only when the decoded pixels match and the file gets smaller,
   art-extra PNGs become WebP quality 35. Those files stay on disk and stay
   UNSHIPPABLE. check-shippable.cjs reports that gap; it does not hide it.

The art library (30.3MB, 305 images, 276 with real alpha) cannot be shipped
whole: PNG for every alpha image is 41MB against a 30MB personal-subject
ceiling. The must-ship set is therefore explicit, not "everything".
"""

import hashlib
import json
import os
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(ROOT)
INDEX = os.path.join(ROOT, "packages", "art-index.js")
PLAN = os.path.join(ROOT, "packages", "asset-plan.js")
PUBLIC = os.path.join(REPO, "public")
MANIFEST = os.path.join(ROOT, "evidence", "w10-compress-r9.json")

# JPEG quality for opaque must-ship art. q80 is what commit a832034 used by
# hand for the village backgrounds; keeping it means this script reproduces
# those bytes instead of drifting from them.
JPEG_QUALITY = 80

# Palette size for battle art. 256 measures the same bytes as 128 on this set
# (8.45MB vs 8.38MB) and keeps the worst composited PSNR at 36.3dB, so there is
# no reason to go lower.
PALETTE_COLORS = 256


def is_battle_art(url):
    """Boss / minion / exam-UI atlases: the sprites the battle screens draw."""
    return (
        "/bosses/" in url
        or url.startswith("assets/boss/")
        or "/boss/" in url
        or "atlas_monsters_scenes" in url
        or "atlas_exam_ui" in url
    )


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_exports(path):
    text = open(path, encoding="utf-8").read()
    payload = text.split("module.exports =", 1)[1].strip()
    if payload.endswith(";"):
        payload = payload[:-1]
    return json.loads(payload)


def has_real_alpha(image):
    """True when some pixel is not fully opaque, so PNG is the only option."""
    if image.mode not in ("RGBA", "LA") and not (image.mode == "P" and "transparency" in image.info):
        return False
    low, _high = image.convert("RGBA").getchannel("A").getextrema()
    return low < 250


def convert_must_ship(job):
    """Produce an uploadable packed file from the public original."""
    public_file, dest, ext = job
    image = Image.open(public_file)
    alpha = has_real_alpha(image)
    if ext == ".png":
        image.convert("RGBA").save(dest, format="PNG", optimize=True)
    else:
        image.convert("RGB").save(dest, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    return {"keep": "uploadable", "after": os.path.getsize(dest), "alpha": alpha, "codec": f"must-ship-{ext[1:]}"}


def convert_battle_art(job):
    """Palette-quantise a battle atlas from the public original.

    Pixel dimensions are untouched, so the atlas JSON (frame rects, source
    canvas, pivot) stays valid and nothing in the runtime has to change.
    """
    public_file, dest = job
    image = Image.open(public_file)
    alpha = has_real_alpha(image)
    quantised = image.convert("RGBA").quantize(
        colors=PALETTE_COLORS,
        method=Image.Quantize.FASTOCTREE,
        dither=Image.Dither.NONE,
    )
    quantised.save(dest, format="PNG", optimize=True, compress_level=9)
    return {
        "keep": "uploadable",
        "after": os.path.getsize(dest),
        "alpha": alpha,
        "codec": f"must-ship-png-quant{PALETTE_COLORS}",
    }


def compress_one(job):
    src, dest, mode = job
    before = os.path.getsize(src)
    image = Image.open(src).convert("RGBA")
    if mode == "lossless":
        image.save(dest, format="WEBP", lossless=True, quality=100, method=6)
        decoded = Image.open(dest).convert("RGBA")
        identical = image.tobytes() == decoded.tobytes()
        after = os.path.getsize(dest)
        if not identical or after >= before:
            os.remove(dest)
            return {"keep": "png", "before": before, "after": before, "identical": identical, "codec": "png-kept"}
        return {"keep": "webp", "before": before, "after": after, "identical": True, "codec": "webp-lossless-m6"}
    image.save(dest, format="WEBP", quality=35, method=4)
    after = os.path.getsize(dest)
    if after >= before:
        os.remove(dest)
        return {"keep": "png", "before": before, "after": before, "identical": True, "codec": "png-kept"}
    return {"keep": "webp", "before": before, "after": after, "identical": False, "codec": "webp-q35-m4"}


def main():
    index = load_exports(INDEX)
    plan = load_exports(PLAN)

    # 原来：只有 a832034 手工把村子那四张图转成了 png/jpg，其余 base 和全部角色图
    #       留在 .webp 里，真机上永远读不到；而且任何一次重新打包都会把手工结果冲掉。
    # 现在：must-ship 集合写在这里，重新打包会自动重建，不再依赖某次手工提交。
    must_ship = set(plan.get("base", []))
    must_ship |= {url for url in index if url.startswith("assets/classes/")}
    # 场景背景同理：关卡地图和战斗底图全是 .webp，真机上整屏只剩一块底色。
    # 这些图没有透明通道，一律出 .jpg（实测 23 张 4.4MB，各分包仍 < 2MB）。
    used = set(plan.get("base", []))
    for urls in (plan.get("byScene") or {}).values():
        used |= set(urls)
    must_ship |= {url for url in used if "bg_" in url or "background" in url}
    # warm 图集同理。它们原来在 art-ui / art-world 里走 lossless 分支，转不成 WebP 就留 PNG；
    # 挪进 art-extra 之后默认走 q35 分支，9 张图集直接变成 .webp —— 真机上就是整块透明。
    # 有真实 alpha 出 .png，否则出 .jpg。
    must_ship |= {url for url in used if url.startswith("assets/warm/")}
    # 战斗里的 boss、小怪和考试 UI 原来全是 .webp —— 真机上敌人整只消失。
    # 它们带透明通道，只能出 PNG；全量 RGBA 重编码实测 27.1MB，会把整包顶过 30MB，
    # 所以走 256 色调色板（同一批 179 张实测 8.45MB，合成后 PSNR 中位 45.9dB、最差 36.3dB）。
    # 只收计划里真正要用的地址：林冠（assets/boss/canopy）没有任何章节在用，留着不转。
    battle_ship = {url for url in used if is_battle_art(url)}
    must_ship |= battle_ship

    ship_jobs = []
    battle_jobs = []
    webp_jobs = []
    meta_ship = []
    meta_battle = []
    meta_webp = []
    for public_path, packed_rel in index.items():
        public_file = os.path.join(PUBLIC, public_path)
        packed_file = os.path.join(ROOT, packed_rel)
        if not os.path.exists(public_file):
            continue
        if public_path in battle_ship:
            # 每次都从 public 重建。pack-public 会把原图原样复制回来，
            # 「已经是 .png」在这里不代表「已经转过码」，跳过就会把 17.7MB 原图直接发出去。
            dest = os.path.splitext(packed_file)[0] + ".png"
            battle_jobs.append((public_file, dest))
            meta_battle.append((public_path, packed_rel, ".png", dest, "must-ship"))
            continue
        if public_path in must_ship:
            # Already uploadable and already the right container: leave the bytes alone.
            if packed_rel.endswith(".png"):
                continue
            image = Image.open(public_file)
            ext = ".png" if has_real_alpha(image) else ".jpg"
            dest = os.path.splitext(packed_file)[0] + ext
            ship_jobs.append((public_file, dest, ext))
            meta_ship.append((public_path, packed_rel, ext, dest, "must-ship"))
            continue
        if not packed_rel.endswith(".png"):
            continue
        mode = "lossless" if "/art-ui/" in packed_rel or "/art-world/" in packed_rel else "q35"
        webp_jobs.append((packed_file, packed_file[:-4] + ".webp", mode))
        meta_webp.append((public_path, packed_rel, mode, None, "webp"))

    print(
        f"must-ship conversions {len(ship_jobs)} battle-art conversions {len(battle_jobs)} "
        f"webp candidates {len(webp_jobs)}",
        flush=True,
    )
    with ProcessPoolExecutor(max_workers=4) as pool:
        ship_results = list(pool.map(convert_must_ship, ship_jobs, chunksize=1))
        battle_results = list(pool.map(convert_battle_art, battle_jobs, chunksize=1))
        webp_results = list(pool.map(compress_one, webp_jobs, chunksize=1))

    meta = meta_ship + meta_battle + meta_webp
    results = ship_results + battle_results + webp_results
    rows = []
    removed = 0
    for (public_path, packed_rel, mode, dest, kind), result in zip(meta, results):
        public_file = os.path.join(PUBLIC, public_path)
        packed_file = os.path.join(ROOT, packed_rel)
        public_hash = sha256(public_file)
        packed_before_hash = sha256(packed_file) if os.path.exists(packed_file) else None
        packed_before_bytes = os.path.getsize(packed_file) if packed_before_hash else 0
        if kind == "must-ship":
            if os.path.exists(packed_file) and os.path.abspath(packed_file) != os.path.abspath(dest):
                os.remove(packed_file)
            packed_after = os.path.relpath(dest, ROOT).replace(os.sep, "/")
            index[public_path] = packed_after
            row = {
                "publicPath": public_path,
                "publicBytes": os.path.getsize(public_file),
                "publicSha256": public_hash,
                "mustShip": True,
                "packedBefore": packed_rel,
                "packedBeforeSha256": packed_before_hash,
                "packedBeforeBytes": packed_before_bytes,
                "packedAfter": packed_after,
                "packedAfterBytes": result["after"],
                "codec": result["codec"],
                "pixelIdentical": False,
                "publicMatchesPackedBefore": public_hash == packed_before_hash,
            }
        else:
            if result["keep"] == "webp":
                os.remove(packed_file)
                packed_after = packed_rel[:-4] + ".webp"
                index[public_path] = packed_after
                removed += 1
            else:
                packed_after = packed_rel
            row = {
                "publicPath": public_path,
                "publicBytes": os.path.getsize(public_file),
                "publicSha256": public_hash,
                "mustShip": False,
                "packedBefore": packed_rel,
                "packedBeforeSha256": packed_before_hash,
                "packedBeforeBytes": result["before"],
                "packedAfter": packed_after,
                "packedAfterBytes": result["after"],
                "codec": result["codec"],
                "pixelIdentical": result["identical"],
                "publicMatchesPackedBefore": public_hash == packed_before_hash,
            }
        rows.append(row)
        if len(rows) % 40 == 0:
            print(f"indexed {len(rows)}", flush=True)

    public_unchanged = all(
        sha256(os.path.join(PUBLIC, row["publicPath"])) == row["publicSha256"] for row in rows
    )
    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
    manifest = {
        "source": "packed copies only. public/ originals were not rewritten or deleted.",
        "mustShipUrls": len(must_ship),
        "mustShipConverted": len(ship_jobs),
        "battleArtUrls": len(battle_ship),
        "battleArtConverted": len(battle_jobs),
        "battleArtCodec": f"png palette {PALETTE_COLORS} colours, no dither",
        "replacedPng": removed,
        "keptPng": len(webp_jobs) - removed,
        "packedBeforeBytes": sum(row["packedBeforeBytes"] for row in rows),
        "packedAfterBytes": sum(row["packedAfterBytes"] for row in rows),
        "publicOriginalsStillMatchRecordedHash": public_unchanged,
        "files": rows,
    }
    with open(MANIFEST, "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    with open(INDEX, "w", encoding="utf-8") as handle:
        handle.write("module.exports = ")
        json.dump(index, handle, ensure_ascii=False, indent=2)
        handle.write(";\n")
    print(
        f"must-ship converted {len(ship_jobs)} of {len(must_ship)} urls; "
        f"battle art converted {len(battle_jobs)} of {len(battle_ship)} urls; "
        f"replaced {removed} kept {len(webp_jobs) - removed} "
        f"before {manifest['packedBeforeBytes']} after {manifest['packedAfterBytes']}",
        flush=True,
    )


if __name__ == "__main__":
    main()
