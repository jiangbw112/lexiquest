import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "../appearance";
import { wordsForGrades } from "../catalog";
import { allGradeChapters, gradeChapters, graduationBossReady, isChapterUnlocked, visibleChapters } from "../chapter-plan";
import { isClassSelectable } from "../class-unlock";
import { chapterHasQuiz, examIdList, examShowsCompass, exams, finalExamIds } from "../exams";
import { createSave, gradeGate, setSelectedGrades } from "../progress";
import {
  ELEMENTARY_PACK,
  enabledGradeIds,
  installContentPacks,
  inventorUnlockConfigured,
  resetContentPacks,
} from "./registry";
import type { ContentPack } from "./types";

const START = Date.parse("2026-03-01T02:00:00Z");
const require = createRequire(import.meta.url);

const LIGHTHOUSE = String.fromCodePoint(0x5c0f, 0x5b66, 0x6bd5, 0x4e1a, 0x706f, 0x5854);

const QUIZ_AFTER = [
  "pep_g3_02",
  "pep_g3_04",
  "pep_g3_06",
  "pep_g3_08",
  "pep_g4_02",
  "pep_g4_04",
  "pep_g4_06",
  "pep_g4_08",
  "pep_g5_02",
  "pep_g5_04",
  "pep_g5_07",
  "pep_g5_09",
  "pep_g6_02",
  "pep_g6_04",
  "pep_g6_06",
];

function fresh(grades?: readonly string[]) {
  return createSave({
    name: "lin",
    classId: "warrior",
    appearance: DEFAULT_APPEARANCE,
    now: START,
    ...(grades === undefined ? {} : { grades }),
  });
}

/** A stand-in pack. It is not shipped, and it carries no word list. */
function laterPack(): ContentPack {
  return {
    id: "later",
    title: "later",
    enabled: true,
    textbookId: null,
    wordList: null,
    chapterPlan: null,
    glossPairs: null,
    sceneSetId: null,
    grades: [
      {
        id: "J7a",
        label: "J7a",
        shortLabel: "J7a",
        selectable: true,
        estimate: null,
        chapterCount: 0,
        examSpellingCounter: null,
        examArt: null,
      },
      {
        id: "J7b",
        label: "J7b",
        shortLabel: "J7b",
        selectable: false,
        estimate: null,
        chapterCount: 0,
        examSpellingCounter: null,
        examArt: null,
      },
    ],
    unlock: { gradesBlockEachOther: false, inGrade: "previous-chapter-cleared" },
    exams: [],
    graduation: null,
    classUnlocks: [],
    chapterFile: null,
  };
}

afterEach(() => {
  resetContentPacks();
});

