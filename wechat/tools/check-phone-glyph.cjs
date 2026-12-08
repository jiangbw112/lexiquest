/**
 * 真机上场景文字全部消失，只剩顶部一行状态带。
 *
 * 原因：engine/glyph.ts 把文字先画到离屏 canvas，再由主画布 drawImage 那张离屏 canvas。
 * 真机 appservice 里 globalThis.OffscreenCanvas 是个能用的构造函数，getContext("2d") 也返回对象，
 * 所以旧代码判定「纹理可用」；但主画布的 drawImage 不接受 OffscreenCanvas 参数，
 * 实机静默画不出来（不抛错）。于是：
 *   - 状态带（pages/game/index.js paintStatus）直接 ctx.fillText —— 看得见，就是「左上一个框」
 *   - 场景文字走离屏纹理 —— 一条都不画
 * 开发者工具、Node、Chrome 全都支持，所以模拟器永远测不出来。
 *
 * 这个门禁在一个「有 wx、有 OffscreenCanvas、但 drawImage 忽略离屏 canvas」的运行时里
 * 画一遍村庄场景，断言文字真的落到了主画布上。
 *
 * 反向验证过：把 lib 里 `typeof wx<"u")return null;` 换成 `false)return null;`（语法保持合法），
 * 本门禁会以 fillText=0 失败 —— 不是空门禁。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "lib", "game.cjs.js"), "utf8");

// 真机：离屏 canvas 存在且可用，但主画布 drawImage 不接受它。
class OffscreenCanvas {
  constructor(w, h) {
    this.width = w;
    this.height = h;
  }
  getContext() {
    return {
      font: "",
      fillStyle: "",
      textBaseline: "",
      textAlign: "",
      measureText: (t) => ({ width: String(t).length * 16 }),
      fillText() {},
      strokeText() {},
      scale() {},
    };
  }
}

const ops = [];
const ctx = {
  _font: "16px sans-serif",
  _fill: "#000",
  _alpha: 1,
  set font(v) { this._font = v; },
  get font() { return this._font; },
  set fillStyle(v) { this._fill = v; },
  get fillStyle() { return this._fill; },
  set globalAlpha(v) { this._alpha = v; },
  get globalAlpha() { return this._alpha; },
  textBaseline: "top",
  textAlign: "left",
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
  fillText(t) { ops.push({ op: "fillText", text: String(t) }); },
  drawImage(img) {
    const isOffscreen = img && img.constructor && img.constructor.name === "OffscreenCanvas";
    // 实机行为：不支持该参数类型，静默不画。
    if (isOffscreen) { ops.push({ op: "drawImage-offscreen-ignored" }); return; }
    ops.push({ op: "drawImage" });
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

// 真机上 port.js 会装这两个读取器；不装的话 stages 这类场景连图集文本都没有，
// 会在别的地方先失败，门禁就测不到字形这条路了。按真机规则过滤：
// 只有上传白名单里的后缀、且属于 preloadRule 那几个分包的文件才读得到。
const ALLOW = new Set([".wxs", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".json", ".cer", ".mp3", ".aac", ".m4a", ".mp4", ".wav", ".ogg", ".silk", ".wasm", ".br", ".cert"]);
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

const canvas = {
  width: 844,
  height: 390,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
  addEventListener() {},
};
const game = lib.createGame(canvas, { width: 844, height: 390 });
lib.openPractice();

const VIEW = { w: 844, h: 390, dpr: 3 };
const report = [];
const texts = {};
// profiles 必须在这里：真机「进不了先选角色」有两种表现，一种是启动就抛（check-phone-globals 管），
// 另一种是场景进去了但字全没了 —— 用户看到的还是一块空屏。两种都得钉住。
for (const key of ["profiles", "overworld", "stages", "learn"]) {
  ops.length = 0;
  const scene = game.start(key);
  lib.paintFrame(scene, ctx, VIEW);
  const drawn = ops.filter((o) => o.op === "fillText");
  texts[key] = drawn.map((o) => o.text).join(" ");
  report.push({ key, fillText: drawn.length, ignored: ops.filter((o) => o.op === "drawImage-offscreen-ignored").length });
  console.log(`${key}: fillText=${drawn.length} offscreen-ignored=${ops.filter((o) => o.op === "drawImage-offscreen-ignored").length}`);
  assert.ok(
    drawn.length > 0,
    `${key}: 真机上一条文字都没画出来 —— 文字仍在走离屏 canvas 那条 drawImage 路径`,
  );
}

// 先选角色页要真的有标题和「新建角色」，不然等于进去了也是空屏。
for (const label of ["先选角色", "新建角色"]) {
  assert.ok(texts.profiles.includes(label), `先选角色页没有画出「${label}」`);
}
console.log("profiles labels drawn:", ["先选角色", "新建角色"].filter((l) => texts.profiles.includes(l)).join(" / "));

// 村庄场景必须真的把「学堂」「对战」这些入口字画出来，不只是「有字」。
const ops2 = [];
const scene = game.start("overworld");
const ctx2 = Object.assign(Object.create(Object.getPrototypeOf(ctx)), ctx, {
  fillText(t) { ops2.push(String(t)); },
  drawImage() {},
});
lib.paintFrame(scene, ctx2, VIEW);
const joined = ops2.join(" ");
for (const label of ["学堂", "对战", "词卡册"]) {
  assert.ok(joined.includes(label), `村庄场景没有画出「${label}」`);
}
console.log("overworld labels drawn:", ["学堂", "对战", "词卡册"].filter((l) => joined.includes(l)).join(" / "));
console.log("phone glyph gate: scene text survives an OffscreenCanvas that drawImage ignores");
console.log("source: Node vm with wx + OffscreenCanvas. Not WeChat DevTools, not a phone.");
