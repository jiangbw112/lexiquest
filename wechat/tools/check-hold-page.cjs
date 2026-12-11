/**
 * 占位页门禁：真机反馈「载入时整个屏幕不停切入」。
 *
 * 没有 wx.loadSubpackage 的手机上，开一次占位页 = 一次真实的页面切换，而滑入滑出的动画
 * 没有 API 能关掉（wx.navigateTo / wx.navigateBack 的官方参数里都没有 animationType）。
 * 所以两边必须同时是同一块纯色，切换才看不出来。这条门禁钉六件事：
 *   1. 已经在设备上的分包不许再开页（preloadRule 装好的启动三包必须一次都不跳）；
 *   2. 冷启动一次性排完全部分包：每个不在设备上的包恰好开一次页，而且整个下载期只进一次静默
 *      —— 中间只要有一帧退出静默，木牌就回来一次（真机反馈：反复出现又消失）；
 *   3. 开页前必须先进入静默期，并且真的等了几帧才开页（否则游戏页还画着木牌就滑进来了）；
 *   4. 一批开完之后静默必须结束（深度只增不减会让游戏页永远停在纯色上）；
 *   5. 静默期间游戏页只铺纯色 —— 不画等待画面、不画状态带、不出热区和文字；
 *   6. 占位页自己只有一块纯色 #fff6e2，没有 canvas，onReady 立刻返回。
 *
 * 不是开发者工具，不是真机。
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const plan = require(path.join(root, "packages/asset-plan.js"));
const packed = require(path.join(root, "packages/art-index.js"));

const QUIET_FILL = "#fff6e2";

function freshModules() {
  for (const rel of ["pages/game/port.js", "platform/subpackages.js", "platform/hold-page.js"]) {
    delete require.cache[require.resolve(path.join(root, rel))];
  }
}

function packsOf(urls) {
  const names = [];
  for (const url of urls || []) {
    const rel = packed[url];
    if (!rel) continue;
    const name = String(rel).split("/")[1] || "";
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

// 这台手机：没有 loadSubpackage，只有 navigateTo + 文件系统。readable 里的包已经在设备上。
function fakePhone(readableNames, options) {
  freshModules();
  const opts = options || {};
  const opened = [];
  const openedAt = [];
  const readable = new Set(readableNames || []);
  const host = {
    navigateTo(navOptions) {
      const url = String(navOptions.url || "");
      opened.push(url);
      openedAt.push(Date.now());
      readable.add(url.split("/")[2] || "");
      if (opts.holdOpen) return;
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
        readFileSync: () => "",
        readFile(readOptions) {
          if (readOptions && typeof readOptions.fail === "function") readOptions.fail({ errMsg: "readFile:fail" });
        },
      };
    },
    getStorageSync: () => undefined,
    setStorageSync: () => {},
  };
  globalThis.wx = host;
  globalThis.__LEXI_SUBPACKAGE__ = [];
  globalThis.__LEXI_PACK_NOTE__ = [];
  globalThis.__LEXI_IMAGE_BITMAPS__ = {};
  globalThis.__LEXI_IMAGE_REQUESTS__ = [];
  globalThis.__LEXI_IMAGE_ERROR__ = "";
  // 解码重试的间隔和超时按门禁调小，否则这一页的定时器会把进程挂住几分钟。
  globalThis.__LEXI_RETRY_GAP__ = 20;
  globalThis.__LEXI_DECODE_TIMEOUT__ = 40;
  globalThis.__LEXI_MAX_TRIES__ = 2;
  delete globalThis.__LEXI_QUIET_MAX_MS__;
  if (typeof opts.max === "number") globalThis.__LEXI_QUIET_MAX_MS__ = opts.max;
  if (typeof opts.lead === "number") globalThis.__LEXI_QUIET_LEAD_MS__ = opts.lead;
  if (typeof opts.tail === "number") globalThis.__LEXI_QUIET_TAIL_MS__ = opts.tail;
  const { createEnsurePacks, BOOT_PACKS } = require(path.join(root, "platform/subpackages.js"));
  const ensure = createEnsurePacks(host);
  globalThis.__LEXI_ENSURE_PACKS__ = ensure;
  return { host, opened, openedAt, readable, ensure, BOOT_PACKS };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function drain(steps) {
  for (let i = 0; i < steps; i += 1) await Promise.resolve();
}

// ── 1. 已经在设备上的包不许开页 ────────────────────────────────────────
async function alreadyOnDevice() {
  const phone = fakePhone(["art-ui", "art-world", "fonts"], { lead: 0, tail: 0 });
  const rows = await phone.ensure(phone.BOOT_PACKS);
  assert.strictEqual(phone.opened.length, 0, `启动三包已经在设备上，却开了 ${phone.opened.length} 次占位页：${phone.opened.join(",")}`);
  for (const name of phone.BOOT_PACKS) {
    assert.strictEqual(phone.ensure.done(name), true, `${name} 没被记成完成`);
    assert.strictEqual(phone.ensure.via(name), "file", `${name} 的来源应是 file，实际 ${phone.ensure.via(name)}`);
  }
  assert.ok(rows.every((row) => row.ok), "启动三包应该都 ok");

  // 没在设备上的包照旧要开页，而且只开一次。
  const before = phone.opened.length;
  const json = await phone.ensure(["art-json"]);
  assert.strictEqual(json[0].ok, true, "art-json 没下下来");
  assert.strictEqual(json[0].via, "page", "art-json 必须走占位页");
  assert.strictEqual(phone.opened.length, before + 1, "art-json 应该只开一次占位页");
  await phone.ensure(["art-json"]);
  assert.strictEqual(phone.opened.length, before + 1, "第二次 ensure(art-json) 又开了一次页");
  await phone.ensure.expose(["art-json"]);
  assert.strictEqual(phone.opened.length, before + 1, "expose 又开了一次页");
  // via 是 file 的包，解码失败时也不许再跳页。
  const reentered = await phone.ensure.reenter(["art-ui"]);
  assert.deepStrictEqual(reentered, [], "已经在设备上的包不该被 reenter 打开占位页");
  assert.strictEqual(phone.opened.length, before + 1, "reenter 又开了一次页");
}

// ── 2. 冷启动一次排完，整个下载期只进一次静默 ─────────────────────────
// 真机反馈：木牌反复出现又消失。原因不是动画，是下载被拆成很多批（boot 一批、profiles 一批……），
// 每一批之间静默期结束、木牌回来一次。改成冷启动一次性排完全部分包后，
// 这里钉住三件事：每个包恰好开一次页、下载期间一帧都不许退出静默、下完必须退出静默。
async function warmBurstIsOneQuietWindow() {
  const onDevice = ["art-ui", "art-world", "fonts"];
  const phone = fakePhone(onDevice, { lead: 0, tail: 0 });
  const { attach } = require(path.join(root, "pages/game/port.js"));
  const canvas = {
    width: 844,
    height: 390,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
    addEventListener() {},
    createImage: () => ({ set src(v) {}, onload: null, onerror: null }),
  };
  attach(canvas, { w: 844, h: 390 });

  const all = require(path.join(root, "packages/subpackage-names.js"));
  const missing = all.filter((name) => !onDevice.includes(name));
  assert.ok(missing.length >= 15, `不在设备上的包只有 ${missing.length} 个，用例没意义`);

  const samples = [];
  let settled = false;
  for (let i = 0; i < 8000 && !settled; i += 1) {
    const allDone = missing.every((name) => phone.ensure.done(name));
    samples.push({ quiet: phone.ensure.quiet(), allDone });
    settled = allDone;
    if (!settled) await wait(1);
  }
  assert.ok(settled, `冷启动没把全部分包下完，还差：${missing.filter((name) => !phone.ensure.done(name)).join(",")}`);

  // 每个不在设备上的包恰好开一次页 —— 场景链再来要同一个包时不许重复开。
  for (const name of missing) {
    const times = phone.opened.filter((url) => url.includes(`/packages/${name}/`)).length;
    assert.strictEqual(times, 1, `${name} 开了 ${times} 次页，应该恰好 1 次`);
  }
  for (const name of onDevice) {
    assert.ok(!phone.opened.some((url) => url.includes(`/packages/${name}/`)), `${name} 已经在设备上，却开了占位页`);
  }

  // 第一帧就该静默：冷启动一开始就在下载，木牌不该先露一脸再消失。
  assert.strictEqual(samples[0].quiet, true, "第一帧没有静默 —— 木牌会先出现一次再消失");
  // 从第一次静默到全部下完，中间一帧都不许退出静默。
  const gaps = samples.filter((item) => !item.allDone && !item.quiet);
  assert.strictEqual(gaps.length, 0, `下载期间退出了 ${gaps.length} 次静默 —— 木牌每回来一次就是一次闪`);

  // 下完之后静默必须结束，否则游戏页永远停在纯色上。
  await drain(8);
  await wait(5);
  assert.strictEqual(phone.ensure.quiet(), false, "全部分包都下完了，静默期却没结束 —— 游戏页会永远停在纯色上");
  console.log(`cold start opens every missing pack exactly once: ${phone.opened.length}`);
}

// ── 3. 开页前先静默，而且真的等了几帧 ─────────────────────────────────
async function quietLeadsTheOpen() {
  // 占位页一直不返回：这样静默期不会在开页前就结束。
  // 单次开页卡住的上限按门禁调小（真机是 20000ms），否则这条用例要等 20 秒。
  const phone = fakePhone(["art-ui", "art-world", "fonts"], { lead: 60, tail: 0, max: 300, holdOpen: true });
  assert.strictEqual(phone.ensure.quiet(), false, "还没开页就不该静默");

  const startedAt = Date.now();
  const pending = phone.ensure(["art-json"]);
  // 同一拍里：已经静默，但页还没开。
  assert.strictEqual(phone.ensure.quiet(), true, "发起开页的同一拍就该进入静默期 —— 游戏页要时间把木牌换成纯色");
  assert.strictEqual(phone.opened.length, 0, "静默期还没开始就开页了");
  await wait(20);
  assert.strictEqual(phone.opened.length, 0, "静默延迟还没走完就开页了 —— 游戏页来不及铺纯色");
  await wait(80);
  assert.strictEqual(phone.opened.length, 1, "静默延迟走完后应该开页");
  const lead = phone.openedAt[0] - startedAt;
  assert.ok(lead >= 55, `开页前只留了 ${lead}ms，不够游戏页铺纯色`);

  // 兜底必须按「单次开页卡住多久」算，而且要比一次正常下载长：
  // 原来写死 4000ms，真机上慢网下一个 1.9MB 的包就会把它超时掉，木牌在下载中途回来一次。
  await wait(420);
  assert.strictEqual(phone.ensure.quiet(), false, "占位页一直不返回，静默期却没有兜底 —— 游戏页会永远停在纯色上");
  // 收尾：让它返回，别把后面的用例挂在 pending 上。
  const back = globalThis.__LEXI_PACK_PAGE_BACK__;
  if (typeof back === "function") back(true);
  await pending;
}

// ── 3b. 一批开完之后静默必须结束 ─────────────────────────────────────
// 写这条是因为实现时真的漏过：openHoldPageQueued 和 openHoldPage 各 quietOn 了一次，
// 每次开页 +2、只 -1，深度只增不减 —— 游戏页会永远停在纯色上，一个场景都出不来。
async function quietEndsWhenOpensSettle() {
  const phone = fakePhone(["art-ui", "art-world", "fonts"], { lead: 0, tail: 0 });
  const names = ["art-json", "art-extra-16", "art-extra-17", "art-extra-10", "art-extra-15"];
  const rows = await phone.ensure(names);
  assert.ok(rows.every((row) => row.ok), `这一批没全下来：${JSON.stringify(rows)}`);
  assert.strictEqual(phone.opened.length, names.length, `应该开 ${names.length} 次页，实际 ${phone.opened.length}`);
  await drain(8);
  assert.strictEqual(phone.ensure.quiet(), false, `${names.length} 个包都开完了，静默期却没结束 —— 深度只增不减，游戏页会永远停在纯色上`);
  // 再请求一次已经就绪的包：不该重新进入静默（否则说明深度没回到 0）。
  await phone.ensure(["art-json"]);
  await drain(4);
  assert.strictEqual(phone.ensure.quiet(), false, "重复请求已就绪的包又进入了静默期 —— 深度没回到 0");
}

// ── 4. 静默期间游戏页只铺纯色 ─────────────────────────────────────────
function recordingCtx() {
  const ops = [];
  const noop = () => {};
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineJoin: "",
    lineCap: "",
    font: "",
    textAlign: "",
    textBaseline: "",
    fillRect(x, y, w, h) { ops.push({ op: "fillRect", x, y, w, h, fill: this.fillStyle }); },
    fillText(text, x, y) { ops.push({ op: "fillText", text: String(text), x, y }); },
    drawImage() { ops.push({ op: "drawImage" }); },
    save: noop,
    restore: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arcTo: noop,
    arc: noop,
    bezierCurveTo: noop,
    fill: noop,
    stroke: noop,
    translate(x, y) { ops.push({ op: "translate", x, y }); },
    createRadialGradient: () => { ops.push({ op: "gradient" }); return { addColorStop: noop }; },
  };
  return { ctx, ops };
}

async function quietPaintsOnlyFlat() {
  // 占位页不返回：整个期间都该是纯色。
  const phone = fakePhone(["art-ui", "art-world", "fonts"], { lead: 0, tail: 0, holdOpen: true });
  const { attach } = require(path.join(root, "pages/game/port.js"));
  const canvas = {
    width: 844,
    height: 390,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
    addEventListener() {},
    createImage: () => ({ set src(v) {}, onload: null, onerror: null }),
  };
  const port = attach(canvas, { w: 844, h: 390 });
  await drain(8);
  const pending = phone.ensure(["art-json"]);
  assert.strictEqual(phone.ensure.quiet(), true, "开页期间必须静默");

  const bag = recordingCtx();
  const shown = port.paint(bag.ctx, { w: 844, h: 390 });
  const rects = bag.ops.filter((item) => item.op === "fillRect");
  assert.strictEqual(bag.ops.length, rects.length, `静默期除了铺底色还画了别的：${bag.ops.map((item) => item.op).join(",")}`);
  assert.strictEqual(rects.length, 1, `静默期应该只铺一层底色，实际 ${rects.length} 个矩形`);
  assert.strictEqual(rects[0].fill, QUIET_FILL, `静默期底色是 ${rects[0].fill}，必须和占位页一致（${QUIET_FILL}）`);
  assert.ok(rects[0].x === 0 && rects[0].y === 0 && rects[0].w === 844 && rects[0].h === 390, "静默期底色没有铺满");
  // 契约：静默期没有热区、没有文字。
  assert.deepStrictEqual(shown.hits, [], "静默期不该有热区");
  assert.deepStrictEqual(shown.texts, [], "静默期不该有文字");
  // 静默期不接指针：整屏正在滑，点了只会点到不存在的东西上。
  assert.deepStrictEqual(port.press(400, 200, { w: 844, h: 390 }), [], "静默期不该响应触摸");

  // 收尾。
  const back = globalThis.__LEXI_PACK_PAGE_BACK__;
  if (typeof back === "function") back(true);
  await pending;
  await drain(8);
}

// ── 4b. 有不切页的通道时，一次页都不开，静默一次都不进 ────────────────
// 真机反馈：下载期间屏幕是一块空白米黄色，希望木牌留在加载过程里。
// 开页必然切屏、动画又关不掉，所以只有「不切页就能下载」的通道能两全：
//   wx.preloadSubpackage（2.27.3+）和分包异步化 require.async（2.11.2+）。
// 这两条通道走通时，一次占位页都不许开，静默期也不许进 —— 木牌和叶子可以一直在屏幕上。
async function pageFreeChannelsNeverFlip() {
  const onDevice = ["art-ui", "art-world", "fonts"];
  const names = ["art-json", "art-extra-16"];

  // wx.preloadSubpackage
  const preloadPhone = fakePhone(onDevice, { lead: 0, tail: 0 });
  preloadPhone.host.preloadSubpackage = (opts) => {
    preloadPhone.readable.add(opts.name);
    setTimeout(() => opts.success && opts.success(), 0);
  };
  assert.strictEqual(preloadPhone.ensure.channels().preload, true, "门禁桩没把 preloadSubpackage 报出来");
  const preloadRows = await preloadPhone.ensure(names);
  assert.ok(preloadRows.every((row) => row.ok && row.via === "preload"), `preloadSubpackage 应该走通：${JSON.stringify(preloadRows)}`);
  assert.strictEqual(preloadPhone.opened.length, 0, `有 preloadSubpackage 却开了 ${preloadPhone.opened.length} 次页`);
  assert.strictEqual(preloadPhone.ensure.quiet(), false, "全程没开页，静默期不该进 —— 木牌要一直留在屏幕上");

  // 分包异步化 require.async
  const asyncPhone = fakePhone(onDevice, { lead: 0, tail: 0 });
  const seen = [];
  globalThis.__LEXI_REQUIRE_ASYNC__ = (target) => {
    seen.push(String(target));
    asyncPhone.readable.add(String(target).split("/")[2] || "");
    return Promise.resolve(true);
  };
  try {
    assert.strictEqual(asyncPhone.ensure.channels().async, true, "门禁桩没把 require.async 报出来");
    const rows = await asyncPhone.ensure(names);
    assert.ok(rows.every((row) => row.ok && row.via === "async"), `require.async 应该走通：${JSON.stringify(rows)}`);
    assert.strictEqual(asyncPhone.opened.length, 0, `有 require.async 却开了 ${asyncPhone.opened.length} 次页`);
    assert.strictEqual(asyncPhone.ensure.quiet(), false, "全程没开页，静默期不该进");
    for (const name of names) {
      assert.ok(seen.some((item) => item.includes(`/packages/${name}/warm.js`)), `${name} 没有用 warm.js 作为异步入口：${seen.join(",")}`);
    }
  } finally {
    delete globalThis.__LEXI_REQUIRE_ASYNC__;
  }

  // 通道存在但包仍读不到：必须退回占位页，而且照常静默。
  const broken = fakePhone(onDevice, { lead: 0, tail: 0 });
  broken.host.preloadSubpackage = (opts) => {
    setTimeout(() => opts.success && opts.success(), 0);
  };
  const brokenRows = await broken.ensure(["art-json"]);
  assert.strictEqual(brokenRows[0].via, "page", `通道没把包挂上时应该退回占位页，实际 ${brokenRows[0].via}`);
  assert.strictEqual(broken.opened.length, 1, "退回占位页时应该开一次页");
}

// ── 4c. 静默兜底必须比一次正常下载长 ─────────────────────────────────
// 写这条是因为真机上「黑框还是多次」：兜底原来写死 4000ms，慢网下一个 1.9MB 的包
// 就能把它超时掉，木牌在下载中途回来一次。
function quietCapOutlastsASlowDownload() {
  const phone = fakePhone(["art-ui", "art-world", "fonts"], { lead: 0, tail: 0 });
  const cap = phone.ensure.quietMaxMs();
  assert.ok(cap >= 15000, `静默兜底只有 ${cap}ms：慢网下一个 1.9MB 的包会把它超时掉，木牌会在下载中途回来`);
}

// ── 5. 占位页只有一块纯色，没有 canvas，onReady 立刻返回 ───────────────
function holdPageIsPlain() {
  freshModules();
  const { createHoldPage } = require(path.join(root, "platform/hold-page.js"));
  const backs = [];
  let notified = 0;
  globalThis.wx = {
    navigateBack(backOptions) { backs.push(backOptions.delta); },
  };
  globalThis.getCurrentPages = () => [{ route: "pages/game/index" }, { route: "packages/art-ui/pages/hold/index" }];
  globalThis.__LEXI_PACK_PAGE_BACK__ = () => { notified += 1; };

  const config = createHoldPage();
  config.onReady.call({});
  assert.deepStrictEqual(backs, [1], "占位页 onReady 必须立刻返回 —— 这一页多停一帧，切换就多露一帧");
  assert.strictEqual(notified, 0, "navigateBack 要等卸载后才通知等待方");

  // notifyBack 触发一次就把回调清空，所以每个用例都要重新挂一个。
  const arm = () => { globalThis.__LEXI_PACK_PAGE_BACK__ = () => { notified += 1; }; };

  // 没有 navigateBack：直接通知，不能把分包卡在这一页。
  const bare = createHoldPage();
  const notifiedBefore = notified;
  arm();
  globalThis.wx = {};
  bare.onReady.call({});
  assert.strictEqual(notified, notifiedBefore + 1, "没有 navigateBack 时应该直接通知等待方");

  // 栈深为 1：不能 navigateBack（会退出小程序），直接通知。
  globalThis.wx = { navigateBack(backOptions) { backs.push(backOptions.delta); } };
  globalThis.getCurrentPages = () => [{ route: "packages/art-ui/pages/hold/index" }];
  const notifiedRoot = notified;
  const backsRoot = backs.length;
  arm();
  createHoldPage().onReady.call({});
  assert.strictEqual(backs.length, backsRoot, "栈深为 1 时不该 navigateBack");
  assert.strictEqual(notified, notifiedRoot + 1, "栈深为 1 时应该直接通知等待方");

  // 读不到栈：仍试一次返回。
  globalThis.getCurrentPages = () => [];
  const backsBlind = backs.length;
  arm();
  createHoldPage().onReady.call({});
  assert.strictEqual(backs.length, backsBlind + 1, "读不到页面栈时仍应该试一次返回");
  assert.strictEqual(notified, notifiedRoot + 1, "navigateBack 成功时不该提前通知 —— 要等卸载");

  delete globalThis.wx;
  delete globalThis.getCurrentPages;
  delete globalThis.__LEXI_PACK_PAGE_BACK__;
}

// ── 6. 21 个包的占位页都是同一块纯色，没有 canvas ─────────────────────
function everyPackIsPlain() {
  const dirs = fs.readdirSync(path.join(root, "packages")).map((name) => path.join(root, "packages", name, "pages/hold"));
  const holds = dirs.filter((dir) => fs.existsSync(path.join(dir, "index.wxml")));
  assert.ok(holds.length >= 20, `只找到 ${holds.length} 个占位页`);
  const seen = new Set();
  for (const dir of holds) {
    const wxml = fs.readFileSync(path.join(dir, "index.wxml"), "utf8");
    const wxss = fs.readFileSync(path.join(dir, "index.wxss"), "utf8");
    assert.ok(!/<canvas/.test(wxml), `${dir} 的 wxml 还有 canvas —— 画了东西，切换就看得出来`);
    assert.ok(wxss.includes(QUIET_FILL), `${dir} 的 wxss 底色不是 ${QUIET_FILL}`);
    assert.ok(!/gradient/.test(wxss), `${dir} 的 wxss 还有渐变 —— 渐变滑过纯色看得出来`);
    seen.add(`${wxml} ${wxss}`);
  }
  assert.strictEqual(seen.size, 1, `${holds.length} 个占位页不是同一份 wxml/wxss`);
  console.log(`hold pages plain: ${holds.length}`);
}

(async () => {
  await alreadyOnDevice();
  await warmBurstIsOneQuietWindow();
  await quietLeadsTheOpen();
  await quietEndsWhenOpensSettle();
  await pageFreeChannelsNeverFlip();
  quietCapOutlastsASlowDownload();
  await quietPaintsOnlyFlat();
  holdPageIsPlain();
  everyPackIsPlain();
  console.log("hold page gate: packs on device never flip, page-free channels never open a page, cold start opens every missing pack once inside a single quiet window, quiet leads every open and ends when the burst settles, the game page paints only the flat fill while a page slides, and the hold page is that same flat fill");
  console.log("source: Node fake wx without loadSubpackage. Not WeChat DevTools, not a phone.");
  // port.js 的解码重试定时器还在排队，显式退出，别让门禁挂着。
  process.exit(0);
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
