import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "./appearance";
import { formatMeaning, wordById, type WordDef } from "./catalog";
import { allGradeChapters, battleWordIds, glossPairBlocked, gradeChapters, unlockedWordIds, visibleChapters } from "./chapter-plan";
import { answerQuestion, startBattle, takeAction } from "./battle";
import { packForGrade } from "./content/registry";
import { examCardPool, pickExamQuestion, type ExamSchedule, type ExamWord } from "./exam-questions";
import { exams } from "./exams";
import { createSave, gradeIsOpen, learnWord, setSelectedGrades } from "./progress";
import { MEANING_CHOICE_COUNT, MEANING_DISTRACTOR_COUNT, pickDistractors, quizForWord } from "./questions";
import { starterSkillId } from "./skills";
import type { SaveData } from "./types";

const GRADES = ["G3", "G4", "G5", "G6"] as const;
/** Question pools for every grade chapter under every grade selection. */
const POOL_HASH = "9bc8471845681f3b81fe9edaea57697d5250044bab92146c34883cd66aa5a550";
/** Exam meaning choices for a full card pool after the near-synonym blocks. */
const EXAM_CHOICE_HASH = "243b27bbea5b0f82f0c772c02085d5703abd9bf31396609e7baee283a310b013";
const EXCLUSION_SHA = "516cc9da9ac457e400b71530ec77174179e13ad643311dfa84423e866c7fb311";

function combos(): string[][] {
  const out: string[][] = [];
  for (let mask = 1; mask < 1 << GRADES.length; mask += 1) {
    out.push(GRADES.filter((_, index) => (mask & (1 << index)) !== 0));
  }
  return out;
}

function fresh(grades: string[]): SaveData {
  return setSelectedGrades(
    createSave({ name: "小林", classId: "warrior", appearance: DEFAULT_APPEARANCE, now: 1 }),
    grades,
  );
}

function unlockAll(save: SaveData): SaveData {
  const chapterProgress: NonNullable<SaveData["chapterProgress"]> = {};
  for (const chapter of allGradeChapters()) {
    if (chapter.grade === "mixed" || !save.selectedGrades.includes(chapter.grade)) continue;
    chapterProgress[chapter.id] = { cleared: true, stageWins: { "1": 1, "2": 1, "3": 1, "4": 1 } };
  }
  return {
    ...save,
    chapterCleared: true,
    stageWins: { "1": 1, "2": 1, "3": 1, "4": 1, "5": 1 },
    chapterProgress,
  };
}

function wordsOf(ids: readonly string[]): WordDef[] {
  return ids.map((id) => {
    const word = wordById(id);
    if (!word) throw new Error(id);
    return word;
  });
}

function choiceProblem(quiz: ReturnType<typeof quizForWord>): string | null {
  const choices = quiz.choices;
  if (choices.length !== MEANING_CHOICE_COUNT) return `${quiz.wordId} has ${choices.length} choices`;
  if (choices.filter((choice) => choice.id === quiz.answerId).length !== 1) return `${quiz.wordId} answer count`;
  if (new Set(choices.map((choice) => choice.id)).size !== MEANING_CHOICE_COUNT) return `${quiz.wordId} repeated id`;
  if (new Set(choices.map((choice) => choice.label)).size !== MEANING_CHOICE_COUNT) return `${quiz.wordId} repeated label`;
  const words = choices.map((choice) => wordById(choice.id)!);
  if (new Set(words.map((word) => word.english.trim().toLowerCase())).size !== MEANING_CHOICE_COUNT) return `${quiz.wordId} repeated english`;
  if (new Set(words.map((word) => word.chinese.trim())).size !== MEANING_CHOICE_COUNT) return `${quiz.wordId} repeated chinese`;
  if (new Set(words.map((word) => formatMeaning(word))).size !== MEANING_CHOICE_COUNT) return `${quiz.wordId} repeated meaning`;
  for (let i = 0; i < words.length; i += 1) {
    for (let j = i + 1; j < words.length; j += 1) {
      if (glossPairBlocked(words[i]!.id, words[j]!.id)) return `${quiz.wordId} gloss ${words[i]!.id} ${words[j]!.id}`;
    }
  }
  return null;
}

