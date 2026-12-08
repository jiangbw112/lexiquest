/**
 * 原来：学堂选章在手机上把年级和章节收成同一条芯片。
 * 现在：上排只留年级，选中的是实心深青；章节在下面的列表里，确认写下当前高亮的章。
 * 为什么：进度读这一次场景画出来的字幕。这是 Node 里的游戏包，不是微信开发者工具，也不是真机。
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const game = require("../lib/game.cjs.js");

const VIEW = { w: 844, h: 390 };
const GRADES = ["三年级", "四年级", "五年级", "六年级", "七年级"];
const G3 = [
  ["朋友与家人", "0/29"],
  ["动物好朋友", "0/30"],
  ["花园调色盘", "0/32"],
  ["彩虹数数", "0/28"],
  ["认识新朋友", "0/28"],
  ["爱学习的我", "0/28"],
  ["好吃又健康", "0/28"],
  ["玩具与数字", "0/25"],
];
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
assert(portSrc.includes('if (scene.key === "learn") return scrollAcademy'), "chapter list scrolls on the learn scene");
const layoutSrc = fs.readFileSync(path.join(__dirname, "../engine/phone-v02.ts"), "utf8");
assert(!layoutSrc.includes("0/29"), "the phone layout does not bake in a sample fraction");

function resetStore() {
  globalThis.__LEXI_HOST__.localStorage.clear();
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

function shown(plan) {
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

function assertPhone(plan, label) {
  assert.strictEqual(plan.overflow, 0, `${label} overflow`);
  assert.ok(plan.minFont >= 14, `${label} font ${plan.minFont}`);
  assert.ok(plan.hits.length === 0 || plan.minHit >= 44, `${label} hit ${plan.minHit}`);
  assert.ok(plan.minGap === null || plan.minGap >= 8, `${label} gap ${plan.minGap}`);
}

function openLearn() {
  resetStore();
  const runtime = game.createGame(canvas(), { width: 844, height: 390 });
  game.bootSave();
  const added = game.createProfile(game.createSave({
    name: "学习者",
    classId: "warrior",
    appearance: LOOK,
    now: Date.parse("2026-03-01T00:00:00Z"),
    grades: ["G3", "G4", "G5", "G6", "Y7"],
  }));
  assert.strictEqual(added.ok, true, added.reason || "profile");
  runtime.start("learn");
  return runtime;
}

function gradeRow(plan) {
  return GRADES.map((label) => hits(plan, label)[0]);
}

const runtime = openLearn();
const scene = runtime.active();
let plan = game.layoutFrame(scene, VIEW);
const labels = shown(plan);
assert.ok(labels.includes("学堂"), labels.join(" | "));
assert.ok(!labels.some((item) => item.startsWith("学堂 ·")), labels.join(" | "));
const chips = gradeRow(plan);
assert.ok(chips.every(Boolean), `grades ${plan.hits.map((item) => item.text).join(",")}`);
assert.ok(chips.every((hit) => Math.abs(hit.y - chips[0].y) < 0.5), "grade chips share one row");
const firstChapter = hits(plan, "朋友与家人")[0];
assert.ok(firstChapter, "first chapter row");
assert.ok(firstChapter.y > chips[0].y + chips[0].h, "chapters sit below the grade row");
assert.ok(firstChapter.w > chips[0].w * 2, "a chapter row is not a grade chip");
for (const [name, progress] of G3.slice(0, 3)) {
  assert.ok(labels.includes(name), name);
  assert.ok(labels.includes(progress), progress);
}
assert.ok(!labels.includes("彩虹数数"), "the fourth chapter waits below the fold");
assert.strictEqual(hits(plan, "确认").length, 0, "confirm stays disabled until a chapter is highlighted");
assert.ok(labels.includes("确认"));
assert.strictEqual(hits(plan, "取消").length, 1);
assert.strictEqual(hits(plan, "返回").length, 1);
const teal = plan.marks.find((mark) => mark.fill === "#1F6F64");
assert.ok(teal && teal.kind === "well" && teal.alpha === undefined && teal.stroke === "#1F6F64", JSON.stringify(teal));
assert.ok(Math.abs(teal.y - chips[0].y) < 0.5, "the solid teal well is the selected grade");
assert.ok(!plan.marks.some((mark) => mark.fill === "#1F6F64" && mark.alpha !== undefined && mark.alpha < 1));
assertPhone(plan, "picker");
for (const view of [{ w: 667, h: 375 }, { w: 915, h: 412 }, { w: 1024, h: 768 }]) {
  assertPhone(game.layoutFrame(scene, view), `${view.w}x${view.h}`);
}
console.log("grade row is solid teal and the first three chapters show runtime 0/n");

const save = game.getSave();
assert.ok(save, "save");
save.wordCards = {
  ...save.wordCards,
  friend: { wordId: "friend", collectedAt: Date.parse("2026-03-01T00:00:00Z"), masteryBadge: false },
};
scene.draw();
plan = game.layoutFrame(scene, VIEW);
assert.ok(shown(plan).includes("1/29"), shown(plan).join(" | "));
assert.ok(shown(plan).includes("0/30"), shown(plan).join(" | "));
assert.ok(!shown(plan).includes("0/29"));
console.log("one learned word updates the numerator and leaves the next chapter");

scene.__academyChapterScroll = 5;
plan = game.layoutFrame(scene, VIEW);
const scrolled = shown(plan);
assert.ok(scrolled.includes("爱学习的我") && scrolled.includes("好吃又健康") && scrolled.includes("玩具与数字"));
assert.ok(!scrolled.includes("朋友与家人"));
assert.strictEqual(scene.__academyChapterScroll, 5);
assert.strictEqual(scene.__academyChapterScrollMax, 5);
assertPhone(plan, "scrolled");
console.log("offset 5 shows the last three chapters");

scene.__academyChapterScroll = 0;
plan = game.layoutFrame(scene, VIEW);
press(scene, plan, "取消");
plan = game.layoutFrame(scene, VIEW);
assert.ok(shown(plan).includes("朋友与家人"), "cancel stays on the picker when no chapter is chosen");
press(scene, plan, "七年级");
plan = game.layoutFrame(scene, VIEW);
assert.ok(shown(plan).includes("认识新同学"), shown(plan).join(" | "));
assert.ok(!shown(plan).includes("朋友与家人"));
const y7 = plan.marks.find((mark) => mark.fill === "#1F6F64");
const y7Hit = hits(plan, "七年级")[0];
assert.ok(y7 && y7Hit && Math.abs(y7.y - y7Hit.y) < 0.5);
press(scene, plan, "三年级");
plan = game.layoutFrame(scene, VIEW);
assert.ok(shown(plan).includes("朋友与家人"));
assert.ok(shown(plan).includes("1/29"));
console.log("七年级 lists the catalog that is already in the repo");

press(scene, plan, "返回");
assert.strictEqual(runtime.active().key, "overworld");
console.log("返回 leaves the picker for the village");

runtime.start("learn");
const again = runtime.active();
plan = game.layoutFrame(again, VIEW);
press(again, plan, "朋友与家人");
plan = game.layoutFrame(again, VIEW);
assert.strictEqual(hits(plan, "确认").length, 1);
const row = hits(plan, "朋友与家人")[0];
assert.ok(plan.marks.some((mark) => mark.fill === "#D6ECE4" && row && Math.abs(mark.y - row.y) < 0.5));
press(again, plan, "确认");
plan = game.layoutFrame(again, VIEW);
assert.strictEqual(again.phase, "study");
assert.strictEqual(hits(plan, "听一听").length, 1, shown(plan).join(" | "));
assert.strictEqual(game.getSave().learnSelection.chapterId, "pep_g3_01");
assert.strictEqual(game.getSave().learnSelection.grade, "G3");
console.log("确认 writes the highlighted chapter and opens study");
console.log("source: Node game bundle. Not WeChat DevTools, not a phone.");
