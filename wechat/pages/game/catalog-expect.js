// 原来：port.js 直接 require("./catalog-expect.json")。
// 现在：require 只解析 .js，这里导出同一份 count/sha256，json 仍由 tools/check-catalog.cjs 读取全量 ids。
// 为什么：小程序 appservice 的 require 不解析 .json，页面一加载就抛 module not defined，整页不注册。
module.exports = {
  "count": 1694,
  "sha256": "7883549fb0b5ffe14f0d784d4ff7e416bea455230bb2bb642c126cab1ecea4d1",
  "generatedAt": "2026-11-30T05:26:37.167Z"
};
