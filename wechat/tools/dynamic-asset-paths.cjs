/**
 * 考试图和职业图的地址是模板拼出来的。
 * 抽一帧三年级期中，跟踪不到四到六年级、期末背景，也跟踪不到发明家。
 * 检查用这份名单对照 art-index，不能只核对计划自己写下的 unmapped。
 */
const fs = require("fs");
const path = require("path");

const POSES = ["idle", "attack", "hit", "defeat"];
const EXAM_PREFIXES = [
  "assets/exam/midterm/",
  "assets/exam/final/",
  "assets/exam/bg/",
];
const INVENTOR_SHEET_KEYS = ["cls:inventor:side", "cls:inventor:top", "cls:inventor:top@1x"];
const PORTRAIT_SHEET_KEYS = ["cls:portraits", "cls:portraits_locked"];
const INVENTOR_PORTRAIT_FRAMES = {
  "assets/classes/v1.0/portrait/cls_portraits@2x.json": ["portrait_inventor_side", "portrait_inventor_top_s"],
  "assets/classes/v1.0/portrait/cls_portraits_locked@2x.json": [
    "portrait_inventor_locked",
    "portrait_inventor_side_locked",
    "portrait_inventor_top_s_locked",
  ],
};

function repoRootFromHere() {
  return path.resolve(__dirname, "../..");
}

function readPacks(repoRoot) {
  const dir = path.join(repoRoot, "src/domain/content");
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith("-pack.json"))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")))
    .filter((pack) => pack && pack.enabled !== false);
}

