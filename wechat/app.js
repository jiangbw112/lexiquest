const { BOOT_PACKS, createEnsurePacks } = require("./platform/subpackages.js");

/**
 * 原来：onLaunch 里挂了一整套启动探针（globalThis 属性描述符、Function("return this")、global 键名），
 *       还开了一个 20ms 定时器等 document 出现。
 * 现在：只留一条轻量快照：环境版本、几个关键全局有没有。
 * 为什么：排查真机白屏时这四项够用；定时器和反射探针在正式版里只是无谓开销。
 */
function bootEnv() {
  const host = typeof wx === "undefined" ? null : wx;
  let envVersion = "";
  try {
    envVersion = host && host.getAccountInfoSync ? String(host.getAccountInfoSync().miniProgram.envVersion || "") : "";
  } catch {
    envVersion = "";
  }
  const types = {};
  for (const name of ["document", "window", "localStorage", "crypto", "navigator"]) types[name] = typeof globalThis[name];
  return { envVersion, types, at: Date.now() };
}

App({
  // 原来：启动时把 20 个分包全部 loadSubpackage。
  // 现在：只拉 BOOT_PACKS。其它分包等 __LEXI_ENSURE_PACKS__，失败仍写入 __LEXI_SUBPACKAGE__。
  // 为什么：标题页和年级页只用 art-ui、art-world、fonts。art-world 也写进了 preloadRule，和这份列表一致。
  onLaunch() {
    globalThis.__LEXI_BOOT_ENV__ = bootEnv();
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
