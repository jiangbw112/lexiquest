const { BOOT_PACKS, createEnsurePacks } = require("./platform/subpackages.js");

App({
  // 原来：启动时把 20 个分包全部 loadSubpackage。
  // 现在：只拉 BOOT_PACKS。其它分包等 __LEXI_ENSURE_PACKS__，失败仍写入 __LEXI_SUBPACKAGE__。
  // 为什么：标题页和年级页只用 art-ui、art-world、fonts。art-world 也写进了 preloadRule，和这份列表一致。
  onLaunch() {
    const host = typeof wx === "undefined" ? null : wx;
    const cloudEnv = require("./cloud-env.js");
    if (host && host.cloud && typeof host.cloud.init === "function" && cloudEnv && cloudEnv.envId) {
      host.cloud.init({ env: cloudEnv.envId, traceUser: false });
    }
    const ensure = createEnsurePacks(host);
    globalThis.__LEXI_ENSURE_PACKS__ = ensure;
    if (host && typeof host.loadSubpackage === "function") ensure(BOOT_PACKS);
  },
});
