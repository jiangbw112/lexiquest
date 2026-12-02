/**
 * 把 public 里的图集 JSON 压成一张主包内的紧凑表。
 *
 * 原来：图集 JSON 原样复制进 art-json 分包，运行时用 wx.getFileSystemManager().readFileSync 读。
 * 现在：只保留引擎真正用到的 frame 矩形（x/y/w/h）和 meta.size，生成 assets/atlas-json/compact.js。
 * 为什么：
 *   1) 小程序代码包里的 .json 读不出来（readFileSync 只放行 png/jpg/wav 这类媒体后缀，
 *      .json/.js/.wxml/.webp 一律 permission denied），分包里也一样，所以文本文件这条路走不通；
 *   2) 原样 1.47MB 塞不进 2MB 主包，紧凑表实测约 0.2MB，主包放得下，还省掉 253 个文件和一个分包；
 *   3) 引擎只读 frames[name].frame 和 meta.size（见 wechat/engine/scene.ts frameRectOf），
 *      旋转帧数量为 0，trimmed 只影响 spriteSourceSize，而移植版不读这两个字段。
 *
 * 非图集 JSON（如 classes/wreath/places.json）按原文收进同一张表的 text 字段。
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

const files = walk(path.join(publicRoot, "assets")).filter((file) => file.endsWith(".json")).sort();
const table = {};
let rawBytes = 0;
let frames = 0;
let rotated = 0;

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
    compactFrames[name] = [rect.x | 0, rect.y | 0, rect.w | 0, rect.h | 0];
    frames += 1;
  }
  table[key] = { size: [meta.w | 0, meta.h | 0], frames: compactFrames };
}

const body = `/* 由 wechat/tools/pack-atlas-compact.mjs 生成，勿手改。${Object.keys(table).length} 份图集，${frames} 帧。 */\nmodule.exports = ${JSON.stringify(table)};\n`;
fs.writeFileSync(out, body);
console.log(`atlas files ${Object.keys(table).length} frames ${frames} rotated ${rotated}`);
console.log(`raw ${(rawBytes / 1024).toFixed(0)}KB compact ${(Buffer.byteLength(body) / 1024).toFixed(0)}KB`);
if (rotated) console.warn("rotated frames present; runtime ignores them");
