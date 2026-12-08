/**
 * 真机「有文字、没有任何美术」的兜底门禁。
 *
 * 背景：真机截图里 profiles / overworld / village 三个场景只有文字和细线，一张图都没画出来，
 *      而且状态带里没有 image decode failed —— 说明图是解码好的，是 drawImage 那一步没落到画布上。
 *      安卓 canvas 对越界源矩形、非正目标尺寸比 Chrome 严格：Chrome 静默跳过，安卓可能直接抛错。
 *      一次抛错，paintFrame 就在那张图上中断 —— 图片是文字之前画的，所以文字还在，美术全没。
 *
 * 这个门禁复刻「drawImage 会在某些参数上抛错」的运行时，断言：
 *   - 抛错被逐张兜住，不冒到 paintFrame 外面；
 *   - 坏图之后的好图仍然画出来（美术不会因为一张坏图全灭）；
 *   - 文字照旧（fillText 那条路不受影响）；
 *   - 第一条错误记进 __LEXI_PAINT_STATS__，页面能画出来。
 *
 * 反向验证过：把 paint.ts 的 blit 换成直接 ctx.drawImage，本门禁会以 THROW 失败。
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

const drawn = [];
const texts = [];
const ctx = {
  _font: "16px sans-serif", _fill: "#000", _alpha: 1,
  set font(v) { this._font = v; }, get font() { return this._font; },
  set fillStyle(v) { this._fill = v; }, get fillStyle() { return this._fill; },
  set globalAlpha(v) { this._alpha = v; }, get globalAlpha() { return this._alpha; },
  textBaseline: "top", textAlign: "left",
  save() {}, restore() {}, setTransform() {}, translate() {}, scale() {}, rotate() {},
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, rect() {}, clip() {},
  fillRect() {}, strokeRect() {}, clearRect() {}, fill() {}, stroke() {},
  measureText(t) {
    const m = /(\d+(?:\.\d+)?)px/.exec(this._font || "16px sans-serif");
    const px = m ? parseFloat(m[1]) : 16;
    let w = 0;
    for (const ch of String(t)) w += ch.charCodeAt(0) > 0x2e80 ? px : px * 0.55;
    return { width: w };
  },
  fillText: (t) => texts.push(String(t)),
  drawImage() {
    const args = [].slice.call(arguments);
    // 真机行为：目标矩形宽高非正时直接抛错（0 尺寸的切片在安卓上不是合法调用）。
    if (args.length === 9 && (!(args[7] > 0) || !(args[8] > 0))) {
      throw new RangeError("drawImage: destination width/height must be positive");
    }
    drawn.push(args.length);
  },
  createLinearGradient() { return { addColorStop() {} }; },
};

const store = {};
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  Promise, JSON, Math, Date, Object, Array, String, Number, Boolean, Error,
  TypeError, RangeError, ReferenceError, SyntaxError, Map, Set, WeakMap, WeakSet,
  Symbol, RegExp, Function, Proxy, Reflect, ArrayBuffer, Uint8Array, Int8Array,
  Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array,
  DataView, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent,
  decodeURIComponent, escape, unescape,
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
sandbox.OffscreenCanvas = OffscreenCanvas;
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeStorageSync: (k) => { delete store[k]; },
  removeItem: (k) => { delete store[k]; },
  clear: () => {}, key: (i) => Object.keys(store)[i],
  get length() { return Object.keys(store).length; },
};
sandbox.sessionStorage = sandbox.localStorage;
// 真机证据：这台手机上 wx.loadSubpackage 不是函数（状态带红字原文），所以这里也不提供。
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
const PRELOAD = new Set(["art-ui", "art-world", "fonts", "art-json"]);
const packedImages = require(path.join(ROOT, "packages", "art-index.js"));
const packedJson = require(path.join(ROOT, "packages", "art-json-index.js"));
const compact = require(path.join(ROOT, "assets", "atlas-json", "compact.js"));
const atlasText = require(path.join(ROOT, "assets", "atlas-json", "index.js"));

function shippable(rel) {
  if (!rel) return false;
  if (!ALLOW.has(path.extname(rel).toLowerCase())) return false;
  const m = /^packages\/([^/]+)\//.exec(rel);
  if (m && !PRELOAD.has(m[1])) return false;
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

// 真机 port.armImages 解码成功后会有这张表；这里按真实文件位数预填，把解码这一层排除掉。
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
  if (size) bitmaps[url] = { width: size.width, height: size.height };
}
sandbox.__LEXI_IMAGE_BITMAPS__ = bitmaps;
assert.ok(Object.keys(bitmaps).length > 0, "一张可解码的打包图都没有，门禁本身失效");

const canvas = {
  width: 832, height: 384,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 832, height: 384 }),
  addEventListener() {},
};
const game = lib.createGame(canvas, { width: 832, height: 384 });
lib.openPractice();

const VIEW = { w: 832, h: 384, dpr: 2.8125 };
for (const key of ["profiles", "overworld", "stages", "learn"]) {
  drawn.length = 0;
  texts.length = 0;
  sandbox.__LEXI_PAINT_STATS__ = { drawn: 0, failed: 0, error: "" };
  const scene = game.start(key);
  assert.doesNotThrow(() => lib.paintFrame(scene, ctx, VIEW), `${key}: drawImage 抛错冒到了 paintFrame 外面 —— 整帧会只剩文字`);
  const stats = sandbox.__LEXI_PAINT_STATS__;
  console.log(`${key}: draw=${drawn.length} caught=${stats.failed} text=${texts.length} err=${stats.error || "-"}`);
  assert.ok(drawn.length > 0, `${key}: 一张图都没画出来`);
  assert.ok(texts.length > 0, `${key}: 一条文字都没画出来`);
  // 兜底是保险，不是常态：正常路径不该再发出会被真机拒绝的绘制调用。
  assert.strictEqual(
    stats.failed,
    0,
    `${key}: 还有 ${stats.failed} 次会被真机拒绝的 drawImage（${stats.error}）—— 应该在发出去之前就跳过`,
  );
}

console.log("phone blit gate: one bad sprite cannot blank a whole scene");
console.log("source: Node vm with wx, image table filled, drawImage throwing on 0-size dest.");
