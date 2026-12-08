/**
 * 真机「点了继续学习只剩一块木框」门禁。
 *
 * 证据（真机截图的诊断行，原文）：
 *   win 832x384 dpr 2.8125 backing 2340x1080 scale 0.48 off 108.8,0 safe 35,0,832,384
 *   img=11/0 d=0/0 dr=18 in=0/3072 f=0 tex=18 fs=7/7 req=0 ls=u e=-
 *
 * 怎么读这一行：
 *   fs=7/7  启动包 7 张图全在设备上 —— 上一个提交的下载修复是好的，不是素材问题。
 *   req=0   这一帧场景一张图都没请求 —— 不是解码失败，是根本没有图节点可画。
 *   f=0     drawImage 一次都没抛 —— 不是 Android 零尺寸矩形那个坑。
 *   dr=18   却贴了 18 次图。18 = 2 × 9：layoutVillage 里无条件 pushSheet 的两块九宫格
 *           （panel_wood + panel_parchment），各 9 片。位置 x 155..1009 y 44..277，
 *           和截图上那块左上角的木框羊皮纸完全对上。
 *   e=-     paint 没报错。而 runtime.failures 的红字只有字体那一行。
 *
 * 结论：台上是一个 children 为空、create() 没跑完的 overworld 场景。
 *
 * 三条路都能把场景留在半成品上，原来全都静默：
 *   1. create() 里发起跳转（overworld → grades / profiles）。RuntimeGame.start() 在 create()
 *      之前就写了 this.current = scene，于是内层 start 换掉 current 之后，外层照样
 *      presentWechat(半成品) 并把半成品 return 出去。
 *   2. 跳转被 port.js 的 beginScene 排队（分包没到位），beginScene 原样返回 active()，
 *      台上还是那个半成品。
 *   3. create() 抛错。异常从 press() 一路冒到页面的触摸回调，谁都不记，e= 永远是 -。
 *
 * 这个门禁钉住的是「半成品不许上屏」：
 *   A1 create() 里的跳转必须真的落地，返回值 / active() / ready() 都是落地的那个场景。
 *   A2 create() 抛错必须记进 runtime.failures，并且这个场景不算 ready。
 *   A3 跳转被排队（runtime.deferred）时，台上那个半成品不算 ready。
 *   A4 两个场景互相把对方踢回去必须撞深度上限并记一条失败，不许栈溢出。
 *   B1 port.paint() 遇到没建完的场景必须盖载入帧，一张图都不许贴。
 *   B2 同一个场景建完时必须正常画字（不然这条门禁只是把画面换成「载入中」）。
 *
 * 反向验证过：
 *   把 scene.ts 的 begin() 改回「create() 之后无条件 presentWechat(scene); return scene」，
 *   A1 失败（返回值是 0 节点的 a，不是 b）。
 *   把 ready() 去掉 / 让 paint 用回 runtime.active()，B1 失败（dr 回到 18，红字没有）。
 *
 * 用法：node wechat/tools/check-phone-scene-start.cjs
 * 不是微信开发者工具，也不是真机 —— 是 Node 里按真机形状搭的宿主。
 */
const assert = require("assert");
const path = require("path");

const root = path.join(__dirname, "..");
const lib = require(path.join(root, "lib/game.cjs.js"));

const VIEW = { w: 844, h: 390 };
const CANVAS = {
  width: 844,
  height: 390,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
  addEventListener() {},
};

function syntheticGame(scenes) {
  return new lib.Phaser.Game({
    type: lib.Phaser.CANVAS,
    canvas: CANVAS,
    width: VIEW.w,
    height: VIEW.h,
    scene: scenes,
  });
}

// ───────────────────────── A. 引擎契约 ─────────────────────────

// A1: create() 里跳转，返回值必须是落地的那个场景。
{
  class A extends lib.Phaser.Scene {
    constructor() { super("a"); }
    create() {
      this.add.text(0, 0, "a");
      this.scene.start("b");
    }
  }
  class B extends lib.Phaser.Scene {
    constructor() { super("b"); }
    create() { this.add.text(0, 0, "b"); }
  }
  const game = syntheticGame([A, B]);
  const returned = game.start("a");
  console.log(`A1 returned=${returned && returned.key} active=${game.active() && game.active().key} ready=${game.ready() && game.ready().key}`);
  assert.strictEqual(game.active().key, "b", "跳转没有落地：台上还是那个 children 为空的 a");
  assert.strictEqual(returned.key, "b", "start() 返回的是被作废的半成品场景");
  assert.strictEqual(game.ready().key, "b", "ready() 交出来的不是建完的场景");
  assert.ok(game.active().children.list.length > 0, "落地的场景一个节点都没有");
  assert.deepStrictEqual(game.failures, [], `不该有失败：${game.failures.join(" | ")}`);
}

