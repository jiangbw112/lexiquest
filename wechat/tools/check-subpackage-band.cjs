/**
 * 分包加载去重、并发 3，以及状态带第一条失败和一次重试。
 * 不是微信开发者工具。
 */
const assert = require("assert");
const { createEnsurePacks, BOOT_PACKS } = require("../platform/subpackages.js");
const { firstSubpackageLine, pointInStatusBand, retrySubpackageOnce } = require("../pages/game/subpackage-band.js");

assert.deepStrictEqual(BOOT_PACKS, ["art-ui", "art-world", "fonts"]);

const waiting = [];
let loads = 0;
const host = {
  loadSubpackage(options) {
    loads += 1;
    waiting.push(options);
  },
};
const ensure = createEnsurePacks(host);
const pending = ensure(["art-ui", "art-ui", "fonts", "art-world", "art-extra-01", "art-extra-02"]);
assert.strictEqual(waiting.length, 3, `concurrency ${waiting.length}`);
let guard = 0;
while (waiting.length && guard < 20) {
  const batch = waiting.splice(0, waiting.length);
  for (const item of batch) item.success();
  guard += 1;
}
pending.then((rows) => {
  assert.strictEqual(rows.length, 5);
  assert.strictEqual(loads, 5);
  return ensure(["art-ui"]);
}).then((rows) => {
  assert.strictEqual(rows[0].cached, true);
  assert.strictEqual(loads, 5, "duplicate art-ui was not loaded again");
  const retried = [];
  globalThis.__LEXI_SUBPACKAGE__ = ["subpackage missing-pack failed: loadSubpackage failed"];
  globalThis.__LEXI_ENSURE_PACKS__ = (names) => {
    retried.push(...names);
    return Promise.resolve([]);
  };
  assert.strictEqual(firstSubpackageLine(), "subpackage missing-pack failed: loadSubpackage failed");
  const view = { w: 844, h: 390 };
  assert.strictEqual(pointInStatusBand(view, null, 20, 10), true);
  assert.strictEqual(pointInStatusBand(view, null, 20, 80), false);
  const state = { used: false };
  assert.strictEqual(retrySubpackageOnce(state), true);
  assert.strictEqual(firstSubpackageLine(), "");
  globalThis.__LEXI_SUBPACKAGE__ = ["subpackage missing-pack failed: loadSubpackage failed"];
  assert.strictEqual(retrySubpackageOnce(state), false);
  assert.deepStrictEqual(retried, ["missing-pack"]);
  console.log("subpackage ensure: deduped, concurrency 3, status band retries once");
  console.log("source: Node. Not WeChat DevTools, not a phone.");
}).catch((error) => {
  console.log(error && error.stack ? error.stack : error);
  process.exit(1);
});
