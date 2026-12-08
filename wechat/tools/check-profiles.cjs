/**
 * 原来：先选角色没有单独的横屏检查，六格、滚动和读不了的删除都只在桌面场景里。
 * 现在：用打好的游戏包走空名单、六格滚动、满员禁用，以及家长密码后的再按一次删除。
 * 为什么：这是 Node 里的场景，不是微信开发者工具，也不是真机。
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const game = require("../lib/game.cjs.js");

const VIEW = { w: 844, h: 390 };
const SUBTITLE = "每次打开都先到这里。本机最多 6 个角色。没有角色密码。";
const PIN_NOTE = "用来避免孩子不小心改掉年级和每日目标。清掉小程序数据后要重新设置。这不是安全登录。";
const UNREADABLE = "这个角色读不了，没有改动已有角色。";
const NAMES = ["小叶", "阿木", "星河", "青禾", "暖暖", "林间"];
const LOOK = {
  skinId: "peach",
  hairStyle: "bob",
  hairColorId: "brown",
  eyeStyle: "bright",
  clothColorId: "fern",
  glasses: false,
  freckles: false,
};

const portSrc = fs.readFileSync(path.join(__dirname, "../pages/game/port.js"), "utf8");
assert(portSrc.includes("if (!gateActive() || packsReady(scenePacks(key)))"), "scene start still waits for packs");
assert(portSrc.includes("return loadingFrame(ctx, frame);"), "a scene still holds on the loading frame");
assert(portSrc.includes('if (scene.key === "profiles") return scrollProfiles'), "profiles list scrolls on its own");

const store = globalThis.__LEXI_HOST__.localStorage;
const doc = globalThis.__LEXI_HOST__.document;

function resetStore() {
  store.clear();
}

function bindPins() {
  for (const id of ["pin-form", "pin-input", "pin-confirm", "pin-answer", "pin-error", "pin-title", "pin-note", "pin-forgot-button", "pin-submit", "pin-confirm-label", "pin-entry", "pin-forgot", "pin-challenge", "pin-cooldown", "profile-import"]) {
    game.bindField(id);
  }
}

function hex(bytes) {
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function storePin(pin) {
  const salt = new Uint8Array(16).fill(9);
  const hash = game.pbkdf2Hex(pin, salt, 1);
  store.setItem("lexiquest.parent-pin.v1", JSON.stringify({
    version: 1,
    algo: "PBKDF2-SHA256",
    iterations: 1,
    salt: hex(salt),
    hash,
  }));
}

function addProfile(name, grades) {
  const added = game.createProfile(game.createSave({
    name,
    classId: "warrior",
    appearance: LOOK,
    now: Date.parse("2026-03-01T00:00:00Z"),
    grades,
  }));
  assert.strictEqual(added.ok, true, added.reason || "profile");
  return added.slotId;
}

function canvas() {
  return {
    width: 844,
    height: 390,
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 844, height: 390 };
    },
    addEventListener() {},
  };
}

function texts(plan) {
  return plan.items.filter((item) => item.text && item.fontPx > 0).map((item) => item.text);
}

function hits(plan, label) {
  return plan.hits.filter((item) => item.text === label);
}

function press(scene, plan, label) {
  const hit = hits(plan, label)[0];
  assert.ok(hit, `missing hit ${label}; hits=${plan.hits.map((item) => item.text).join(",")}`);
  return game.pressFrame(scene, VIEW, hit.x + hit.w / 2, hit.y + hit.h / 2);
}

async function waitUntil(scene, label, ready) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const plan = game.layoutFrame(scene, VIEW);
    if (ready(plan)) return plan;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const plan = game.layoutFrame(scene, VIEW);
  assert.fail(`${label}; texts=${texts(plan).join(" | ")}`);
}

function assertPhone(plan, label) {
  assert.strictEqual(plan.overflow, 0, `${label} overflow`);
  assert.ok(plan.minFont >= 14, `${label} font ${plan.minFont}`);
  assert.ok(plan.hits.length === 0 || plan.minHit >= 44, `${label} hit ${plan.minHit}`);
  assert.ok(plan.minGap === null || plan.minGap >= 8, `${label} gap ${plan.minGap}`);
}

async function main() {
  assert.strictEqual(game.shellCopy(false).pinNote, PIN_NOTE);
  assert.ok(game.shellCopy(true).pinNote.includes("这台电脑"));
  assert.ok(!game.shellCopy(false).pinNote.includes("浏览器"));

  resetStore();
  bindPins();
  const runtime = game.createGame(canvas(), { width: 844, height: 390 });

  runtime.start("profiles");
  let scene = runtime.active();
  let plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes(SUBTITLE), texts(plan).join(" | "));
  assert.ok(texts(plan).includes("还没有角色。"));
  assert.strictEqual(hits(plan, "新建角色").length, 1);
  assert.strictEqual(hits(plan, "读入存档").length, 1);
  assertPhone(plan, "empty");
  console.log("empty subtitle and both actions");

  addProfile("小叶", ["G3"]);
  scene.draw();
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes("小叶"));
  assert.ok(texts(plan).some((item) => item.includes("已学") && item.includes("个词")));
  assert.ok(!texts(plan).some((item) => item.startsWith("每日目标")), texts(plan).join(" | "));
  assert.strictEqual(hits(plan, "选这个").length, 1);
  assert.strictEqual(hits(plan, "新建角色").length, 1);
  assertPhone(plan, "one");
  console.log("one profile keeps new and import");

  for (let index = 1; index < NAMES.length; index += 1) addProfile(NAMES[index], index % 2 === 0 ? ["G4"] : ["G3", "G4"]);
  scene.draw();
  scene.__profilesScroll = 0;
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes("小叶") && texts(plan).includes("阿木") && texts(plan).includes("星河"));
  assert.ok(!texts(plan).includes("青禾"));
  assert.strictEqual(hits(plan, "选这个").length, 2);
  assert.strictEqual(hits(plan, "新建角色").length, 0);
  assert.strictEqual(hits(plan, "读入存档").length, 0);
  assert.ok(texts(plan).includes("新建角色") && texts(plan).includes("读入存档"));
  assert.strictEqual(scene.__profilesScrollMax, 4);
  assertPhone(plan, "six");
  console.log("six at offset 0 disables both actions and leaves the third row short");

  scene.__profilesScroll = 2;
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes("星河") && texts(plan).includes("青禾") && texts(plan).includes("暖暖"));
  assert.ok(!texts(plan).includes("小叶") && !texts(plan).includes("林间"));
  assert.strictEqual(hits(plan, "选这个").length, 2);

  scene.__profilesScroll = 4;
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes("暖暖") && texts(plan).includes("林间"));
  assert.ok(!texts(plan).includes("青禾") && !texts(plan).includes("小叶"));
  assert.strictEqual(hits(plan, "选这个").length, 2);
  assert.strictEqual(scene.__profilesScroll, 4);
  assertPhone(plan, "six-end");
  console.log("offset 2 and offset 4 keep two tappable rows");

  runtime.start("title");
  resetStore();
  bindPins();
  storePin("1357");
  addProfile("小叶", ["G3"]);
  const broken = addProfile("阿木", ["G4"]);
  store.setItem(`lexiquest.profile.v1.${broken}`, "{");
  runtime.start("profiles");
  scene = runtime.active();
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes("小叶"));
  assert.ok(texts(plan).includes("读不了"));
  assert.ok(texts(plan).includes(UNREADABLE));
  assert.strictEqual(hits(plan, "请家长删").length, 1);
  assert.ok(!texts(plan).includes("再按一次"));
  press(scene, plan, "请家长删");
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes("输入家长密码"), texts(plan).join(" | "));
  assert.ok(texts(plan).includes(PIN_NOTE));
  assert.ok(texts(plan).includes("先输入家长密码。"));
  assert.ok(texts(plan).includes("密码"));
  assert.strictEqual(hits(plan, "确认").length, 1);
  assert.strictEqual(hits(plan, "忘记密码").length, 1);
  assert.strictEqual(hits(plan, "新建角色").length, 0);
  assert.strictEqual(hits(plan, "读入存档").length, 0);
  assert.ok(!texts(plan).includes("新建角色") && !texts(plan).includes("读入存档"));
  const scrim = plan.marks.find((mark) => mark.alpha === 0.45 && mark.w === VIEW.w && mark.h === VIEW.h);
  const card = plan.marks.find((mark) => mark.fill === "#3B2A20" && mark.kind === "well");
  const fieldMark = plan.marks.find((mark) => mark.fill === "#FFFFFF");
  assert.ok(scrim, "pin scrim");
  assert.ok(card && Math.round(card.x) === 142 && Math.round(card.y) === 48 && Math.round(card.w) === 560 && Math.round(card.h) === 294, JSON.stringify(card));
  assert.ok(fieldMark, "thin password field");
  const password = plan.items.find((item) => item.text === "密码");
  assert.ok(password && password.align !== "center", "password placeholder stays left");
  assertPhone(plan, "pin");
  console.log("unreadable row asks for the parent pin on the canvas");

  const input = doc.getElementById("pin-input");
  assert.ok(input, "pin input");
  input.value = "1357";
  press(scene, plan, "确认");
  plan = await waitUntil(scene, "pin dialog stayed open", (next) => !texts(next).includes("输入家长密码"));
  press(scene, plan, "请家长删");
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(texts(plan).includes("再按一次，删除这个角色"), texts(plan).join(" | "));
  assert.ok(texts(plan).includes("再按一次"));
  assert.strictEqual(hits(plan, "再按一次").length, 1);
  assertPhone(plan, "armed");
  console.log("right pin arms the second press");

  press(scene, plan, "再按一次");
  plan = game.layoutFrame(scene, VIEW);
  assert.ok(!texts(plan).includes("读不了"), texts(plan).join(" | "));
  assert.ok(texts(plan).includes("小叶"));
  assert.ok(texts(plan).includes("已删掉读不了的角色。"));
  console.log("second press deletes the unreadable profile");

  runtime.start("create", { grades: ["G3"] });
  const created = runtime.active();
  assert.strictEqual(created.key, "create");
  const createPlan = game.layoutFrame(created, VIEW);
  assert.ok(texts(createPlan).some((item) => item.includes("选一个职业") || item.includes("出发") || item.includes("年级")));
  assert.ok(!texts(createPlan).includes(SUBTITLE));
  console.log("create-character stays off this page");
  console.log("source: Node game bundle. Not WeChat DevTools, not a phone.");
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
