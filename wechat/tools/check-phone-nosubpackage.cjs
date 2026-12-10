/**
 * 真机「ls=u」门禁：这台手机上 wx.loadSubpackage 不是函数。
 *
 * 证据（两张真机截图的诊断行）：ls=u，且
 *   截图 1：img=0/0 tex=7 fs=0/7 req=3   —— 一张图都没有
 *   截图 2：img=1/0 dr=1 tex=8 fs=0/7   —— 有一张画上去了，但 fs 还报 0/7
 * 同时红字是 asset text missing: assets/classes/v1.0/wreath/places.json（art-json 里的文件）。
 *
 * 原来两条链路同时是死的：
 *   1. gateActive() 只认 loadSubpackage → 恒 false → awaitPacks/expose/reenter 全都不走，
 *      而占位页（navigateTo → packages/<name>/pages/hold）才是这台机器唯一能下载分包的通道。
 *   2. ensurePacks() 在 loadSubpackage 缺失时直接返回 ok:false，占位页一次都不会开。
 *   3. preloadRule 只装 art-ui/art-world/fonts —— art-json 不在里面，所以 places.json 永远读不到。
 *
 * 这个门禁复刻那台手机：没有 loadSubpackage，只有 navigateTo + FileSystemManager。
 *
 * 断言：
 *   1. gateActive() 在这种宿主下必须为 true（有占位页就等于有下载能力）；
 *   2. ensure(art-json) 必须真的开占位页，并且返回 ok:true / via:"page"；
 *   3. 判死过的图，在文件落地之后必须复活（decodeFailed 原来永不清空）。
 *
 * 反向验证过：把 gateActive 改回只认 loadSubpackage，第 1 条失败；
 *            把 ensurePacks 的 navigateTo 兜底删掉，第 2 条失败。
 */
const assert = require("assert");
const path = require("path");

const root = path.join(__dirname, "..");