// A2: create() 抛错必须留痕，并且这个场景不算 ready。
{
  class Boom extends lib.Phaser.Scene {
    constructor() { super("boom"); }
    create() { throw new Error("boom from create"); }
  }
  class Ok extends lib.Phaser.Scene {
    constructor() { super("ok"); }
    create() { this.add.text(0, 0, "ok"); }
  }
  const game = syntheticGame([Boom, Ok]);
  game.start("ok");
  let threw = null;
  try { game.start("boom"); } catch (err) { threw = err; }
  console.log(`A2 threw=${threw && threw.message} ready=${game.ready()} failures=${JSON.stringify(game.failures)}`);
  assert.ok(threw, "create() 抛错被吞掉了 —— 真机上就是点了没反应、e= 还是 -");
  assert.ok(
    game.failures.some((line) => String(line).includes("scene boom failed to start")),
    `create() 抛错没记进 runtime.failures：${game.failures.join(" | ")}`,
  );
  assert.strictEqual(game.ready(), null, "抛错的场景不该算 ready");
}

// A3: 跳转被 port.js 排队时，台上那个半成品不算 ready。
{
  class Half extends lib.Phaser.Scene {
    constructor() { super("half"); }
    create() {
      this.add.text(0, 0, "half");
      this.scene.start("later");
    }
  }
  class Later extends lib.Phaser.Scene {
    constructor() { super("later"); }
    create() { this.add.text(0, 0, "later"); }
  }
  const game = syntheticGame([Half, Later]);
  // 复刻 beginScene 的排队分支：分包没到位时它不 start，只把 queuedStart 记下来，
  // 然后原样返回 active() —— 台上留着的还是那个只建了一半的场景。
  const realStart = game.start.bind(game);
  game.start = function queuedStart(key, data) {
    if (key === "later") {
      game.deferred = true;
      return game.active();
    }
    return realStart(key, data);
  };
  const returned = game.start("half");
  console.log(`A3 returned=${returned && returned.key} active=${game.active() && game.active().key} ready=${game.ready()}`);
  assert.strictEqual(game.active().key, "half", "门禁没复刻出「台上留着半成品」这个状态");
  assert.strictEqual(game.ready(), null, "跳转被排队时，台上那个半成品被当成了建完的场景");
  // 排队的东西落地之后必须能变回 ready，否则真机上永远盖着载入帧。
  game.deferred = false;
  realStart("later");
  assert.strictEqual(game.ready() && game.ready().key, "later", "排队的跳转落地之后 ready() 仍然是空");
}

// A4: 两个场景互相把对方踢回去，必须撞深度上限，不许栈溢出。
{
  class Ping extends lib.Phaser.Scene {
    constructor() { super("ping"); }
    create() { this.scene.start("pong"); }
  }
  class Pong extends lib.Phaser.Scene {
    constructor() { super("pong"); }
    create() { this.scene.start("ping"); }
  }
  const game = syntheticGame([Ping, Pong]);
  let threw = null;
  try { game.start("ping"); } catch (err) { threw = err; }
  console.log(`A4 threw=${threw && threw.message} failures=${JSON.stringify(game.failures)}`);
  assert.ok(!(threw instanceof RangeError), `跳转环路把栈跑爆了：${threw && threw.message}`);
  assert.ok(
    game.failures.some((line) => String(line).includes("redirect loop")),
    `跳转环路没有记一条失败：${game.failures.join(" | ")}`,
  );
  assert.strictEqual(game.ready(), null, "跳转环路之后不该有场景算 ready");
}

// ───────────────────────── B. port.js 真链路 ─────────────────────────

function sceneCtor(key) {
  for (const Ctor of lib.SCENES) {
    let probe = null;
    try { probe = new Ctor("probe"); } catch { continue; }
    if (probe && probe.key === key) return Ctor;
  }
  return null;
}

