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
    return Promise.all(list.map(loadOne));
  };
}

module.exports = { BOOT_PACKS, createEnsurePacks };
