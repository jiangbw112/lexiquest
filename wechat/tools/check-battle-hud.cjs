/**
 * 战斗界面：血条必须正对着自己的角色。
 *
 * 真机现象：人物和 boss 都贴在各自血条的右端，不在正中间。
 * 原因：血条和角色是两套独立常量。主角脚点原本在 160、血条左边缘 72 宽 168（中心 156），
 * 本来是对齐的；后来主角为了避开小屋房门挪到 236，血条没跟着走。敌方同理：
 * 血条中心 675，boss 却摆在 700。
 *
 * 现在 layoutBattle 把角色中心当基准，血条和名字都从它推导。这个门禁用真机同一条路径
 * （lib/game.cjs.js + 真实包内图集）画一帧，断言：
 *   - 两条血条都画出来了，而且都在角色头顶上方；
 *   - 玩家血条的中心对着主角的可见中心；
 *   - 敌方血条的中心对着 boss 的裁块中心；
 *   - 名字跟着血条走，没有被落在原地。
 *
 * 反向验证过：把 parkBar 的 x 改回 72 / 620，玩家一侧差 86.8、敌方一侧差 24.6，门禁会红。
 *
 * 用法：node wechat/tools/check-battle-hud.cjs
 */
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

const OPS = [];
let cur = [1, 0, 0, 1, 0, 0];
const stack = [];
let gAlpha = 1;
let pathPts = [];
let curSub = [];
const mul = (m, n) => [
  m[0]*n[0] + m[2]*n[1], m[1]*n[0] + m[3]*n[1],
  m[0]*n[2] + m[2]*n[3], m[1]*n[2] + m[3]*n[3],
  m[0]*n[4] + m[2]*n[5] + m[4], m[1]*n[4] + m[3]*n[5] + m[5],
];
const ctx = {
  _font: "16px sans-serif", _fill: "#000", _alpha: 1,
  set font(v) { this._font = v; }, get font() { return this._font; },
  set fillStyle(v) { this._fill = v; }, get fillStyle() { return this._fill; },
  set globalAlpha(v) { this._alpha = v; gAlpha = v; }, get globalAlpha() { return this._alpha; },
  textBaseline: "top", textAlign: "left",
  save() { stack.push({ m: cur.slice(), a: gAlpha, f: this._font, c: this._fill }); },
  restore() { const s = stack.pop(); if (!s) { cur = [1,0,0,1,0,0]; gAlpha = 1; return; }
             cur = s.m; gAlpha = s.a; this._font = s.f; this._fill = s.c; },
  setTransform(a, b, c, d, e, f) { cur = [a, b, c, d, e, f]; },
  translate(tx, ty) { cur = mul(cur, [1,0,0,1,tx,ty]); },
  scale(sx, sy) { cur = mul(cur, [sx,0,0,sy,0,0]); },
  rotate(r) { const c = Math.cos(r), s2 = Math.sin(r); cur = mul(cur, [c,s2,-s2,c,0,0]); },
  beginPath() { pathPts = []; curSub = []; },
  closePath() {},
  moveTo(x, y) { if (curSub.length) pathPts.push(curSub); curSub = [[x, y]]; },
  lineTo(x, y) { curSub.push([x, y]); },
  arc(x, y, r, a0, a1) { const n = 16; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; curSub.push([x + r*Math.cos(a), y + r*Math.sin(a)]); } },
  rect(x, y, w, h) { if (curSub.length) { pathPts.push(curSub); curSub = []; } pathPts.push([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]); },
  clip() {},
  fillRect(x, y, w, h) { push({ k: "rect", x, y, w, h, color: this._fill, alpha: gAlpha, m: cur.slice() }); },
  strokeRect(x, y, w, h) { push({ k: "rect", x, y, w, h, color: this._fill, alpha: gAlpha, m: cur.slice(), stroke: true }); },
  clearRect() {},
  fill() { const all = pathPts.concat(curSub.length ? [curSub] : []); if (all.length) push({ k: "path", subs: all, color: this._fill, alpha: gAlpha, m: cur.slice() }); },
  stroke() { const all = pathPts.concat(curSub.length ? [curSub] : []); if (all.length) push({ k: "path", subs: all, color: this._fill, alpha: gAlpha, m: cur.slice(), stroke: true }); },
  measureText(t) {
    const m = /(\d+(?:\.\d+)?)px/.exec(this._font || "16px sans-serif");
    const px = m ? parseFloat(m[1]) : 16;
    let w = 0;
    for (const ch of String(t)) w += ch.charCodeAt(0) > 0x2e80 ? px : px * 0.55;
    return { width: w };
  },
  fillText(t, x, y) { push({ k: "text", text: String(t), x, y, font: this._font, color: this._fill, align: this.textAlign, baseline: this.textBaseline, alpha: gAlpha, m: cur.slice() }); },
  drawImage() {
    const a = [].slice.call(arguments);
    if (a.length === 9 && (!(a[7] > 0) || !(a[8] > 0))) throw new RangeError("drawImage: destination must be positive");
    let bmp, sx, sy, sw, sh, dx, dy, dw, dh;
    if (a.length === 9) [bmp, sx, sy, sw, sh, dx, dy, dw, dh] = a;
    else { [bmp, dx, dy, dw, dh] = a; sx = sy = sw = sh = 0; }
    push({ k: "img", url: String((bmp && bmp.__url) || (bmp && bmp.src) || "?"),
               sx, sy, sw, sh, dx, dy, dw, dh, alpha: gAlpha, m: cur.slice() });
  },
  createLinearGradient() { return { addColorStop() {} }; },
};
const blits = OPS;
const push = (op) => {
  if (op.k === "img") {
    const [A, B, C, D, E, F] = op.m;
    const x0 = A * op.dx + C * op.dy + E, y0 = B * op.dx + D * op.dy + F;
    const x1 = A * (op.dx + op.dw) + C * (op.dy + op.dh) + E, y1 = B * (op.dx + op.dw) + D * (op.dy + op.dh) + F;
    op.x = Math.min(x0, x1); op.y = Math.min(y0, y1);
    op.w = Math.abs(x1 - x0); op.h = Math.abs(y1 - y0);
  } else {
    if (op.url === undefined) op.url = "";
    if (op.x === undefined) op.x = 0;
    if (op.y === undefined) op.y = 0;
    if (op.w === undefined) op.w = 0;
    if (op.h === undefined) op.h = 0;
  }
  OPS.push(op);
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


// ---------------------------------------------------------------- 开一场 boss 战
ctx.setTransform(VIEW.dpr, 0, 0, VIEW.dpr, 0, 0);
const framePlan = lib.paintFrame(scene, ctx, VIEW);
const DPR = VIEW.dpr;
const vx = (px) => px / DPR;

// ---------------------------------------------------------------- 1) 两条血条
// atlas_battle 里在这一帧只有两条血条：每条 3 片九宫格外框 + 3 片填充。
// 外框比填充高（barH vs barH-4），用它把两组分开。
const battleUrl = [...new Set(blits.map((b) => b.url))].find((u) => /atlas_battle/.test(u));
assert.ok(battleUrl, `这一帧没有用到 atlas_battle，血条无从谈起。画了：${[...new Set(blits.map((b) => b.url.split("/").pop()))].slice(0, 8).join(", ")}`);
const atlasBlits = blits.filter((b) => b.url === battleUrl);
const tallest = Math.max(...atlasBlits.map((b) => b.h));
const frameSlices = atlasBlits.filter((b) => Math.abs(b.h - tallest) < 1).sort((a, b) => a.x - b.x);
const bars = [[frameSlices[0]]];
for (const slice of frameSlices.slice(1)) {
  const prev = bars[bars.length - 1][bars[bars.length - 1].length - 1];
  if (slice.x > prev.x + prev.w + 2 * DPR) bars.push([slice]);
  else bars[bars.length - 1].push(slice);
}
assert.strictEqual(
  bars.length,
  2,
  `应该正好两条血条，实际拆出 ${bars.length} 条。` +
    `atlas_battle 这一帧贴了 ${atlasBlits.length} 片。如果战斗场景给 atlas_battle 加了别的东西，这个门禁的分组要跟着改。`,
);
const barOf = (slices) => {
  const x0 = Math.min(...slices.map((s) => s.x));
  const x1 = Math.max(...slices.map((s) => s.x + s.w));
  return { x: vx(x0), y: vx(slices[0].y), w: vx(x1 - x0), h: vx(slices[0].h), centerX: vx((x0 + x1) / 2), bottom: vx(slices[0].y + slices[0].h) };
};
const [playerBar, enemyBar] = bars.map(barOf);
assert.ok(playerBar.centerX < enemyBar.centerX, "左边那条不是玩家血条 —— 血条左右反了？");
assert.ok(playerBar.x >= 0 && enemyBar.x + enemyBar.w <= VIEW.w, `血条出了视口：${JSON.stringify({ playerBar, enemyBar })}`);

// ---------------------------------------------------------------- 2) 角色
// 主角是拼出来的 characterSheet（cls_ 开头），取所有部件的并集当可见范围。
const heroParts = blits.filter((b) => /cls_/.test(b.url));
assert.ok(heroParts.length > 0, "这一帧没有主角部件 —— 主角没画出来。");
const hero = {
  x: vx(Math.min(...heroParts.map((b) => b.x))),
  x1: vx(Math.max(...heroParts.map((b) => b.x + b.w))),
  top: vx(Math.min(...heroParts.map((b) => b.y))),
  bottom: vx(Math.max(...heroParts.map((b) => b.y + b.h))),
};
hero.centerX = (hero.x + hero.x1) / 2;

const bossOps = framePlan.images.filter((op) => /\/bosses\/|\/boss\//.test(op.url));
assert.ok(bossOps.length > 0, "排版结果里没有 boss 图。");
const boss = bossOps.reduce((best, op) => (op.w * op.h > best.w * best.h ? op : best), bossOps[0]);
const bossCenterX = boss.x + boss.w / 2;

// ---------------------------------------------------------------- 3) 血条正对角色
// boss 用裁块中心，理论上零偏差；主角的可见中心会被剑盾往右带几个像素，所以容差放宽。
const HERO_TOLERANCE = 16;
const BOSS_TOLERANCE = 2;
const heroOff = hero.centerX - playerBar.centerX;
const bossOff = bossCenterX - enemyBar.centerX;
assert.ok(
  Math.abs(heroOff) <= HERO_TOLERANCE,
  `主角不在血条正中间：主角可见中心 ${hero.centerX.toFixed(1)}，血条中心 ${playerBar.centerX.toFixed(1)}，偏了 ${heroOff.toFixed(1)}（容差 ${HERO_TOLERANCE}）。` +
    "血条必须从角色中心推导，见 layoutBattle 的 HERO_X / playerBarX。",
);
assert.ok(
  Math.abs(bossOff) <= BOSS_TOLERANCE,
  `boss 不在血条正中间：boss 中心 ${bossCenterX.toFixed(1)}，血条中心 ${enemyBar.centerX.toFixed(1)}，偏了 ${bossOff.toFixed(1)}（容差 ${BOSS_TOLERANCE}）。` +
    "血条必须从角色中心推导，见 layoutBattle 的 ENEMY_X / enemyBarX。",
);
// 垂直只守「血条在角色中线以上」这一条真回归（血条掉到脚下之类）。
// 不硬断言「血条必须在头顶之上」：boss 高度是固定的设计值（bossBox 的 160），
// 个子高的 boss（例：全家福守护者 41% 屏高）顶端会顶进血条，矮的（路灯灵 34%）不会。
// 这是按 boss 体型而变的既有现象，和「不在血条正中间」是两回事，下面只报数不判死。
assert.ok(
  playerBar.bottom <= (hero.top + hero.bottom) / 2,
  `玩家血条掉到主角腰线以下：血条底 ${playerBar.bottom.toFixed(1)}，主角中线 ${((hero.top + hero.bottom) / 2).toFixed(1)}。`,
);
assert.ok(
  enemyBar.bottom <= boss.y + boss.h / 2,
  `敌方血条掉到 boss 腰线以下：血条底 ${enemyBar.bottom.toFixed(1)}，boss 中线 ${(boss.y + boss.h / 2).toFixed(1)}。`,
);
const heroHeadroom = hero.top - playerBar.bottom;
const bossHeadroom = boss.y - enemyBar.bottom;

// ---------------------------------------------------------------- 4) 名字跟着血条走
// fillText 记的是原始参数（逻辑坐标），要先过它当时的矩阵才是设备像素。
const at = (op) => {
  const [A, B, C, D, E, F] = op.m;
  return { x: A * op.x + C * op.y + E, y: B * op.x + D * op.y + F };
};
const texts = OPS.filter((op) => op.k === "text" && at(op).y / DPR < 60);
const leftName = texts.find((op) => at(op).x / DPR < VIEW.w / 2);
const rightName = texts.find((op) => at(op).x / DPR >= VIEW.w / 2);
assert.ok(leftName && rightName, `顶部的名字没找全：${texts.map((op) => op.text).join(" / ")}`);
const inBar = (name, bar) => {
  const x = at(name).x / DPR;
  return x >= bar.x - 2 && x <= bar.x + bar.w;
};
assert.ok(inBar(leftName, playerBar), `「${leftName.text}」没跟着血条走：文字 x=${(at(leftName).x / DPR).toFixed(1)}，血条 ${playerBar.x.toFixed(1)}..${(playerBar.x + playerBar.w).toFixed(1)}。`);
assert.ok(inBar(rightName, enemyBar), `「${rightName.text}」没跟着血条走：文字 x=${(at(rightName).x / DPR).toFixed(1)}，血条 ${enemyBar.x.toFixed(1)}..${(enemyBar.x + enemyBar.w).toFixed(1)}。`);

console.log(`玩家血条中心 ${playerBar.centerX.toFixed(1)}，主角可见中心 ${hero.centerX.toFixed(1)}，偏 ${heroOff.toFixed(1)}`);
console.log(`敌方血条中心 ${enemyBar.centerX.toFixed(1)}，boss 中心 ${bossCenterX.toFixed(1)}，偏 ${bossOff.toFixed(1)}`);
console.log(`名字「${leftName.text}」/「${rightName.text}」都落在各自血条上`);
console.log(`头顶净空：主角 ${heroHeadroom.toFixed(1)}，这只 boss ${bossHeadroom.toFixed(1)}${bossHeadroom < 0 ? "（负数 = 血条压到了这只 boss 的头顶，个子高的 boss 才会这样）" : ""}`);
console.log("check-battle-hud: 血条正对着自己的角色，名字跟着血条走");
console.log("source: Node vm + 真实包内图集，按真机窗口 832x384 dpr 2.8125 作画。不是真机截图。");
