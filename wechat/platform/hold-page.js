/**
 * 原来：每个分包的 pages/hold 是空 Page，打开以后就停在那一页。
 * 现在：页面就绪就 navigateBack；卸载时叫醒正在等这个分包的页面。底色在各页 wxss，和等待画面同一暖色。
 * 为什么：有的真机上 wx.loadSubpackage 的 success 不会把分包里的图挂进包路径，只有打开分包里的页面才会下载。
 *       onReady 必须同步 navigateBack，画布节点要等查询回来，这一页来不及画木牌和叶子。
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
