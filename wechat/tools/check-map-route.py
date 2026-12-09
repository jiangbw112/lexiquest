#!/usr/bin/env python3
"""关卡点必须落在章节地图的路中心线上。

用法：node wechat/tools/check-map-nodes.cjs
（那个门禁把真机同一条路径画出来的一帧里五个点的中心从 stdin 喂给本脚本）

为什么单独一个脚本：路是画在包内 JPG 里的，Node 侧没有 JPEG 解码器，只有 PIL 能读像素。

怎么判「在不在路上」：
  1. home 那张图是绿地 + 米色路，颜色最好分，先用它把路抠成一张蒙版；
  2. 九张章节地图共用同一条路的模板（逐张比对过），所以对每一张图都拿这张蒙版去取
     「这条路在这个配色里长什么样」——蒙版内像素的中位色；
  3. 每个关卡点取 13×13 的中位色，必须贴近这条路色；而且当路色和这张图的底色差得开时
     （>60），点还必须离底色足够远，否则浅底图上「落在草地上」也会蒙混过关。

反向验证：把 STAGE_NODE_CENTERS 的第一个点挪到草地上（design 140,300），本脚本报红。
"""
import glob
import json
import os
import sys

from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ART_W, ART_H = 1280, 800
# coverFocusFor("stages") —— 地图页的裁切焦点。改这里之前先改 wechat/engine/phone.ts。
FOCUS = (0.45, 0.55)
NEAR_RADIUS = 70
ROAD_TOLERANCE = 45
BACKGROUND_TOLERANCE = 45


def cover(view):
    """wechat/engine/phone.ts 的 coverBox：art 像素 → 视口像素。"""
    scale = max(view["w"] / ART_W, view["h"] / ART_H)
    w, h = ART_W * scale, ART_H * scale
    x = view["w"] / 2 - FOCUS[0] * w
    y = view["h"] / 2 - FOCUS[1] * h
    if x > 0:
        x = 0
    if y > 0:
        y = 0
    if x + w < view["w"]:
        x = view["w"] - w
    if y + h < view["h"]:
        y = view["h"] - h
    return x, y, scale


def median_colour(pixels):
    if not pixels:
        return None
    n = len(pixels)
    return tuple(sorted(p[i] for p in pixels)[n // 2] for i in range(3))


def distance(a, b):
    return sum((a[i] - b[i]) ** 2 for i in range(3)) ** 0.5


def window(image, cx, cy, half=6):
    pixels = image.load()
    out = []
    for y in range(int(cy) - half, int(cy) + half + 1):
        for x in range(int(cx) - half, int(cx) + half + 1):
            if 0 <= x < image.width and 0 <= y < image.height:
                out.append(pixels[x, y])
    return out


def road_mask(home):
    """米色的路：亮、偏暖、R>=G>=B。绿地是 G>R，直接被排除。"""
    pixels = home.load()
    mask = Image.new("L", (home.width, home.height), 0)
    target = mask.load()
    for y in range(home.height):
        for x in range(home.width):
            r, g, b = pixels[x, y]
            if r > 195 and g > 175 and b > 140 and r >= g >= b and 25 < r - b < 90:
                target[x, y] = 255
    # 往里收两圈，别把路的描边和阴影取进来。
    return mask.filter(ImageFilter.MinFilter(5))


def main():
    payload = json.load(sys.stdin)
    view = payload["view"]
    centres = payload["centres"]
    if not centres:
        raise SystemExit("没有收到任何关卡点。")

    files = sorted(glob.glob(os.path.join(ROOT, "packages", "*", "assets__chapter__scenes__*bg_map*.jpg")))
    if not files:
        raise SystemExit("在 wechat/packages 下找不到任何章节地图（assets__chapter__scenes__*bg_map*.jpg）。")
    home_path = next((f for f in files if "__home__" in f), None)
    if not home_path:
        raise SystemExit("找不到 home 那张地图，路蒙版没有参照。")

    home = Image.open(home_path).convert("RGB").resize((ART_W, ART_H), Image.BILINEAR)
    mask = road_mask(home)
    mask_pixels = mask.load()

    cover_x, cover_y, scale = cover(view)
    art_points = [((vx - cover_x) / scale, (vy - cover_y) / scale) for vx, vy in centres]

    failures = []
    for path in files:
        name = os.path.basename(path)
        image = Image.open(path).convert("RGB").resize((ART_W, ART_H), Image.BILINEAR)
        pixels = image.load()
        background = median_colour([pixels[x, y] for y in range(0, ART_H, 7) for x in range(0, ART_W, 7)])
        for index, (ax, ay) in enumerate(art_points):
            if not (0 <= ax < ART_W and 0 <= ay < ART_H):
                failures.append(f"{name}: 第 {index + 1} 个点落在图外（art {ax:.0f},{ay:.0f}）。")
                continue
            # 路色取「这一点附近的蒙版像素」，不是全图中位色：夜景那张的路有渐变，
            # 全图中位色会把靠近山脚那段路的颜色算进去。
            near = []
            for y in range(max(0, int(ay) - NEAR_RADIUS), min(ART_H, int(ay) + NEAR_RADIUS + 1)):
                for x in range(max(0, int(ax) - NEAR_RADIUS), min(ART_W, int(ax) + NEAR_RADIUS + 1)):
                    if mask_pixels[x, y] > 0:
                        near.append(pixels[x, y])
            road = median_colour(near)
            if road is None:
                failures.append(f"{name}: 第 {index + 1} 个点附近没有路 —— art ({ax:.0f},{ay:.0f}) 周围 {NEAR_RADIUS} 像素内蒙版是空的。")
                continue
            road_vs_background = distance(road, background)
            colour = median_colour(window(image, ax, ay))
            to_road = distance(colour, road)
            to_background = distance(colour, background)
            if to_road > ROAD_TOLERANCE:
                failures.append(
                    f"{name}: 第 {index + 1} 个点不在路上 —— art ({ax:.0f},{ay:.0f}) 的颜色 {colour} "
                    f"离路色 {road} 有 {to_road:.0f}（容差 {ROAD_TOLERANCE}），离底色 {background} {to_background:.0f}。"
                )
            elif road_vs_background > 60 and to_background <= BACKGROUND_TOLERANCE:
                failures.append(
                    f"{name}: 第 {index + 1} 个点看起来在底色上 —— art ({ax:.0f},{ay:.0f}) 的颜色 {colour} "
                    f"离底色 {background} 只有 {to_background:.0f}（路色 {road}）。"
                )

    if failures:
        for line in failures:
            print("  " + line, file=sys.stderr)
        raise SystemExit(f"check-map-route: {len(failures)} 处关卡点不在路上。")

    print(
        f"check-map-route: {len(art_points)} 个关卡点在 {len(files)} 张章节地图上都落在路上"
        f"（art 坐标 " + ", ".join(f"({ax:.0f},{ay:.0f})" for ax, ay in art_points) + "）"
    )


if __name__ == "__main__":
    main()
