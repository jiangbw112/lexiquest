import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "../appearance";
import { wordsForGrades } from "../catalog";
import { allGradeChapters, gradeChapters, graduationBossReady, visibleChapters } from "../chapter-plan";
import { examIdList } from "../exams";
import { createSave, gradeGate, setSelectedGrades } from "../progress";
import { deserialize, serialize } from "../storage";
import { selectedGradesLabel } from "../study-copy";
import type { ContentPack } from "./types";
import {
  ELEMENTARY_PACK,
  YILIN_GRADE7_PACK,
  enabledGradeIds,
  installContentPacks,
  installedContentPacks,
  resetContentPacks,
} from "./registry";

/**
 * Scaffold only. Official Yilin chapter names, word lists, exam rows, and
 * acceptance counts are not in this pack. A later authorized change adds them.
 * These checks enable the registered pack beside elementary. They do not use
 * the J7a/J7b stand-in, and they do not claim a WeChat page calls the loader.
 */

const START = Date.parse("2026-03-01T02:00:00Z");
const require = createRequire(import.meta.url);
const QI = String.fromCodePoint(0x4e03);
const YI = String.fromCodePoint(0x8bd1);
const ELEMENTARY_GRADES = ["G3", "G4", "G5", "G6"];
const BOTH_GRADES = [...ELEMENTARY_GRADES, "Y7"];

function fresh() {
  return createSave({
    name: "lin",
    classId: "warrior",
    appearance: DEFAULT_APPEARANCE,
    now: START,
  });
}

function enabledYilin(): ContentPack {
  return { ...YILIN_GRADE7_PACK, enabled: true };
}

afterEach(() => {
  resetContentPacks();
});