function freshPhone() {
  // 每次要一份新的模块状态：port.js / subpackages.js 都是页面代码，require 有缓存。
  for (const rel of ["pages/game/port.js", "platform/subpackages.js"]) {
    delete require.cache[require.resolve(path.join(root, rel))];
  }
  const opened = [];
  const readable = new Set();
  // frozen：占位页照常打开并返回，但分包里的文件仍读不到。
  // 用来复刻「分包还没落地 → 图片被判死」这个中间状态。
  const state = { frozen: false };
  const host = {
    // 关键：这台手机没有 loadSubpackage。
    navigateTo(options) {
      const url = String(options.url || "");
      opened.push(url);
      const name = url.split("/")[2] || "";
      if (!state.frozen) readable.add(name);
      setTimeout(() => {
        const back = globalThis.__LEXI_PACK_PAGE_BACK__;
        if (typeof back === "function") back(true);
      }, 0);
    },
    getFileSystemManager() {
      return {
        accessSync(file) {
          const name = String(file).split("/")[2] || "";
          if (!readable.has(name)) throw new Error("accessSync:fail file not found");
        },
        readFileSync() {
          return "";
        },
        readFile(options) {
          if (options && typeof options.fail === "function") options.fail({ errMsg: "readFile:fail no such file" });
        },
      };
    },
    getStorageSync: () => undefined,
    setStorageSync: () => {},
  };
  // 静默延迟和尾巴按门禁关掉：这条门禁只等 60ms，串行开页带延迟会超时。
  globalThis.__LEXI_QUIET_LEAD_MS__ = 0;
  globalThis.__LEXI_QUIET_TAIL_MS__ = 0;
  globalThis.wx = host;
  globalThis.__LEXI_SUBPACKAGE__ = [];
  globalThis.__LEXI_PACK_NOTE__ = [];
  globalThis.__LEXI_IMAGE_BITMAPS__ = {};
  globalThis.__LEXI_IMAGE_REQUESTS__ = [];
  globalThis.__LEXI_IMAGE_ERROR__ = "";
  const { createEnsurePacks } = require(path.join(root, "platform/subpackages.js"));
  globalThis.__LEXI_ENSURE_PACKS__ = createEnsurePacks(host);
  const { attach } = require(path.join(root, "pages/game/port.js"));
  return { host, opened, attach, state, readable };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  // 1) + 2) 没有 loadSubpackage 时，占位页这条路必须通。
  const phone = freshPhone();
  assert.strictEqual(typeof phone.host.loadSubpackage, "undefined", "门禁宿主不该有 loadSubpackage");
  const port = phone.attach({ width: 844, height: 390, getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }), addEventListener() {}, createImage: () => ({ set src(v) {}, onload: null, onerror: null }) }, { w: 844, h: 390 });
  assert.ok(port, "attach 没返回 port");

  const rows = await globalThis.__LEXI_ENSURE_PACKS__(["art-json"]);
  const row = rows[0];
  console.log(`ls=u ensure(art-json) -> ok=${row.ok} via=${row.via} holdPages=${phone.opened.length}`);
  assert.strictEqual(row.ok, true, "没有 loadSubpackage 时 art-json 仍然下不来 —— 村庄页会一直 asset text missing: places.json");
  assert.strictEqual(row.via, "page", "必须走占位页这条路");
  assert.ok(phone.opened.some((url) => url.includes("/packages/art-json/pages/hold/index")), `没打开 art-json 的占位页：${phone.opened.join(",")}`);
  assert.strictEqual(globalThis.__LEXI_ENSURE_PACKS__.done("art-json"), true, "占位页返回后 art-json 仍然不算就绪");
  assert.strictEqual(globalThis.__LEXI_SUBPACKAGE__.length, 0, `不该刷红字：${globalThis.__LEXI_SUBPACKAGE__.join(" | ")}`);

  // 1b) gateActive() 本身：没有 loadSubpackage 但有 navigateTo 时，必须算「有下载能力」。
  //     否则 armImages 会直接 return ensureAssets(...)，场景不等分包就开画，
  //     整条「等分包 → 开占位页 → 再开画」的链路全是关的（真机上就是有文字、没美术）。
  //     这条不能靠上面的 ensure() 断言盖住：ensure() 是直接调的，绕过 gateActive。
  const phone3 = freshPhone();
  const canvas3 = {
    width: 844,
    height: 390,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
    addEventListener() {},
    createImage: () => ({ onload: null, onerror: null, _src: "", set src(v) { this._src = String(v || ""); }, get src() { return this._src; } }),
  };
  const port3 = phone3.attach(canvas3, { w: 844, h: 390 });
  phone3.opened.length = 0;
  port3.armImages(canvas3);
  await wait(60);
  console.log(`gateActive -> armImages opened ${phone3.opened.length} hold pages: ${phone3.opened.join(",")}`);
  assert.ok(phone3.opened.length > 0, "gateActive() 在 ls=u 下是 false：armImages 不等分包，场景直接开画 → 有文字、没美术");

  // 3) 判死过的图，文件落地之后必须能复活。
  //    原来 decodeFailed 永不清空：试满 6 次（≈7s）就永久没有美术，
  //    而 art-ui 有 1.4MB，真机上 7 秒内下不完很常见。
  const packed = require(path.join(root, "packages/art-index.js"));
  const plan = require(path.join(root, "packages/asset-plan.js"));
  const SHIPPABLE = /\.(png|jpe?g|gif|svg)$/i;
  const shippableBase = (plan.base || []).filter((url) => SHIPPABLE.test(String(packed[url] || "")));
  assert.ok(shippableBase.length > 0, "启动包里一张可上传的图都没有，门禁失效");

  // 让 art-ui 先不可读，图片全部判死；然后把 art-ui 放出来，看它们能不能复活。
  const phone2 = freshPhone();
  phone2.opened.length = 0;
  phone2.state.frozen = true;
  const canvas2 = {
    width: 844,
    height: 390,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
    addEventListener() {},
    createImage() {
      const img = { onload: null, onerror: null, _src: "", set src(v) { this._src = String(v || ""); }, get src() { return this._src; } };
      return img;
    },
  };
  const port2 = phone2.attach(canvas2, { w: 844, h: 390 });
  globalThis.__LEXI_MAX_TRIES__ = 2;
  globalThis.__LEXI_RETRY_GAP__ = 10;
  globalThis.__LEXI_DECODE_TIMEOUT__ = 40;
  port2.armImages(canvas2);
  for (let round = 0; round < 12; round += 1) {
    await wait(60);
    port2.ensureAssets(shippableBase);
  }
  const deadBefore = globalThis.__LEXI_PACK_NOTE__.filter((line) => String(line).startsWith("image not on device:")).length;
  console.log(`before pack lands: notes=${deadBefore}`);
  assert.ok(deadBefore > 0, "文件不在设备上时一条备注都没有 —— 门禁没复刻出「判死」这个状态");

  // 分包落地：art-ui / art-world 里的文件现在读得到了。
  // 注意不能靠再开一次占位页 —— 冻结期间 openAndMark 已经把它们记成 done，
  // ensure() 会直接走 cached 分支不再开页。直接让文件可读即可。
  phone2.state.frozen = false;
  phone2.readable.add("art-ui");
  phone2.readable.add("art-world");
  // 走一帧 paint：reviveIfReadable + refreshProbe 都在 paint 开头。
  const ctx2 = { fillStyle: "", font: "", textBaseline: "", fillRect() {}, fillText() {}, save() {}, restore() {}, translate() {}, measureText: () => ({ width: 12 }), drawImage() {} };
  for (let round = 0; round < 6; round += 1) {
    await wait(120);
    port2.paint(ctx2, { w: 844, h: 390 });
  }
  const probe = globalThis.__LEXI_FS__ || {};
  console.log(`after pack lands: fs=${probe.ok}/${probe.total} missing=${(probe.missing || []).join(",")}`);
  assert.ok(probe.ok > 0, "占位页返回后 fs= 还是 0 —— 探针是启动快照，诊断行会骗人");
  assert.strictEqual(probe.total, shippableBase.length, `fs= 的分母和启动包对不上：${probe.total} vs ${shippableBase.length}`);

  console.log("phone ls=u gate: the hold page still downloads packs, and a dead image revives when its file lands");
  console.log("source: Node fake wx without loadSubpackage. Not WeChat DevTools, not a phone.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
