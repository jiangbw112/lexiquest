/**
 * 原来：每个分包的 pages/hold 是空 Page，打开以后就停在那一页。
 * 现在：页面就绪就 navigateBack；卸载时叫醒正在等这个分包的页面。底色是纯色 #fff6e2。
 * 为什么：有的真机上 wx.loadSubpackage 的 success 不会把分包里的图挂进包路径，只有打开分包里的页面才会下载。
 *       onReady 必须尽快 navigateBack，这一页存在的时间越短，切换越不容易被看见。
 *
 * 再现在（真机反馈：载入时整个屏幕不停切入）：
 *   上一版让这一页也画木牌和叶子，指望切换时画面连续。实测不行 —— 开页是真实的页面切换，
 *   滑入滑出的动画没有 API 能关掉，木牌会跟着整屏一起滑进来，比「木牌闪一下」更显眼。
 *   现在这一页什么都不画，只留一块纯色 #fff6e2；游戏页在切换期间也只铺同一块纯色
 *   （见 pages/game/port.js 的 quietFrame）。纯色滑过纯色，切换就看不出来。
 *   所以这一页不需要 canvas，也不需要 createSelectorQuery —— 少一次查询，少一个卡住的理由。
 */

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

function createHoldPage() {
  return {
    onReady() {
      const host = wxHost();
      const stack = pageStack();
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
    },
    onUnload() {
      notifyBack();
    },
  };
}

module.exports = { createHoldPage, notifyBack };
