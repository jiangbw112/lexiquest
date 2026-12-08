/**
 * 原来：把 ignore 之后的整个 wechat 目录当成一个主包，1084640 是那时还没有图和字体的磁盘数。
 * 现在：主包和每个分包分开数。public 里没打进来的图继续单列，不删掉它们来换一个更小的数字。
 * 为什么：主包和分包各自有 2MB，总包有 20MB（服务商代开发）或 30MB。磁盘数不是开发者工具的上传体积。
 *
 * 用法：
 *   node wechat/tools/size-report.cjs               覆盖写 evidence/w10-resource-r4.json
 *   node wechat/tools/size-report.cjs <name>.json   覆盖写指定文件
 *   node wechat/tools/size-report.cjs --check       只比对不落盘；一致退出 0，过期退出 1
 *
 * `--check` 和文件名可以一起用：`--check w10-size-b7-after.json` 就对照那一份。
 * 退出码：0 一致且预算通过，1 证据过期，2 包体超限。
 */

const fs = require("fs");
const path = require("path");
const { report: checkEvidence } = require("./evidence-diff.cjs");

const root = path.join(__dirname, "..");
const mainLimit = 2 * 1024 * 1024;
// 服务商代开发的分包合计上限是 20MB。个人主体现行上限是 30MB。
// 本项目按个人主体判定是否通过，但两条线都打印，不能只留一个数字。
const vendorLimit = 20 * 1024 * 1024;
const personalLimit = 30 * 1024 * 1024;
const totalLimit = personalLimit;
const app = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
const subRoots = (app.subpackages || []).map((item) => item.root);

function walk(dir, base = dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, base, acc);
    else acc.push({ file: path.relative(base, full).split(path.sep).join("/"), bytes: stat.size });
  }
  return acc;
}

function ignored(file, rules) {
  return rules.some((rule) => {
    if (!rule || !rule.value) return false;
    if (rule.type === "file") return file === rule.value;
    if (rule.type === "folder") return file === rule.value || file.startsWith(`${rule.value}/`);
    if (rule.type === "suffix") return file.endsWith(rule.value);
    return false;
  });
}

function sum(list) {
  return list.reduce((total, item) => total + item.bytes, 0);
}

const project = JSON.parse(fs.readFileSync(path.join(root, "project.config.json"), "utf8"));
const rules = project.packOptions && project.packOptions.ignore ? project.packOptions.ignore : [];
const kept = walk(root, root).filter((item) => !ignored(item.file, rules));
const subs = {};
for (const sub of subRoots) subs[sub] = kept.filter((item) => item.file === sub || item.file.startsWith(`${sub}/`));
const subFiles = new Set(Object.values(subs).flat().map((item) => item.file));
const main = kept.filter((item) => !subFiles.has(item.file));
const publicRoot = path.join(root, "..", "public");
const publicFiles = walk(publicRoot, publicRoot);
const publicImages = publicFiles.filter((item) => /\.(png|webp|jpg|jpeg|gif)$/i.test(item.file));
const publicAudio = publicFiles.filter((item) => item.file.includes("/audio/words/") && item.file.endsWith(".mp3"));
const packedImages = kept.filter((item) => /\.(png|webp|jpg|jpeg|gif)$/i.test(item.file));
const packedAudio = kept.filter((item) => item.file.endsWith(".mp3"));
const packedFonts = kept.filter((item) => /\.(ttf|woff2|otf|woff)$/i.test(item.file));
const artIndex = require(path.join(root, "packages/art-index.js"));
const packedPublic = new Set(Object.keys(artIndex));
const unpackedImages = publicImages.filter((item) => !packedPublic.has(item.file));

