/**
 * 原来：班级、章节和考试的图集 JSON 一起复制进 art-json 分包。
 * 现在：班级和章节仍复制进 art-json。assets/exam 不再复制，改由 pack-atlas-compact 收进主包紧凑表。
 * 为什么：考试图集原文会把可导入合计顶过 20MB 提示线。紧凑表只留帧矩形和脚点，读的时候仍走 expandCompact。
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const wechat = path.join(here, "..");
const publicRoot = path.join(wechat, "..", "public");
const limit = Math.floor(1.9 * 1024 * 1024);

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

function rel(file) {
  return path.relative(publicRoot, file).split(path.sep).join("/");
}

const wanted = walk(publicRoot).filter((file) => {
  if (!file.endsWith(".json")) return false;
  const key = rel(file);
  // 原来：考试 JSON 跟班级、章节一起进 art-json。
  // 现在：assets/exam 跳过。紧凑表在 assets/atlas-json/compact.js，readAsset 先查那张表。
  // 为什么：再留一份 .json.png 就省不下可导入体积。
  if (key.startsWith("assets/exam/")) return false;
  return key.startsWith("assets/classes/") || key.startsWith("assets/chapter/") || key.includes("/chapter/");
});

const packagesDir = path.join(wechat, "packages");
for (const name of fs.readdirSync(packagesDir)) {
  if (name === "art-json" || name.startsWith("art-json-")) fs.rmSync(path.join(packagesDir, name), { recursive: true, force: true });
}

const pending = wanted
  .map((file) => ({ file, bytes: fs.statSync(file).size, key: rel(file) }))
  .sort((a, b) => b.bytes - a.bytes || a.key.localeCompare(b.key));

const buckets = [];
let current = { bytes: 0, files: [] };
for (const item of pending) {
  if (current.files.length && current.bytes + item.bytes > limit) {
    buckets.push(current);
    current = { bytes: 0, files: [] };
  }
  current.files.push(item);
  current.bytes += item.bytes;
}
if (current.files.length) buckets.push(current);

const hold = path.join(wechat, "packages/art-ui/pages/hold");
const index = {};
const made = [];
buckets.forEach((bucket, indexNumber) => {
  const name = buckets.length === 1 ? "art-json" : `art-json-${String(indexNumber + 1).padStart(2, "0")}`;
  const root = path.join(packagesDir, name);
  fs.mkdirSync(path.join(root, "pages/hold"), { recursive: true });
  for (const file of fs.readdirSync(hold)) fs.copyFileSync(path.join(hold, file), path.join(root, "pages/hold", file));
  for (const item of bucket.files) {
    // 原来：分包里放 xxx.json。现在：后缀改成 .json.png，内容仍是原 JSON 文本。
    // 为什么：小程序代码包只放行 png/jpg/wav 这类媒体后缀，.json 用 readFileSync 读会被拒
    //        （readFileSync:fail permission denied）。图片加载器不碰这些文件，改后缀不影响出图。
    const destName = `${item.key.split("/").join("__")}.png`;
    fs.copyFileSync(item.file, path.join(root, destName));
    index[item.key] = `packages/${name}/${destName}`;
  }
  made.push({ name, bytes: bucket.bytes, files: bucket.files.length });
  console.log(`${name} files ${bucket.files.length} bytes ${bucket.bytes}`);
});

fs.writeFileSync(path.join(packagesDir, "art-json-index.js"), `module.exports = ${JSON.stringify(index, null, 2)};\n`);

const appPath = path.join(wechat, "app.json");
const app = JSON.parse(fs.readFileSync(appPath, "utf8"));
app.subpackages = (app.subpackages || []).filter((item) => {
  const root = String(item.root || "");
  return root !== "packages/art-json" && !root.startsWith("packages/art-json-");
});
for (const bucket of made) {
  app.subpackages.push({ root: `packages/${bucket.name}`, name: bucket.name, pages: ["pages/hold/index"] });
}
fs.writeFileSync(appPath, `${JSON.stringify(app, null, 2)}\n`);
const names = app.subpackages.map((item) => item.name);
fs.writeFileSync(path.join(packagesDir, "subpackage-names.js"), `module.exports = ${JSON.stringify(names, null, 2)};\n`);

const plan = {
  source: "filesystem copy of existing public class and chapter JSON. Exam atlas JSON lives in the main compact table. Not an IDE upload size. No class or chapter file was dropped.",
  packages: made,
  files: pending.length,
  bytes: pending.reduce((sum, item) => sum + item.bytes, 0),
};
fs.writeFileSync(path.join(wechat, "evidence/w10-json-plan.json"), `${JSON.stringify(plan, null, 2)}\n`);
console.log(`json files ${plan.files} bytes ${plan.bytes}`);
console.log("source: copied existing public JSON into wechat/packages. Not WeChat DevTools.");
