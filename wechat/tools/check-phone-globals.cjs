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

// 只给 ECMAScript 自带的内建对象。浏览器 / Node 额外挂的那些一律不给，
// 这就是真机 appservice 的样子（Intl 是 ES 内建，真机上有，所以保留）。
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
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;

const ctx = vm.createContext(sandbox);

// 先确认这个沙箱真的够狠：下面这些必须都不存在，否则这个闸就是假的。
const MUST_BE_ABSENT = [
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

  console.log("OK phone globals: boot reached profiles with no browser globals in scope");
  console.log(`   absent on purpose: ${MUST_BE_ABSENT.join(", ")}`);
  process.exit(0);
}, 2500);