console.log(`main bytes ${sum(main)} files ${main.length}`);
for (const sub of subRoots) console.log(`${sub} bytes ${sum(subs[sub])} files ${subs[sub].length}`);
console.log(`importable bytes ${sum(kept)} files ${kept.length}`);
console.log(`packed images ${packedImages.length} bytes ${sum(packedImages)}`);
console.log(`packed fonts ${packedFonts.length} bytes ${sum(packedFonts)}`);
console.log(`packed mp3 ${packedAudio.length}`);
console.log(`public bytes ${sum(publicFiles)} excluded from the mini program`);
console.log(`public images ${publicImages.length} bytes ${sum(publicImages)}`);
console.log(`art-index images ${packedPublic.size}`);
console.log(`required-but-not-packed images ${unpackedImages.length} bytes ${sum(unpackedImages)}`);
const gap = {
  source: "filesystem. Not an IDE upload size.",
  mainBytes: sum(main),
  subpackages: Object.fromEntries(subRoots.map((sub) => [sub, sum(subs[sub])])),
  importableBytes: sum(kept),
  packedFontBytes: sum(packedFonts),
  packedFontFiles: packedFonts.length,
  packedMp3: packedAudio.length,
  publicBytes: sum(publicFiles),
  publicImages: publicImages.length,
  artIndexImages: packedPublic.size,
  requiredButNotPackedImages: unpackedImages.length,
  requiredButNotPackedBytes: sum(unpackedImages),
  publicWordMp3: publicAudio.length,
};
const args = process.argv.slice(2);
const check = args.includes("--check");
const outName = args.find((arg) => !arg.startsWith("--")) || "w10-resource-r4.json";
const outPath = path.join(root, "evidence", outName);
let stale = false;
if (check) {
  let before = null;
  try {
    before = JSON.parse(fs.readFileSync(outPath, "utf8"));
  } catch (error) {
    console.log(`check FAILED evidence/${outName}: cannot read the committed file (${error.message})`);
    stale = true;
  }
  if (before) stale = !checkEvidence(`evidence/${outName}`, before, gap);
} else {
  fs.mkdirSync(path.join(root, "evidence"), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(gap, null, 2));
  console.log(`wrote evidence/${outName}`);
}
let running = sum(main);
console.log(`budget running main ${running}`);
for (const sub of subRoots) {
  running += sum(subs[sub]);
  const mark = running > personalLimit ? " OVER_30MB" : running > vendorLimit ? " OVER_20MB_WARN" : "";
  console.log(`budget running ${sub} cumulative ${running}${mark}`);
}
console.log(`public word mp3 ${publicAudio.length}`);
console.log("source: filesystem after project.config.json packOptions.ignore, split by app.json subpackage roots.");
console.log("https://developers.weixin.qq.com/miniprogram/dev/framework/subpackages");
console.log(`20MB vendor line ${vendorLimit}`);
console.log(`30MB personal line ${personalLimit}`);
console.log(`current importable ${sum(kept)}`);
console.log("limits used here: each package 2MB. 服务商代开发 all-packages 20MB is a warning line. This personal-subject project passes or fails on 30MB.");
console.log("IDE upload size is 未验证. A git archive is not this package.");

const failures = [];
if (sum(main) > mainLimit) failures.push(`main ${sum(main)} exceeds ${mainLimit}`);
for (const sub of subRoots) if (sum(subs[sub]) > mainLimit) failures.push(`${sub} ${sum(subs[sub])} exceeds ${mainLimit}`);
// preloadRule 的**合计**也有 2MB 硬上限，和单包 2MB 不是一回事。
// 真机证据：art-ui + art-world + fonts 涨到 2321KB 时 cli preview 直接报
// "preloadRule [pages/game/index] source size 2321KB exceed max limit 2MB"，包传不上去，
// 而当时每个单包都在 2MB 以内，所以这个门禁一直是绿的。
//
// 这里必须只数**上传得到的**字节：.ttf 和 .webp 会被 cli preview 整包丢掉。
// 实测证据（_tmp-preview/info-hero.json）：fonts 在盘上 1000113 字节，上传后只有 288。
// 按盘上数字算会把上限算错一倍。
const UPLOADABLE = new Set([".png", ".jpg", ".jpeg", ".gif", ".svg", ".json", ".wxs", ".js", ".wxml", ".wxss"]);
const uploadableSum = (list) =>
  list
    .filter((item) => UPLOADABLE.has(path.extname(item.file).toLowerCase()))
    .reduce((total, item) => total + item.bytes, 0);
const appPath = path.join(root, "app.json");
let preloadTotal = 0;
const preloadNames = [];
try {
  const app = JSON.parse(fs.readFileSync(appPath, "utf8"));
  const rules = app.preloadRule || {};
  for (const [page, rule] of Object.entries(rules)) {
    for (const name of (rule && rule.packages) || []) {
      const sub = `packages/${name}`;
      if (!subs[sub]) continue;
      const bytes = uploadableSum(subs[sub]);
      preloadTotal += bytes;
      preloadNames.push(`${page}->${name} ${bytes}`);
    }
  }
} catch (error) {
  failures.push(`读不到 app.json 的 preloadRule：${error.message}`);
}
console.log(`preloadRule aggregate (uploadable only) ${preloadTotal} (${preloadNames.join(", ")}) limit ${mainLimit}`);
if (preloadTotal > mainLimit) {
  failures.push(`preloadRule 合计 ${preloadTotal} 超过 ${mainLimit} —— cli preview 会拒绝上传（单包都在 2MB 内也没用）`);
}
if (sum(kept) > vendorLimit) console.log(`WARN importable ${sum(kept)} is over the 20MB 服务商代开发 line ${vendorLimit}`);
if (sum(kept) > personalLimit) failures.push(`importable ${sum(kept)} exceeds personal 30MB ${personalLimit}`);
if (packedAudio.length !== 0) failures.push("word mp3 appeared without a source");
if (failures.length) {
  for (const failure of failures) console.log(`FAIL ${failure}`);
  process.exit(2);
}
console.log("main and each subpackage are within 2MB, and the importable total is within the 30MB personal-subject line. The 20MB vendor line is printed above. IDE package size is 未验证.");
if (stale) {
  console.log(`check: evidence/${outName} is stale. Re-run without --check to refresh it.`);
  process.exit(1);
}
process.exit(0);