function gradeNo(grade) {
  if (grade === "Y7") return 3;
  const parsed = Number(String(grade).replace(/\D/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 3;
}

function examArt(pack, grade) {
  const row = (pack.grades || []).find((item) => item.id === grade);
  if (row && row.examArt && row.examArt.badgeHex && row.examArt.cloakHex) return row.examArt;
  return { badgeHex: "EBC873", cloakHex: "379786" };
}

function sheet(dir, name) {
  return `${dir}/${name}@2x.png`;
}

function examIds(repoRoot = repoRootFromHere()) {
  const ids = [];
  for (const pack of readPacks(repoRoot)) {
    for (const exam of pack.exams || []) {
      if (exam && exam.id) ids.push(exam.id);
    }
  }
  return ids;
}

function examImageUrls(repoRoot = repoRootFromHere()) {
  const urls = new Set();
  for (const pack of readPacks(repoRoot)) {
    for (const exam of pack.exams || []) {
      if (!exam || (exam.kind !== "mid" && exam.kind !== "final")) continue;
      const g = gradeNo(exam.grade);
      const art = examArt(pack, exam.grade);
      if (exam.kind === "mid") {
        const dir = `assets/exam/midterm/boss/exam_midterm/g${g}/v0.1/atlas`;
        const shared = "assets/exam/midterm/boss/exam_midterm/shared/v0.1/atlas";
        for (const pose of POSES) urls.add(sheet(dir, `boss_exam_midterm_g${g}_w_${pose}`));
        urls.add(sheet(shared, "boss_exam_midterm_shared_glow_w"));
        urls.add(sheet(shared, `boss_exam_midterm_shared_badge_${art.badgeHex}_w`));
        urls.add(sheet(shared, "fx_exam_midterm_shared_w_phasechange"));
        urls.add("assets/exam/bg/bg_exam_midterm_battle_2x.webp");
        continue;
      }
      const dir = `assets/exam/final/boss/exam_final/g${g}/v0.1/atlas`;
      const shared = "assets/exam/final/boss/exam_final/shared/v0.1/atlas";
      const cloak = art.cloakHex;
      const gold = art.badgeHex;
      for (const pose of POSES) {
        urls.add(sheet(dir, `boss_exam_final_g${g}_w_${pose}`));
        urls.add(sheet(shared, `boss_exam_final_shared_cloak_${cloak}_w_${pose}`));
        urls.add(sheet(shared, `boss_exam_final_shared_cloak_gold_${gold}_w_${pose}`));
        urls.add(sheet(shared, `boss_exam_final_shared_cover_gold_p1_${gold}_w_${pose}`));
        urls.add(sheet(shared, `boss_exam_final_shared_cover_gold_p3_${gold}_w_${pose}`));
      }
      urls.add(sheet(shared, `boss_exam_final_shared_crown_base_${gold}_w`));
      urls.add(sheet(shared, `boss_exam_final_shared_crown_enhanced_${gold}_w`));
      if (exam.showsCompass === true) urls.add(sheet(dir, "boss_exam_final_g6_compass_w"));
      urls.add(sheet(shared, "fx_exam_final_shared_w_phasechange12"));
      urls.add(sheet(shared, "fx_exam_final_shared_w_phasechange23"));
      urls.add("assets/exam/bg/bg_exam_final_battle_2x.webp");
    }
  }
  return [...urls].sort();
}

/** Same folder rule as class-atlas.ts atlasFile. */
function classPng(key) {
  const half = key.endsWith("@1x");
  const bare = half ? key.slice(0, -3) : key;
  if (!bare.startsWith("cls:")) return "";
  const body = bare.slice(4);
  const scale = half ? "@1x" : "@2x";
  let folder = "";
  let stem = "";
  if (body === "portraits" || body === "portraits_locked") {
    if (half) return "";
    folder = "portrait";
    stem = `cls_${body}`;
  } else {
    const parts = body.split(":");
    const id = parts[0];
    const view = parts[1];
    if (!id || (view !== "side" && view !== "top")) return "";
    folder = view;
    stem = `cls_${id}_${view}`;
  }
  return `assets/classes/v1.0/${folder}/${stem}${scale}.png`;
}

function inventorSheetUrls() {
  return INVENTOR_SHEET_KEYS.map(classPng).filter(Boolean);
}

function portraitSheetUrls() {
  return PORTRAIT_SHEET_KEYS.map(classPng).filter(Boolean);
}

function expectedDynamicUrls(repoRoot = repoRootFromHere()) {
  return [...new Set([...examImageUrls(repoRoot), ...inventorSheetUrls(), ...portraitSheetUrls()])].sort();
}

function expandTrackedScenes(byScene, packed) {
  if (!byScene["exam-battle"]) byScene["exam-battle"] = new Set();
  for (const url of Object.keys(packed)) {
    if (EXAM_PREFIXES.some((prefix) => url.startsWith(prefix))) byScene["exam-battle"].add(url);
  }
  const side = classPng("cls:inventor:side");
  const tops = [classPng("cls:inventor:top"), classPng("cls:inventor:top@1x")];
  const portraits = portraitSheetUrls().filter((url) => packed[url]);
  for (const urls of Object.values(byScene)) {
    const list = [...urls];
    if (side && packed[side] && list.some((url) => /\/side\/cls_[^/]+_side@2x\.png$/.test(url))) urls.add(side);
    if (list.some((url) => /\/top\/cls_/.test(url))) {
      for (const url of tops) if (packed[url]) urls.add(url);
    }
    if (list.some((url) => url.startsWith("assets/classes/v1.0/portrait/"))) {
      for (const url of portraits) urls.add(url);
    }
  }
}

function inventorPortraitLeaks(wechatRoot, union) {
  const leaks = [];
  const jsonIndex = require(path.join(wechatRoot, "packages/art-json-index.js"));
  for (const [url, frames] of Object.entries(INVENTOR_PORTRAIT_FRAMES)) {
    const png = url.replace(/\.json$/, ".png");
    if (!union.has(png)) leaks.push(png);
    const rel = jsonIndex[url];
    if (!rel) {
      leaks.push(url);
      continue;
    }
    const data = JSON.parse(fs.readFileSync(path.join(wechatRoot, rel), "utf8"));
    const names = data.frames ? Object.keys(data.frames) : [];
    for (const frame of frames) {
      if (!names.includes(frame)) leaks.push(`${url}#${frame}`);
    }
  }
  return leaks;
}

module.exports = {
  EXAM_PREFIXES,
  examIds,
  examImageUrls,
  inventorSheetUrls,
  portraitSheetUrls,
  expectedDynamicUrls,
  expandTrackedScenes,
  inventorPortraitLeaks,
};
