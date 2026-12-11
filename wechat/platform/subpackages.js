// 标题页、年级页和启动页会用到 art-world（bg_home、logo）。
// preloadRule 原来只有 art-ui 和 fonts。启动列表保留 art-world，所以 app.json 的 preload 也加上它。
const BOOT_PACKS = ["art-ui", "art-world", "fonts"];
// 全部分包。冷启动一次性排队用（见 ensurePacks.pageOnly）。
const ALL_PACKS = require("../packages/subpackage-names.js");
const FONT_SAMPLE = "packages/fonts/NotoSansSC-Regular-core.ttf";
// 真机截图上的原句。仓库里原先没有这句；加载失败时用它说明「必须打开分包页面」。
const PAGE_ONLY = "mini programs download a pack only by opening a page inside it";

// 开占位页是一次真实的页面切换，微信的滑入/滑出动画没有 API 能关掉
// （wx.navigateTo / wx.navigateBack 的官方参数里都没有 animationType）。
// 所以切换前后游戏页必须铺成一整块纯色、什么都不画：纯色滑过纯色才看不出来。
//   QUIET_LEAD_MS  开页前留给游戏页铺纯色的帧数；
//   QUIET_TAIL_MS  返回后盖住滑出动画的尾巴；
//   QUIET_MAX_MS   兜底：万一占位页一直不返回，也不能让游戏页永远停在纯色上。
//                   必须是「单次开页卡住多久」，不是「这一批总共多久」：一个 1.9MB 的包在慢网下
//                   可能要十几秒。原来的 4000ms 在真机上会被正常下载超时掉，
//                   于是木牌在下载中途回来一次 —— 这就是「黑框还是多次」的来源。
const QUIET_LEAD_MS = 50;
const QUIET_TAIL_MS = 350;
const QUIET_MAX_MS = 20000;

function pushFailure(reason) {
  const bag = globalThis.__LEXI_SUBPACKAGE__ || (globalThis.__LEXI_SUBPACKAGE__ = []);
  if (!bag.includes(reason)) bag.push(reason);
}

// 环境能力说明，不是失败。真机截图已经证明：这台手机上 wx.loadSubpackage 不是函数，
// app.json 的 preloadRule 仍然会把 art-ui / art-world / fonts 下载好，所以这不是用户的错，
// 也不该长期占着状态带那行红字（它会把真正的 image decode failed 挤下去）。
function pushNote(reason) {
  const bag = globalThis.__LEXI_PACK_NOTE__ || (globalThis.__LEXI_PACK_NOTE__ = []);
  if (!bag.includes(reason)) bag.push(reason);
}

function uniqueNames(names) {
  const list = [];
  for (const name of names || []) {
    if (name && !list.includes(name)) list.push(name);
  }
  return list;
}

let samples = null;

function rememberSample(rel) {
  const parts = String(rel || "").split("/");
  if (parts[0] !== "packages" || !parts[1] || samples[parts[1]]) return;
  samples[parts[1]] = String(rel);
}

function sampleFor(name) {
  if (!samples) {
    samples = Object.create(null);
    const packedImages = require("../packages/art-index.js");
    for (const rel of Object.values(packedImages)) rememberSample(rel);
    const packedJson = require("../packages/art-json-index.js");
    for (const rel of Object.values(packedJson)) rememberSample(rel);
    if (!samples.fonts) samples.fonts = FONT_SAMPLE;
  }
  return samples[name] || "";
}

function fileSystem(host) {
  if (!host || typeof host.getFileSystemManager !== "function") return null;
  const fsm = host.getFileSystemManager();
  if (!fsm || typeof fsm.accessSync !== "function") return null;
  return fsm;
}

function resourcesReady(host, name) {
  const fsm = fileSystem(host);
  if (!fsm) return true;
  const sample = sampleFor(name);
  if (!sample) return true;
  const path = sample.charAt(0) === "/" ? sample : `/${sample}`;
  try {
    fsm.accessSync(path);
    return true;
  } catch {
    return false;
  }
}

// 这个分包是不是已经在设备上了。
// 探的是占位页自己的 wxml，不是样例图：样例图可能是上传白名单外的后缀（webp / ttf），
// 包明明下载好了也读不到，会把「已经在设备上」误判成「还没下载」。
// 读不到文件系统（没有 getFileSystemManager）时一律回答 false —— 宁可多开一次页，也不能假装包在。
function packOnDevice(host, name) {
  const fsm = fileSystem(host);
  if (!fsm) return false;
  try {
    fsm.accessSync(`/packages/${name}/pages/hold/index.wxml`);
    return true;
  } catch {
    return false;
  }
}

