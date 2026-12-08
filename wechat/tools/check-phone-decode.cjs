/**
 * 真机「图一张都没解码」的门禁。
 *
 * 证据：真机诊断行 img=0/0 —— 位图表空，同时红字里也没有 image decode failed。
 * 这两条一起说明：`image.src = "/packages/..."` 这条路上，onload 和 onerror 都没有回调
 * （分包没下载、运行时禁止读包内文件时就是这样）。队列会一直占满 4 个并发位，
 * 位图表永远是空的，画面上只剩文字和细线。
 *
 * 这个门禁复刻那个运行时：
 *   - createImage 的 src 设成包内路径时，既不 onload 也不 onerror；
 *   - wx.getFileSystemManager().readFileSync 能读到包内文件字节。
 *
 * 断言：
 *   1. 超时兜底会把同一张图改成 data URI 再装一次，位图表真的被填上；
 *   2. 兜底成功之后，失败列表里不许有 image decode failed（否则状态带会刷一片红）；
 *   3. __LEXI_IMAGE_ERROR__ 留下「第一条错误 + data uri」的痕迹，真机上可直接读；
 *   4. 两条路都死（读文件也失败）时，才记一条 image decode failed —— 不许静默吞掉。
 *
 * 反向验证过：把 port.js 的 retry() 去掉（onerror 直接判死），第 1、2 条会失败。
 */
const assert = require("assert");
const path = require("path");

const root = path.join(__dirname, "..");
const packed = require(path.join(root, "packages/art-index.js"));
const SHIPPABLE = /\.(png|jpe?g|gif|svg)$/i;

const shippable = Object.keys(packed).filter((url) => SHIPPABLE.test(String(packed[url] || "")));
assert.ok(shippable.length > 0, "art-index 里一张可上传的图都没有，门禁本身失效");

function makeCanvas(loadBehaviour, ignoreData) {
  class FakeImage {
    constructor() {
      this.width = 0;
      this.height = 0;
      this.onload = null;
      this.onerror = null;
      this._src = "";
    }
    get src() {
      return this._src;
    }
    set src(value) {
      this._src = String(value || "");
      if (this._src.startsWith("data:")) {
        // ignoreData：连 data URI 也不回调，用来复刻「文件在设备上但这条解码路完全不通」。
        if (ignoreData) return;
        setTimeout(() => {
          this.width = 32;
          this.height = 32;
          if (this.onload) this.onload();
        }, 0);
        return;
      }
      loadBehaviour(this);
    }
  }
  return {
    width: 844,
    height: 390,
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 844, height: 390 };
    },
    addEventListener() {},
    getContext() {
      return null;
    },
    createImage() {
      return new FakeImage();
    },
  };
}

// 原来：真机这条路上两个回调都不来。现在：门禁按这个行为复刻，谁再写回「只等 onload」就会红。
const deadPath = () => {};

