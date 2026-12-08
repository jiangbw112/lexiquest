// Copies original bytes from public/assets/warm into art-ui and art-world.
// Do not run this over a tree that compress-packed.py has already rewritten:
// it would put the large originals back into those two packages.
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const wechat = path.join(here, "..");
const publicRoot = path.join(wechat, "..", "public");
const warm = path.join(publicRoot, "assets/warm");
const limit = Math.floor(1.9 * 1024 * 1024);

function walk(dir, acc = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

// 原来：public/assets/warm 全部塞进 art-ui / art-world，而这两个包在 app.json 的 preloadRule 里，
//       微信对 preloadRule 的**合计**有 2MB 硬上限（不是单包 2MB）。加上后来转成 jpg 的场景底图，
//       art-ui + art-world + fonts 涨到 2321KB，cli preview 直接报
//       "preloadRule [pages/game/index] source size 2321KB exceed max limit 2MB"，包根本传不上去。
// 现在：这两个包只装启动集（asset-plan.base 里的 warm 图），其余 warm 图留给 pack-public 进 art-extra，
//       由占位页按需下载 —— preloadRule 本来就该只背启动要的东西。
const planPath = path.join(wechat, "packages/asset-plan.js");
const bootUrls = new Set(fs.existsSync(planPath) ? require(planPath).base || [] : []);
const allImages = walk(warm).filter((file) => file.endsWith(".png") || file.endsWith(".webp"));
const urlOf = (file) => path.relative(publicRoot, file).split(path.sep).join("/");
const images = allImages.filter((file) => bootUrls.has(urlOf(file)));
const deferred = allImages.length - images.length;
const buckets = [
  { root: "packages/art-ui", bytes: 0, files: [] },
  { root: "packages/art-world", bytes: 0, files: [] },
];
const indexPath = path.join(wechat, "packages/art-index.js");
// 原来：index 每次整份重写，只含 public/assets/warm 里走得到的文件。
//       logo_lexiquest_v02.png 和 results/ico_*.png 是直接放进 art-ui 的，public 里没有源，
//       所以每跑一次这个脚本，这 6 条映射就从 art-index.js 里消失，check-asset-plan 立刻报 missing。
// 现在：先读旧表，保留「文件还在盘上、但这次 walk 产不出来」的映射，只覆盖 warm 产得出的部分。
const previous = fs.existsSync(indexPath) ? require(indexPath) : {};
const index = {};
for (const file of images.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)) {
  const size = fs.statSync(file).size;
  const bucket = buckets.find((item) => item.bytes + size <= limit) ?? buckets[buckets.length - 1];
  if (bucket.bytes + size > limit) throw new Error(`no subpackage room for ${file}`);
  const destName = path.relative(warm, file).split(path.sep).join("__");
  const dest = path.join(wechat, bucket.root, destName);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(file, dest);
  bucket.bytes += size;
  bucket.files.push(destName);
  index[path.relative(publicRoot, file).split(path.sep).join("/")] = `${bucket.root}/${destName}`;
}
let preserved = 0;
// 这一轮被有意推迟到 art-extra 的 warm 图，不能再被「保留」逻辑捞回来：
// 它们在 public 里有源，只是这轮不进 preload 包。捞回来就等于没改。
const deferredUrls = new Set(allImages.filter((file) => !images.includes(file)).map(urlOf));
for (const [url, rel] of Object.entries(previous)) {
  if (Object.prototype.hasOwnProperty.call(index, url)) continue;
  if (deferredUrls.has(url)) continue;
  if (!fs.existsSync(path.join(wechat, rel))) continue;
  index[url] = rel;
  preserved += 1;
}
fs.writeFileSync(indexPath, `module.exports = ${JSON.stringify(index, null, 2)};\n`);

// 原来：重新分桶后，旧桶里的文件不会被删。atlas_equip_icons / atlas_ui_pages /
//       atlas_wardrobe / bg_ending 已经搬进 art-world，art-ui 里却还留着 198848 字节的
//       旧副本，没人引用，只是把 art-ui 顶过 2MB。
// 现在：这两个桶按最终 index 对账，没被引用的文件删掉。pages/ 是分包入口，不动。
//       只删「本脚本自己负责、且已经不在 index 里」的副本，不碰 public/ 原图。
const referenced = new Set(Object.values(index));
let swept = 0;
for (const bucket of buckets) {
  const dir = path.join(wechat, bucket.root);
  for (const name of fs.readdirSync(dir)) {
    if (name === "pages") continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) continue;
    if (referenced.has(`${bucket.root}/${name}`)) continue;
    fs.rmSync(full);
    swept += 1;
    console.log(`swept stale copy ${bucket.root}/${name}`);
  }
}
for (const bucket of buckets) console.log(`${bucket.root} files ${bucket.files.length} bytes ${bucket.bytes}`);
console.log(`mapped ${Object.keys(index).length} (boot-only ${images.length}, deferred to art-extra ${deferred}, preserved ${preserved} hand-placed, swept ${swept} stale)`);
