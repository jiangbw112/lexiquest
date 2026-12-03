/**
 * 把 public 里的图集 JSON 压成一张主包内的紧凑表。
 *
 * 原来：图集 JSON 原样复制进 art-json 分包，运行时用 wx.getFileSystemManager().readFileSync 读。
 * 现在：只保留引擎真正用到的 frame 矩形（x/y/w/h）和 meta.size，生成 assets/atlas-json/compact.js。
 * 为什么：
 *   1) 小程序代码包里的 .json 读不出来（readFileSync 只放行 png/jpg/wav 这类媒体后缀，
 *      .json/.js/.wxml/.webp 一律 permission denied），分包里也一样，所以文本文件这条路走不通；
 *   2) 原样 JSON 塞不进 2MB 主包。主包帧表只收 warm/atlas 和 atlases，
 *      和 pack-main-json.mjs 同一范围。把 public/assets 下全部 JSON 压进来是 624KB，
 *      叠在现有主包上会超过 2,097,152。班级和章节图集仍留在 art-json 分包的 .json.png。
 *   3) 运行时由 read-asset.js 的 expandCompact 把 [x,y,w,h] 还原成 frames[name].frame 和 meta.size。
 *      warm/atlas 和 atlases 没有旋转、没有裁切，还原时 spriteSourceSize 和 sourceSize 等于整帧。
 *   4) 考试图集也进这张表。裁过的帧写成 [x,y,w,h,trimX,trimY,sourceW,sourceH]，
 *      仍由同一个 expandCompact 还原。不另写一份解析。
 *
 * 非图集 JSON（如 atlas_index.json）按原文收进同一张表的 text 字段。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const wechat = path.join(here, "..");
const publicRoot = path.join(wechat, "..", "public");
const out = path.join(wechat, "assets/atlas-json/compact.js");

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const roots = [
  path.join(publicRoot, "assets/warm/atlas"),
  path.join(publicRoot, "assets/atlases"),
  path.join(publicRoot, "assets/exam"),
];
const files = roots.flatMap((dir) => walk(dir)).filter((file) => file.endsWith(".json")).sort();
const table = {};
let rawBytes = 0;
let frames = 0;
let rotated = 0;
let placed = 0;

for (const file of files) {
  const key = path.relative(publicRoot, file).split(path.sep).join("/");
  const text = fs.readFileSync(file, "utf8");
  rawBytes += Buffer.byteLength(text);
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    continue;
  }
  const source = json && typeof json === "object" ? json.frames : null;
  if (!source) {
    // 非图集 JSON：原样带上，体积都很小。
    table[key] = { text };
    continue;
  }
  const meta = json.meta && json.meta.size ? json.meta.size : {};
  const compactFrames = {};
  for (const [name, value] of Object.entries(source)) {
    const rect = value && value.frame;
    if (!rect) continue;
    if (value.rotated) rotated += 1;
    const x = rect.x | 0;
    const y = rect.y | 0;
    const w = rect.w | 0;
    const h = rect.h | 0;
    const sprite = value.spriteSourceSize || {};
    const sourceSize = value.sourceSize || {};
    const trimX = sprite.x | 0;
    const trimY = sprite.y | 0;
    const sourceW = sourceSize.w | 0 || w;
    const sourceH = sourceSize.h | 0 || h;
    // 原来：每帧只留 [x,y,w,h]。现在：裁切偏移或源画布和裁块不一致时，后面再带四个数。
    // 为什么：expandCompact 看到八个数才还原脚点。四个数的旧帧保持原样。
    const needsPlacement = trimX !== 0 || trimY !== 0 || sourceW !== w || sourceH !== h || (sprite.w | 0) !== w || (sprite.h | 0) !== h;
    if (needsPlacement && ((sprite.w | 0) !== w || (sprite.h | 0) !== h)) {
      console.error(`trim size differs from frame ${key} ${name}`);
      process.exit(1);
    }
    compactFrames[name] = needsPlacement ? [x, y, w, h, trimX, trimY, sourceW, sourceH] : [x, y, w, h];
    if (needsPlacement) placed += 1;
    frames += 1;
  }
  table[key] = { size: [meta.w | 0, meta.h | 0], frames: compactFrames };
}

const body = `/* 由 wechat/tools/pack-atlas-compact.mjs 生成，勿手改。${Object.keys(table).length} 份图集，${frames} 帧。 */\nmodule.exports = ${JSON.stringify(table)};\n`;
fs.writeFileSync(out, body);
console.log(`atlas files ${Object.keys(table).length} frames ${frames} rotated ${rotated} placed ${placed}`);
console.log(`raw ${(rawBytes / 1024).toFixed(0)}KB compact ${(Buffer.byteLength(body) / 1024).toFixed(0)}KB`);
if (rotated) console.warn("rotated frames present; runtime ignores them");