describe("yilin grade 7 scaffold", () => {
  it("registers one disabled year-long grade and ships no catalog", () => {
    expect(installedContentPacks().map((pack) => pack.id)).toEqual(["elementary", "yilin-g7"]);
    expect(enabledGradeIds()).toEqual(ELEMENTARY_GRADES);
    expect(YILIN_GRADE7_PACK.enabled).toBe(false);
    expect(YILIN_GRADE7_PACK.title).toBe(`${YI}林${QI}年级`);
    expect(YILIN_GRADE7_PACK.textbookId).toBeNull();
    expect(YILIN_GRADE7_PACK.wordList).toBeNull();
    expect(YILIN_GRADE7_PACK.chapterPlan).toBeNull();
    expect(YILIN_GRADE7_PACK.glossPairs).toBeNull();
    expect(YILIN_GRADE7_PACK.sceneSetId).toBeNull();
    expect(YILIN_GRADE7_PACK.exams).toEqual([]);
    expect(YILIN_GRADE7_PACK.graduation).toBeNull();
    expect(YILIN_GRADE7_PACK.classUnlocks).toEqual([]);
    expect(YILIN_GRADE7_PACK.chapterFile).toBeNull();
    expect(YILIN_GRADE7_PACK.grades).toHaveLength(1);
    expect(YILIN_GRADE7_PACK.grades[0]).toMatchObject({
      id: "Y7",
      label: `${QI}年级`,
      shortLabel: QI,
      selectable: true,
      estimate: null,
      chapterCount: 0,
      examSpellingCounter: null,
      examArt: null,
    });
    expect(YILIN_GRADE7_PACK.grades.map((grade) => grade.id)).not.toContain("J7a");
    expect(YILIN_GRADE7_PACK.grades.map((grade) => grade.id)).not.toContain("J7b");
    expect(JSON.stringify(YILIN_GRADE7_PACK)).not.toContain("grad_primary");
    expect(ELEMENTARY_PACK.graduation?.bossId).toBe("grad_primary");
    expect(fresh().selectedGrades).toEqual(ELEMENTARY_GRADES);
  });

  it("auto-opens both packs when the scaffold is enabled, and a parent can turn either pack off", () => {
    const elementaryWords = wordsForGrades(ELEMENTARY_GRADES);
    installContentPacks([ELEMENTARY_PACK, enabledYilin()]);
    expect(enabledGradeIds()).toEqual(BOTH_GRADES);
    expect(examIdList()).toHaveLength(15);
    expect(gradeChapters("Y7")).toEqual([]);
    expect(allGradeChapters()).toHaveLength(31);
    const opened = fresh();
    expect(opened.selectedGrades).toEqual(BOTH_GRADES);
    expect(opened.gradeScope).toEqual({ mode: "auto", closedPackIds: [], openGradeIds: [] });
    expect(opened.gradesConfirmed).toBe(true);
    expect(gradeGate(opened)).toBe("ready");
    expect(selectedGradesLabel(opened.selectedGrades)).toBe(`三、四、五、六、${QI}年级`);
    expect(wordsForGrades(opened.selectedGrades)).toEqual(elementaryWords);
    expect(wordsForGrades(["Y7"])).toEqual([]);
    expect(visibleChapters(opened.selectedGrades)).toHaveLength(31);
    expect(graduationBossReady(opened)).toBe(false);

    const elementaryOff = setSelectedGrades(opened, ["Y7"]);
    expect(elementaryOff.selectedGrades).toEqual(["Y7"]);
    expect(elementaryOff.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["elementary"],
      openGradeIds: ["Y7"],
    });
    expect(gradeGate(elementaryOff)).toBe("ready");
    expect(wordsForGrades(elementaryOff.selectedGrades)).toEqual([]);

    const grade7Off = setSelectedGrades(opened, ELEMENTARY_GRADES);
    expect(grade7Off.selectedGrades).toEqual(ELEMENTARY_GRADES);
    expect(grade7Off.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["yilin-g7"],
      openGradeIds: ELEMENTARY_GRADES,
    });
    expect(gradeGate(grade7Off)).toBe("ready");
    expect(wordsForGrades(grade7Off.selectedGrades)).toEqual(elementaryWords);

    const bothOff = setSelectedGrades(opened, []);
    expect(bothOff.selectedGrades).toEqual([]);
    expect(bothOff.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["elementary", "yilin-g7"],
      openGradeIds: [],
    });
    expect(gradeGate(bothOff)).toBe("ask-parent");

    const raw = JSON.parse(serialize(opened)) as {
      selectedGrades?: string[];
      gradesConfirmed?: boolean;
      gradeScope?: unknown;
    };
    raw.selectedGrades = [...ELEMENTARY_GRADES];
    raw.gradesConfirmed = true;
    delete raw.gradeScope;
    const kept = deserialize(JSON.stringify(raw));
    expect(kept?.selectedGrades).toEqual(ELEMENTARY_GRADES);
    expect(kept?.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["yilin-g7"],
      openGradeIds: ELEMENTARY_GRADES,
    });
    delete raw.selectedGrades;
    delete raw.gradesConfirmed;
    delete raw.gradeScope;
    const migrated = deserialize(JSON.stringify(raw));
    expect(migrated?.selectedGrades).toEqual(BOTH_GRADES);
    expect(migrated?.gradeScope?.mode).toBe("auto");
  });

  it("reads the same pack files from the wechat registry module", () => {
    const wx = require("../../../wechat/content/registry.js") as {
      elementary: ContentPack;
      yilinGrade7: ContentPack;
      enabledGrades: (packs?: readonly ContentPack[]) => { id: string }[];
    };
    expect(wx.elementary).toEqual(ELEMENTARY_PACK);
    expect(wx.yilinGrade7).toEqual(YILIN_GRADE7_PACK);
    expect(wx.enabledGrades().map((grade) => grade.id)).toEqual(ELEMENTARY_GRADES);
    expect(wx.enabledGrades([wx.elementary, enabledYilin()]).map((grade) => grade.id)).toEqual(BOTH_GRADES);
    expect(wx.enabledGrades([enabledYilin()]).map((grade) => grade.id)).toEqual(["Y7"]);
    expect(wx.enabledGrades([wx.elementary]).map((grade) => grade.id)).toEqual(ELEMENTARY_GRADES);
  });
});
