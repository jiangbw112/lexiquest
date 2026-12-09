/**
 * 等待画面（pages/game/loading-screen.js）的门禁。
 *
 * 这份画面是上游提交的：暖色羊皮纸 + 中央木牌 + 主包里的「载入中」字形 + 三片叶子，
 * 只有叶子动（dy = 5·sin(2π·t/3 − i·120°)）。这里不改它的画法，只钉三件事：
 *   1. 叶子真的在动，而且是 3 秒一圈、不漂；
 *   2. 缺方法的检查用画布不会把整帧画崩（最弱的桩只有 fillRect 和 fillText）；
 *   3. 页面拿到的契约没变：texts 只有「载入中」、hits 为空、文字落在窗口里。
 *
 * 时间源：loading-screen.js 认 frame.t，门禁靠它钉死时钟。
 * 不是开发者工具，不是真机。
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const screen = require(path.join(root, "pages/game/loading-screen.js"));
const portPath = path.join(root, "pages/game/port.js");

const AMP = 5;
const PERIOD = 3;
const VIEWS = [
  { w: 844, h: 390 },
  { w: 667, h: 375 },
  { w: 1024, h: 768 },
];

// 录下 translate 的原始参数：叶子是 save → translate(LEAF_X, LEAF_Y + dy) → rotate → …。
function recordingCtx() {
  const translates = [];
  const rects = [];
  const texts = [];
  const noop = () => {};
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineJoin: "",
    lineCap: "",
    font: "",
    textAlign: "",
    textBaseline: "",
    fillRect(x, y, w, h) { rects.push({ x, y, w, h }); },
    fillText(text, x, y) { texts.push({ text: String(text), x, y }); },
    drawImage: noop,
    save: noop,
    restore: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arcTo: noop,
    arc: noop,
    bezierCurveTo: noop,
    fill: noop,
    stroke: noop,
    translate(x, y) { translates.push({ x, y }); },
    createRadialGradient: () => ({ addColorStop: noop }),
  };
  return { ctx, translates, rects, texts };
}

// 最弱桩：只有 fillRect 和 fillText（check-page-chain 的 ctx 就是这样）。
function weakestCtx() {
  const rects = [];
  return {
    rects,
    ctx: {
      fillStyle: "",
      font: "",
      textBaseline: "",
      fillRect(x, y, w, h) { rects.push({ x, y, w, h }); },
      fillText() { throw new Error("等待画面不该在缺字形时写别的字"); },
    },
  };
}

function paintAt(view, t, makeCtx) {
  const bag = makeCtx();
  screen.paint(bag.ctx, { w: view.w, h: view.h, t });
  return bag;
}

// ── 1. 叶子：幅度、周期、相位 ──────────────────────────────────────────
for (let i = 0; i < 3; i += 1) {
  for (let step = 0; step <= 24; step += 1) {
    const t = (step * PERIOD) / 24;
    const dy = screen.leafDy(i, t);
    assert.ok(Math.abs(dy) <= AMP + 1e-9, `第 ${i} 片叶子在 t=${t.toFixed(3)} 偏了 ${dy}，超过 ±${AMP}`);
  }
  const a = screen.leafDy(i, 0.4);
  const b = screen.leafDy(i, 1.9);
  assert.notStrictEqual(a, b, `第 ${i} 片叶子在两个时刻一样高 —— 没在动`);
  assert.ok(Math.abs(screen.leafDy(i, 0.4 + PERIOD) - a) < 1e-9, `第 ${i} 片叶子过了一个周期（${PERIOD}s）没回到原位 —— 在漂`);
}
// 三片叶子相位差 120°：t=0 时一片在 0，另两片一上一下对称。
const at0 = [0, 1, 2].map((i) => screen.leafDy(i, 0));
assert.ok(Math.abs(at0[0]) < 1e-9, `t=0 第一片叶子应在 0，实际 ${at0[0]}`);
assert.ok(Math.abs(at0[1] + at0[2]) < 1e-9, `另两片叶子应一上一下对称，实际 ${at0[1]} / ${at0[2]}`);
assert.ok(Math.abs(Math.abs(at0[1]) - AMP * Math.sin((2 * Math.PI) / 3)) < 1e-9, `相位不是 120°：${at0[1]}`);

// ── 2. 动画真的落到了画布上；最弱的桩也不崩 ───────────────────────────
for (const view of VIEWS) {
  const first = paintAt(view, 0, recordingCtx);
  const later = paintAt(view, 0.75, recordingCtx);
  // 叶子是最后三次平移（前面还有渐变层和底板各一次）。
  assert.ok(first.translates.length >= 4, `${view.w}x${view.h} 平移次数 ${first.translates.length}，连三片叶子都没有`);
  assert.strictEqual(later.translates.length, first.translates.length, `${view.w}x${view.h} 平移次数变了`);
  const leaves = (bag) => bag.translates.slice(-3);
  assert.strictEqual(new Set(leaves(first).map((item) => item.x)).size, 3, `${view.w}x${view.h} 三片叶子不在三个不同的横坐标上`);
  const leafY = (bag) => leaves(bag).map((item) => item.y.toFixed(3)).join("|");
  assert.notStrictEqual(leafY(first), leafY(later), `${view.w}x${view.h} 叶子在画布上的位置没变 —— 动画没落屏`);
  assert.ok(first.rects.length >= 1, `${view.w}x${view.h} 连底色都没铺`);
  assert.ok(first.rects.some((r) => r.x === 0 && r.y === 0 && r.w === view.w && r.h === view.h), `${view.w}x${view.h} 底色没有铺满`);

  const weak = paintAt(view, 0.3, weakestCtx);
  assert.strictEqual(weak.rects.length, 1, `最弱桩下应该只铺一层底色，实际画了 ${weak.rects.length} 个矩形`);
  assert.ok(weak.rects[0].w === view.w && weak.rects[0].h === view.h, "最弱桩下底色尺寸不对");

  // ── 3. 页面契约 ────────────────────────────────────────────────────
  const mark = screen.textMark({ w: view.w, h: view.h });
  assert.strictEqual(mark.text, "载入中", `文字标记是「${mark.text}」`);
  assert.ok(mark.x >= 0 && mark.y >= 0 && mark.x < view.w && mark.y < view.h, `${view.w}x${view.h} 文字标记落在窗口外：${mark.x},${mark.y}`);
}

// ── 4. 页面画的就是这一份，且没有别的手写载入帧混在里面 ────────────────
const source = fs.readFileSync(portPath, "utf8");
assert.ok(/require\("\.\/loading-screen\.js"\)/.test(source), "port.js 没有 require loading-screen.js");
assert.ok(/loadingScreen\.paint\(ctx, frame/.test(source), "port.js 的 loadingFrame 没有交给 loadingScreen.paint");
assert.ok(/texts: \[loadingScreen\.textMark\(frame\)\]/.test(source), "port.js 没有把 textMark 当作文字标记交出去");
assert.ok(!/LOADING_RING|loadingDot|LOADING_SWEEP_MS/.test(source), "port.js 里还留着另一套手写载入动画");
const defs = source.match(/function loadingFrame\s*\(/g) || [];
assert.strictEqual(defs.length, 1, `port.js 里有 ${defs.length} 个 loadingFrame 定义`);

console.log("loading screen gate: leaves bob ±5 on a 3s sine, the weakest canvas stub still gets a warm base, and the page contract holds");
console.log("source: Node with frame.t pinned. Not WeChat DevTools, not a phone.");