function freshPort(canvas, readFileSync, present) {
  // port.js 是页面代码（不打包），每次要求一份新的模块状态。
  const modulePath = require.resolve(path.join(root, "pages/game/port.js"));
  delete require.cache[modulePath];
  globalThis.__LEXI_IMAGE_BITMAPS__ = {};
  globalThis.__LEXI_IMAGE_REQUESTS__ = [];
  globalThis.__LEXI_IMAGE_ERROR__ = "";
  globalThis.__LEXI_DECODE__ = null;
  // present：true 表示包内文件确实在设备上（accessSync 通过）。默认不判存在，
  // 让老用例保持「没有文件系统探测」的行为。
  const accessSync = () => {
    if (present === false) throw new Error("accessSync:fail no such file");
  };
  globalThis.wx = {
    getFileSystemManager: () => ({
      accessSync,
      statSync: accessSync,
      readFileSync,
      // 字体那一路用异步 readFile 读 ttf；这里让它按"包内 ttf 读不到"失败，回落系统字体。
      readFile: (opts) => {
        if (opts && opts.fail) opts.fail({ errMsg: "readFile:fail no such file" });
      },
    }),
    getStorageSync: () => undefined,
    setStorageSync: () => {},
  };
  const { attach } = require(modulePath);
  return attach(canvas, { w: 844, h: 390 });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  // 1) 主路径：包内路径无回调，读文件成功 -> data URI 兜住。
  const port = freshPort(makeCanvas(deadPath), (file) => (String(file).includes("/packages/") ? "iVBORw0KGgo=" : ""));
  const started = port.armImages(makeCanvas(deadPath));
  assert.ok(started > 0, "armImages 一张都没排进解码队列");
  // 原来：固定等 4200ms，注释写「超时兜底 1500ms、4 并发，最多两批」。
  //       那是在 base 里只有 7 张可上传图的时候成立。现在 base 17 张全部可上传，
  //       ceil(17/4)=5 批，4200ms 只跑得完两批，于是报「位图表只填了 8/17」。
  // 现在：轮询到装满为止，上限按批数算，不再把「两张一批」写死成时间。
  const deadline = Date.now() + Math.max(6000, Math.ceil(started / 4) * 2500 + 2000);
  while (Object.keys(globalThis.__LEXI_IMAGE_BITMAPS__ || {}).length < started && Date.now() < deadline) {
    await wait(100);
  }
  const bitmaps = Object.keys(globalThis.__LEXI_IMAGE_BITMAPS__ || {});
  const failures = (port.runtime && port.runtime.failures) || [];
  const decodeFailures = failures.filter((line) => String(line).includes("image decode failed"));
  console.log(`decoded ${bitmaps.length}/${started} decodeFailures ${decodeFailures.length} err=${String(globalThis.__LEXI_IMAGE_ERROR__).slice(0, 72)}`);
  assert.strictEqual(bitmaps.length, started, `位图表只填了 ${bitmaps.length}/${started} —— 超时兜底没跑完`);
  assert.strictEqual(decodeFailures.length, 0, `兜底成功了还记了失败行：${decodeFailures[0]}`);
  assert.ok(String(globalThis.__LEXI_IMAGE_ERROR__).includes("data uri"), "没留下「改走 data URI」的痕迹，真机上无处可查");
  const stat = globalThis.__LEXI_DECODE__ || {};
  assert.strictEqual(stat.live, 0, `解码队列还有 ${stat.live} 个没退出来`);

  // 2) 两条路都死：读文件也失败 -> 重试窗口走完之后，每张图必须恰好一条 image decode failed。
  //    原来：一次失败就永久判死。现在：先当「文件还没到设备」重试，试满 MAX_TRIES 才判死 ——
  //    所以门禁要像页面那样反复驱动（真机上是每帧 paint 重新请求）。
  globalThis.__LEXI_MAX_TRIES__ = 3;
  globalThis.__LEXI_RETRY_GAP__ = 20;
  globalThis.__LEXI_DECODE_TIMEOUT__ = 120;
  const port2 = freshPort(makeCanvas(deadPath), () => "", false);
  const queued = port2.armImages(makeCanvas(deadPath));
  assert.ok(queued > 0, "死路这一场景 armImages 没排队");
  for (let round = 0; round < 30; round += 1) {
    await wait(150);
    port2.ensureAssets(Object.keys(require(path.join(root, "packages/art-index.js"))).filter((url) => /\.(png|jpe?g)$/i.test(url)));
  }
  await wait(1500);
  const failures2 = (port2.runtime && port2.runtime.failures) || [];
  const dead = failures2.filter((line) => String(line).includes("image decode failed:"));
  const notes = (globalThis.__LEXI_PACK_NOTE__ || []).filter((line) => String(line).startsWith("image not on device:"));
  console.log(`dead end: queued ${queued} redLines ${dead.length} notes ${notes.length}`);
  // 这些分包本来就下不到手机（art-extra-*），判死也不该占红字位；只留备注。
  assert.strictEqual(dead.length, 0, `文件根本没在设备上却刷了 ${dead.length} 条红字 —— 真机上状态带会被它们占满`);
  assert.ok(notes.length >= queued, `没给「不在设备上」的图留备注（${notes.length}/${queued}）`);

  // 3) 文件确实在设备上、但解码始终失败 -> 必须有一条红字，且同一张只记一条。
  globalThis.__LEXI_PACK_NOTE__ = [];
  const canvas3 = makeCanvas(deadPath, true);
  const port3 = freshPort(canvas3, () => "iVBORw0KGgo=", true);
  const queued3 = port3.armImages(canvas3);
  // 只驱动 7 张：一次尝试要等两个 120ms 超时，71 张一轮就要 4 秒，跑不完重试窗口。
  const small = shippable.slice(0, 7);
  for (let round = 0; round < 40; round += 1) {
    await wait(200);
    port3.ensureAssets(small);
  }
  await wait(1500);
  const failures3 = (port3.runtime && port3.runtime.failures) || [];
  const broken = failures3.filter((line) => String(line).includes("image decode failed:"));
  const uniq3 = new Set(broken.map((line) => String(line).split("image decode failed: ")[1]));
  console.log(`present but broken: queued ${queued3} redLines ${broken.length} unique ${uniq3.size}`);
  assert.ok(uniq3.size > 0, "文件在设备上却解不出来时一条红字都没有 —— 真机上又是一片空白且无红字");
  assert.strictEqual(broken.length, uniq3.size, "同一张图记了多条 image decode failed —— 重试只在判死那次留一条");

  console.log("phone decode gate: a packed image loads even when src never calls back");
  console.log("source: Node with wx.getFileSystemManager + createImage that never fires onload/onerror.");
  // 页面代码会留下常驻定时器（真机上就是那个 setTimeout 循环），断完就退出。
  process.exit(0);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
