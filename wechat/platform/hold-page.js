/**
 * 原来：每个分包的 pages/hold 是空 Page，打开以后就停在那一页。
 * 现在：页面就绪就 navigateBack；卸载时叫醒正在等这个分包的页面。底色在各页 wxss，和等待画面同一暖色。
 * 为什么：有的真机上 wx.loadSubpackage 的 success 不会把分包里的图挂进包路径，只有打开分包里的页面才会下载。
 *       onReady 必须同步 navigateBack，画布节点要等查询回来，这一页来不及画木牌和叶子。
 *
 * 再现在（真机反馈：载入时屏幕不停切换）：
 *   这一页原来只有一块暖色底，游戏页的等待画面却有一块木牌和三片叶子。每开一次占位页，
 *   木牌就消失一下再出现 —— 没有 loadSubpackage 的手机上冷启动要开十来次，看起来就是不停切屏。
 *   现在这一页把同一套等待画面画到自己的 canvas 上，画完一帧再返回，切换时画面是连续的。
 *   返回仍然有兜底：画布查不到、或者 400ms 内没画完，都照常 navigateBack，绝不把分包卡在这一页。
 */

const loadingScreen = require("../pages/game/loading-screen.js");

// 画一帧之后等这么久再返回，让这一帧真的上屏。
const PAINT_HOLD_MS = 30;
// 画布节点查不到、或者查询一直不回调时的兜底。
const BACK_TIMEOUT_MS = 400;

function notifyBack(ok) {
  const back = globalThis.__LEXI_PACK_PAGE_BACK__;
  if (typeof back !== "function") return;
  globalThis.__LEXI_PACK_PAGE_BACK__ = null;
  back(ok !== false);
}

function wxHost() {
  if (typeof wx !== "undefined" && wx) return wx;
  return globalThis.wx || null;
}

function pageStack() {
  if (typeof getCurrentPages === "function") return getCurrentPages();
  if (typeof globalThis.getCurrentPages === "function") return globalThis.getCurrentPages();
  return [];
}

function pixelRatio(host) {
  try {
    if (host && typeof host.getWindowInfo === "function") {
      const info = host.getWindowInfo();
      if (info && info.pixelRatio > 0) return info.pixelRatio;
    }
  } catch (err) {
    // 读不到就按 1 倍画，这一帧只是为了让切换不闪，不需要像素级对齐。
  }
  return 1;
}

// 在占位页自己的变换里补一次文字。
// loading-screen 的 paintGlyph 只在字形图确定加载失败时才写文字；「还在加载」和「还没开始」两种状态下
// 它什么都不画，这一页就会是一块空木牌。所以这两种状态由这里补上。
function paintTextIfNeeded(ctx, frame) {
  const state = loadingScreen.glyphState();
  if (state === "ready" || state === "failed") return;
  const w = frame.w > 0 ? frame.w : loadingScreen.DESIGN_W;
  const h = frame.h > 0 ? frame.h : loadingScreen.DESIGN_H;
  const s = Math.min(w / loadingScreen.DESIGN_W, h / loadingScreen.DESIGN_H);
  ctx.save();
  try {
    ctx.translate((w - loadingScreen.DESIGN_W * s) / 2, (h - loadingScreen.DESIGN_H * s) / 2);
    ctx.scale(s, s);
    loadingScreen.paintGlyphFallback(ctx);
  } finally {
    ctx.restore();
  }
}

function paintWaiting(ctx, frame, canvas) {
  const dpr = pixelRatio(wxHost());
  if (canvas && frame.w > 0 && frame.h > 0) {
    canvas.width = Math.round(frame.w * dpr);
    canvas.height = Math.round(frame.h * dpr);
  }
  if (typeof ctx.setTransform === "function") ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // 不传 canvas：这一页不去触发字形图加载，免得和游戏页抢同一个状态机。
  loadingScreen.paint(ctx, frame, {});
  paintTextIfNeeded(ctx, frame);
}

function createHoldPage() {
  return {
    onReady() {
      const host = wxHost();
      const stack = pageStack();
      let returned = false;
      let timer = null;
      const back = () => {
        if (returned) return;
        returned = true;
        if (timer) clearTimeout(timer);
        // 栈深为 1 时不能再退，否则会退出小程序。读不到栈（长度为 0）时仍试一次返回。
        if (host && typeof host.navigateBack === "function" && stack.length !== 1) {
          host.navigateBack({
            delta: 1,
            fail() {
              notifyBack(false);
            },
          });
          return;
        }
        notifyBack(false);
      };
      timer = setTimeout(back, BACK_TIMEOUT_MS);

      const page = this;
      const query = page && typeof page.createSelectorQuery === "function"
        ? page.createSelectorQuery()
        : host && typeof host.createSelectorQuery === "function"
          ? host.createSelectorQuery()
          : null;
      if (!query) {
        back();
        return;
      }
      try {
        query
          .select("#hold-canvas")
          .fields({ node: true, size: true })
          .exec((res) => {
            if (returned) return;
            const found = res && res[0];
            const canvas = found && found.node;
            if (!canvas || typeof canvas.getContext !== "function") {
              back();
              return;
            }
            try {
              const ctx = canvas.getContext("2d");
              if (!ctx) {
                back();
                return;
              }
              paintWaiting(ctx, { w: found.width, h: found.height }, canvas);
            } catch (err) {
              // 画不出来也要返回：这一页的职责是让分包落地，不是把游戏卡在这里。
              back();
              return;
            }
            setTimeout(back, PAINT_HOLD_MS);
          });
      } catch (err) {
        back();
      }
    },
    onUnload() {
      notifyBack();
    },
  };
}

module.exports = { createHoldPage, notifyBack };
