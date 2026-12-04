/**
 * 18 个场景各 start 一次，记录节点数和读资源失败数。
 *
 * 用法：
 *   node wechat/tools/scene-smoke.cjs           跑一遍并覆盖写 evidence/w7-scene-smoke.json
 *   node wechat/tools/scene-smoke.cjs --check   只比对不落盘；一致退出 0，过期或场景失败退出 1
 *
 * 加 `--check` 的原因：这个脚本每跑一次就覆写证据文件，本地验证一遍工作区就脏一遍。
 * 不落盘时，`failures` 的增减会直接显示成差异，能分清「树真的变了」和「只是重跑了」。
 */
const { SCENES, createGame, layoutFrame, markChaptersCleared, markExamWordsLearned, openPractice } = require("../lib/game.cjs.js");
const { report: checkEvidence } = require("./evidence-diff.cjs");
const canvas = {
  width: 844,
  height: 390,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
  addEventListener() {},
};
const game = createGame(canvas, { width: 844, height: 390 });
const lossView = {
  won: false,
  stars: null,
  stageId: 1,
  boss: false,
  bossName: "",
  firstChapterClear: false,
  practiceOnly: false,
  thirdReplayReward: false,
  newRecord: false,
  correct: 0,
  total: 1,
  words: [],
  extraWords: 0,
  anyUncorrected: false,
  xpBefore: 0,
  xpAfter: 0,
  card: null,
  items: [],
  equippedCosmeticIds: [],
  equippedOutfitId: "traveler",
  praise: "",
  learnMoreLine: null,
  repeatLine: null,
  bossGateLine: null,
  bossGateWords: [],
  bossStudy: [],
  bossBattleHint: null,
};
const rows = [];
for (const Scene of SCENES) {
  const key = new Scene().key;
  try {
    const scene = game.start(key);
    rows.push({ key, ok: true, nodes: scene.children.length, failures: game.failures.length, payload: "none" });
    console.log(`OK ${key} nodes ${scene.children.length}`);
  } catch (error) {
    if (key !== "battle-results") {
      rows.push({ key, ok: false, error: error.message, payload: "none" });
      console.log(`FAIL ${key} ${error.message}`);
      continue;
    }
    try {
      const scene = game.start(key, lossView);
      rows.push({
        key,
        ok: true,
        nodes: scene.children.length,
        failures: game.failures.length,
        payload: "node fixture, not a played battle",
        withoutPayload: error.message,
      });
      console.log(`OK ${key} nodes ${scene.children.length} with a loss fixture; without payload: ${error.message}`);
    } catch (again) {
      rows.push({ key, ok: false, error: again.message, withoutPayload: error.message, payload: "node fixture" });
      console.log(`FAIL ${key} ${again.message}`);
    }
  }
}
/**
 * 考试的四种画面要自己把场景推到那个状态才排得出来：上面那轮只 `start`，考试永远停在开场。
 * 存档要两步，章节已通 && 该场有词，少一步 `exam-battle` 就被守卫挡在门外。
 * 这四行是给拼写题（48px 槽位 + hint）和结算/休息/失败三块浮层上闸：
 * 那几块当初的故障是「整块没画」，只数节点数看不出来。
 */
