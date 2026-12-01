/**
 * 逐场景画一帧，记下 drawImage 用到的原图。
 * 不调用 pack-art / pack-public。--apply-forest 只删除「未映射且路径含 forest」的文件。
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const wechat = path.resolve(here, "..");
const applyForest = process.argv.includes("--apply-forest");

globalThis.__LEXI_READ_FILE__ = (rel) => {
  try {
    return fs.readFileSync(path.join(wechat, rel), "utf8");
  } catch (error) {
    return null;
  }
};
const { readAsset } = require(path.join(wechat, "platform/read-asset.js"));
const { examIds, expandTrackedScenes } = require(path.join(here, "dynamic-asset-paths.cjs"));
const packed = require(path.join(wechat, "packages/art-index.js"));
const readUrls = new Set();
globalThis.__LEXI_READ_ASSET__ = (url) => {
  readUrls.add(url);
  return readAsset(url);
};
const requested = [];
globalThis.__LEXI_PACKED_IMAGE__ = (url) => {
  requested.push(url);
  return Object.prototype.hasOwnProperty.call(packed, url) ? packed[url] : null;
};
const bitmaps = {};
for (const url of Object.keys(packed)) bitmaps[url] = { width: 1, height: 1, __url: url };
globalThis.__LEXI_IMAGE_BITMAPS__ = bitmaps;

const game = require(path.join(wechat, "lib/game.cjs.js"));
const canvas = {
  width: 844,
  height: 390,
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 844, height: 390 };
  },
  addEventListener() {},
};
const view = { w: 844, h: 390 };

function recordingCtx(used) {
  const bag = {};
  return new Proxy(bag, {
    get(target, prop) {
      if (prop === "drawImage") {
        return (bitmap) => {
          if (bitmap && bitmap.__url) used.add(bitmap.__url);
        };
      }
      if (prop === "measureText") return () => ({ width: 12 });
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}

const byScene = {};
function remember(key, used) {
  if (!byScene[key]) byScene[key] = new Set();
  for (const url of used) if (packed[url]) byScene[key].add(url);
}

function paintScene(runtime, before, requestedKey) {
  const scene = runtime.active();
  if (!scene) return;
  if (scene.load && scene.load.totalToLoad > 0) scene.load.start();
  const used = new Set(requested.slice(before).filter((url) => packed[url]));
  const ctx = recordingCtx(used);
  try {
    game.paintFrame(scene, ctx, view);
  } catch (error) {
    console.log(`paint ${scene.key} ${error.message}`);
  }
  function walk(node) {
    if (!node) return;
    if (node.texture && scene.textures) {
      const tex = scene.textures.get(node.texture);
      if (tex && tex.image && packed[tex.image]) used.add(tex.image);
    }
    for (const child of node.list || []) walk(child);
  }
  walk(scene.children);
  remember(requestedKey, used);
  if (scene.key !== requestedKey) remember(scene.key, used);
  console.log(`scene ${requestedKey} active ${scene.key} images ${used.size}`);
}

function visit(key, data) {
  const before = requested.length;
  const runtime = game.createGame(canvas, { width: 844, height: 390 });
  try {
    runtime.start(key, data);
  } catch (error) {
    console.log(`start ${key} ${error.message}`);
    return;
  }
  paintScene(runtime, before, key);
}

function visitExam(examId) {
  const before = requested.length;
  const runtime = game.createGame(canvas, { width: 844, height: 390 });
  try {
    runtime.start("exam-battle", { examId });
  } catch (error) {
    console.log(`start exam-battle ${examId} ${error.message}`);
    return;
  }
  const scene = runtime.active();
  if (!scene || scene.key !== "exam-battle") {
    console.log(`exam ${examId} active ${scene && scene.key}`);
    return;
  }
  paintScene(runtime, before, "exam-battle");
}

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
  bossStudy: [],
  bossBattleHint: null,
};

for (const Scene of game.SCENES) {
  const key = new Scene().key;
  const data = key === "battle-results" ? lossView : undefined;
  visit(key, data);
}
visit("boot");
visit("title");
visit("grades", { grades: [] });
visit("create", { grades: ["G3"] });
const practice = game.openPractice();
visit("learn");
visit("battle", { stageId: practice.stageId, chapterId: practice.chapterId });
visit("stages");
visit("overworld");
const exams = examIds(path.join(wechat, ".."));
console.log(`exams ${exams.length}`);
for (const examId of exams) {
  game.markExamWordsLearned(examId);
  visitExam(examId);
}

const appearance = game.getSave() && game.getSave().player.appearance;
const classIds = ["warrior", "mage", "ranger", "healer", "explorer"];
const chapterIds = [];
for (const rel of ["src/domain/chapters/chapters_v0.2.json", "src/domain/chapters/yilin_g7_chapters_v1.json"]) {
  const text = fs.readFileSync(path.join(wechat, "..", rel), "utf8");
  for (const match of text.matchAll(/"chapter_id": "([^"]+)"/g)) chapterIds.push(match[1]);
}
const uniqueChapters = [...new Set(chapterIds)].filter((id) => id !== "forest_adventure");
console.log(`chapters ${uniqueChapters.length}`);
for (const classId of classIds) {
  game.bootSave();
  try {
    const save = game.createSave({
      name: "学习者",
      classId,
      appearance,
      now: Date.parse("2026-03-01T00:00:00Z"),
      grades: ["G3", "G4", "G5", "G6", "G7"],
    });
    const added = game.createProfile(save);
    if (!added.ok) {
      console.log(`profile ${classId} ${added.reason}`);
      continue;
    }
  } catch (error) {
    console.log(`profile ${classId} ${error.message}`);
    continue;
  }
  if (classId === "warrior") {
    for (const chapterId of uniqueChapters) {
      visit("battle", { chapterId, stageId: 1 });
      visit("battle", { chapterId, stageId: 5 });
      visit("stages", { chapterId });
    }
  } else {
    visit("battle", { chapterId: uniqueChapters[0], stageId: 1 });
    visit("wardrobe");
  }
}

// 原来：只记下这一帧 drawImage 点到的原图。三年级期中进了考试场景，更高年级和期末不进。
// 现在：考试目录按前缀补全，已经画过职业身体的场景补上发明家图集。
// 为什么：exam-art 和 class-atlas 用模板拼路径，抽一帧覆盖不到其余年级和发明家。
expandTrackedScenes(byScene, packed);

const baseKeys = ["boot", "title", "grades"];
const base = [...new Set(baseKeys.flatMap((key) => [...(byScene[key] || [])]))].sort();
const sceneOut = {};
for (const [key, urls] of Object.entries(byScene)) sceneOut[key] = [...urls].sort();
const union = [...new Set([...base, ...Object.values(sceneOut).flat()])].sort();
const unmapped = Object.keys(packed).filter((url) => !union.includes(url)).sort();
const packages = {};
for (const [url, rel] of Object.entries(packed)) {
  const parts = String(rel).split("/");
  const name = parts[0] === "packages" ? parts[1] : "main";
  if (!packages[name]) packages[name] = [];
  packages[name].push(url);
}
for (const name of Object.keys(packages)) packages[name].sort();

function walk(dir, acc) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
}
const packageFiles = [];
walk(path.join(wechat, "packages"), packageFiles);
const mappedPaths = new Set(Object.values(packed));
const jsonIndex = require(path.join(wechat, "packages/art-json-index.js"));
for (const rel of Object.values(jsonIndex)) mappedPaths.add(rel);
const drawnJson = new Set();
for (const url of readUrls) {
  if (jsonIndex[url]) drawnJson.add(jsonIndex[url]);
}
const forest = packageFiles
  .map((full) => ({ full, rel: path.relative(wechat, full).split(path.sep).join("/") }))
  .filter((item) => item.rel.toLowerCase().includes("forest"));
const forestReport = forest.map((item) => {
  const imageUrl = Object.keys(packed).find((url) => packed[url] === item.rel) || "";
  const jsonUsed = drawnJson.has(item.rel);
  const unmappedFile = imageUrl ? !union.includes(imageUrl) : !jsonUsed;
  return { rel: item.rel, bytes: fs.statSync(item.full).size, imageUrl, unmapped: unmappedFile, jsonUsed };
});

const plan = {
  base,
  byScene: sceneOut,
  packages,
  unmapped,
  source: "Node drawImage trace. Not WeChat DevTools, not a phone.",
};
const body = `// Generated by wechat/tools/plan-assets.mjs. Do not edit by hand.\nmodule.exports = ${JSON.stringify(plan, null, 2)};\n`;
fs.writeFileSync(path.join(wechat, "packages/asset-plan.js"), body);
fs.writeFileSync(path.join(wechat, "evidence/w14-w4-unmapped.json"), `${JSON.stringify({
  artIndex: Object.keys(packed).length,
  union: union.length,
  base: base.length,
  unmapped,
  forest: forestReport,
}, null, 2)}\n`);
console.log(`base ${base.length}`);
console.log(`union ${union.length}`);
console.log(`art-index ${Object.keys(packed).length}`);
console.log(`unmapped ${unmapped.length}`);
console.log(`forest files ${forestReport.length}`);
for (const item of forestReport) console.log(`${item.unmapped ? "UNMAPPED" : "mapped"} ${item.bytes} ${item.rel}`);

if (applyForest) {
  let removed = 0;
  let bytes = 0;
  for (const item of forestReport) {
    if (!item.unmapped) continue;
    fs.rmSync(path.join(wechat, item.rel));
    removed += 1;
    bytes += item.bytes;
    console.log(`deleted ${item.rel}`);
  }
  const next = { ...packed };
  for (const item of forestReport) {
    if (item.unmapped && item.imageUrl) delete next[item.imageUrl];
  }
  fs.writeFileSync(path.join(wechat, "packages/art-index.js"), `module.exports = ${JSON.stringify(next, null, 2)};\n`);
  const jsonNext = { ...jsonIndex };
  let jsonDropped = 0;
  for (const [url, rel] of Object.entries(jsonIndex)) {
    if (!String(rel).toLowerCase().includes("forest")) continue;
    if (!forestReport.some((item) => item.rel === rel && item.unmapped)) continue;
    delete jsonNext[url];
    jsonDropped += 1;
  }
  fs.writeFileSync(path.join(wechat, "packages/art-json-index.js"), `module.exports = ${JSON.stringify(jsonNext, null, 2)};\n`);
  console.log(`deleted forest files ${removed} bytes ${bytes}`);
  console.log(`art-index keys ${Object.keys(next).length}`);
  console.log(`art-json-index dropped ${jsonDropped}`);
}
process.exit(0);
