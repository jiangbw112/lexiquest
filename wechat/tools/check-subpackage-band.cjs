/**
 * 分包加载去重、并发 3，以及状态带第一条失败和一次重试。
 * 不是微信开发者工具。
 */
const assert = require("assert");
const { createEnsurePacks, BOOT_PACKS, PAGE_ONLY } = require("../platform/subpackages.js");
const { firstSubpackageLine, pointInStatusBand, retrySubpackageOnce } = require("../pages/game/subpackage-band.js");
const { createHoldPage } = require("../platform/hold-page.js");

function testPageFallback() {
  const opened = [];
  let exposed = false;
  const host = {
    loadSubpackage(options) {
      options.success();
    },
    getFileSystemManager() {
      return {
        accessSync() {
          if (!exposed) throw new Error("not readable");
        },
      };
    },
    navigateTo(options) {
      opened.push(options.url);
      exposed = true;
      const back = globalThis.__LEXI_PACK_PAGE_BACK__;
      if (typeof back === "function") back();
    },
  };
  const packs = createEnsurePacks(host);
  globalThis.__LEXI_SUBPACKAGE__ = [];
  return packs(["art-extra-15"]).then((rows) => {
    assert.strictEqual(rows[0].ok, false);
    assert.strictEqual(packs.done("art-extra-15"), false);
    assert.deepStrictEqual(opened, []);
    assert.ok(String(rows[0].reason).includes(PAGE_ONLY));
    assert.deepStrictEqual(globalThis.__LEXI_SUBPACKAGE__, [], "a failed probe waits for the hold page before the red line");
    return packs.expose(["art-extra-15"]);
  }).then((rows) => {
    assert.strictEqual(rows[0].ok, true);
    assert.strictEqual(rows[0].via, "page");
    assert.strictEqual(opened.length, 1);
    assert.ok(opened[0].includes("/packages/art-extra-15/pages/hold/index"));
    assert.strictEqual(packs.done("art-extra-15"), true);
    assert.strictEqual(packs.via("art-extra-15"), "page");
    return packs.expose(["art-extra-15"]);
  }).then((rows) => {
    assert.strictEqual(rows[0].cached, true);
    assert.strictEqual(opened.length, 1, "a second expose does not open the page again");
    const blind = createEnsurePacks({
      loadSubpackage(options) {
        options.success();
      },
      getFileSystemManager() {
        return {
          accessSync() {
            throw new Error("still missing");
          },
        };
      },
    });
    globalThis.__LEXI_SUBPACKAGE__ = [];
    return blind.expose(["art-extra-15"]).then((failed) => {
      assert.strictEqual(failed[0].ok, false);
      assert.ok(failed[0].reason.includes(PAGE_ONLY));
      assert.strictEqual(firstSubpackageLine(), failed[0].reason);
      assert.strictEqual(blind.done("art-extra-15"), false);
      return testHoldPage();
    });
  });
}

function testHoldPage() {
  const backs = [];
  let returned = 0;
  globalThis.wx = {
    navigateBack(options) {
      backs.push(options.delta);
    },
  };
  globalThis.getCurrentPages = () => [{ route: "pages/game/index" }, { route: "packages/art-extra-15/pages/hold/index" }];
  globalThis.__LEXI_PACK_PAGE_BACK__ = () => {
    returned += 1;
  };
  const page = createHoldPage();
  page.onReady();
  assert.deepStrictEqual(backs, [1]);
  assert.strictEqual(returned, 0, "navigateBack waits for unload before the game continues");
  page.onUnload();
  assert.strictEqual(returned, 1);
  page.onUnload();
  assert.strictEqual(returned, 1, "a second unload does not notify again");

  globalThis.getCurrentPages = () => [{ route: "packages/art-extra-15/pages/hold/index" }];
  globalThis.__LEXI_PACK_PAGE_BACK__ = () => {
    returned += 1;
  };
  createHoldPage().onReady();
  assert.strictEqual(backs.length, 1, "the root page does not navigateBack");
  assert.strictEqual(returned, 2);
  globalThis.getCurrentPages = () => [];
  globalThis.__LEXI_PACK_PAGE_BACK__ = () => {
    returned += 1;
  };
  createHoldPage().onReady();
  assert.strictEqual(backs.length, 2, "an unreadable stack still tries to return");
  assert.strictEqual(returned, 2, "that return waits for unload");
  delete globalThis.wx;
  delete globalThis.getCurrentPages;
  delete globalThis.__LEXI_PACK_PAGE_BACK__;
  return Promise.resolve();
}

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
  assert.strictEqual(typeof ensure.done, "function");
  assert.strictEqual(ensure.done("art-ui"), true);
  assert.strictEqual(ensure.done("missing"), false);
  assert.strictEqual(ensure.via("art-ui"), "load");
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
  const exposed = [];
  const pageEnsure = () => Promise.resolve([]);
  pageEnsure.expose = (names) => {
    exposed.push(...names);
    return Promise.resolve([]);
  };
  globalThis.__LEXI_ENSURE_PACKS__ = pageEnsure;
  globalThis.__LEXI_SUBPACKAGE__ = [`subpackage art-extra-15 not preloaded: ${PAGE_ONLY}`];
  assert.strictEqual(retrySubpackageOnce({ used: false }), true);
  assert.deepStrictEqual(exposed, ["art-extra-15"]);
  return testPageFallback();
}).then(() => {
  console.log("subpackage ensure: deduped, concurrency 3, status band retries once, page fallback opens hold");
  console.log("source: Node. Not WeChat DevTools, not a phone.");
}).catch((error) => {
  console.log(error && error.stack ? error.stack : error);
  process.exit(1);
});