function createEnsurePacks(host) {
  const done = new Set();
  const via = new Map();
  const inflight = new Map();
  const opening = new Map();
  let active = 0;
  const queue = [];
  let pageChain = Promise.resolve();

  // 静默期：正在开占位页，或者刚返回、尾巴还没走完。
  let quietDepth = 0;
  let quietSince = 0;
  let quietUntil = 0;

  function quietLeadMs() {
    const value = globalThis.__LEXI_QUIET_LEAD_MS__;
    return typeof value === "number" && value >= 0 ? value : QUIET_LEAD_MS;
  }

  function quietTailMs() {
    const value = globalThis.__LEXI_QUIET_TAIL_MS__;
    return typeof value === "number" && value >= 0 ? value : QUIET_TAIL_MS;
  }

  function quietOn() {
    if (quietDepth === 0) quietSince = Date.now();
    quietDepth += 1;
  }

  // 每一次真正开页都刷新一次起点：QUIET_MAX_MS 限的是「单次开页卡住多久」，
  // 不是「这一批总共多久」—— 一批十几个包串行开，本来就要好几秒。
  function quietTouch() {
    quietSince = Date.now();
  }

  function quietOff() {
    quietDepth = Math.max(0, quietDepth - 1);
    if (quietDepth === 0) quietUntil = Date.now() + quietTailMs();
  }

  function quietMaxMs() {
    const value = globalThis.__LEXI_QUIET_MAX_MS__;
    return typeof value === "number" && value >= 0 ? value : QUIET_MAX_MS;
  }

  function isQuiet() {
    if (quietDepth > 0) return Date.now() - quietSince < quietMaxMs();
    return Date.now() < quietUntil;
  }

  function pump() {
    while (active < 3 && queue.length) queue.shift()();
  }

  function markDone(name, how) {
    done.add(name);
    via.set(name, how);
  }

  function openHoldPage(name) {
    return new Promise((resolve) => {
      if (!host || typeof host.navigateTo !== "function") {
        resolve(false);
        return;
      }
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        if (globalThis.__LEXI_PACK_PAGE_BACK__ === onBack) globalThis.__LEXI_PACK_PAGE_BACK__ = null;
        // 返回也是一次进展：刷新起点，免得「这一批总共多久」被算进单次上限。
        quietTouch();
        resolve(ok);
      };
      const onBack = (ok) => finish(ok !== false);
      // 静默由 openHoldPageQueued 在「请求」那一刻挂上，这里只刷新起点，不能再 quietOn ——
      // 重复计数会让深度只增不减，游戏页永远停在纯色上。
      globalThis.__LEXI_PACK_PAGE_BACK__ = onBack;
      const go = () => {
        if (settled) return;
        quietTouch();
        try {
          host.navigateTo({
            url: `/packages/${name}/pages/hold/index`,
            fail() {
              finish(false);
            },
          });
        } catch {
          finish(false);
        }
      };
      const lead = quietLeadMs();
      if (lead > 0) setTimeout(go, lead);
      else go();
    });
  }

  function openHoldPageQueued(name) {
    // 静默从「请求开页」那一刻算起，不是从真正开页那一刻：开页走的是 pageChain 微任务链，
    // 而且一批往往要串行开好几个包 —— 任何一个缝隙里露出木牌，切换就看得出来。
    quietOn();
    const run = pageChain.then(() => openHoldPage(name));
    pageChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run.then(
      (value) => {
        quietOff();
        return value;
      },
      (error) => {
        quietOff();
        throw error;
      },
    );
  }

  function pageFailure(name) {
    const reason = `subpackage ${name} not preloaded: ${PAGE_ONLY}`;
    pushFailure(reason);
    return { name, ok: false, reason };
  }

  // 同一个包正在下载时，后来的人拿同一张票 —— 再开一次页就是多切一次屏。
  const pageInflight = new Map();

  // ── 不用开页的下载通道 ────────────────────────────────────────────────
  // 开占位页是唯一的下载通道时，每下一个包就是一次页面切换，而切换动画关不掉。
  // 这两条通道都不切页，载入画面可以一直留在屏幕上：
  //   wx.preloadSubpackage  基础库 2.27.3+；
  //   require.async         分包异步化，基础库 2.11.2+，引 packages/<name>/warm.js。
  // 两条都试过、文件仍读不到时才退回占位页。
  const viaCount = Object.create(null);

  function noteVia(how) {
    viaCount[how] = (viaCount[how] || 0) + 1;
  }

  function preloadPack(name) {
    return new Promise((resolve) => {
      if (!host || typeof host.preloadSubpackage !== "function") {
        resolve(false);
        return;
      }
      try {
        host.preloadSubpackage({
          name,
          success() {
            resolve(true);
          },
          fail() {
            resolve(false);
          },
        });
      } catch {
        resolve(false);
      }
    });
  }

  // 真机上用模块自己的 require.async；门禁里没有这个函数，用 __LEXI_REQUIRE_ASYNC__ 注入一个假的。
  function asyncRequire() {
    const req = typeof require === "function" ? require : null;
    if (req && typeof req.async === "function") return (path) => req.async(path);
    const injected = globalThis.__LEXI_REQUIRE_ASYNC__;
    return typeof injected === "function" ? (path) => injected(path) : null;
  }

  function asyncRequirePack(name) {
    return new Promise((resolve) => {
      const load = asyncRequire();
      if (!load) {
        resolve(false);
        return;
      }
      try {
        const pending = load(`../packages/${name}/warm.js`);
        if (!pending || typeof pending.then !== "function") {
          resolve(false);
          return;
        }
        pending.then(
          () => resolve(true),
          () => resolve(false),
        );
      } catch {
        resolve(false);
      }
    });
  }

  // 返回 null 表示「这两条通道都没成，得开页」。
  async function fetchWithoutPage(name) {
    if (packOnDevice(host, name)) {
      markDone(name, "file");
      noteVia("file");
      return { name, ok: true, via: "file", file: resourcesReady(host, name) };
    }
    if (await preloadPack(name)) {
      if (packOnDevice(host, name)) {
        markDone(name, "preload");
        noteVia("preload");
        return { name, ok: true, via: "preload", file: resourcesReady(host, name) };
      }
    }
    if (await asyncRequirePack(name)) {
      if (packOnDevice(host, name)) {
        markDone(name, "async");
        noteVia("async");
        return { name, ok: true, via: "async", file: resourcesReady(host, name) };
      }
    }
    return null;
  }

  // 这台设备上有没有「不切页就能下载」的通道。
  function hasPageFreeChannel() {
    return Boolean(host && typeof host.preloadSubpackage === "function") || Boolean(asyncRequire());
  }

  function openAndMark(name) {
    if (via.get(name) === "page" && done.has(name)) return Promise.resolve({ name, ok: true, cached: true, via: "page" });
    if (pageInflight.has(name)) return pageInflight.get(name);
    // 原来：不管包在不在设备上都开一次占位页。
    // 现在：先走不用开页的通道（已在设备上 / preloadSubpackage / require.async），都不成才开占位页。
    // 为什么：开占位页是**一次真实的页面切换**，滑入滑出的动画关不掉；
    //       能不切页就把包下下来，载入画面就不用在下载期间让位给纯色。
    //
    // 静默必须从「请求」这一刻就挂上，而且要同步挂：只有这条路能开页时，
    // 第一帧就该是纯色 —— 否则木牌会先露一脸再消失。
    // 有不切页的通道时不在这里挂：那条路走通就根本不用静默，载入画面可以一直在。
    const early = !hasPageFreeChannel() && !packOnDevice(host, name);
    if (early) quietOn();
    const settle = () => {
      if (early) quietOff();
      pageInflight.delete(name);
    };
    const task = fetchWithoutPage(name).then((row) => {
      if (row) {
        settle();
        return row;
      }
      return openHoldPageQueued(name).then((opened) => {
        if (!opened) {
          settle();
          return pageFailure(name);
        }
        // 页面已经打开并返回。这就是这台机器下载分包的方式。
        // 样例文件仍读不到时（预览包丢掉了 webp）也记成已进入，避免来回跳页。
        markDone(name, "page");
        noteVia("page");
        const out = { name, ok: true, via: "page", file: resourcesReady(host, name) };
        settle();
        return out;
      });
    });
    pageInflight.set(name, task);
    return task;
  }

  function settleLoad(name) {
    if (done.has(name)) return Promise.resolve({ name, ok: true, cached: true, via: via.get(name) || "load" });
    if (inflight.has(name)) return inflight.get(name);
    const task = new Promise((resolve) => {
      queue.push(() => {
        active += 1;
        const finish = (row) => {
          active -= 1;
          if (!row.ok) inflight.delete(name);
          pump();
          resolve(row);
        };
        if (!host || typeof host.loadSubpackage !== "function") {
          const reason = `subpackage ${name} failed: wx.loadSubpackage is not available`;
          pushFailure(reason);
          finish({ name, ok: false, reason });
          return;
        }
        try {
          host.loadSubpackage({
            name,
            success() {
              if (resourcesReady(host, name)) {
                markDone(name, "load");
                finish({ name, ok: true, via: "load" });
                return;
              }
              // 下载回调到了，包内文件仍不可读。留给 expose 去打开占位页，这里先不要刷红字。
              finish({ name, ok: false, loaded: true, reason: `subpackage ${name} not preloaded: ${PAGE_ONLY}` });
            },
            fail(err) {
              const reason = `subpackage ${name} failed: ${err && err.errMsg ? err.errMsg : "loadSubpackage failed"}`;
              finish({ name, ok: false, reason });
            },
          });
        } catch (err) {
          const reason = `subpackage ${name} failed: ${err && err.message ? err.message : "loadSubpackage failed"}`;
          finish({ name, ok: false, reason });
        }
      });
      pump();
    });
    inflight.set(name, task);
    return task;
  }

  function exposeOne(name) {
    // via 为 "file" 的包已经在设备上，再走一遍 loadSubpackage / 占位页只会白闪一次。
    const how = via.get(name);
    if ((how === "page" || how === "file") && done.has(name)) return Promise.resolve({ name, ok: true, cached: true, via: how });
    if (opening.has(name)) return opening.get(name);
    const task = settleLoad(name)
      .then(() => {
        if (done.has(name) && resourcesReady(host, name)) return { name, ok: true, cached: true, via: via.get(name) || "load" };
        return openAndMark(name);
      })
      .then((row) => {
        if (!row.ok) opening.delete(name);
        return row;
      });
    opening.set(name, task);
    return task;
  }

  function ensurePacks(names) {
    const list = uniqueNames(names);
    // 原来：API 缺失时往状态带推一条红字。
    // 现在：只记一条能力说明（__LEXI_PACK_NOTE__），不再上红字。
    // 为什么：真机红字实测就是这一条，而它把真正要看的 image decode failed 挡住了；
    //        preloadRule 仍然会把启动要的三个分包装好，缺这个 API 不影响能读到图。
    if (!host || typeof host.loadSubpackage !== "function") {
      if (list.length) pushNote("subpackage preload unavailable: wx.loadSubpackage is missing");
      // 真机复盘（诊断行 ls=u）：这台手机上 wx.loadSubpackage 不是函数，而 preloadRule 只装
      // art-ui / art-world / fonts —— art-json 根本不在里面。
      // 原来这里直接返回 ok:false，等于把占位页那条唯一还能下载分包的通道也关掉了：
      // 只有 expose() 会开占位页，而 expose 只由 awaitPacks 调，awaitPacks 又只在 gateActive() 时走。
      // 于是 art-json 永远下不来 → 村庄页一直 asset text missing: places.json，且没有美术。
      // 现在：没有 loadSubpackage 但有 navigateTo 时，改走占位页。
      if (host && typeof host.navigateTo === "function") return Promise.all(list.map((name) => openAndMark(name)));
      return Promise.all(list.map((name) => Promise.resolve({ name, ok: false, reason: "loadSubpackage missing" })));
    }
    return Promise.all(list.map(settleLoad));
  }

  // 原来：done 写在 return 后面，调用方永远拿不到。
  // 现在：挂在函数上。true 表示这个分包的资源已经可以读，或者已经打开过它的占位页。
  // 游戏页问它：现在是不是页面切换期间？是就只铺纯色，木牌和叶子都不画。
  ensurePacks.quiet = isQuiet;
  ensurePacks.quietMaxMs = quietMaxMs;
  // 只能靠开占位页下载（没有 wx.loadSubpackage）。这种设备上每下一个包就是一次页面切换，
  // 切换动画又关不掉 —— 游戏页据此在冷启动一次性排完全部分包，而不是按场景分散着开。
  ensurePacks.pageOnly = !host || typeof host.loadSubpackage !== "function";
  ensurePacks.all = ALL_PACKS;
  // 诊断用：每个包最后走了哪条通道，以及这台设备上有哪些通道。
  ensurePacks.viaCount = () => Object.assign({}, viaCount);
  ensurePacks.channels = () => ({
    load: Boolean(host && typeof host.loadSubpackage === "function"),
    preload: Boolean(host && typeof host.preloadSubpackage === "function"),
    async: Boolean(asyncRequire()),
    page: Boolean(host && typeof host.navigateTo === "function"),
  });
  ensurePacks.done = (name) => done.has(name);
  ensurePacks.via = (name) => via.get(name) || "";
  ensurePacks.expose = (names) => {
    const list = uniqueNames(names);
    if (!host || typeof host.loadSubpackage !== "function") {
      return Promise.all(list.map((name) => openAndMark(name)));
    }
    return Promise.all(list.map(exposeOne));
  };
  // 解码失败时再进一次占位页。已经走过页面的分包不重复跳；已经在设备上的（via "file"）也不跳 ——
  // 再开一次页不会让读不到的图变得能读到，只会多闪一下。
  ensurePacks.reenter = (names) => {
    const list = uniqueNames(names).filter((name) => via.get(name) !== "page" && via.get(name) !== "file");
    return list.reduce((chain, name) => chain.then((rows) => openAndMark(name).then((row) => rows.concat([row]))), Promise.resolve([]));
  };
  return ensurePacks;
}

module.exports = { BOOT_PACKS, ALL_PACKS, createEnsurePacks, PAGE_ONLY };
