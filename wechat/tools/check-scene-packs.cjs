/**
 * 有 wx.loadSubpackage 时，场景要的分包没就绪就只画「载入中」。
 * 文件还不可读时，先打开占位页，返回之后才 start。
 * 不是微信开发者工具，也不是真机。
 */
const assert = require("assert");
const plan = require("../packages/asset-plan.js");
const packed = require("../packages/art-index.js");
const { createEnsurePacks } = require("../platform/subpackages.js");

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

const overworld = packsOf(plan.byScene.overworld);
for (const name of ["art-extra-15", "art-extra-01", "art-extra-02", "art-extra-04", "art-extra-09"]) {
  assert.ok(overworld.includes(name), `overworld missing ${name}`);
}
assert.ok(packsOf(plan.byScene.boot).includes("art-extra-15"), "boot missing art-extra-15");
assert.strictEqual(plan.base[0], "assets/atlases/actors.png");
assert.ok(String(packed["assets/atlases/actors.png"]).includes("art-extra-15"));

const closed = new Set(["art-extra-01", "art-extra-02", "art-extra-04", "art-extra-15"]);
const pendingNav = [];
const opened = [];
const host = {
  loadSubpackage(options) {
    options.success();
  },
  getFileSystemManager() {
    return {
      accessSync(file) {
        const path = String(file);
        for (const name of closed) {
          if (path.includes(`/${name}/`)) throw new Error(`closed ${name}`);
        }
      },
      readFile(options) {
        if (options && typeof options.fail === "function") options.fail({ errMsg: "readFile is not this test" });
      },
    };
  },
  navigateTo(options) {
    pendingNav.push(options.url);
  },
};

globalThis.wx = host;
globalThis.__LEXI_ENSURE_PACKS__ = createEnsurePacks(host);
globalThis.__LEXI_SUBPACKAGE__ = [];
globalThis.__LEXI_IMAGE_BITMAPS__ = {};
globalThis.__LEXI_IMAGE_REQUESTS__ = [];

const { attach } = require("../pages/game/port.js");

const pendingImages = [];
class FakeImage {
  constructor() {
    this._src = "";
    this.onload = null;
    this.onerror = null;
    this.width = 8;
    this.height = 8;
  }
  set src(value) {
    this._src = value;
    if (!value) return;
    srcs.push(String(value));
    pendingImages.push(() => {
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
const srcs = [];
const drawn = [];
const ctx = {
  fillStyle: "",
  font: "",
  textBaseline: "",
  fillRect() {},
  fillText(text) {
    drawn.push(String(text));
  },
  save() {},
  restore() {},
  translate() {},
  measureText() {
    return { width: 12 };
  },
  drawImage() {},
};

function releaseNav() {
  const url = pendingNav.shift();
  assert.ok(url, "no hold page was waiting");
  const name = url.split("/")[2];
  opened.push(name);
  closed.delete(name);
  const back = globalThis.__LEXI_PACK_PAGE_BACK__;
  assert.strictEqual(typeof back, "function");
  back();
  return name;
}

function flushImages() {
  let guard = 0;
  while (pendingImages.length && guard < 5000) {
    const batch = pendingImages.splice(0, pendingImages.length);
    for (const run of batch) run();
    guard += 1;
  }
}

async function drain(steps) {
  for (let i = 0; i < steps; i += 1) await Promise.resolve();
}

function onlyLoading(shown) {
  assert.ok(shown.texts.every((item) => item.text === "载入中"), `texts ${shown.texts.map((item) => item.text).join("|")}`);
  assert.strictEqual(shown.hits.length, 0);
}

async function main() {
  const port = attach(canvas, { w: 844, h: 390 });
  const armed = port.armImages(canvas);
  assert.ok(armed > 0, "packs that are already readable still decode");
  assert.ok(!srcs.some((src) => src.includes("art-extra-15")), `decoded a closed pack ${srcs.join(",")}`);
  const blocked = port.paint(ctx, { w: 844, h: 390 });
  onlyLoading(blocked);
  assert.strictEqual(port.runtime.active(), null, "boot does not start while art-extra-15 is closed");
  assert.deepStrictEqual(port.press(120, 80, { w: 844, h: 390 }), []);
  await drain(12);
  assert.ok(pendingNav.some((url) => url.includes("art-extra-15")), `nav ${pendingNav.join(",")}`);
  const still = port.paint(ctx, { w: 844, h: 390 });
  onlyLoading(still);
  assert.ok(drawn.every((text) => text === "载入中"), `drew ${drawn.join("|")}`);

  port.runtime.start("overworld");
  await drain(8);
  const waitingVillage = port.paint(ctx, { w: 844, h: 390 });
  onlyLoading(waitingVillage);
  assert.strictEqual(port.runtime.active(), null, "overworld starts before its packs are open");
  assert.ok(drawn.every((text) => text === "载入中"), `village drew early ${drawn.join("|")}`);

  let revealed = null;
  let guard = 0;
  while (closed.size && guard < 12) {
    assert.ok(pendingNav.length, `closed ${[...closed].join(",")} but no page is open`);
    releaseNav();
    await drain(12);
    flushImages();
    await drain(4);
    const shown = port.paint(ctx, { w: 844, h: 390 });
    if (shown.texts.some((item) => item.text !== "载入中")) {
      revealed = opened.slice();
      break;
    }
    guard += 1;
  }
  flushImages();
  await drain(6);
  const shown = port.paint(ctx, { w: 844, h: 390 });
  if (!revealed && shown.texts.some((item) => item.text !== "载入中")) revealed = opened.slice();
  const key = port.runtime.active() && port.runtime.active().key;
  // 没有存档时村子会马上改去选角色。两条都说明分包页返回之后才开始画。
  assert.ok(key === "overworld" || key === "profiles", `active ${key}`);
  assert.ok(revealed, "scene never left 载入中");
  assert.ok(!shown.texts.some((item) => item.text === "载入中"), "scene still covered after packs opened");
  assert.ok(shown.texts.length > 0, "scene drew no text");
  for (const name of ["art-extra-15", "art-extra-01", "art-extra-02", "art-extra-04"]) {
    assert.ok(revealed.includes(name), `drew before opening ${name}; opened ${revealed.join(",")}`);
  }
  assert.ok(!port.runtime.failures.some((item) => String(item).includes("image decode failed")), port.runtime.failures.join(" | "));
  const fontRows = await port.fonts;
  assert.ok(fontRows.every((row) => row.ok === false), "this fake wx cannot read font files");
  console.log(`scene packs: held boot and overworld, opened ${opened.join(",")}, landed ${key}`);
  console.log("source: Node fake wx. Not WeChat DevTools, not a phone.");
  delete globalThis.wx;
  delete globalThis.__LEXI_ENSURE_PACKS__;
  process.exit(0);
}

main().catch((error) => {
  console.log(error && error.stack ? error.stack : error);
  process.exit(1);
});
