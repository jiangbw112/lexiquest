/**
 * 占位页门禁：真机反馈「载入时屏幕不停切换」。
 *
 * 没有 wx.loadSubpackage 的手机上，开一次占位页 = 一次真实的页面切换。冷启动原来要开十来个包，
 * 等待画面的木牌每开一次就消失一下。这条门禁钉三件事：
 *   1. 已经在设备上的分包不许再开页（preloadRule 装好的启动三包必须一次都不跳）；
 *   2. armImages 不为后面场景才用的分包抢跑；
 *   3. 占位页自己画同一套等待画面，画完再返回；画不出来、查不到画布、查询不回调时都必须在 400ms 内返回。
 *
 * 不是开发者工具，不是真机。
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const plan = require(path.join(root, "packages/asset-plan.js"));
const packed = require(path.join(root, "packages/art-index.js"));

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
function fakePhone(readableNames) {
  freshModules();
  const opened = [];
  const readable = new Set(readableNames || []);
  const host = {
    navigateTo(options) {
      const url = String(options.url || "");
      opened.push(url);
      readable.add(url.split("/")[2] || "");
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
        readFile(options) {
          if (options && typeof options.fail === "function") options.fail({ errMsg: "readFile:fail" });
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
  const { createEnsurePacks, BOOT_PACKS } = require(path.join(root, "platform/subpackages.js"));
  const ensure = createEnsurePacks(host);
  globalThis.__LEXI_ENSURE_PACKS__ = ensure;
  return { host, opened, ensure, BOOT_PACKS };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function drain(steps) {
  for (let i = 0; i < steps; i += 1) await Promise.resolve();
}

// ── 1. 已经在设备上的包不许开页 ────────────────────────────────────────
async function alreadyOnDevice() {
  const phone = fakePhone(["art-ui", "art-world", "fonts"]);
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

// ── 2. armImages 不为后面场景抢跑 ─────────────────────────────────────
async function noEagerArm() {
  const phone = fakePhone(["art-ui", "art-world", "fonts"]);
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

  // 盯住 armImages 这一调用本身。场景链（boot → 没有存档就转 profiles）自己会开页，
  // 那是应该的；这里只关心 armImages 有没有替后面的场景抢跑。
  const real = globalThis.__LEXI_ENSURE_PACKS__;
  const calls = [];
  const spy = (names) => {
    calls.push(names);
    return real(names);
  };
  spy.done = real.done;
  spy.via = real.via;
  spy.expose = real.expose;
  spy.reenter = real.reenter;
  globalThis.__LEXI_ENSURE_PACKS__ = spy;
  port.armImages(canvas);
  // 同一拍里断言：微任务还没跑，calls 里只可能有 armImages 自己发起的请求。
  globalThis.__LEXI_ENSURE_PACKS__ = real;
  assert.strictEqual(calls.length, 0, `armImages 抢跑了分包：${JSON.stringify(calls)}`);

  // 懒加载这条链仍然要通：boot 场景要、且还不在设备上的分包必须真的被打开过。
  await wait(120);
  await drain(8);
  const onDevice = ["art-ui", "art-world", "fonts"];
  const bootPacks = packsOf(plan.byScene.boot).filter((name) => !onDevice.includes(name));
  const missing = bootPacks.filter((name) => !phone.opened.some((url) => url.includes(`/packages/${name}/`)));
  assert.deepStrictEqual(missing, [], `boot 场景要的分包没有被打开：${missing.join(",")}`);
  console.log(`cold start hold pages after the scene chain settles: ${phone.opened.length}`);
}

// ── 3. 占位页画同一套等待画面，画完再返回，绝不卡住 ───────────────────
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
    setTransform: noop,
    fillRect(x, y, w, h) { ops.push({ op: "fillRect", x, y, w, h }); },
    fillText(text, x, y) { ops.push({ op: "fillText", text: String(text), x, y }); },
    drawImage: noop,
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
    createRadialGradient: () => ({ addColorStop: noop }),
  };
  return { ctx, ops };
}

function fakePage(options) {
  const canvas = { width: 0, height: 0, getContext: () => options.ctx };
  return {
    createSelectorQuery() {
      return {
        select(id) {
          assert.strictEqual(id, "#hold-canvas", `占位页查的是 ${id}`);
          return this;
        },
        fields() { return this; },
        exec(callback) {
          if (options.neverCallsBack) return;
          setTimeout(() => callback([{ node: canvas, width: 844, height: 390 }]), 0);
        },
      };
    },
    canvas,
  };
}

async function holdPagePaintsThenReturns() {
  freshModules();
  const { createHoldPage } = require(path.join(root, "platform/hold-page.js"));
  const backs = [];
  let notified = 0;
  globalThis.wx = {
    navigateBack(options) { backs.push(options.delta); },
    getWindowInfo: () => ({ pixelRatio: 2 }),
  };
  globalThis.getCurrentPages = () => [{ route: "pages/game/index" }, { route: "packages/art-ui/pages/hold/index" }];
  globalThis.__LEXI_PACK_PAGE_BACK__ = () => { notified += 1; };

  const bag = recordingCtx();
  const page = fakePage({ ctx: bag.ctx });
  const config = createHoldPage();
  config.onReady.call(page);
  assert.strictEqual(backs.length, 0, "占位页必须先画一帧再返回，同步返回等于什么都没画");
  await wait(60);
  assert.strictEqual(backs.length, 1, `画完一帧后应该返回一次，实际 ${backs.length} 次`);
  // 画的就是等待画面：底色 + 叶子（平移）+ 文字兜底。
  assert.ok(bag.ops.some((item) => item.op === "fillRect" && item.w === 844 && item.h === 390), "占位页没有铺满底色");
  const leaves = bag.ops.filter((item) => item.op === "translate").slice(-3);
  assert.strictEqual(leaves.length, 3, "占位页没有画三片叶子");
  assert.ok(bag.ops.some((item) => item.op === "fillText" && item.text === "载入中"), "字形图没到时占位页没有补文字 —— 会是一块空木牌");
  assert.strictEqual(page.canvas.width, 1688, "画布没有按 dpr 放大");
  assert.strictEqual(page.canvas.height, 780, "画布没有按 dpr 放大");

  // 画布查不到：立刻返回。
  const noNode = fakePage({ ctx: bag.ctx });
  noNode.createSelectorQuery = () => ({
    select() { return this; },
    fields() { return this; },
    exec(callback) { setTimeout(() => callback([null]), 0); },
  });
  const backsBefore = backs.length;
  createHoldPage().onReady.call(noNode);
  await wait(40);
  assert.strictEqual(backs.length, backsBefore + 1, "查不到画布时没有返回 —— 会把分包卡在这一页");

  // 查询一直不回调：400ms 兜底必须生效。
  const silent = fakePage({ ctx: bag.ctx, neverCallsBack: true });
  const backsBeforeSilent = backs.length;
  createHoldPage().onReady.call(silent);
  await wait(120);
  assert.strictEqual(backs.length, backsBeforeSilent, "兜底不该这么早触发");
  await wait(400);
  assert.strictEqual(backs.length, backsBeforeSilent + 1, "查询不回调时 400ms 兜底没有返回 —— 真机上会永远卡在占位页");

  // 没有 createSelectorQuery：立刻返回（check-subpackage-band 的桩就是这样）。
  const bare = createHoldPage();
  const backsBeforeBare = backs.length;
  bare.onReady();
  assert.strictEqual(backs.length, backsBeforeBare + 1, "没有查询接口时应该立刻返回");

  // 栈深为 1：不能 navigateBack（会退出小程序），直接通知。
  globalThis.getCurrentPages = () => [{ route: "packages/art-ui/pages/hold/index" }];
  const notifiedBefore = notified;
  const backsBeforeRoot = backs.length;
  createHoldPage().onReady.call(fakePage({ ctx: bag.ctx }));
  await wait(60);
  assert.strictEqual(backs.length, backsBeforeRoot, "栈深为 1 时不该 navigateBack");
  assert.strictEqual(notified, notifiedBefore + 1, "栈深为 1 时应该直接通知等待方");

  delete globalThis.wx;
  delete globalThis.getCurrentPages;
  delete globalThis.__LEXI_PACK_PAGE_BACK__;
}

// ── 4. 21 个包的占位页都要有那块 canvas ───────────────────────────────
function everyPackHasCanvas() {
  const dirs = fs.readdirSync(path.join(root, "packages")).map((name) => path.join(root, "packages", name, "pages/hold"));
  const holds = dirs.filter((dir) => fs.existsSync(path.join(dir, "index.wxml")));
  assert.ok(holds.length >= 20, `只找到 ${holds.length} 个占位页`);
  for (const dir of holds) {
    const wxml = fs.readFileSync(path.join(dir, "index.wxml"), "utf8");
    const wxss = fs.readFileSync(path.join(dir, "index.wxss"), "utf8");
    assert.ok(/<canvas[^>]*id="hold-canvas"/.test(wxml), `${dir} 的 wxml 没有 hold-canvas`);
    assert.ok(wxss.includes(".hold-canvas"), `${dir} 的 wxss 没有 .hold-canvas 的样式`);
  }
  console.log(`hold pages with canvas: ${holds.length}`);
}

(async () => {
  await alreadyOnDevice();
  await noEagerArm();
  await holdPagePaintsThenReturns();
  everyPackHasCanvas();
  console.log("hold page gate: packs already on device never flip, armImages does not run ahead, and the hold page paints the waiting screen then returns");
  console.log("source: Node fake wx without loadSubpackage. Not WeChat DevTools, not a phone.");
  // port.js 的解码重试定时器还在排队，显式退出，别让门禁挂着。
  process.exit(0);
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