describe("elementary content pack", () => {
  it("lists grades 3-6, the pep word file, and the lighthouse from the enabled pack", () => {
    expect(ELEMENTARY_PACK.grades.map((grade) => grade.id)).toEqual(["G3", "G4", "G5", "G6"]);
    expect(enabledGradeIds()).toEqual(["G3", "G4", "G5", "G6", "Y7"]);
    expect(ELEMENTARY_PACK.wordList).toBe("pep_words_g3-6_v1.2.2_loader.json");
    expect(ELEMENTARY_PACK.grades.map((grade) => grade.chapterCount)).toEqual([8, 8, 9, 6]);
    expect(gradeChapters("G3")).toHaveLength(8);
    expect(gradeChapters("G4")).toHaveLength(8);
    expect(gradeChapters("G5")).toHaveLength(9);
    expect(gradeChapters("G6")).toHaveLength(6);
    expect(allGradeChapters()).toHaveLength(62);
    expect(visibleChapters(["G3", "G4", "G5", "G6"]).some((chapter) => chapter.id === "forest_adventure")).toBe(false);
    expect(ELEMENTARY_PACK.graduation?.bossId).toBe("grad_primary");
    expect(ELEMENTARY_PACK.graduation?.name).toBe(LIGHTHOUSE);
    expect(ELEMENTARY_PACK.graduation?.chapterCount).toBe(31);
    const elementaryExams = exams().filter((exam) => exam.grade.startsWith("G"));
    expect(elementaryExams).toHaveLength(15);
    expect(examIdList()).not.toContain("exam_g6_s2_mid");
    expect(finalExamIds().filter((id) => !id.startsWith("exam_g7_"))).toHaveLength(8);
    expect(elementaryExams.map((exam) => exam.after)).toEqual(QUIZ_AFTER);
    expect(examShowsCompass("exam_g6_s2_final")).toBe(true);
    expect(chapterHasQuiz("pep_g3_01")).toBe(false);
    expect(chapterHasQuiz("pep_g3_02")).toBe(true);
    expect(chapterHasQuiz("pep_g6_05")).toBe(false);
    expect(chapterHasQuiz("pep_g6_06")).toBe(true);
  });

  it("keeps in-grade unlock and lets each grade open on its own", () => {
    const save = fresh(["G3", "G4"]);
    const g3 = gradeChapters("G3");
    const g4 = gradeChapters("G4");
    expect(isChapterUnlocked(save, g3[0]!)).toBe(true);
    expect(isChapterUnlocked(save, g3[1]!)).toBe(false);
    expect(isChapterUnlocked(save, g4[0]!)).toBe(true);
    const cleared = {
      ...save,
      chapterProgress: { [g3[0]!.id]: { cleared: true, stageWins: { "1": 1 } } },
    };
    expect(isChapterUnlocked(cleared, g3[1]!)).toBe(true);
    expect(isChapterUnlocked(cleared, g3[2]!)).toBe(false);
  });

  it("opens the lighthouse only after every elementary chapter, and inventor only after a final", () => {
    const save = fresh();
    expect(graduationBossReady(save)).toBe(false);
    expect(isClassSelectable("inventor", save)).toBe(false);
    const examId = finalExamIds()[0]!;
    const examined = { ...save, examProgress: { [examId]: { cleared: true } } };
    expect(isClassSelectable("inventor", examined)).toBe(true);
    expect(graduationBossReady(examined)).toBe(false);
    const chapters = allGradeChapters();
    const progress = Object.fromEntries(chapters.map((chapter) => [chapter.id, { cleared: true, stageWins: { "1": 1 } }]));
    expect(graduationBossReady({ ...save, chapterProgress: progress })).toBe(true);
    const narrowed = setSelectedGrades(save, ["G6"]);
    expect(graduationBossReady({ ...narrowed, chapterProgress: progress })).toBe(true);
  });

  it("auto-opens enabled grades and lets a parent narrow or turn a pack off", () => {
    const opened = fresh();
    expect(opened.selectedGrades).toEqual(["G3", "G4", "G5", "G6", "Y7"]);
    expect(opened.gradeScope).toEqual({ mode: "auto", closedPackIds: [], openGradeIds: [] });
    expect(gradeGate(opened)).toBe("ready");
    const narrowed = setSelectedGrades(opened, ["G5"]);
    expect(narrowed.selectedGrades).toEqual(["G5"]);
    expect(narrowed.gradeScope).toEqual({ mode: "restricted", closedPackIds: ["yilin-g7"], openGradeIds: ["G5"] });
    expect(gradeGate(narrowed)).toBe("ready");
    const closed = setSelectedGrades(opened, []);
    expect(closed.selectedGrades).toEqual([]);
    expect(closed.gradeScope).toEqual({ mode: "restricted", closedPackIds: ["elementary", "yilin-g7"], openGradeIds: [] });
    expect(gradeGate(closed)).toBe("ask-parent");
    expect(wordsForGrades(closed.selectedGrades)).toEqual([]);
  });

  it("can run with only a later pack enabled and no elementary grades", () => {
    installContentPacks([laterPack()]);
    expect(enabledGradeIds()).toEqual(["J7a"]);
    expect(exams()).toEqual([]);
    expect(examIdList()).not.toContain("exam_g3_s1_final");
    expect(chapterHasQuiz("pep_g3_02")).toBe(false);
    expect(inventorUnlockConfigured()).toBe(false);
    const save = fresh();
    expect(save.selectedGrades).toEqual(["J7a"]);
    expect(save.gradeScope?.mode).toBe("auto");
    expect(wordsForGrades(save.selectedGrades)).toEqual([]);
    expect(wordsForGrades(["G3", "G4", "G5", "G6"])).toEqual([]);
    expect(allGradeChapters()).toEqual([]);
    expect(graduationBossReady(save)).toBe(false);
    const examId = "exam_g6_s2_final";
    expect(isClassSelectable("inventor", { ...save, examProgress: { [examId]: { cleared: true } } })).toBe(false);
    const wx = require("../../../wechat/content/registry.js") as {
      enabledGrades: (packs?: readonly ContentPack[]) => { id: string }[];
    };
    expect(wx.enabledGrades([ELEMENTARY_PACK]).map((grade) => grade.id)).toEqual(["G3", "G4", "G5", "G6"]);
    expect(wx.enabledGrades([laterPack()]).map((grade) => grade.id)).toEqual(["J7a"]);
  });
});
