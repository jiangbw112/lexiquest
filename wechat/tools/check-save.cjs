const store = new Map();
const area = {
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  setItem(key, value) { store.set(key, String(value)); },
  removeItem(key) { store.delete(key); },
};
// lib 顶部的 banner 用 var 遮蔽了 localStorage，module 作用域里解析到的是
// __LEXI_HOST__.localStorage，不是 globalThis.localStorage。两个都填，浏览器分支和
// 小程序分支才走同一份内存区。
globalThis.localStorage = area;
globalThis.__LEXI_HOST__ = Object.assign(globalThis.__LEXI_HOST__ || {}, { localStorage: area });
const { createSave, loadSave, writeSave, SAVE_KEY, resolvedClassId } = require("../lib/domain.cjs.js");
const assert = require("assert");
const LOOK = {
  skinId: "peach",
  hairStyle: "bob",
  hairColorId: "brown",
  eyeStyle: "bright",
  clothColorId: "fern",
  glasses: false,
  freckles: false,
};
const NOW = Date.parse("2026-03-01T00:00:00Z");
const save = createSave({
  name: "学习者",
  classId: "warrior",
  appearance: LOOK,
  now: NOW,
  grades: ["G3"],
});
assert.strictEqual(writeSave(save), true);
const loaded = loadSave();
assert.ok(loaded);
assert.strictEqual(loaded.player.name, "学习者");
assert.strictEqual(loaded.xp, 0);
const raw = localStorage.getItem(SAVE_KEY);
assert.ok(raw && raw.includes("学习者"));
console.log("check-save: createSave writeSave loadSave roundtrip");
console.log("source: Node localStorage polyfill or host localStorage. Not wx storage and not a second process.");

// 原来：发明家的门只在网页 vitest（src/domain/class-unlock.test.ts、junior-graduation.test.ts）里钉。
// 现在：1.0.9 把「打败任意一个学期期末」改成「只算当前还开着的年级里的期末」，这条也在小程序包里钉住。
// 为什么：小程序跑的是另一份产物（wechat/lib/domain.cjs.js），网页测试绿不代表这份也绿；
//         而且存档迁移会用 gradeScope 重算 selectedGrades，scope 一丢，门就退回「所有期末都算」。
function newSave(grades) {
  return createSave({ name: "学习者", classId: "warrior", appearance: LOOK, now: NOW, grades });
}
function withFinal(base, examId) {
  return { ...base, examProgress: { ...(base.examProgress ?? {}), [examId]: { cleared: true, bestPhase: 4 } } };
}
const fresh = newSave();
assert.deepStrictEqual(fresh.selectedGrades, ["G3", "G4", "G5", "G6", "Y7"]);
const closedY7 = newSave(["G3", "G4", "G5", "G6"]);
assert.deepStrictEqual(closedY7.selectedGrades, ["G3", "G4", "G5", "G6"]);
assert.deepStrictEqual(newSave(["Y7"]).selectedGrades, ["Y7"]);
assert.strictEqual(resolvedClassId("inventor", withFinal(fresh, "exam_g7_s1_final")), "inventor");
assert.strictEqual(resolvedClassId("inventor", withFinal(closedY7, "exam_g7_s1_final")), "warrior");
assert.strictEqual(resolvedClassId("inventor", withFinal(closedY7, "exam_g3_s1_final")), "inventor");
assert.strictEqual(resolvedClassId("inventor", withFinal(newSave(["Y7"]), "exam_g3_s1_final")), "warrior");
assert.strictEqual(resolvedClassId("inventor", withFinal(closedY7, "exam_g7_s1_mid")), "warrior");
assert.strictEqual(resolvedClassId("inventor", { ...closedY7, unlockedClassIds: ["inventor"] }), "warrior");
assert.strictEqual(writeSave(withFinal(closedY7, "exam_g7_s1_final")), true);
const reloaded = loadSave();
assert.ok(reloaded);
assert.deepStrictEqual(reloaded.selectedGrades, ["G3", "G4", "G5", "G6"]);
assert.strictEqual(resolvedClassId("inventor", reloaded), "warrior");
console.log("check-save: 1.0.9 inventor gate reads only the grades still open (7 cases, plus a save roundtrip)");
process.exit(0);
