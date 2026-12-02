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
const { SCENES, createGame } = require("../lib/game.cjs.js");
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