function seedExamSave() {
  openPractice();
  markChaptersCleared(["pep_g3_01", "pep_g3_02"]);
  markExamWordsLearned("exam_g3_s1_mid");
}
function openExam() {
  const scene = game.start("exam-battle", { examId: "exam_g3_s1_mid" });
  scene.closeIntro();
  scene.act();
  return scene;
}
function examRow(key, scene, checks, metrics) {
  const bad = checks.filter((check) => !check.ok);
  rows.push({
    key,
    ok: bad.length === 0,
    nodes: scene.children.length,
    failures: game.failures.length,
    payload: "exam save: pep_g3_01/02 cleared + exam_g3_s1_mid words",
    checks: checks.map((check) => `${check.ok ? "ok" : "FAIL"} ${check.label}`),
    metrics,
  });
  for (const check of bad) console.log(`FAIL ${key} ${check.label}`);
  if (bad.length === 0) console.log(`OK ${key} ${checks.length} checks`);
}
const layoutOf = (scene) => layoutFrame(scene, { x: 0, y: 0, w: 844, h: 390 });
const findText = (plan, needle) => plan.texts.find((item) => String(item.text).includes(needle));
const buttonsOf = (plan) => plan.hits.map((hit) => `${hit.text}|${Math.round(hit.w)}x${Math.round(hit.h)}@${Math.round(hit.x)},${Math.round(hit.y)}`);
try {
  seedExamSave();
  const spell = openExam();
  spell.state.question = {
    kind: "spelling",
    prompt: "用键盘拼出「努力工作的」。",
    answer: "hard-working",
    hint: "连字符和撇号要原样输入。",
    wordId: "smoke_spelling",
  };
  spell.drawFight();
  const spellPlan = layoutOf(spell);
  const stem = findText(spellPlan, "用键盘拼出");
  const tip = findText(spellPlan, "连字符");
  const wells = spellPlan.marks.filter((mark) => mark.kind === "well");
  examRow("exam-battle/spelling", spell, [
    { label: "题面画在纸心里 (y 232–260)", ok: Boolean(stem) && stem.y >= 232 && stem.y <= 260 },
    { label: "hint 接在「完成」提示同一行", ok: Boolean(tip) && String(tip.text).startsWith("拼好后点键盘") },
    { label: "hard-working 十二个槽位", ok: wells.length === 12 },
    { label: "槽位 48px 且不压纸边 (276–330)", ok: wells.every((well) => Math.round(well.h) === 48 && well.y >= 276 && well.y + well.h <= 330) },
    { label: "没有溢出/压字", ok: spellPlan.overflow === 0 && spellPlan.overlap === 0 },
  ], { slots: wells.length, slot: wells.length ? Math.round(wells[0].h) : 0, stemY: stem ? Math.round(stem.y) : null, texts: spellPlan.texts.length });

  const won = openExam();
  won.resultIds = ["p_060", "s_042"];
  won.phaseNo = 1;
  won.results(40, false);
  const wonPlan = layoutOf(won);
  examRow("exam-battle/results", won, [
    { label: "经验行画出来", ok: Boolean(findText(wonPlan, "经验")) },
    { label: "称号收下提示画出来", ok: Boolean(findText(wonPlan, "称号")) },
    { label: "两个 168x46 按钮贴底 296", ok: wonPlan.hits.length === 2 && wonPlan.hits.every((hit) => Math.round(hit.w) === 168 && Math.round(hit.h) === 46 && Math.round(hit.y) === 296) },
    { label: "最后一行不压按钮", ok: wonPlan.texts.every((item) => item.y + item.h <= 296) },
    { label: "没有溢出/压字", ok: wonPlan.overflow === 0 && wonPlan.overlap === 0 },
  ], { rows: wonPlan.texts.length, buttons: buttonsOf(wonPlan) });

  const rest = openExam();
  rest.intermission();
  const restPlan = layoutOf(rest);
  examRow("exam-battle/intermission", rest, [
    { label: "休息一下画出来", ok: Boolean(findText(restPlan, "休息一下")) },
    { label: "至少一个 168x46 按钮贴底 296", ok: restPlan.hits.length >= 1 && restPlan.hits.every((hit) => Math.round(hit.w) === 168 && Math.round(hit.h) === 46 && Math.round(hit.y) === 296) },
    { label: "没有溢出/压字", ok: restPlan.overflow === 0 && restPlan.overlap === 0 },
  ], { rows: restPlan.texts.length, buttons: buttonsOf(restPlan) });

  const lost = openExam();
  lost.notice("休息一下", true);
  const lostPlan = layoutOf(lost);
  examRow("exam-battle/notice", lost, [
    { label: "提示画出来", ok: Boolean(findText(lostPlan, "休息一下")) },
    { label: "回地图按钮可点", ok: lostPlan.hits.some((hit) => String(hit.text) === "回地图" && Math.round(hit.h) >= 44 && Math.round(hit.y) === 296) },
    { label: "没有溢出/压字", ok: lostPlan.overflow === 0 && lostPlan.overlap === 0 },
  ], { rows: lostPlan.texts.length, buttons: buttonsOf(lostPlan) });
} catch (error) {
  rows.push({ key: "exam-battle", ok: false, error: error.message, payload: "exam save" });
  console.log(`FAIL exam-battle ${error.message}`);
}
const fs = require("fs");
const path = require("path");
const outPath = path.join(__dirname, "..", "evidence", "w7-scene-smoke.json");
const evidence = {
  source: "Node. Not WeChat DevTools, not a simulator, not a phone.",
  rows,
};
const check = process.argv.includes("--check");
let stale = false;
if (check) {
  let before = null;
  try {
    before = JSON.parse(fs.readFileSync(outPath, "utf8"));
  } catch (error) {
    console.log(`check FAILED evidence/w7-scene-smoke.json: cannot read the committed file (${error.message})`);
    stale = true;
  }
  if (before) stale = !checkEvidence("evidence/w7-scene-smoke.json", before, evidence);
} else {
  fs.writeFileSync(outPath, JSON.stringify(evidence, null, 2));
}
const passed = rows.filter((row) => row.ok).length;
console.log(`scene-smoke ${passed}/${rows.length}`);
if (stale) console.log("check: evidence/w7-scene-smoke.json is stale. Re-run without --check to refresh it.");
process.exit(passed === rows.length && !stale ? 0 : 1);
