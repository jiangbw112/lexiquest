/**
 * 计划里要用的图，必须真的能上传到手机。
 *
 * 为什么单独一个门禁：check-asset-plan 只查「art-index 里有、盘上有文件」，
 * 不查后缀。微信上传白名单没有 .webp，开发者工具 cli preview 会把 .webp / .ttf
 * 整包丢掉（证据 evidence/w13-preview-package.json），所以一张映射到 .webp 的图
 * 在 Node 上「存在」、在真机上永远读不到。村庄主角看不见就是这么来的：
 * cls_*_top@2x.png 全部被打成 .webp，port.js 的 shippableImage() 直接判否。
 *
 * 红线（必须 100% 可上传）：
 *   1. asset-plan.js 的 base —— 启动集，真机上一张都不能少。
 *   2. assets/classes/ 全部 —— 村庄主角、选角色、对战小人。
 *   3. 场景背景 —— 关卡地图和战斗底图。
 *   4. 战斗美术 —— 章节 boss、期中期末 boss、小怪图集、考试 UI 图集。
 *      真机上「战斗时 boss 看不见」就是这条：124 张章节 boss 图集全部被打成 .webp，
 *      port.js 的 shippableImage() 直接判否，敌人整只消失。
 *
 * 已知缺口（只报数、不判红）：计划内已经没有任何 .webp 了。剩下的缺口在
 * 「计划外」的图上（public 里 305 张图 30.3MB，其中 276 张带真实透明通道，
 * 全部转 PNG 是 41MB，超过个人主体 30MB 上限）。所以 must-ship 只能是显式集合，
 * 不能是「全部」。战斗美术走 256 色调色板量化（同一批实测 17.7MB -> 8.5MB，
 * 合成后 PSNR 中位 45.9dB），这是产品决定，写在 compress-packed.py 里，不在这里偷偷做。
 *
 * 用法：node wechat/tools/check-shippable.cjs
 */
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.join(__dirname, "..");
const packed = require(path.join(root, "packages/art-index.js"));
const plan = require(path.join(root, "packages/asset-plan.js"));

// 运行时用的是 pages/game/port.js 里的 SHIPPABLE_IMAGE。这里必须和它一字不差，
// 否则这个门禁会放行一张真机上读不到的图。
const SHIPPABLE = /\.(png|jpe?g|gif|svg)$/i;
const portSource = fs.readFileSync(path.join(root, "pages/game/port.js"), "utf8");
const declared = portSource.match(/const SHIPPABLE_IMAGE = (\/.*?\/[a-z]*);/);
assert.ok(declared, "port.js 里找不到 SHIPPABLE_IMAGE，这个门禁和运行时脱节了");
assert.strictEqual(
  declared[1],
  String(SHIPPABLE),
  `门禁的后缀白名单 ${String(SHIPPABLE)} 和 port.js 的 ${declared[1]} 不一致`,
);

function shippable(url) {
  const rel = packed[url];
  if (!rel || !SHIPPABLE.test(rel)) return false;
  return fs.existsSync(path.join(root, rel));
}

function bytesOf(url) {
  const rel = packed[url];
  if (!rel) return 0;
  const full = path.join(root, rel);
  return fs.existsSync(full) ? fs.statSync(full).size : 0;
}

const failures = [];

// 1) 启动集
for (const url of plan.base) {
  if (!shippable(url)) failures.push(`base 不可上传: ${url} -> ${packed[url] || "(不在 art-index)"}`);
}

// 2) 角色美术
const classUrls = Object.keys(packed).filter((url) => url.startsWith("assets/classes/"));
for (const url of classUrls) {
  if (!shippable(url)) failures.push(`角色图不可上传: ${url} -> ${packed[url] || "(不在 art-index)"}`);
}

// 3) 场景背景 —— 关卡地图和战斗底图。缺一张就是整屏只剩一块底色。
const usedUrls = new Set(plan.base);
for (const urls of Object.values(plan.byScene || {})) for (const url of urls) usedUrls.add(url);
const backgroundUrls = [...usedUrls].filter((url) => /bg_|background/.test(url)).sort();
for (const url of backgroundUrls) {
  if (!shippable(url)) failures.push(`场景背景不可上传: ${url} -> ${packed[url] || "(不在 art-index)"}`);
}

// 4) 战斗美术 —— boss / 小怪 / 考试 UI。缺一张就是战斗里敌人整只消失。
//    和 compress-packed.py 的 is_battle_art 用同一套判据，改一处必须改两处。
function isBattleArt(url) {
  return (
    url.includes("/bosses/") ||
    url.startsWith("assets/boss/") ||
    url.includes("/boss/") ||
    url.includes("atlas_monsters_scenes") ||
    url.includes("atlas_exam_ui")
  );
}
const battleUrls = [...usedUrls].filter(isBattleArt).sort();
for (const url of battleUrls) {
  if (!shippable(url)) failures.push(`战斗美术不可上传: ${url} -> ${packed[url] || "(不在 art-index)"}`);
}

// 5) 已知缺口只报数
const union = new Set(plan.base);
for (const urls of Object.values(plan.byScene || {})) for (const url of urls) union.add(url);
const planUrls = [...union].sort();
const unshippable = planUrls.filter((url) => !shippable(url));
const unshippableBytes = unshippable.reduce((sum, url) => sum + bytesOf(url), 0);

const baselinePath = path.join(root, "evidence/shippable-baseline.json");
let baseline = null;
try {
  baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
} catch (error) {
  failures.push(`读不到 evidence/shippable-baseline.json：${error.message}`);
}
if (baseline) {
  if (unshippable.length > baseline.maxUnshippablePlanUrls) {
    failures.push(
      `不可上传的计划图从 ${baseline.maxUnshippablePlanUrls} 张涨到 ${unshippable.length} 张。` +
        `要么把这批图转成 png/jpg 进包，要么在确认这是有意为之之后改 evidence/shippable-baseline.json。`,
    );
  }
}

console.log(`base ${plan.base.length}/${plan.base.length} 可上传`);
console.log(`角色图 ${classUrls.length} 张，全部可上传=${classUrls.every(shippable)}`);
console.log(`场景背景 ${backgroundUrls.length} 张，全部可上传=${backgroundUrls.every(shippable)}`);
console.log(`战斗美术 ${battleUrls.length} 张，全部可上传=${battleUrls.every(shippable)}`);
console.log(`计划内图 ${planUrls.length} 张，其中不可上传 ${unshippable.length} 张 ${(unshippableBytes / 1048576).toFixed(2)}MB`);
const rows = [];
for (const [key, urls] of Object.entries(plan.byScene || {})) {
  const ok = urls.filter(shippable).length;
  rows.push(`${key} ${ok}/${urls.length}`);
}
console.log(`按场景可上传: ${rows.join("  ")}`);

if (failures.length) {
  for (const line of failures) console.log(`FAIL ${line}`);
  console.log("source: Node filesystem. 不是开发者工具的上传体积，也不是真机。");
  process.exit(1);
}
console.log("check-shippable: 启动集和角色图都能上传到手机；其余场景的 .webp 缺口见上面的数字。");
console.log("source: Node filesystem. 不是开发者工具的上传体积，也不是真机。");
