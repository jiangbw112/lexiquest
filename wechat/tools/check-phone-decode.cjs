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

function makeCanvas(loadBehaviour) {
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

function freshPort(canvas, readFileSync) {
  // port.js 是页面代码（不打包），每次要求一份新的模块状态。
  const modulePath = require.resolve(path.join(root, "pages/game/port.js"));
  delete require.cache[modulePath];
  globalThis.__LEXI_IMAGE_BITMAPS__ = {};
  globalThis.__LEXI_IMAGE_REQUESTS__ = [];
  globalThis.__LEXI_IMAGE_ERROR__ = "";
  globalThis.__LEXI_DECODE__ = null;
  globalThis.wx = {
    getFileSystemManager: () => ({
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
  // 超时兜底是 1500ms，4 并发，最多两批。
  await wait(4200);
  const bitmaps = Object.keys(globalThis.__LEXI_IMAGE_BITMAPS__ || {});
  const failures = (port.runtime && port.runtime.failures) || [];
  const decodeFailures = failures.filter((line) => String(line).includes("image decode failed"));
  console.log(`decoded ${bitmaps.length}/${started} decodeFailures ${decodeFailures.length} err=${String(globalThis.__LEXI_IMAGE_ERROR__).slice(0, 72)}`);
  assert.strictEqual(bitmaps.length, started, `位图表只填了 ${bitmaps.length}/${started} —— 超时兜底没跑完`);
  assert.strictEqual(decodeFailures.length, 0, `兜底成功了还记了失败行：${decodeFailures[0]}`);
  assert.ok(String(globalThis.__LEXI_IMAGE_ERROR__).includes("data uri"), "没留下「改走 data URI」的痕迹，真机上无处可查");
  const stat = globalThis.__LEXI_DECODE__ || {};
  assert.strictEqual(stat.live, 0, `解码队列还有 ${stat.live} 个没退出来`);

  // 2) 两条路都死：读文件也失败 -> 必须记一条 image decode failed，不许静默吞。
  const port2 = freshPort(makeCanvas(deadPath), () => "");
  const queued = port2.armImages(makeCanvas(deadPath));
  assert.ok(queued > 0, "死路这一场景 armImages 没排队");
  await wait(4200);
  const failures2 = (port2.runtime && port2.runtime.failures) || [];
  const dead = failures2.filter((line) => String(line).includes("image decode failed:"));
  console.log(`dead end: queued ${queued} decodeFailures ${dead.length} bitmaps ${Object.keys(globalThis.__LEXI_IMAGE_BITMAPS__ || {}).length}`);
  assert.strictEqual(
    dead.length,
    queued,
    `两条路都走不通时应逐张记失败（${dead.length}/${queued}）—— 真机上又会是一片空白且无红字`,
  );

  console.log("phone decode gate: a packed image loads even when src never calls back");
  console.log("source: Node with wx.getFileSystemManager + createImage that never fires onload/onerror.");
  // 页面代码会留下常驻定时器（真机上就是那个 setTimeout 循环），断完就退出。
  process.exit(0);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
