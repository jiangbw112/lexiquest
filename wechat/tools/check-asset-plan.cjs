/**
 * 计划里的 url 必须在 art-index 里且文件存在。base ≤ 30。
 * union 不必等于全部 art-index：没被场景加载的图留在 unmapped，不删除。
 * 图集文本（.json.png）不进 art-index，按 art-json-index 核对。
 */
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.join(__dirname, "..");
const plan = require(path.join(root, "packages/asset-plan.js"));
const packed = require(path.join(root, "packages/art-index.js"));
const packedJson = require(path.join(root, "packages/art-json-index.js"));
const { expectedDynamicUrls, inventorPortraitLeaks } = require(path.join(__dirname, "dynamic-asset-paths.cjs"));

function duplicates(list) {
  const seen = new Set();
  const dup = [];
  for (const url of list || []) {
    if (seen.has(url)) dup.push(url);
    seen.add(url);
  }
  return dup;
}

assert.ok(plan.base.length <= 30, `base ${plan.base.length}`);
assert.deepStrictEqual(duplicates(plan.base), []);
const union = new Set(plan.base);
for (const [key, urls] of Object.entries(plan.byScene || {})) {
  assert.deepStrictEqual(duplicates(urls), [], key);
  for (const url of urls) union.add(url);
}
let missing = 0;
for (const url of union) {
  const rel = packed[url];
  if (!rel || !fs.existsSync(path.join(root, rel))) {
    console.log(`missing ${url} ${rel || ""}`);
    missing += 1;
  }
}
const unmapped = Object.keys(packed).filter((url) => !union.has(url)).sort();
assert.deepStrictEqual(unmapped, [...plan.unmapped].sort());
const dynamicUrls = expectedDynamicUrls(path.join(root, ".."));
let dynamicMiss = 0;
for (const url of dynamicUrls) {
  if (!packed[url]) {
    console.log(`dynamic path not in art-index ${url}`);
    missing += 1;
    dynamicMiss += 1;
    continue;
  }
  if (!union.has(url)) {
    console.log(`dynamic path was not traced ${url}`);
    missing += 1;
    dynamicMiss += 1;
  }
}
for (const leak of inventorPortraitLeaks(root, union)) {
  console.log(`dynamic path was not traced ${leak}`);
  missing += 1;
  dynamicMiss += 1;
}
console.log(`dynamic paths ${dynamicUrls.length} missed ${dynamicMiss}`);
for (const url of unmapped) {
  const rel = String(packed[url] || "");
  if (url.toLowerCase().includes("forest") || rel.toLowerCase().includes("forest")) {
    console.log(`forest still unmapped ${url}`);
    missing += 1;
  }
}
const forestLeft = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full);
    else if (full.toLowerCase().includes("forest")) forestLeft.push(path.relative(root, full));
  }
}
walk(path.join(root, "packages"));
// 原来：森林文件一律问 art-index，.json.png 文本包因此被判成没进计划。
// 现在：.json.png 用文件名还原 url，再到 art-json-index 里查；其它文件仍走 art-index 加 union。
// 为什么：文本包按设计不进图片表。查到这张表就算已追踪，不必为了变绿删文件或改 unmapped。
let textPacksChecked = 0;
for (const rel of forestLeft) {
  const normalized = rel.split(path.sep).join("/");
  if (normalized.endsWith(".json.png")) {
    textPacksChecked += 1;
    const base = path.basename(normalized);
    const url = base.slice(0, -".png".length).split("__").join("/");
    const indexed = packedJson[url];
    const indexedPath = String(indexed || "").split("\\").join("/");
    if (!indexed || indexedPath !== normalized) {
      console.log(`forest text pack not in art-json-index ${rel}`);
      missing += 1;
    }
    continue;
  }
  const mapped = Object.entries(packed).some(([url, packedRel]) => packedRel === normalized && union.has(url));
  const jsonMapped = normalized.endsWith(".json");
  if (!mapped && !jsonMapped) {
    console.log(`forest file not in the traced plan ${rel}`);
    missing += 1;
  }
}
console.log(`text packs checked ${textPacksChecked} via art-json-index`);
console.log(`asset plan base ${plan.base.length} union ${union.size} art-index ${Object.keys(packed).length} unmapped ${unmapped.length} forest files ${forestLeft.length}`);
console.log("source: Node filesystem. Not WeChat DevTools, not a phone.");
if (missing) process.exit(1);

