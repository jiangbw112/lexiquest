/**
 * 真机 appservice 缺哪些浏览器全局，lib 就必须自己补哪些。
 *
 * 为什么需要这个闸：开发者工具和 Node 里 performance / TextEncoder / TextDecoder 都有，
 * 真机 appservice 里一个都没有，裸标识符直接抛 ReferenceError。模拟器、scene-smoke、
 * miniprogram-automator 一律测不出来 —— 只有真机会炸。
 * 炸点正好在 BootScene.create() 的 `Math.round(performance.now())`，而这一行就在
 * `this.scene.start("profiles")` 前面：抛错等于永远进不了「先选角色」，而且
 * unhandledRejection 不会画到 canvas 上，画面上连红字都没有，看起来就是「卡在启动页」。
 *
 * 做法：把 lib 放进一个没有任何浏览器全局的 vm 上下文里跑一遍 boot，
 * 断言它真的走到了 profiles。缺哪个全局，这里就会在加载或 boot 阶段炸出来。
 *
 * 用法：node wechat/tools/check-phone-globals.cjs
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const libPath = path.resolve(__dirname, "../lib/game.cjs.js");
const src = fs.readFileSync(libPath, "utf8");

const wxStore = new Map();

// 只给 ECMAScript 自带的内建对象。浏览器 / Node 额外挂的那些一律不给，
// 这就是真机 appservice 的样子。
// 原来这里写着「Intl 是 ES 内建，真机上有，所以保留」—— 这条假设是错的。
// 真机截图红字原文：scene overworld failed to start: Intl is not defined。
// Intl 是 vm 上下文的内建，sandbox 对象里不写它也照样存在，所以要显式 delete。
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  Promise,
  JSON,
  Math,
  Date,
  Object,
  Array,
  String,
  Number,
  Boolean,
  Error,
  TypeError,
  RangeError,
  ReferenceError,
  SyntaxError,
  Map,
  Set,
  WeakMap,
  WeakSet,
  Symbol,
  RegExp,
  Function,
  Proxy,
  Reflect,
  ArrayBuffer,
  Uint8Array,
  Int8Array,
  Uint16Array,
  Int16Array,
  Uint32Array,
  Int32Array,
  Float32Array,
  Float64Array,
  DataView,
  parseInt,
  parseFloat,
  isNaN,
  isFinite,
  encodeURIComponent,
  decodeURIComponent,
  escape,
  unescape,
  // 真机上有 wx，而且 install-host 靠裸标识符 wx 找到它（globalThis.wx 在 appservice 里是 undefined）。
  // 不给 wx 的话 random.ts 的池子永远是空的，建档案会抛
  // 「no CSPRNG: wx.getRandomValues is async and the pool is empty」——
  // 那是另一个真机缺口（wx.getRandomValues 是回调式的），但它会盖住这里要测的 Intl。
  // getRandomValues 按官方签名做成回调式，primeWxRandom 才会真的灌池。
  wx: {
    getRandomValues(options) {
      const length = Number(options && options.length) || 0;
      const bytes = new Uint8Array(length);
      for (let index = 0; index < length; index += 1) bytes[index] = (index * 31 + 7) & 0xff;
      if (options && typeof options.success === "function") {
        options.success({ randomValues: bytes.buffer });
      }
    },
    // 必须是真能读回来的存储：createProfile 写完会回读校验，
    // 空实现会让它返回 reason:"write"，那又是另一个缺口，会盖住这里要测的 Intl。
    getStorageSync: (key) => (wxStore.has(String(key)) ? wxStore.get(String(key)) : ""),
    setStorageSync: (key, value) => { wxStore.set(String(key), value); },
    removeStorageSync: (key) => { wxStore.delete(String(key)); },
  },
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;

const ctx = vm.createContext(sandbox);

// Intl 是这个 realm 的内建，sandbox 里不写它也照样在。真机 appservice 里它整个不存在
// （裸标识符取值直接 ReferenceError），所以这里要显式删掉，否则这个闸测不出那个缺口。
vm.runInContext("delete globalThis.Intl;", ctx);

// 先确认这个沙箱真的够狠：下面这些必须都不存在，否则这个闸就是假的。
const MUST_BE_ABSENT = [
  "Intl",
  "performance",
  "TextEncoder",
  "TextDecoder",
  "URL",
  "fetch",
  "structuredClone",
  "URLSearchParams",
  "Event",
  "Image",
  "Blob",
  "document",
  "window",
  "location",
  "navigator",
  "localStorage",
  "sessionStorage",
  "crypto",
];
for (const name of MUST_BE_ABSENT) {
  const kind = vm.runInContext(`typeof ${name}`, ctx);
  assert.strictEqual(kind, "undefined", `沙箱里 ${name} 还在（${kind}），这个闸测不出真机缺口`);
}

sandbox.exports = {};
sandbox.module = { exports: sandbox.exports };

try {
  vm.runInContext(src, ctx, { filename: "game.cjs.js" });
} catch (error) {
  console.error(`FAIL lib 在真机沙箱里加载就抛了：${error && error.message}`);
  process.exit(1);
}

const lib = sandbox.module.exports;
assert.strictEqual(typeof lib.createGame, "function", "lib 没有导出 createGame");

const canvas = {
  width: 844,
  height: 390,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
  addEventListener() {},
};
const game = lib.createGame(canvas, { width: 844, height: 390 });

const rejections = [];
process.on("unhandledRejection", (reason) => {
  rejections.push(reason && reason.message ? reason.message : String(reason));
});

try {
  game.start("boot");
} catch (error) {
  console.error(`FAIL start("boot") 在真机沙箱里抛了：${error && error.message}`);
  process.exit(1);
}

// BootScene 用 Promise.race([fonts, 1500ms cap]) 再 scene.start("profiles")，给它 2.5 秒。
setTimeout(() => {
  const active = game.active();
  const key = active && active.key ? active.key : "";
  if (rejections.length) {
    console.error(`FAIL 真机沙箱里有未处理的 Promise 拒绝：${rejections.slice(0, 3).join(" | ")}`);
    process.exit(1);
  }
  if (key !== "profiles") {
    console.error(`FAIL 真机沙箱里 boot 没有走到 profiles，停在 ${key || "(空)"}`);
    console.error("      多半是 prelude 少补了一个真机没有的全局，或压缩器把 var 名字改掉了。");
    process.exit(1);
  }

  // 顺带钉住 TextEncoder 的字节数：存档 1MB / 10MB 额度靠它，估错会把存档写坏。
  const bytes = lib.utf8Size("词境练习家");
  assert.strictEqual(bytes, 15, `utf8Size 中文应为 15 字节，实际 ${bytes}`);
  assert.strictEqual(lib.utf8Size("abc"), 3, "utf8Size 英文应为 3 字节");

  // 没有 Intl 时，村庄页必须真的建得起来。
  // 真机证据：scene overworld failed to start: Intl is not defined。
  // OverworldScene.create() 第一件事是 ensureDailyGoal(save, studyNow(save))，
  // 它的 timeZone 默认参数走 deviceTimeZone() → Intl.DateTimeFormat()，一抛整条 create() 就断了，
  // 舞台留在一块只有 layoutVillage 木框的空村子上。boot → profiles 这条路测不到它：
  // profiles 不碰日键。必须带一个真档案进 overworld 才行。
  try {
    lib.openPractice();
  } catch (error) {
    console.error(`FAIL 真机沙箱里建档案就抛了：${error && error.message}`);
    process.exit(1);
  }
  let village = null;
  try {
    village = game.start("overworld");
  } catch (error) {
    console.error(`FAIL 真机沙箱里 start("overworld") 抛了：${error && error.message}`);
    console.error("      这就是真机上那块只剩木框的村子：create() 断在日键上。");
    process.exit(1);
  }
  const ready = typeof game.ready === "function" ? game.ready() : game.active();
  const readyKey = ready && ready.key ? ready.key : "";
  const nodes = ready && ready.children ? ready.children.list.length : 0;
  if (readyKey !== "overworld" || nodes === 0) {
    console.error(`FAIL 真机沙箱里 overworld 没建完：ready=${readyKey || "(空)"} nodes=${nodes}`);
    console.error(`      failures: ${game.failures.join(" | ") || "(无)"}`);
    process.exit(1);
  }
  const intlTrouble = game.failures.filter((line) => String(line).includes("Intl"));
  if (intlTrouble.length) {
    console.error(`FAIL 仍然有 Intl 相关的失败：${intlTrouble.join(" | ")}`);
    process.exit(1);
  }
  console.log(`OK phone globals: overworld built without Intl (nodes ${nodes}, start returned ${village && village.key})`);

  console.log("OK phone globals: boot reached profiles with no browser globals in scope");
  console.log(`   absent on purpose: ${MUST_BE_ABSENT.join(", ")}`);
  process.exit(0);
}, 2500);
