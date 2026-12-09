/**
 * 关卡点必须落在地图的路上，而且不能被任何牌子压住。
 *
 * 真机现象：五个关卡点全部飘在草地上，和路没关系。原因是 STAGE_NODE_SLOTS 是手摆的
 * 「裁切槽位」，从来没和路对过；后来牌子又正好压在路的上半段上，想把点摆上路就只能被盖住。
 *
 * 现在 layoutStagesHud 把牌子整列挪到右边（路只走到 x≈442），关卡点改成按路中心线算。
 * 这个门禁用真机同一条路径（lib/game.cjs.js + 真实包内图集）画一帧，断言：
 *   - 五个点都排上了（宽高不是 0），而且整个都在视口里；
 *   - 没有任何一个点和界面框架（牌子、底栏、考试按钮、章节号小牌）重叠 —— 展开「本章详情」时也一样；
 *   - 五个点彼此不重叠，boss 点比普通点大；
 *   - 把五个点的中心交给 check-map-route.py，去九张章节地图的像素上确认它们真的落在路上。
 *
 * 反向验证过：把 STAGE_NODE_CENTERS 换回旧的槽位，本门禁和 check-map-route.py 都会红。
 *
 * 用法：node wechat/tools/check-map-nodes.cjs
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


function paintStages(open) {
  blits.length = 0;
  const scene = game.start("stages", { chapterId: "pep_g3_01" });
  scene.__mapChapterDetail = open;
  return lib.paintFrame(scene, ctx, VIEW);
}

const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const centreOf = (op) => ({ x: op.x + op.w / 2, y: op.y + op.h / 2 });

function checkState(open) {
  const plan = paintStages(open);
  const nodes = plan.images.filter((op) => /atlas_map/.test(String(op.url || "")) && op.w > 0 && op.h > 0);
  assert.strictEqual(nodes.length, 5, `关卡点应该正好 5 个，这一帧排上了 ${nodes.length} 个。` +
    "被 dropUnplaced 清成 0 的点不会出现在这里 —— 说明 layoutStagesHud 没给它们排位。");

  for (const [index, node] of nodes.entries()) {
    assert.ok(
      node.x >= -0.5 && node.y >= -0.5 && node.x + node.w <= VIEW.w + 0.5 && node.y + node.h <= VIEW.h + 0.5,
      `第 ${index + 1} 个关卡点出了视口：${JSON.stringify({ x: node.x, y: node.y, w: node.w, h: node.h })}（视口 ${VIEW.w}×${VIEW.h}）。`,
    );
  }

  // 界面框架：牌子、底栏、考试按钮、章节号小牌，都是 atlas_ui_core 的九宫格片。
  const chrome = plan.images.filter((op) => /atlas_ui_core/.test(String(op.url || "")) && op.w > 0 && op.h > 0);
  assert.ok(chrome.length > 0, "这一帧没有任何界面框架 —— 断言没有意义。");
  for (const [index, node] of nodes.entries()) {
    const over = chrome.find((piece) => hit(node, piece));
    if (over) {
      throw new assert.AssertionError({
        message:
          `${open ? "展开「本章详情」时" : ""}第 ${index + 1} 个关卡点被界面压住了：` +
          `点 ${JSON.stringify({ x: node.x, y: node.y, w: node.w, h: node.h })}，` +
          `框架片 ${JSON.stringify({ x: over.x, y: over.y, w: over.w, h: over.h })}。`,
      });
    }
  }

  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      assert.ok(!hit(nodes[i], nodes[j]), `第 ${i + 1} 个和第 ${j + 1} 个关卡点叠在一起了。`);
    }
  }

  const biggest = nodes.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a), nodes[0]);
  assert.strictEqual(nodes.indexOf(biggest), 4, "最大的那个点应该是最后一个（boss 关），实际不是。");
  return nodes;
}

const closed = checkState(false);
const opened = checkState(true);

// 关卡点的顺序必须和关卡顺序一致：沿路从左下往右上走。
for (let i = 1; i < closed.length; i += 1) {
  const previous = centreOf(closed[i - 1]);
  const current = centreOf(closed[i]);
  assert.ok(
    current.y < previous.y + 1 || current.x > previous.x,
    `第 ${i + 1} 个点没有排在第 ${i} 个点的后面：${JSON.stringify(previous)} → ${JSON.stringify(current)}。`,
  );
}

console.log(
  "关卡点（视口坐标）：" +
    closed.map((op, index) => `${index + 1}=(${op.x.toFixed(0)},${op.y.toFixed(0)}) ${op.w.toFixed(0)}×${op.h.toFixed(0)}`).join("  "),
);
console.log("展开「本章详情」后五个点仍然没有被任何牌子压住");

// ---------------------------------------------------------------- 像素：真的在路上吗
const payload = JSON.stringify({ view: { w: VIEW.w, h: VIEW.h }, centres: closed.map((op) => [centreOf(op).x, centreOf(op).y]) });
const result = require("child_process").spawnSync("python3", [path.join(__dirname, "check-map-route.py")], {
  input: payload,
  encoding: "utf8",
});
process.stdout.write(result.stdout || "");
if (result.status !== 0) {
  process.stderr.write(result.stderr || "");
  throw new Error("check-map-route.py 没通过：关卡点没有落在路上。");
}

console.log("check-map-nodes: 五个关卡点都排上了、没被界面压住、也都落在路上");
console.log("source: Node vm + 真实包内图集，按真机窗口 832x384 dpr 2.8125 作画；路面像素由 PIL 读包内 JPG。不是真机截图。");
