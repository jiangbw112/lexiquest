/**
 * 主包图集文本表：把 public 里 UI/角色图集的 JSON 内联进 assets/atlas-json/index.js。
 *
 * 原来：这张表只有 13 份 warm/atlas，缺 assets/atlases/actors.json，
 *      BootScene.preload 的 load.atlas("actors", …) 因此在运行时记 "asset text missing"。
 * 现在：重扫 public/assets/warm/atlas 和 public/assets/atlases，按路径生成同一张表。
 * 为什么：小程序 require 不解析 .json，读图集文本只能走 __LEXI_READ_ASSET__ 里的这张表；
 *        文件必须留在主包（体积 90KB 级），不能塞进 art-json 分包，否则首屏读不到。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const wechat = path.join(here, "..");
const publicRoot = path.join(wechat, "..", "public");
const out = path.join(wechat, "assets/atlas-json/index.js");
const LIMIT = 400 * 1024;

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const dirs = [path.join(publicRoot, "assets/warm/atlas"), path.join(publicRoot, "assets/atlases")];
const files = dirs.flatMap((dir) => walk(dir).filter((file) => file.endsWith(".json"))).sort();

const table = {};
let bytes = 0;
for (const file of files) {
  const key = path.relative(publicRoot, file).split(path.sep).join("/");
  const text = fs.readFileSync(file, "utf8");
  bytes += text.length;
  if (bytes > LIMIT) throw new Error(`main package atlas text over ${LIMIT} bytes at ${key}`);
  table[key] = text;
}

const body = `/* 由 wechat/tools/pack-main-json.mjs 生成，勿手改。主包图集文本，${Object.keys(table).length} 份。 */\nmodule.exports = ${JSON.stringify(table)};\n`;
fs.writeFileSync(out, body);
console.log(`atlas-json keys ${Object.keys(table).length} bytes ${bytes}`);
