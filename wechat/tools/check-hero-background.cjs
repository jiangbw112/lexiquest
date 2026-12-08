/**
 * 村庄主角的大小，和关卡 / 战斗场景的背景。
 *
 * 真机截图里的两个问题：
 *   1. 村庄中间的主角只有一个小点。placeHero 原来只读 heroNode.scaleX
 *      （内层容器是 1，真正的 0.425 在再上一层），并且把源画布高度写死成 512；
 *      俯视角色图的源画布其实是 256×320。两处合起来让主角只有 desired 的 1/4.3。
 *   2. 关卡和战斗界面没有背景。场景底图全是 .webp，不在上传白名单里，
 *      真机上整屏只剩一块底色。
 *
 * 这个门禁用真机同一条路径（lib/game.cjs.js + 真实包内图集）画一帧，断言：
 *   - 村庄主角的屏幕高度落在 desired 附近，而不是 desired 的几分之一；
 *   - stages / battle 场景确实把场景底图贴了出来。
 *
 * 反向验证过：把 placeHero 换回 512 × parent.scaleX，村庄主角会缩到 5% 屏高而失败；
 * 把 bg_map 的打包后缀改回 .webp，stages 场景会少一张底图而失败。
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

const canvas = { width: 832, height: 384, getBoundingClientRect: () => ({ left: 0, top: 0, width: 832, height: 384 }), addEventListener() {} };
const game = lib.createGame(canvas, { width: 832, height: 384 });
lib.openPractice();

// 真机截图那一档的窗口和 dpr。
const VIEW = { w: 832, h: 384, dpr: 2.8125 };

function paintScene(key) {
  blits.length = 0;
  const scene = game.start(key);
  lib.paintFrame(scene, ctx, VIEW);
  return blits.slice();
}

// 1) 村庄主角：屏幕高度要贴近 layoutVillage 给的 desired（86 * sy），而不是它的零头。
const village = paintScene("overworld");
const sheets = village.filter((b) => /assets\/classes\//.test(b.url));
assert.ok(sheets.length > 0, "村庄一帧里没有任何角色图层 —— 主角没画出来");
let top = Infinity, bottom = -Infinity;
for (const b of sheets) { top = Math.min(top, b.y); bottom = Math.max(bottom, b.y + b.h); }
const heroCss = (bottom - top) / VIEW.dpr;
const desired = 86 * (VIEW.h / 390);
// 源画布 320 高，脚点在底边；角色可见高度略小于整张画布，所以给一个宽容区间。
assert.ok(
  heroCss > desired * 0.6 && heroCss < desired * 1.2,
  `村庄主角高度 ${heroCss.toFixed(1)}px，desired 是 ${desired.toFixed(1)}px —— ` +
    `既不在 0.6× 也不在 1.2× 以内。placeHero 的缩放算错了（源画布高度或父链缩放）。`,
);
console.log(`村庄主角 ${heroCss.toFixed(1)}px = 屏高 ${(heroCss / VIEW.h * 100).toFixed(1)}%（desired ${desired.toFixed(1)}px）`);

// 2) 关卡 / 战斗必须把场景底图贴出来。
for (const key of ["stages", "battle"]) {
  const drawn = paintScene(key);
  const backgrounds = drawn.filter((b) => /bg_/.test(b.url));
  assert.ok(
    backgrounds.length > 0,
    `${key}: 一帧里没有任何场景底图 —— 真机上就是整屏一块底色。` +
      `检查 wechat/tools/compress-packed.py 的 must-ship 集合是否还包含 bg_ 图。`,
  );
  console.log(`${key}: 场景底图 ${backgrounds.length} 张（${[...new Set(backgrounds.map((b) => b.url.split("/").pop()))].join(", ")}）`);
}

console.log("check-hero-background: 村庄主角大小正常，关卡和战斗都有底图");
console.log("source: Node vm + 真实包内图集，按真机窗口 832x384 dpr 2.8125 作画。不是真机截图。");
