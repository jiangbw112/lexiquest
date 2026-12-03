// 标题页、年级页和启动页会用到 art-world（bg_home、logo）。
// preloadRule 原来只有 art-ui 和 fonts。启动列表保留 art-world，所以 app.json 的 preload 也加上它。
const BOOT_PACKS = ["art-ui", "art-world", "fonts"];

function pushFailure(reason) {
  const bag = globalThis.__LEXI_SUBPACKAGE__ || (globalThis.__LEXI_SUBPACKAGE__ = []);
  bag.push(reason);
}

function createEnsurePacks(host) {
  const done = new Set();
  const inflight = new Map();
  let active = 0;
  const queue = [];

  function pump() {
    while (active < 3 && queue.length) queue.shift()();
  }

  function loadOne(name) {
    if (done.has(name)) return Promise.resolve({ name, ok: true, cached: true });
    if (inflight.has(name)) return inflight.get(name);
    const task = new Promise((resolve) => {
      queue.push(() => {
        active += 1;
        if (!host || typeof host.loadSubpackage !== "function") {
          active -= 1;
          inflight.delete(name);
          const reason = `subpackage ${name} failed: wx.loadSubpackage is not available`;
          pushFailure(reason);
          pump();
          resolve({ name, ok: false, reason });
          return;
        }
        let settled = false;
        const finish = (row) => {
          if (settled) return;
          settled = true;
          active -= 1;
          if (!row.ok) inflight.delete(name);
          else done.add(name);
          pump();
          resolve(row);
        };
        try {
          host.loadSubpackage({
            name,
            success() {
              finish({ name, ok: true });
            },
            fail(err) {
              const reason = `subpackage ${name} failed: ${err && err.errMsg ? err.errMsg : "loadSubpackage failed"}`;
              pushFailure(reason);
              finish({ name, ok: false, reason });
            },
          });
        } catch (err) {
          const reason = `subpackage ${name} failed: ${err && err.message ? err.message : "loadSubpackage failed"}`;
          pushFailure(reason);
          finish({ name, ok: false, reason });
        }
      });
      pump();
    });
    inflight.set(name, task);
    return task;
  }

  return function ensurePacks(names) {
    const list = [];
    for (const name of names || []) {
      if (name && !list.includes(name)) list.push(name);
    }
    // 原来：每个分包各记一条 "wx.loadSubpackage is not available"，页面上刷成一片红。
    // 现在：API 本身缺失只记一条，说明"这台运行环境不能预下载分包"，不点名 20 个分包。
    // 为什么：开发者工具的自动化会话没有这个 API，真机有；按分包报错会盖住真正要看的失败。
    if (!host || typeof host.loadSubpackage !== "function") {
      if (list.length) pushFailure("subpackage preload unavailable: wx.loadSubpackage is missing");
      return Promise.all(list.map((name) => Promise.resolve({ name, ok: false, reason: "loadSubpackage missing" })));
    }
    return Promise.all(list.map(loadOne));
  };

  // 让调用方能同步问一句「这个分包已经下载好了吗」，不用先发一个必然 resolve 的 Promise。
  // 为什么：图集文本是同步读的，场景一起就必须拿到文本；同步查到已下载才能不起「载入中」这一帧。
  return Object.defineProperty(ensurePacks, "done", { value: (name) => done.has(name) });
}

module.exports = { BOOT_PACKS, createEnsurePacks };