function assertChoice(quiz: ReturnType<typeof quizForWord>): void {
  const problem = choiceProblem(quiz);
  expect(problem).toBeNull();
}

describe("short choice fill", () => {
  it("prescribes three choices", () => {
    expect(MEANING_CHOICE_COUNT).toBe(3);
  });

  it("keeps the spelling exclusion file bytes", () => {
    const bytes = readFileSync(new URL("./chapters/spelling_exclusion_word_ids_v0.1.json", import.meta.url));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(EXCLUSION_SHA);
  });

  it("fills a short grade from the chapter before an adjacent grade outside it", () => {
    const about = gradeChapters("G3")[0]!.wordIds[0]!;
    const later = gradeChapters("G5")[0]!.wordIds[0]!;
    expect(wordById(about)?.grade).toBe("G3");
    expect(wordById(later)?.grade).toBe("G5");
    const chapterOnly = wordsOf(["bridge", "treasure", "protect", about]);
    const fromChapter = quizForWord("bridge", 1, "zh-to-en", chapterOnly);
    expect(fromChapter.choices.map((choice) => choice.id).sort()).toEqual(["arm", "bridge"]);
    const oneChapterWord = wordsOf(["bridge", "treasure", about, later]);
    const mixed = quizForWord("bridge", 4, "zh-to-en", oneChapterWord);
    expect(mixed.choices).toHaveLength(MEANING_CHOICE_COUNT);
    expect(mixed.choices.map((choice) => choice.id).sort()).toEqual([about, "bridge", later].sort());
    expect(mixed.choices.map((choice) => choice.id)).not.toContain("treasure");
  });

  it("gives the first grade-3 chapter three unique choices from its own words", () => {
    const save = fresh(["G3"]);
    const first = gradeChapters("G3")[0]!;
    const later = gradeChapters("G3")[1]!;
    expect(battleWordIds(save)).toEqual(first.wordIds);
    const pool = wordsOf(unlockedWordIds(save));
    expect(pool.map((word) => word.id)).toEqual(first.wordIds);
    for (const id of first.wordIds.slice(0, 3)) {
      for (const direction of ["zh-to-en", "en-to-zh", "listen-to-zh"] as const) {
        const quiz = quizForWord(id, 1, direction, pool);
        assertChoice(quiz);
        expect(quiz.choices.every((choice) => first.wordIds.includes(choice.id))).toBe(true);
      }
    }
    const quiz = quizForWord(first.wordIds[0]!, 1, "zh-to-en", pool);
    expect(quiz.choices.map((choice) => choice.id).filter((id) => later.wordIds.includes(id))).toEqual([]);
  });

  it("does not learn a distractor or open a card when the child picks it", () => {
    const save = fresh(["G3"]);
    const starter = starterSkillId("warrior");
    let state = startBattle({
      encounterId: "inkling",
      classId: "warrior",
      learnedIds: ["tree"],
      equippedSkillIds: [starter],
      skillLevels: { [starter]: 1 },
      seed: 1,
      allowedWordIds: battleWordIds(save),
      distractorIds: unlockedWordIds(save),
      enemy: { name: "墨团", maxHp: 99999, attack: 0, sprite: "inkling" },
    });
    const seen = new Set<string>();
    for (let turn = 0; turn < 48 && seen.size < 3; turn += 1) {
      const acted = takeAction(state, { type: "attack" });
      expect(acted.ok).toBe(true);
      state = acted.state;
      const question = state.question;
      expect(question?.kind).not.toBe("spelling");
      if (!question || question.kind === "spelling") break;
      expect(question.choices).toHaveLength(MEANING_CHOICE_COUNT);
      const wrong = question.choices.find((choice) => choice.id !== question.answerId);
      expect(wrong).toBeTruthy();
      const asked = question.wordId;
      state = answerQuestion(state, wrong!.id);
      expect(state.learnedIds).toEqual(["tree"]);
      expect(state.answers.at(-1)).toMatchObject({ wordId: asked, correct: false });
      seen.add(asked);
    }
    expect(seen.size).toBe(3);
  });

  it("keeps every chapter question full for all 15 grade selections", () => {
    expect(combos()).toHaveLength(15);
    const pools = createHash("sha256");
    let questions = 0;
    const problems: string[] = [];
    for (const grades of combos()) {
      const opened = unlockAll(fresh(grades));
      const closed = fresh(grades);
      const label = grades.join("+");
      const distractors = [opened, closed].map((save) => wordsOf(unlockedWordIds(save)));
      for (const chapter of visibleChapters(grades)) {
        const asked = battleWordIds({ ...opened, currentChapterId: chapter.id });
        const closedAsked = battleWordIds({ ...closed, currentChapterId: chapter.id });
        if (closedAsked.join(",") !== asked.join(",")) problems.push(`${label} ${chapter.id} pool`);
        pools.update(`${label}|${chapter.id}|${asked.join(",")}\n`);
        questions += asked.length;
        for (const pool of distractors) {
          for (const id of asked) {
            for (const direction of ["zh-to-en", "en-to-zh"] as const) {
              const problem = choiceProblem(quizForWord(id, 7, direction, pool));
              if (problem) problems.push(`${label} ${chapter.id} ${direction} ${problem}`);
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
    expect(questions).toBe(6968);
    expect(pools.digest("hex")).toBe(POOL_HASH);
  }, 20000);

  it("leaves exam choice lists and a one-card exam question unchanged", () => {
    const hash = createHash("sha256");
    let examQuestions = 0;
    for (const exam of exams()) {
      if (!exam.grade.startsWith("G")) continue;
      let save = fresh([exam.grade]);
      const ids = exam.chapters.flatMap((id) => gradeChapters(exam.grade).find((chapter) => chapter.id === id)?.wordIds ?? []);
      for (const id of ids) save = learnWord(save, id, new Date(1_700_000_000_000));
      const cards = examCardPool(save, exam, new Date(1_700_100_000_000), gradeIsOpen);
      const defs = wordsOf(cards.map((card) => card.id));
      for (const card of cards) {
        for (const direction of ["zh-to-en", "en-to-zh"] as const) {
          const quiz = quizForWord(card.id, 11, direction, defs);
          examQuestions += 1;
          expect(quiz.choices).toHaveLength(MEANING_CHOICE_COUNT);
          hash.update(`${exam.id}|${card.id}|${direction}|${quiz.choices.map((choice) => choice.id).join(",")}\n`);
        }
      }
    }
    expect(examQuestions).toBe(2604);
    expect(hash.digest("hex")).toBe(EXAM_CHOICE_HASH);
    const next = wordById("next");
    expect(next).toBeTruthy();
    const single = quizForWord(next!.id, 1, "zh-to-en", [next!]);
    expect(single.choices.map((choice) => choice.id)).toEqual([next!.id]);
  });

  it("keeps a short grade 6 question inside the elementary pack", () => {
    const grade6 = shortPackCase("G6", "G5", "Y7");
    expect(grade6.answer.gradeEst).toBe(6);
    expect(grade6.neighbor.gradeEst).toBe(5);
    expect(grade6.outsiders.every((word) => word.grade === "Y7" && word.gradeEst === 7)).toBe(true);
    const pool = [grade6.answer, grade6.neighbor, ...grade6.outsiders];
    for (const seed of [1, 4, 11]) {
      for (const direction of ["zh-to-en", "en-to-zh", "listen-to-zh"] as const) {
        const quiz = quizForWord(grade6.answer.id, seed, direction, pool);
        expect(quiz.choices.map((choice) => choice.id).sort()).toEqual([grade6.answer.id, grade6.neighbor.id].sort());
        expect(quiz.choices.every((choice) => packId(wordById(choice.id)!) === "elementary")).toBe(true);
      }
    }
    const picked = pickDistractors(grade6.answer, MEANING_DISTRACTOR_COUNT, 1, pool);
    expect(picked.map((word) => word.id)).toEqual([grade6.neighbor.id]);
  });

  it("keeps a short grade 7 question inside the Yilin pack, including its own same-form word", () => {
    const twin = wordById("y7:energy");
    const elementaryTwin = wordById("energy");
    expect(twin?.sameFormPep863).toBe(true);
    expect(elementaryTwin?.grade).toBe("G6");
    expect(elementaryTwin?.gradeEst).toBe(6);
    expect(twin && elementaryTwin && twin.id !== elementaryTwin.id).toBe(true);
    const grade7 = wordsIn("Y7");
    const grade6 = wordsIn("G6").filter((word) => word.gradeEst === 6);
    const answer = grade7.find((word) => (
      word.id !== twin!.id
      && !optionClash(word, twin!)
      && grade6.filter((item) => !optionClash(word, item) && !optionClash(twin!, item)).length >= 2
    ));
    expect(answer).toBeTruthy();
    const fillers = grade6.filter((item) => !optionClash(answer!, item) && !optionClash(twin!, item)).slice(0, 6);
    expect(fillers.length).toBeGreaterThanOrEqual(2);
    const pool = [answer!, twin!, elementaryTwin!, ...fillers];
    for (const seed of [1, 4, 11]) {
      for (const direction of ["zh-to-en", "en-to-zh", "listen-to-zh"] as const) {
        const quiz = quizForWord(answer!.id, seed, direction, pool);
        expect(quiz.choices.map((choice) => choice.id).sort()).toEqual([answer!.id, twin!.id].sort());
        expect(quiz.choices.every((choice) => packId(wordById(choice.id)!) === "yilin-g7")).toBe(true);
        expect(quiz.choices.map((choice) => choice.id)).not.toContain(elementaryTwin!.id);
      }
    }
    const starter = starterSkillId("warrior");
    const poolIds = pool.map((word) => word.id);
    let state = startBattle({
      encounterId: "inkling",
      classId: "warrior",
      learnedIds: [answer!.id],
      equippedSkillIds: [starter],
      skillLevels: { [starter]: 1 },
      seed: 2,
      spellingCap: null,
      allowedWordIds: [answer!.id],
      distractorIds: poolIds,
      enemy: { name: "墨团", maxHp: 99999, attack: 0, sprite: "inkling" },
    });
    const acted = takeAction(state, { type: "attack" });
    expect(acted.ok).toBe(true);
    state = acted.state;
    const battleQuestion = state.question;
    expect(battleQuestion?.kind).not.toBe("spelling");
    if (!battleQuestion || battleQuestion.kind === "spelling") throw new Error("expected a choice question");
    expect(battleQuestion.choices.map((choice) => choice.id).sort()).toEqual([answer!.id, twin!.id].sort());
    expect(battleQuestion.choices.every((choice) => packId(wordById(choice.id)!) === "yilin-g7")).toBe(true);

    const asked = pickExamQuestion(shortSchedule([
      examWord(answer!.id, false),
      examWord(twin!.id, true),
      ...fillers.map((word) => examWord(word.id, true)),
      examWord(elementaryTwin!.id, true),
    ]), 2);
    expect(asked?.kind).not.toBe("spelling");
    if (!asked || asked.kind === "spelling") throw new Error("expected a choice question");
    expect(asked.wordId).toBe(answer!.id);
    expect(asked.choices.map((choice) => choice.id).sort()).toEqual([answer!.id, twin!.id].sort());
    expect(asked.choices.every((choice) => packId(wordById(choice.id)!) === "yilin-g7")).toBe(true);
  });

  it("does not fill a short grade 6 battle or exam from the grade 7 pack", () => {
    const grade6 = shortPackCase("G6", "G5", "Y7");
    const starter = starterSkillId("warrior");
    const ids = [grade6.answer.id, grade6.neighbor.id, ...grade6.outsiders.map((word) => word.id)];
    let state = startBattle({
      encounterId: "inkling",
      classId: "warrior",
      learnedIds: [grade6.answer.id],
      equippedSkillIds: [starter],
      skillLevels: { [starter]: 1 },
      seed: 1,
      spellingCap: null,
      allowedWordIds: [grade6.answer.id],
      distractorIds: ids,
      enemy: { name: "墨团", maxHp: 99999, attack: 0, sprite: "inkling" },
    });
    const acted = takeAction(state, { type: "attack" });
    expect(acted.ok).toBe(true);
    state = acted.state;
    const battleQuestion = state.question;
    expect(battleQuestion?.kind).not.toBe("spelling");
    if (!battleQuestion || battleQuestion.kind === "spelling") throw new Error("expected a choice question");
    expect(battleQuestion.wordId).toBe(grade6.answer.id);
    expect(battleQuestion.choices.map((choice) => choice.id).sort()).toEqual([grade6.answer.id, grade6.neighbor.id].sort());
    expect(battleQuestion.choices.every((choice) => packId(wordById(choice.id)!) === "elementary")).toBe(true);

    const asked = pickExamQuestion(shortSchedule([
      examWord(grade6.answer.id, false),
      examWord(grade6.neighbor.id, true),
      ...grade6.outsiders.map((word) => examWord(word.id, true)),
    ]), 1);
    expect(asked?.kind).not.toBe("spelling");
    if (!asked || asked.kind === "spelling") throw new Error("expected a choice question");
    expect(asked.wordId).toBe(grade6.answer.id);
    expect(asked.choices.map((choice) => choice.id).sort()).toEqual([grade6.answer.id, grade6.neighbor.id].sort());
    expect(asked.choices.every((choice) => packId(wordById(choice.id)!) === "elementary")).toBe(true);
  });
});

function packId(word: WordDef): string {
  const pack = packForGrade(word.grade);
  if (!pack) throw new Error(word.id);
  return pack.id;
}

function optionClash(a: WordDef, b: WordDef): boolean {
  const key = (word: WordDef) => word.english.trim().toLowerCase().replace(/\s+/g, " ");
  return a.id === b.id || glossPairBlocked(a.id, b.id) || key(a) === key(b) || a.chinese.trim() === b.chinese.trim() || formatMeaning(a) === formatMeaning(b);
}

function wordsIn(grade: string): WordDef[] {
  const seen = new Set<string>();
  const words: WordDef[] = [];
  for (const chapter of gradeChapters(grade)) {
    for (const id of chapter.wordIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const word = wordById(id);
      if (!word) throw new Error(id);
      words.push(word);
    }
  }
  return words;
}

/** One answer, one in-pack neighbor of the next grade down, and words from another pack. */
function shortPackCase(answerGrade: string, neighborGrade: string, outsideGrade: string): { answer: WordDef; neighbor: WordDef; outsiders: WordDef[] } {
  const answers = wordsIn(answerGrade).filter((word) => word.grade === answerGrade);
  const neighbors = wordsIn(neighborGrade).filter((word) => word.grade === neighborGrade);
  const outsiders = wordsIn(outsideGrade).filter((word) => word.grade === outsideGrade);
  for (const answer of answers) {
    const neighbor = neighbors.find((item) => Math.abs(item.gradeEst - answer.gradeEst) === 1 && !optionClash(answer, item));
    if (!neighbor) continue;
    const foreign = outsiders.filter((item) => Math.abs(item.gradeEst - answer.gradeEst) === 1 && !optionClash(answer, item) && !optionClash(neighbor, item));
    if (foreign.length < 2) continue;
    return { answer, neighbor, outsiders: foreign.slice(0, 6) };
  }
  throw new Error(`no short ${answerGrade} case beside ${outsideGrade}`);
}

function examWord(id: string, mastered: boolean): ExamWord {
  return { id, mastered, learnedToday: false, due: false, canSpell: false, badgeLit: false };
}

function shortSchedule(words: ExamWord[]): ExamSchedule {
  return {
    words,
    phaseQuestions: 0,
    phaseSpelling: 0,
    phaseWords: [],
    committedQuestions: 0,
    committedSpelling: 0,
    sessionAsks: {},
    sessionIndex: 0,
    fightShare: 0.5,
    fightSpellingMax: 12,
    relief: false,
    phaseSpellingMax: 4,
  };
}