// 原来：淘汰用「前 150 张 + 后 10 张」验证，而那 160 张里绝大多数映射到 art-extra 的 .webp ——
//       真机上这些文件根本读不到，等于用一批永远不会出现的位图去证明淘汰逻辑。
// 现在：只取可上传后缀（png/jpg）的地址，并把解码上限调到 40，让淘汰在真会发生的集合上跑。
globalThis.__LEXI_MAX_DECODED__ = 40;
const { attach } = require(path.join(root, "pages/game/port.js"));
let inflight = 0;
let maxInflight = 0;
const pending = [];
class FakeImage {
  constructor() {
    this._src = "";
    this.onload = null;
    this.onerror = null;
    this.width = 1;
    this.height = 1;
  }
  set src(value) {
    this._src = value;
    if (!value) return;
    inflight += 1;
    maxInflight = Math.max(maxInflight, inflight);
    pending.push(() => {
      inflight -= 1;
      if (this.onload) this.onload();
    });
  }
  get src() {
    return this._src;
  }
}
const canvas = {
  width: 844,
  height: 390,
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 844, height: 390 };
  },
  addEventListener() {},
  createImage() {
    return new FakeImage();
  },
};
const ctx = {
  fillStyle: "",
  font: "",
  textBaseline: "",
  fillRect() {},
  fillText() {},
  save() {},
  restore() {},
  translate() {},
  measureText() {
    return { width: 12 };
  },
  drawImage() {},
};
const port = attach(canvas, { w: 844, h: 390 });
const started = port.armImages(canvas);
assert.ok(started <= 30, `armImages ${started}`);
assert.ok(started > 0, "armImages decoded nothing");
assert.ok(maxInflight <= 4, `decode concurrency ${maxInflight}`);
const loading = port.paint(ctx, { w: 844, h: 390 });
assert.ok(loading.texts.some((item) => item.text === "载入中"), "scene paints 载入中 before decode");
function flushDecodes() {
  let guard = 0;
  while (pending.length && guard < 5000) {
    const batch = pending.splice(0, pending.length);
    for (const run of batch) run();
    guard += 1;
  }
}
function settle(pass) {
  flushDecodes();
  return Promise.resolve().then(() => {
    flushDecodes();
    const shown = port.paint(ctx, { w: 844, h: 390 });
    if (!shown.texts.some((item) => item.text === "载入中") || pass >= 8) return shown;
    return settle(pass + 1);
  });
}
settle(0).then((shown) => {
  assert.ok(shown && !shown.texts.some((item) => item.text === "载入中"), `scene paints after decode key ${port.runtime.active() && port.runtime.active().key}`);
  const shippable = Object.keys(packed).filter((url) => /\.(png|jpe?g|gif|svg)$/i.test(String(packed[url] || "")));
  assert.ok(shippable.length > 20, `可上传的美术只有 ${shippable.length} 张，淘汰测不起来`);
  const first = shippable.slice(0, shippable.length - 10);
  const rest = shippable.slice(-10);
  port.ensureAssets(first);
  flushDecodes();
  // 原来这里没有这一步：first 那一轮会把 rest 里的图淘汰掉，紧接着的 ensureAssets(rest)
  //       立刻重新要它们，而 decodeUrl 有 1.2s 的重试间隔（真机上是为了等分包落地），
  //       于是「淘汰后还能要回来」这条断言被节流挡住，报 evicted current。
  //       以前 rest 里的图大多映射到 .webp、根本不在可上传集合里，所以碰不到。
  // 现在：把重试间隔调到 1ms，只为让这条断言测的是淘汰本身，不是节流。
  //       真机默认 1200ms 不变；可上传且被场景用到的图现在 74 张，仍远低于 140 的解码上限。
  globalThis.__LEXI_RETRY_GAP__ = 1;
  port.ensureAssets(rest);
  flushDecodes();
  const decoded = Object.keys(globalThis.__LEXI_IMAGE_BITMAPS__ || {});
  assert.ok(decoded.length <= 40, `decoded ${decoded.length}`);
  for (const url of rest) assert.ok(decoded.includes(url), `evicted current ${url}`);
  // 反向：映射到 .webp / .ttf 的地址不该出现在位图表里 —— 那些文件不在上传包里。
  for (const url of decoded) {
    assert.ok(/\.(png|jpe?g|gif|svg)$/i.test(String(packed[url] || "")), `decoded an unshippable file ${url}`);
  }
  console.log(`lazy armImages ${started} concurrency ${maxInflight} decoded ${decoded.length}`);
  console.log("check-asset-plan: plan files exist, base is within 30, lazy decode evicts");
  process.exit(0);
});
