import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "../appearance";
import { CATALOG_WORDS, wordById, wordsForGrades, type WordDef } from "../catalog";
import { chapterBossId } from "../chapter-bosses";
import {
  allGradeChapters,
  gradeChapters,
  graduationBossReady,
  isChapterUnlocked,
  spellingSkipIds,
  visibleChapters,
  type PlayChapter,
} from "../chapter-plan";
import { CHAPTER_SCENE_GROUP, chapterBackdrop } from "../chapter-scenes";
import { isClassSelectable } from "../class-unlock";
import { examCardPool, isSpellingExcluded } from "../exam-questions";
import { backfillInventorRecord } from "../exam-settlement";
import {
  EXAM_ATTACK,
  examById,
  examIdList,
  examSpellingCounter,
  examUnlocked,
  exams,
  inventorFinalExamIds,
  type ExamDef,
} from "../exams";
import { createSave, gradeGate, gradeIsOpen, learnWord, setSelectedGrades } from "../progress";
import { MEANING_CHOICE_COUNT, quizForWord, spellingAllowed, spellingQuestion } from "../questions";
import { deserialize, serialize } from "../storage";
import { selectedGradesLabel } from "../study-copy";
import type { ContentPack } from "./types";
import type { SaveData } from "../types";
import {
  ELEMENTARY_PACK,
  YILIN_GRADE7_PACK,
  enabledGradeIds,
  installContentPacks,
  resetContentPacks,
} from "./registry";

/**
 * Official Yilin grade 7 catalog on the existing yilin-g7 pack.
 * Chapter titles stay in the JSON. This file does not add them as string
 * literals, so the elementary font subsets stay put.
 * The WeChat registry reads the same JSON. Its pages still do not call the loader.
 */

const START = Date.parse("2026-03-01T02:00:00Z");
const require = createRequire(import.meta.url);
const QI = String.fromCodePoint(0x4e03);
const YI = String.fromCodePoint(0x8bd1);
const ELEMENTARY_GRADES = ["G3", "G4", "G5", "G6"];
const BOTH_GRADES = [...ELEMENTARY_GRADES, "Y7"];
const INTERSECTION = ["character", "cover", "fit", "flat", "just", "once", "present", "respect", "save", "set", "sound"];
const PACK871_ONLY = ["adventure", "path", "protect", "treasure"];

function sha(path: string): string {
  return createHash("sha256").update(readFileSync(new URL(path, import.meta.url))).digest("hex");
}

function text(codes: number[]): string {
  return String.fromCodePoint(...codes);
}

function fresh(grades?: string[]): SaveData {
  return createSave({
    name: "lin",
    classId: "warrior",
    appearance: DEFAULT_APPEARANCE,
    now: START,
    ...(grades ? { grades } : {}),
  });
}

function y7(): PlayChapter[] {
  return gradeChapters("Y7");
}

function wordsOf(chapters: readonly PlayChapter[]): WordDef[] {
  return chapters.flatMap((chapter) => chapter.wordIds).map((id) => {
    const word = wordById(id);
    if (!word) throw new Error(id);
    return word;
  });
}

function markCleared(save: SaveData, ids: readonly string[]): SaveData {
  const chapterProgress = { ...save.chapterProgress };
  for (const id of ids) chapterProgress[id] = { cleared: true, stageWins: { "1": 1 } };
  return { ...save, chapterProgress };
}

function poolIds(exam: ExamDef): string[] {
  const ids: string[] = [];
  for (const chapterId of exam.chapters) {
    const chapter = y7().find((item) => item.id === chapterId);
    if (!chapter) throw new Error(chapterId);
    ids.push(...chapter.wordIds);
  }
  return ids;
}

afterEach(() => {
  resetContentPacks();
});

