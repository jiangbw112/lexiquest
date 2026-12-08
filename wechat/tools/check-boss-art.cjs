/**
 * 战斗里的 boss 必须真的画得出来。
 *
 * 真机现象：战斗界面只剩底图和血条，敌人整只不见。
 * 原因：章节 boss 图集（assets/chapter/bosses 下）和期中期末 boss 图集（assets/exam 下 boss 目录）
 * 全部被打成 .webp。微信上传白名单没有 .webp，cli preview 整包丢掉，port.js 的
 * shippableImage() 直接判否，图集文本读得到、像素永远到不了，敌人于是消失。
 *
 * 这个门禁查三件事，缺一不可：
 *   1. 计划里每张战斗美术图都映射到上传白名单后缀，且文件真的在盘上；
 *   2. 每张图对应的图集文本（art-json 分包或主包紧凑表）读得到 —— 缺文本同样没有 boss；
 *   3. 用真机同一条路径（lib/game.cjs.js + 真实包内图集）开一场 boss 战，
 *      一帧里确实把 boss 的位图贴了出来。
 *
 * 反向验证过：把任意一张章节 boss 图的打包后缀改回 .webp，第 1 条和第 3 条同时失败。
 *
 * 用法：node wechat/tools/check-boss-art.cjs
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "lib", "game.cjs.js"), "utf8");

class OffscreenCanvas {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() {
    return {
      font: "", fillStyle: "", textBaseline: "", textAlign: "",
      measureText: (t) => ({ width: String(t).length * 16 }),
      fillText() {}, strokeText() {}, scale() {},
    };
  }
}

const blits = [];
let cur = [1, 0, 0, 1, 0, 0];
const stack = [];
const ctx = {
  _font: "16px sans-serif", _fill: "#000", _alpha: 1,
  set font(v) { this._font = v; }, get font() { return this._font; },
  set fillStyle(v) { this._fill = v; }, get fillStyle() { return this._fill; },
  set globalAlpha(v) { this._alpha = v; }, get globalAlpha() { return this._alpha; },
  textBaseline: "top", textAlign: "left",
  save() { stack.push(cur.slice()); },
  restore() { cur = stack.pop() || [1, 0, 0, 1, 0, 0]; },
  setTransform(a, b, c, d, e, f) { cur = [a, b, c, d, e, f]; },
  translate() {}, scale() {}, rotate() {},
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, rect() {}, clip() {},
  fillRect() {}, strokeRect() {}, clearRect() {}, fill() {}, stroke() {},
  measureText(t) {
    const m = /(\d+(?:\.\d+)?)px/.exec(this._font || "16px sans-serif");
    const px = m ? parseFloat(m[1]) : 16;
    let w = 0;
    for (const ch of String(t)) w += ch.charCodeAt(0) > 0x2e80 ? px : px * 0.55;
    return { width: w };
  },
  fillText() {},
  drawImage() {
    const a = [].slice.call(arguments);
    if (a.length === 9 && (!(a[7] > 0) || !(a[8] > 0))) throw new RangeError("drawImage: destination must be positive");
    let bmp, sx, sy, sw, sh, dx, dy, dw, dh;
    if (a.length === 9) [bmp, sx, sy, sw, sh, dx, dy, dw, dh] = a;
    else { [bmp, dx, dy, dw, dh] = a; sx = sy = sw = sh = 0; }
    const [A, B, C, D, E, F] = cur;
    const x0 = A * dx + C * dy + E, y0 = B * dx + D * dy + F;
    const x1 = A * (dx + dw) + C * (dy + dh) + E, y1 = B * (dx + dw) + D * (dy + dh) + F;
    blits.push({
      url: String((bmp && bmp.__url) || (bmp && bmp.src) || "?"),
      x: Math.min(x0, x1), y: Math.min(y0, y1),
      w: Math.abs(x1 - x0), h: Math.abs(y1 - y0),
    });
  },
  createLinearGradient() { return { addColorStop() {} }; },
};

const store = {};
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  Promise, JSON, Math, Date, Object, Array, String, Number, Boolean, Error,
  TypeError, RangeError, ReferenceError, SyntaxError, Map, Set, WeakMap, WeakSet,
  Symbol, RegExp, Function, Proxy, Reflect, ArrayBuffer, Uint8Array, Int8Array,
  Uint16Array, Int16Array, Uint32Array, Float32Array, Float64Array, DataView,
  parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, escape, unescape,
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
sandbox.OffscreenCanvas = OffscreenCanvas;
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeStorageSync: (k) => { delete store[k]; },
  removeItem: (k) => { delete store[k]; },
  clear: () => {},
  key: (i) => Object.keys(store)[i],
  get length() { return Object.keys(store).length; },
};
sandbox.sessionStorage = sandbox.localStorage;
sandbox.wx = {
  getRandomValues(o) {
    const n = (o && o.length) || 16;
    const b = crypto.randomBytes(n);
    const buf = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) buf[i] = b[i];
    if (o && o.success) o.success({ randomValues: buf });
    if (o && o.complete) o.complete({});
  },
  getStorageSync: (k) => store[k],
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: (k) => { delete store[k]; },
};

const context = vm.createContext(sandbox);
sandbox.exports = {};
sandbox.module = { exports: sandbox.exports };
vm.runInContext(src, context, { filename: "game.cjs.js" });
const lib = sandbox.module.exports;

const ALLOW = new Set([".png", ".jpg", ".jpeg", ".gif", ".svg", ".json", ".wxs"]);
const packedImages = require(path.join(ROOT, "packages", "art-index.js"));
const packedJson = require(path.join(ROOT, "packages", "art-json-index.js"));
const compact = require(path.join(ROOT, "assets", "atlas-json", "compact.js"));
const atlasText = require(path.join(ROOT, "assets", "atlas-json", "index.js"));
const plan = require(path.join(ROOT, "packages", "asset-plan.js"));

function shippable(rel) {
  if (!rel) return false;
  if (!ALLOW.has(path.extname(rel).toLowerCase())) return false;
  return fs.existsSync(path.join(ROOT, rel));
}

function expand(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (typeof entry.text === "string") return JSON.parse(entry.text);
  const frames = {};
  for (const [name, rect] of Object.entries(entry.frames || {})) {
    const placed = rect.length >= 8;
    frames[name] = {
      frame: { x: rect[0], y: rect[1], w: rect[2], h: rect[3] },
      rotated: false,
      trimmed: placed && (rect[4] || rect[5] || rect[6] !== rect[2] || rect[7] !== rect[3]),
      spriteSourceSize: { x: placed ? rect[4] : 0, y: placed ? rect[5] : 0, w: rect[2], h: rect[3] },
      sourceSize: { w: placed ? rect[6] : rect[2], h: placed ? rect[7] : rect[3] },
    };
  }
  const size = Array.isArray(entry.size) ? entry.size : [0, 0];
  return { frames, meta: { size: { w: size[0] | 0, h: size[1] | 0 } } };
}

sandbox.__LEXI_READ_ASSET__ = (url) => {
  if (Object.prototype.hasOwnProperty.call(compact, url)) return JSON.stringify(expand(compact[url]));
  if (Object.prototype.hasOwnProperty.call(atlasText, url)) return atlasText[url];
  const rel = packedJson[url];
  if (!rel || !shippable(rel)) return null;
  try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; }
};
sandbox.__LEXI_PACKED_IMAGE__ = (url) => {
  const rel = packedImages[url];
  return rel && shippable(rel) ? rel : null;
};

function imageSize(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] === 0x89 && buf[1] === 0x50) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let at = 2;
    while (at < buf.length) {
      if (buf[at] !== 0xff) { at += 1; continue; }
      const marker = buf[at + 1];
      const len = buf.readUInt16BE(at + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: buf.readUInt16BE(at + 5), width: buf.readUInt16BE(at + 7) };
      }
      at += 2 + len;
    }
  }
  return null;
}

const bitmaps = {};
for (const [url, rel] of Object.entries(packedImages)) {
  if (!shippable(rel)) continue;
  const size = imageSize(path.join(ROOT, rel));
  if (size) bitmaps[url] = { width: size.width, height: size.height, __url: url };
}
sandbox.__LEXI_IMAGE_BITMAPS__ = bitmaps;

// ---------------------------------------------------------------- 1) 计划内战斗美术
const usedUrls = new Set(plan.base);
for (const urls of Object.values(plan.byScene || {})) for (const url of urls) usedUrls.add(url);
const battleUrls = [...usedUrls]
  .filter((url) => url.includes("/bosses/") || url.startsWith("assets/boss/") || url.includes("/boss/"))
  .sort();

assert.ok(battleUrls.length > 0, "计划里一张 boss 图都没有 —— 这个门禁和 asset-plan 脱节了");
const notShippable = battleUrls.filter((url) => !shippable(packedImages[url]));
assert.strictEqual(
  notShippable.length,
  0,
  `${notShippable.length} 张 boss 图上传不到手机（真机上敌人整只消失）：\n` +
    notShippable.slice(0, 5).map((url) => `  ${url} -> ${packedImages[url] || "(不在 art-index)"}`).join("\n") +
    `\n检查 wechat/tools/compress-packed.py 的 battle 集合是否还包含它们。`,
);

// ---------------------------------------------------------------- 2) 图集文本
const missingText = battleUrls
  .filter((url) => url.endsWith(".png"))
  .map((url) => url.replace(/\.png$/, ".json"))
  .filter((json) => !sandbox.__LEXI_READ_ASSET__(json));
assert.strictEqual(
  missingText.length,
  0,
  `${missingText.length} 份 boss 图集文本读不到（像素到了也没有帧表）：\n` +
    missingText.slice(0, 5).map((url) => `  ${url}`).join("\n") +
    `\n检查 pack-json.mjs / pack-atlas-compact.mjs 有没有把它们收进去。`,
);
console.log(`boss 图 ${battleUrls.length} 张全部可上传；图集文本 ${battleUrls.length} 份全部读得到`);

// ---------------------------------------------------------------- 3) 真机同一路径开一场 boss 战
const canvas = { width: 832, height: 384, getBoundingClientRect: () => ({ left: 0, top: 0, width: 832, height: 384 }), addEventListener() {} };
const game = lib.createGame(canvas, { width: 832, height: 384 });
const practice = lib.openPractice();
lib.markChaptersCleared([practice.chapterId]);
const chapter = lib.findPlayChapter(lib.getSave(), practice.chapterId);
assert.ok(chapter, `找不到章节 ${practice.chapterId}`);
const bossStage = chapter.stages.find((stage) => stage.type === "boss");
assert.ok(bossStage, `章节 ${practice.chapterId} 没有 boss 关`);

blits.length = 0;
const scene = game.start("battle", { chapterId: practice.chapterId, stageId: bossStage.id });
assert.ok(scene, "boss 战没有起来");
if (scene.load && scene.load.totalToLoad > 0) scene.load.start();
const VIEW = { w: 832, h: 384, dpr: 2.8125 };
const framePlan = lib.paintFrame(scene, ctx, VIEW);

const bossBlits = blits.filter((b) => /\/bosses\/|\/boss\//.test(b.url));
assert.ok(
  bossBlits.length > 0,
  "boss 战一帧里没有任何 boss 位图 —— 真机上就是敌人整只消失。" +
    `这一帧贴了 ${blits.length} 张图：${[...new Set(blits.map((b) => b.url.split("/").pop()))].slice(0, 8).join(", ")}`,
);
const drawn = [...new Set(bossBlits.map((b) => b.url))];
const unshippableDrawn = drawn.filter((url) => !shippable(packedImages[url]));
assert.strictEqual(unshippableDrawn.length, 0, `画出来的 boss 图里有上传不到手机的：${unshippableDrawn.join(", ")}`);

// 尺寸看排版结果（逻辑像素），不看画布上的设备像素：两条路的缩放不是同一套。
const bossOps = framePlan.images.filter((op) => /\/bosses\/|\/boss\//.test(op.url));
assert.ok(bossOps.length > 0, "排版结果里没有 boss 图 —— layoutBattle 没有摆它，dropUnplaced 会把它清成 0。");
const biggest = bossOps.reduce((best, op) => (op.w * op.h > best.w * best.h ? op : best), bossOps[0]);
assert.ok(
  biggest.h > VIEW.h * 0.25 && biggest.w > VIEW.w * 0.1,
  `boss 只占了 ${biggest.w.toFixed(1)}×${biggest.h.toFixed(1)}（视口 ${VIEW.w}×${VIEW.h}）—— 不是「太小」，是根本没摆对。`,
);
assert.ok(
  biggest.x + biggest.w > 0 && biggest.x < VIEW.w && biggest.y + biggest.h > 0 && biggest.y < VIEW.h,
  `boss 落在视口外：${biggest.x.toFixed(1)},${biggest.y.toFixed(1)} ${biggest.w.toFixed(1)}×${biggest.h.toFixed(1)}`,
);

// boss 自己的原点和缩放：替身的 frame 只是帧名，plant() 读不到 realWidth / customPivot
// 就会把原点算成 NaN、缩放留在 1。任何走节点几何的路（designBox、spriteTrimBox、命中区）都会跟着坏。
const bossSprite = scene.battleEnemy && scene.battleEnemy.list ? scene.battleEnemy.list[0] : null;
assert.ok(bossSprite, "战斗里没有 boss 精灵节点");
assert.ok(
  Number.isFinite(bossSprite.originX) && Number.isFinite(bossSprite.originY),
  `boss 精灵的原点是 ${bossSprite.originX} / ${bossSprite.originY} —— plant() 没读到帧指标（frameMetrics）。`,
);
assert.ok(
  Math.abs(bossSprite.scaleX - 0.5) < 0.01,
  `boss 精灵的缩放是 ${bossSprite.scaleX}，应为 384 / 768 = 0.5 —— plant() 没按源画布高度缩放。`,
);
console.log(`boss 精灵原点 ${bossSprite.originX.toFixed(3)} / ${bossSprite.originY.toFixed(3)}，缩放 ${bossSprite.scaleX}`);
console.log(`boss 战一帧贴出 ${bossBlits.length} 张 boss 图；排版 ${biggest.w.toFixed(1)}×${biggest.h.toFixed(1)} = 屏高 ${(biggest.h / VIEW.h * 100).toFixed(1)}%`);
console.log(`  ${drawn.map((url) => url.split("/").pop()).join(", ")}`);

console.log("check-boss-art: 战斗里的 boss 画得出来，图集和像素都能上传到手机");
console.log("source: Node vm + 真实包内图集，按真机窗口 832x384 dpr 2.8125 作画。不是真机截图。");