function freshPort() {
  for (const rel of ["pages/game/port.js"]) {
    delete require.cache[require.resolve(path.join(root, rel))];
  }
  // 不给 __LEXI_ENSURE_PACKS__，也不给 navigateTo / loadSubpackage：
  // gateActive() 为 false，beginScene 直接走 rawStart —— 这样才能单独把
  // 「场景没建完」这一个变量钉住，不和分包下载搅在一起。
  globalThis.wx = {
    getStorageSync: () => undefined,
    setStorageSync: () => {},
    getFileSystemManager() {
      return {
        accessSync() { throw new Error("accessSync:fail not this test"); },
        readFileSync() { return ""; },
        readFile(options) { if (options && typeof options.fail === "function") options.fail({ errMsg: "readFile:fail" }); },
      };
    },
  };
  globalThis.__LEXI_ENSURE_PACKS__ = undefined;
  globalThis.__LEXI_SUBPACKAGE__ = [];
  globalThis.__LEXI_IMAGE_BITMAPS__ = {};
  globalThis.__LEXI_IMAGE_REQUESTS__ = [];
  globalThis.__LEXI_IMAGE_ERROR__ = "";
  const { attach } = require(path.join(root, "pages/game/port.js"));
  const canvas = Object.assign({}, CANVAS, {
    createImage() {
      return { onload: null, onerror: null, _src: "", set src(v) { this._src = String(v || ""); }, get src() { return this._src; } };
    },
  });
  const port = attach(canvas, { w: VIEW.w, h: VIEW.h });
  return { port, canvas };
}

function recordingCtx() {
  const ops = [];
  return {
    ops,
    ctx: {
      fillStyle: "",
      strokeStyle: "",
      font: "",
      textBaseline: "",
      textAlign: "",
      globalAlpha: 1,
      lineWidth: 1,
      fillRect() { ops.push({ op: "fillRect" }); },
      strokeRect() {},
      clearRect() {},
      fillText(text) { ops.push({ op: "fillText", text: String(text) }); },
      strokeText() {},
      drawImage() { ops.push({ op: "drawImage" }); },
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      rect() {},
      clip() {},
      fill() {},
      stroke() {},
      setLineDash() {},
      measureText: () => ({ width: 12 }),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      createLinearGradient: () => ({ addColorStop() {} }),
    },
  };
}

const Overworld = sceneCtor("overworld");
assert.ok(Overworld, "lib.SCENES 里找不到 overworld —— 门禁失效");
const originalCreate = Overworld.prototype.create;

// B1: 场景没建完时，paint 一张图都不许贴。
{
  const { port } = freshPort();
  Overworld.prototype.create = function create() { throw new Error("boom from overworld create"); };
  let started = null;
  try { started = port.start("overworld"); } catch (err) { started = err; }
  const rec = recordingCtx();
  const shown = port.paint(rec.ctx, VIEW);
  const blits = rec.ops.filter((o) => o.op === "drawImage").length;
  const texts = (shown && shown.texts ? shown.texts : []).map((item) => item.text);
  const failures = port.runtime.failures.slice();
  console.log(`B1 start=${started && started.key ? started.key : String(started)} blits=${blits} texts=${texts.join("|")} failures=${JSON.stringify(failures)}`);
  Overworld.prototype.create = originalCreate;

  assert.strictEqual(blits, 0, `没建完的场景还是被画了 ${blits} 次图 —— 真机上就是那块木框羊皮纸（dr=18）`);
  assert.ok(texts.includes("载入中"), `没建完的场景没有盖载入帧：${texts.join("|")}`);
  assert.ok(
    failures.some((line) => String(line).includes("scene overworld failed to start")),
    `create() 抛错没进 runtime.failures：${failures.join(" | ")}`,
  );
  assert.ok(
    failures.some((line) => String(line).includes("scene not ready")),
    `paint 没把「台上是半成品」记下来：${failures.join(" | ")}`,
  );
}

// B2: 同一个场景建完时必须正常画字 —— 否则 B1 只是把画面换成了「载入中」。
{
  const { port } = freshPort();
  port.start("profiles");
  const rec = recordingCtx();
  const shown = port.paint(rec.ctx, VIEW);
  const texts = (shown && shown.texts ? shown.texts : []).map((item) => item.text);
  console.log(`B2 texts=${texts.slice(0, 8).join("|")} ready=${port.runtime.ready() && port.runtime.ready().key}`);
  assert.ok(port.runtime.ready(), "profiles 建完之后 ready() 还是空");
  assert.ok(texts.length > 0, "建完的场景一帧字都没画出来");
  assert.ok(!texts.includes("载入中"), `建完的场景被盖上了载入帧：${texts.join("|")}`);
  assert.ok(
    !port.runtime.failures.some((line) => String(line).includes("scene not ready")),
    `建完的场景被误报成没建完：${port.runtime.failures.join(" | ")}`,
  );
}

console.log("phone scene-start gate: a scene that never finished create() is never painted");
console.log("source: Node host shaped like the phone. Not WeChat DevTools, not a phone.");
process.exit(0);
