/**
 * 载入帧动画门禁。
 *
 * 拦两件事：
 *   1. 载入帧碰了门禁桩里没有的 canvas API。九个门禁的 ctx 桩能力不一样，最弱的一个
 *      （check-page-chain）只有 fillRect 和 fillText。真机上多一种调用方式，就多一条
 *      没被任何门禁覆盖的路径 —— 这里用一个「不认识的属性就抛」的 Proxy 把它堵死。
 *   2. 动画是死的。时钟钉在两个不同的时刻画两帧，几何必须不一样；绕一整圈必须回到原样。
 *
 * 时间源：__LEXI_LOADING_NOW__。不钉时钟的话这里只能证明「画了东西」，证明不了「会动」。
 * 不是开发者工具，不是真机。
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const portPath = path.join(__dirname, "..", "pages/game/port.js");
const port = require(portPath);
const { loadingFrame } = port;

assert.strictEqual(typeof loadingFrame, "function", "port.js 没有导出 loadingFrame");

// 只放行最弱桩也有的东西：三个方法 + 四个样式属性。其余一律抛错。
const ALLOWED_GET = new Set(["fillRect", "fillText", "measureText"]);
const ALLOWED_SET = new Set(["fillStyle", "font", "textBaseline", "textAlign"]);

function strictCtx() {
  const rects = [];
  const texts = [];
  const touched = new Set();
  const style = {};
  const target = {
    fillRect(x, y, w, h) {
      rects.push({ x, y, w, h, fill: style.fillStyle });
    },
    fillText(text, x, y) {
      texts.push({ text: String(text), x, y });
    },
    measureText(text) {
      // 中文按字号量宽，够用来判断文字有没有居中。
      return { width: String(text).length * 16 };
    },
  };
  const ctx = new Proxy(target, {
    get(obj, prop) {
      if (typeof prop === "string" && ALLOWED_GET.has(prop)) {
        touched.add(prop);
        return obj[prop];
      }
      throw new Error(`载入帧读了不允许的 canvas 属性：${String(prop)}`);
    },
    set(obj, prop, value) {
      if (typeof prop === "string" && ALLOWED_SET.has(prop)) {
        touched.add(prop);
        style[prop] = value;
        return true;
      }
      throw new Error(`载入帧写了不允许的 canvas 属性：${String(prop)}`);
    },
  });
  return { ctx, rects, texts, touched };
}

// 最弱桩：只有 fillRect / fillText，没有 measureText，也没有 textAlign。
function weakestCtx() {
  const rects = [];
  const texts = [];
  return {
    rects,
    texts,
    ctx: {
      fillStyle: "",
      font: "",
      textBaseline: "",
      fillRect(x, y, w, h) {
        rects.push({ x, y, w, h });
      },
      fillText(text, x, y) {
        texts.push({ text: String(text), x, y });
      },
    },
  };
}

function frameAt(ms, view, makeCtx) {
  globalThis.__LEXI_LOADING_NOW__ = ms;
  const bag = makeCtx();
  const shown = loadingFrame(bag.ctx, view);
  return { shown, rects: bag.rects, texts: bag.texts, touched: bag.touched };
}

function geometry(rects) {
  return rects.map((r) => `${r.x.toFixed(2)},${r.y.toFixed(2)},${r.w.toFixed(2)},${r.h.toFixed(2)}`).join("|");
}

const VIEWS = [
  { w: 844, h: 390 },
  { w: 667, h: 375 },
  { w: 1024, h: 768 },
];

try {
  for (const view of VIEWS) {
    // 1. 只碰允许的 API，且画出来的东西都在窗口里。
    const first = frameAt(0, view, strictCtx);
    assert.ok(first.rects.length > 10, `${view.w}x${view.h} 载入帧几乎没画东西：${first.rects.length} 个矩形`);
    assert.strictEqual(first.texts.length, 1, `载入帧画了 ${first.texts.length} 段文字`);
    assert.strictEqual(first.texts[0].text, "载入中", `载入帧的文字是「${first.texts[0].text}」`);
    assert.deepStrictEqual(first.shown.hits, [], "载入帧不许带热区：等图的时候点了不该有反应");
    assert.deepStrictEqual(first.shown.texts.map((item) => item.text), ["载入中"], "texts 里混进了别的字");
    assert.strictEqual(first.shown.minFont, 16, "minFont 变了，别的门禁会跟着误判");
    for (const r of first.rects) {
      assert.ok(r.w > 0 && r.h > 0, `载入帧画了空矩形 ${JSON.stringify(r)}`);
      assert.ok(r.x >= -0.5 && r.y >= -0.5, `载入帧画到了窗口外 ${JSON.stringify(r)}`);
      assert.ok(r.x + r.w <= view.w + 0.5 && r.y + r.h <= view.h + 0.5, `载入帧画出了窗口 ${JSON.stringify(r)}`);
    }
    // 底色铺满，别的都是叠在上面的动画。
    assert.ok(first.rects.some((r) => r.x === 0 && r.y === 0 && r.w === view.w && r.h === view.h), "载入帧没有铺满底色");
    // 文字水平居中（±2px）。宽度按桩的 measureText 算：3 个字 × 16px = 48。
    const centre = first.texts[0].x + (first.texts[0].text.length * 16) / 2;
    assert.ok(Math.abs(centre - view.w / 2) <= 2, `「载入中」没居中：中心 ${centre}，窗口中心 ${view.w / 2}`);

    // 2. 动画会动：时钟走半圈，几何必须变。
    const later = frameAt(550, view, strictCtx);
    assert.notStrictEqual(geometry(first.rects), geometry(later.rects), `${view.w}x${view.h} 时钟走了 550ms 画面一模一样 —— 动画是死的`);

    // 3. 不停也不漂：中间每一小步都在动；转满一个公共周期（环 1100ms、进度条 1400ms → 15400ms）回到原样。
    const steps = 24;
    let prev = geometry(first.rects);
    for (let i = 1; i <= steps; i += 1) {
      const now = frameAt((i * 1100) / steps, view, strictCtx);
      const geo = geometry(now.rects);
      if (i < steps) assert.notStrictEqual(geo, prev, `${view.w}x${view.h} 第 ${i} 步和上一步一样 —— 动画卡住了`);
      prev = geo;
    }
    const loop = frameAt(15400, view, strictCtx);
    assert.strictEqual(geometry(loop.rects), geometry(first.rects), `${view.w}x${view.h} 一个公共周期后没有回到原样 —— 动画在漂`);
    // 进度条自己也要动：700ms 是它半个来回，亮条的位置必须和起点不同。
    const half = frameAt(700, view, strictCtx);
    const barOf = (rects) => rects[rects.length - 1];
    assert.notStrictEqual(barOf(half.rects).x, barOf(first.rects).x, `${view.w}x${view.h} 进度条的亮条没有移动`);

    // 4. 最弱桩也跑得动：没有 measureText、没有 textAlign。
    const weak = frameAt(300, view, weakestCtx);
    assert.strictEqual(weak.texts.length, 1, "最弱桩下载入帧没画出文字");
    assert.strictEqual(weak.texts[0].text, "载入中", "最弱桩下文字不对");
    assert.ok(weak.rects.length > 10, "最弱桩下动画没画出来");
  }

  // 5. 页面画的就是这一份：port.js 里只允许有一个 loadingFrame 定义，且 paint 路径确实在调它。
  const source = fs.readFileSync(portPath, "utf8");
  const defs = source.match(/function loadingFrame\s*\(/g) || [];
  assert.strictEqual(defs.length, 1, `port.js 里有 ${defs.length} 个 loadingFrame 定义`);
  const calls = source.match(/loadingFrame\(ctx, frame\)/g) || [];
  assert.ok(calls.length >= 4, `paint 路径只调了 ${calls.length} 次 loadingFrame`);
  assert.ok(!/function loadingFrame[\s\S]{0,900}?\barc\(/.test(source), "载入帧里出现了 arc() —— 门禁桩没有这个方法");

  console.log("loading anim gate: animated, loops, stays inside the view, and only uses fillRect / fillText / measureText");
  console.log("source: Node with a pinned clock. Not WeChat DevTools, not a phone.");
} finally {
  delete globalThis.__LEXI_LOADING_NOW__;
}