describe("yilin grade 7 catalog", () => {
  it("keeps the elementary pack bytes and the spelling exclusion file", () => {
    expect(sha("./elementary-pack.json")).toBe("6aff52bf03b7e029fe0af8f67fd65c446fe9280efac7d9b24cb39b48bc2e7d60");
    expect(sha("../chapters/spelling_exclusion_word_ids_v0.1.json")).toBe("516cc9da9ac457e400b71530ec77174179e13ad643311dfa84423e866c7fb311");
    expect(sha("./yilin-grade7-pack.json")).toBe("5c9783ff81aec1092114b7513996eac07671340e2e04b92f35abb4b9c55f8ea6");
    expect(sha("../data/yilin_g7_words_v1.json")).toBe("85f52fee4076fc52cbea4fcf3ef4717ed3bfa1023a9298eda03edeee765323cb");
    expect(sha("../chapters/yilin_g7_chapters_v1.json")).toBe("a24a25a2c7bc49caffd398b2d22f8bf8eef519131988a5b14e9ea0668f5c02e9");
    const packed = JSON.stringify(YILIN_GRADE7_PACK);
    expect(packed).not.toContain("yilin_g7_year_v1");
    expect(packed).not.toContain("grad_primary");
    expect(packed).not.toContain("J7a");
    expect(packed).not.toContain("J7b");
    expect(packed).not.toContain(text([0x8bcd, 0x5883, 0x5192, 0x9669]));
  });

  it("ships one enabled year, 31 chapters, and 831 words", () => {
    expect(YILIN_GRADE7_PACK.enabled).toBe(true);
    expect(YILIN_GRADE7_PACK.id).toBe("yilin-g7");
    expect(YILIN_GRADE7_PACK.title).toBe(`${YI}林${QI}年级`);
    expect(YILIN_GRADE7_PACK.textbookId).toBeNull();
    expect(YILIN_GRADE7_PACK.wordList).toBe("yilin_g7_words_v1.json");
    expect(YILIN_GRADE7_PACK.chapterPlan).toBe("yilin_g7_chapters_v1.json");
    expect(YILIN_GRADE7_PACK.glossPairs).toBeNull();
    expect(YILIN_GRADE7_PACK.graduation).toBeNull();
    expect(YILIN_GRADE7_PACK.classUnlocks).toEqual([]);
    expect(YILIN_GRADE7_PACK.grades).toEqual([
      expect.objectContaining({
        id: "Y7",
        label: `${QI}年级`,
        shortLabel: QI,
        selectable: true,
        estimate: 7,
        chapterCount: 31,
        examSpellingCounter: null,
        examArt: null,
      }),
    ]);
    expect(enabledGradeIds()).toEqual(BOTH_GRADES);
    const chapters = y7();
    expect(chapters).toHaveLength(31);
    expect(chapters.map((chapter) => chapter.id)).toEqual(Array.from({ length: 31 }, (_, index) => `yilin_g7_${String(index + 1).padStart(2, "0")}`));
    const file = JSON.parse(readFileSync(new URL("../chapters/yilin_g7_chapters_v1.json", import.meta.url), "utf8")) as {
      chapters: { name_zh: string }[];
    };
    for (const source of file.chapters) expect(source.name_zh.startsWith("Unit")).toBe(false);
    expect(chapters.map((chapter) => chapter.name)).toEqual(file.chapters.map((source) => source.name_zh));
    expect(chapters[7]?.name).toBe(text([0x5065, 0x5eb7, 0x996e, 0x98df]));
    expect(chapters[14]?.name).toBe(text([0x6625, 0x8282, 0x4e0e, 0x706f, 0x7b3c]));
    expect(chapters[22]?.name).toBe(text([0x5de5, 0x827a, 0x7684, 0x7cbe, 0x795e]));
    expect(chapters[30]?.name).toBe(text([0x6545, 0x4e8b, 0x91cc, 0x7684, 0x52c7, 0x6c14]));
    const first = chapters.slice(0, 15);
    const second = chapters.slice(15);
    const words = wordsOf(chapters);
    expect(words).toHaveLength(831);
    expect(new Set(words.map((word) => word.id)).size).toBe(831);
    expect(wordsOf(first)).toHaveLength(407);
    expect(wordsOf(second)).toHaveLength(424);
    expect(chapters.every((chapter) => chapter.wordIds.length >= 22 && chapter.wordIds.length <= 32)).toBe(true);
    expect(words.filter((word) => word.spelling === "none")).toHaveLength(133);
    expect(wordsOf(first).filter((word) => word.spelling === "none")).toHaveLength(33);
    expect(wordsOf(second).filter((word) => word.spelling === "none")).toHaveLength(100);
    expect(words.every((word) => word.grade === "Y7" && word.gradeEst === 7 && word.sample === false)).toBe(true);
    const listed = JSON.parse(readFileSync(new URL("../data/yilin_g7_words_v1.json", import.meta.url), "utf8")) as { theme: string };
    expect(words.every((word) => word.theme === listed.theme)).toBe(true);
    const elementaryIds = new Set(CATALOG_WORDS.filter((word) => word.grade.startsWith("G")).map((word) => word.id));
    expect(words.some((word) => elementaryIds.has(word.id))).toBe(false);
    expect(CATALOG_WORDS.filter((word) => word.grade.startsWith("G")).some((word) => word.sameFormPep863 || word.sameFormPack871)).toBe(false);
  });

  it("splits each chapter into five stages without changing the official word order", () => {
    const chapters = y7();
    expect(chapters[4]?.stages.map((stage) => stage.new_words.length)).toEqual([5, 5, 4, 4, 4]);
    expect(chapters[12]?.stages.map((stage) => stage.new_words.length)).toEqual([7, 7, 6, 6, 6]);
    for (const chapter of chapters) {
      expect(chapter.stages).toHaveLength(5);
      expect(chapter.bossName).toBe(chapter.name);
      expect(chapter.stages.at(-1)).toMatchObject({ type: "boss", name_zh: chapter.name });
      expect(chapter.stages.slice(0, 4).every((stage) => stage.type === "exploration")).toBe(true);
      expect(chapter.stages.flatMap((stage) => stage.new_words)).toEqual(chapter.wordIds);
      expect(chapter.stages.every((stage) => stage.new_words.length >= 3)).toBe(true);
    }
  });

  it("keeps starred words out of spelling and keeps same-form words in the normal flow", () => {
    const words = wordsOf(y7());
    const skip = new Set(spellingSkipIds());
    for (const word of words) {
      if (word.spelling === "none") {
        expect(skip.has(word.id), word.id).toBe(true);
        expect(spellingQuestion(word.id, true), word.id).toBeNull();
        expect(quizForWord(word.id, 1, "zh-to-en", words).choices, word.id).toHaveLength(MEANING_CHOICE_COUNT);
      } else {
        expect(skip.has(word.id), word.id).toBe(false);
        expect(spellingQuestion(word.id, false)?.answer, word.id).toBe(word.english);
      }
    }
    expect(skip.has("beijing opera")).toBe(false);
    expect(skip.has("mount taishan")).toBe(false);
    expect(skip.has("t-shirt")).toBe(false);
    expect(words.filter((word) => word.sameFormPep863)).toHaveLength(195);
    expect(words.filter((word) => word.sameFormPack871)).toHaveLength(199);
    expect(words.filter((word) => word.sameFormPack871 && !word.sameFormPep863).map((word) => word.id).sort()).toEqual(
      PACK871_ONLY.map((key) => `y7:${key}`),
    );
    const kept = words.find((word) => word.sameFormPep863 && word.spelling === "basic");
    if (!kept) throw new Error("missing same-form word");
    const elementaryId = kept.english.toLowerCase();
    expect(wordById(elementaryId)?.id).toBe(elementaryId);
    expect(wordById(elementaryId)?.grade.startsWith("G")).toBe(true);
    const learned = learnWord(fresh(["Y7"]), kept.id, new Date(START));
    expect(learned.wordCards[kept.id]).toBeTruthy();
    expect(learned.wordCards[elementaryId]).toBeUndefined();
    const chapters = y7();
    for (const key of INTERSECTION) {
      const hits = chapters.filter((chapter) => chapter.wordIds.includes(`y7:${key}`));
      expect(hits.map((chapter) => chapter.index)).toEqual([expect.any(Number)]);
      expect(hits[0]!.index).toBeLessThanOrEqual(15);
    }
    expect(wordById("y7:on one's own")?.english).toBe("on one's own");
    expect(wordById("y7:would 'd")?.english).toBe("would 'd");
    expect(words.some((word) => word.english.includes(text([0x2019])))).toBe(false);
  });

  it("places four extra exams on the confirmed chapters and draws only that semester's words", () => {
    expect(examIdList().filter((id) => id.startsWith("exam_g7_"))).toEqual([
      "exam_g7_s1_mid",
      "exam_g7_s1_final",
      "exam_g7_s2_mid",
      "exam_g7_s2_final",
    ]);
    expect(examById("exam_g7_s1_mid")).toMatchObject({ kind: "mid", grade: "Y7", semester: 1, after: "yilin_g7_08", phases: 2 });
    expect(examById("exam_g7_s1_final")).toMatchObject({ kind: "final", grade: "Y7", semester: 1, after: "yilin_g7_15", phases: 3 });
    expect(examById("exam_g7_s2_mid")).toMatchObject({ kind: "mid", grade: "Y7", semester: 2, after: "yilin_g7_23", phases: 2 });
    expect(examById("exam_g7_s2_final")).toMatchObject({ kind: "final", grade: "Y7", semester: 2, after: "yilin_g7_31", phases: 3 });
    expect(exams().filter((exam) => exam.grade === "Y7").every((exam) => exam.showsCompass === false)).toBe(true);
    const expected = {
      exam_g7_s1_mid: 213,
      exam_g7_s1_final: 407,
      exam_g7_s2_mid: 214,
      exam_g7_s2_final: 424,
    };
    for (const exam of exams().filter((item) => item.grade === "Y7")) {
      const ids = poolIds(exam);
      expect(new Set(ids).size, exam.id).toBe(expected[exam.id as keyof typeof expected]);
      expect(ids.length, exam.id).toBe(expected[exam.id as keyof typeof expected]);
      const defs = ids.map((id) => wordById(id)!);
      for (const id of ids) {
        for (const direction of ["zh-to-en", "en-to-zh"] as const) {
          expect(quizForWord(id, 5, direction, defs).choices, `${exam.id} ${id} ${direction}`).toHaveLength(MEANING_CHOICE_COUNT);
        }
      }
      const star = ids.find((id) => wordById(id)?.spelling === "none");
      const plain = ids.find((id) => wordById(id)?.spelling === "basic" && !isSpellingExcluded(id));
      if (!star || !plain) throw new Error(exam.id);
      let save = fresh(["Y7"]);
      save = learnWord(save, star, new Date(START));
      save = learnWord(save, plain, new Date(START));
      const cards = examCardPool(save, exam, new Date(START), gradeIsOpen);
      expect(cards.map((card) => card.id).sort()).toEqual([plain, star].sort());
      expect(cards.find((card) => card.id === star)?.canSpell).toBe(false);
      expect(spellingAllowed(wordById(star)!, true)).toBe(false);
      expect(spellingAllowed(wordById(plain)!, false)).toBe(true);
    }
    expect(EXAM_ATTACK).toBe(4);
    expect(examSpellingCounter("Y7")).toBeNull();
    expect(examSpellingCounter("G3")).toBe(2);
    expect(examSpellingCounter("G5")).toBeNull();
  }, 30000);

  it("does not let exams block later chapters, and does not open a graduation battle or inventor", () => {
    const chapters = y7();
    const save = fresh(["Y7"]);
    expect(isChapterUnlocked(save, chapters[0]!)).toBe(true);
    expect(isChapterUnlocked(save, chapters[8]!)).toBe(false);
    const throughEight = markCleared(save, chapters.slice(0, 8).map((chapter) => chapter.id));
    expect(isChapterUnlocked(throughEight, chapters[8]!)).toBe(true);
    expect(examUnlocked(throughEight, examById("exam_g7_s1_mid")!)).toBe(true);
    expect(examUnlocked(throughEight, examById("exam_g7_s1_final")!)).toBe(false);
    const throughFifteen = markCleared(save, chapters.slice(0, 15).map((chapter) => chapter.id));
    expect(isChapterUnlocked(throughFifteen, chapters[15]!)).toBe(true);
    expect(examUnlocked(throughFifteen, examById("exam_g7_s1_final")!)).toBe(true);
    expect(throughFifteen.examProgress?.exam_g7_s1_mid?.cleared).toBeUndefined();
    expect(isChapterUnlocked(markCleared(save, chapters.slice(0, 14).map((chapter) => chapter.id)), chapters[15]!)).toBe(false);
    const elementaryOnly = markCleared(fresh(), ["G3", "G4", "G5", "G6"].flatMap((grade) => gradeChapters(grade).map((chapter) => chapter.id)));
    expect(graduationBossReady(elementaryOnly)).toBe(true);
    const grade7Only = markCleared(fresh(), chapters.map((chapter) => chapter.id));
    expect(graduationBossReady(grade7Only)).toBe(false);
    expect(graduationBossReady(fresh())).toBe(false);
    expect(isClassSelectable("inventor", { examProgress: { exam_g7_s1_final: { cleared: true } } })).toBe(false);
    expect(isClassSelectable("inventor", { examProgress: { exam_g7_s2_final: { cleared: true } } })).toBe(false);
    expect(isClassSelectable("inventor", { examProgress: { exam_g3_s1_final: { cleared: true } } })).toBe(true);
    expect(inventorFinalExamIds()).toHaveLength(8);
    expect(inventorFinalExamIds()).not.toContain("exam_g7_s2_final");
    const filled = backfillInventorRecord({
      ...fresh(),
      examProgress: { exam_g7_s2_final: { cleared: true, clearedAt: START } },
    });
    expect(filled.unlockedClassIds ?? []).not.toContain("inventor");
    expect(filled.inventorUnlockedBy).toBeUndefined();
  });

  it("opens grade 7 beside elementary, and a parent can turn either pack off", () => {
    const elementaryWords = wordsForGrades(ELEMENTARY_GRADES);
    expect(elementaryWords).toHaveLength(863);
    expect(allGradeChapters()).toHaveLength(62);
    const opened = fresh();
    expect(opened.selectedGrades).toEqual(BOTH_GRADES);
    expect(opened.gradeScope).toEqual({ mode: "auto", closedPackIds: [], openGradeIds: [] });
    expect(gradeGate(opened)).toBe("ready");
    expect(selectedGradesLabel(opened.selectedGrades)).toBe(`三、四、五、六、${QI}年级`);
    expect(wordsForGrades(opened.selectedGrades)).toHaveLength(863 + 831);
    expect(visibleChapters(opened.selectedGrades)).toHaveLength(62);

    const elementaryOff = setSelectedGrades(opened, ["Y7"]);
    expect(elementaryOff.selectedGrades).toEqual(["Y7"]);
    expect(elementaryOff.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["elementary"],
      openGradeIds: ["Y7"],
    });
    expect(wordsForGrades(elementaryOff.selectedGrades)).toHaveLength(831);
    expect(visibleChapters(["Y7"]).map((chapter) => chapter.id)[0]).toBe("yilin_g7_01");
    expect(chapterBackdrop("yilin_g7_01").groupId).toBe(chapterBackdrop("pep_g3_06").groupId);
    expect(chapterBossId("yilin_g7_01")).toBe(chapterBossId("pep_g3_06"));
    expect(CHAPTER_SCENE_GROUP.yilin_g7_01).toBeUndefined();
    expect(() => chapterBossId("nope")).toThrow(/No boss/);

    const grade7Off = setSelectedGrades(opened, ELEMENTARY_GRADES);
    expect(grade7Off.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["yilin-g7"],
      openGradeIds: ELEMENTARY_GRADES,
    });
    expect(wordsForGrades(grade7Off.selectedGrades)).toEqual(elementaryWords);
    expect(visibleChapters(ELEMENTARY_GRADES).some((chapter) => chapter.id.startsWith("yilin_g7_"))).toBe(false);

    const bothOff = setSelectedGrades(opened, []);
    expect(bothOff.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["elementary", "yilin-g7"],
      openGradeIds: [],
    });
    expect(gradeGate(bothOff)).toBe("ask-parent");
    expect(wordsForGrades(bothOff.selectedGrades)).toEqual([]);

    const raw = JSON.parse(serialize(opened)) as { selectedGrades?: string[]; gradesConfirmed?: boolean; gradeScope?: unknown };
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
  });

  it("hides the whole grade when the pack is not enabled", () => {
    installContentPacks([ELEMENTARY_PACK, { ...YILIN_GRADE7_PACK, enabled: false }]);
    expect(enabledGradeIds()).toEqual(ELEMENTARY_GRADES);
    expect(exams().some((exam) => exam.grade === "Y7")).toBe(false);
    expect(visibleChapters(["Y7", ...ELEMENTARY_GRADES]).some((chapter) => chapter.grade === "Y7")).toBe(false);
    expect(wordsForGrades(["Y7"])).toEqual([]);
    expect(fresh().selectedGrades).toEqual(ELEMENTARY_GRADES);
  });

  it("reads the same pack files from the wechat registry module", () => {
    const wx = require("../../../wechat/content/registry.js") as {
      elementary: ContentPack;
      yilinGrade7: ContentPack;
      enabledGrades: (packs?: readonly ContentPack[]) => { id: string }[];
    };
    expect(wx.elementary).toEqual(ELEMENTARY_PACK);
    expect(wx.yilinGrade7).toEqual(YILIN_GRADE7_PACK);
    expect(wx.yilinGrade7.enabled).toBe(true);
    expect(wx.enabledGrades().map((grade) => grade.id)).toEqual(BOTH_GRADES);
    expect(wx.enabledGrades([wx.elementary]).map((grade) => grade.id)).toEqual(ELEMENTARY_GRADES);
    expect(wx.enabledGrades([{ ...wx.yilinGrade7, enabled: true }]).map((grade) => grade.id)).toEqual(["Y7"]);
  });
});
