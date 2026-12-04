import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "./appearance";
import { wordsForGrades } from "./catalog";
import {
  gradeChapters,
  graduationBossReady,
  juniorGraduationEntries,
  juniorGraduationReady,
  juniorGraduationState,
  primaryGraduationReady,
  type PlayChapter,
} from "./chapter-plan";
import { isClassSelectable } from "./class-unlock";
import {
  ELEMENTARY_PACK,
  YILIN_GRADE7_PACK,
  defaultPoolGradeIds,
  enabledGradeIds,
  installContentPacks,
  openContentPacks,
  resetContentPacks,
} from "./content/registry";
import type { ContentPack } from "./content/types";
import { emptySession, scheduleForPhase } from "./exam-questions";
import { backfillInventorRecord, settleExamAttempt } from "./exam-settlement";
import { examById, examIdList, inventorFinalExamIds } from "./exams";
import {
  JUNIOR_GRAD_PROGRESS_KEY,
  JUNIOR_GRAD_SEGMENT_COUNT,
  JUNIOR_GRAD_SEGMENT_FIRST_CLEAR_XP,
  JUNIOR_GRAD_SHIP_ID,
  PRIMARY_GRAD_PROGRESS_KEY,
  countableJuniorPacks,
  juniorCoverageReport,
  juniorGraduationClaimLine,
  juniorGraduationEntryOpen,
} from "./junior-graduation";
import { createSave, setSelectedGrades } from "./progress";
import { serialize } from "./storage";
import {
  applyTitleGrantEvent,
  configuredPartIds,
  grantTitleParts,
  isLiveTitleSource,
  titleTextRule,
  TITLE_PARTS,
} from "./titles";
import type { SaveData } from "./types";

const START = Date.parse("2026-03-01T02:00:00Z");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const UI_ROOTS = ["src/game", "wechat/pages", "wechat/src", "wechat/engine"];

function chars(codes: number[]): string {
  return String.fromCodePoint(...codes);
}

const JUNIOR_TITLE = chars([0x626c, 0x5e06, 0x7684, 0x521d, 0x4e2d, 0x6bd5, 0x4e1a, 0x751f]);
const JUNIOR_CLAIM = chars([0x4f60, 0x5b8c, 0x6210, 0x4e86, 0x521d, 0x4e2d, 0x6bd5, 0x4e1a, 0x6311, 0x6218, 0xff01]);
const JUNIOR_MARK = chars([0x521d, 0x4e2d, 0x6bd5, 0x4e1a]);

function fresh(grades?: readonly string[]): SaveData {
  return createSave({
    name: "lin",
    classId: "warrior",
    appearance: DEFAULT_APPEARANCE,
    now: START,
    ...(grades === undefined ? {} : { grades }),
  });
}

function cleared(chapters: readonly PlayChapter[]): Record<string, { cleared: true; stageWins: { "1": number } }> {
  return Object.fromEntries(chapters.map((chapter) => [chapter.id, { cleared: true as const, stageWins: { "1": 1 } }]));
}

function elementaryChapters(): PlayChapter[] {
  return ["G3", "G4", "G5", "G6"].flatMap((grade) => gradeChapters(grade));
}

function withChapters(save: SaveData, chapters: readonly PlayChapter[]): SaveData {
  return { ...save, chapterProgress: { ...save.chapterProgress, ...cleared(chapters) } };
}

function part(id: string) {
  const row = TITLE_PARTS.find((item) => item.id === id);
  if (!row) throw new Error(id);
  return row;
}

function filesUnder(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) filesUnder(full, out);
    else if (name.endsWith(".ts") || name.endsWith(".js")) out.push(full);
  }
  return out;
}

function yearPack(id: string, gradeId: string, estimate: number, semesters: readonly (1 | 2)[]): ContentPack {
  const grade = YILIN_GRADE7_PACK.grades[0];
  if (!grade) throw new Error("grade 7");
  return {
    ...YILIN_GRADE7_PACK,
    id,
    title: id,
    enabled: true,
    wordList: `${id}.json`,
    chapterPlan: `${id}-chapters.json`,
    graduation: {
      bossId: JUNIOR_GRAD_PROGRESS_KEY,
      name: id,
      requires: "all-pack-chapters",
      chapterCount: 4,
    },
    grades: [{ ...grade, id: gradeId, label: gradeId, shortLabel: gradeId, estimate, chapterCount: 4 }],
    exams: semesters.map((semester) => ({
      id: `${id}_s${semester}_final`,
      kind: "final" as const,
      grade: gradeId,
      semester,
      chapters: [],
      after: `${id}_01`,
      phases: 3,
    })),
    classUnlocks: [],
  };
}

afterEach(() => {
  resetContentPacks();
});

describe("junior graduation stays unreachable on the shipped catalog", () => {
  it("keeps grade 7 without a graduation boss, and keeps the entry off the map", () => {
    const raw = readFileSync(new URL("./content/yilin-grade7-pack.json", import.meta.url), "utf8");
    const parsed = JSON.parse(raw) as { graduation: unknown };
    expect(parsed.graduation).toBeNull();
    expect(YILIN_GRADE7_PACK.graduation).toBeNull();
    expect(raw.includes(JUNIOR_GRAD_PROGRESS_KEY)).toBe(false);
    expect(raw.includes(JUNIOR_GRAD_SHIP_ID)).toBe(false);
    expect(raw.includes(PRIMARY_GRAD_PROGRESS_KEY)).toBe(false);
    expect(ELEMENTARY_PACK.graduation?.bossId).toBe(PRIMARY_GRAD_PROGRESS_KEY);
    expect(ELEMENTARY_PACK.graduation?.bossId).not.toBe(JUNIOR_GRAD_SHIP_ID);

    const save = fresh();
    const report = juniorCoverageReport();
    expect(report.complete).toBe(false);
    expect(report.missingEstimates).toEqual([8, 9]);
    expect(report.missingSemesters).toEqual([
      { estimate: 8, semester: 2 },
      { estimate: 9, semester: 1 },
      { estimate: 9, semester: 2 },
    ]);
    expect(report.unconfiguredPackIds).toEqual(["yilin-g7"]);
    expect(juniorGraduationEntryOpen()).toBe(false);
    expect(juniorGraduationState(save)).toMatchObject({
      entryVisible: false,
      ready: false,
      blockedByPrimary: false,
      reason: "coverage-incomplete",
    });
    expect(juniorGraduationEntries(save)).toEqual([]);
    expect(juniorGraduationEntries(withChapters(save, gradeChapters("Y7")))).toEqual([]);
    expect(examIdList().some((id) => id === JUNIOR_GRAD_PROGRESS_KEY || id === JUNIOR_GRAD_SHIP_ID)).toBe(false);
    const visibleIds = ["G3", "G4", "G5", "G6", "Y7"].flatMap((grade) => gradeChapters(grade).map((chapter) => chapter.id));
    expect(visibleIds.some((id) => id.includes("grad") || id === JUNIOR_GRAD_SHIP_ID)).toBe(false);

    const forbidden = [JUNIOR_GRAD_PROGRESS_KEY, JUNIOR_GRAD_SHIP_ID, JUNIOR_TITLE, JUNIOR_CLAIM, JUNIOR_MARK];
    const hits: string[] = [];
    for (const rel of UI_ROOTS) {
      for (const file of filesUnder(path.join(ROOT, rel))) {
        const source = readFileSync(file, "utf8");
        for (const needle of forbidden) {
          if (source.includes(needle)) hits.push(`${path.relative(ROOT, file)}:${needle}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("stores the junior title and claim, and does not grant them", () => {
    expect(JUNIOR_GRAD_SEGMENT_COUNT).toBe(4);
    expect(JUNIOR_GRAD_SEGMENT_FIRST_CLEAR_XP).toBe(20);
    expect(JUNIOR_GRAD_PROGRESS_KEY).not.toBe(PRIMARY_GRAD_PROGRESS_KEY);
    expect(juniorGraduationClaimLine()).toBe(JUNIOR_CLAIM);
    const key = `boss:${JUNIOR_GRAD_PROGRESS_KEY}:firstClear`;
    const ids = configuredPartIds(key);
    expect(ids).toEqual(["p_076", "s_045"]);
    const ruled = titleTextRule(part("p_076"), part("s_045"));
    expect(ruled.ok).toBe(true);
    if (ruled.ok) expect(ruled.text).toBe(JUNIOR_TITLE);
    expect(part("s_045").sourceRule).toEqual({ kind: "juniorGraduation" });
    expect(isLiveTitleSource(key)).toBe(false);
    expect(isLiveTitleSource(`boss:${JUNIOR_GRAD_SHIP_ID}:firstClear`)).toBe(false);
    expect(configuredPartIds(`boss:${JUNIOR_GRAD_SHIP_ID}:firstClear`)).toBeNull();

    const save = fresh();
    const before = serialize(save);
    expect(grantTitleParts(save, key, ids ?? [], `grant:${save.profileId}`, START).save).toBe(save);
    expect(applyTitleGrantEvent(save, {
      profileId: save.profileId ?? "",
      eventId: `event:${save.profileId}`,
      now: START,
      sourceKeys: [key],
    }).save).toBe(save);
    expect(serialize(save)).toBe(before);
  });
});

describe("primary and junior graduation do not gate each other", () => {
  it("does not block a junior-only child on the primary lighthouse, and still hides the junior entry", () => {
    installContentPacks([YILIN_GRADE7_PACK]);
    const save = fresh();
    expect(save.selectedGrades).toEqual(["Y7"]);
    const pepCleared = withChapters(save, elementaryChapters());
    expect(primaryGraduationReady(save)).toBe(false);
    expect(primaryGraduationReady(pepCleared)).toBe(false);
    expect(graduationBossReady(pepCleared)).toBe(false);
    expect(juniorGraduationState(save)).toEqual(juniorGraduationState(pepCleared));
    expect(juniorGraduationState(pepCleared)).toMatchObject({
      entryVisible: false,
      ready: false,
      blockedByPrimary: false,
      reason: "coverage-incomplete",
    });
    expect(juniorGraduationEntries(pepCleared)).toEqual([]);
    expect(isClassSelectable("inventor", {
      ...save,
      examProgress: { exam_g7_s1_final: { cleared: true } },
    })).toBe(true);
    expect(isClassSelectable("inventor", {
      ...save,
      examProgress: { exam_g3_s1_final: { cleared: true } },
    })).toBe(false);
  });

  it("keeps primary readiness on the elementary chapters alone", () => {
    const save = fresh(["G3", "G4", "G5", "G6"]);
    expect(graduationBossReady(save)).toBe(false);
    expect(primaryGraduationReady(save)).toBe(false);
    const elem = elementaryChapters();
    const ready = withChapters(save, elem);
    expect(graduationBossReady(ready)).toBe(true);
    expect(primaryGraduationReady(ready)).toBe(true);
    expect(juniorGraduationReady(ready)).toBe(false);
    expect(juniorGraduationState(ready).blockedByPrimary).toBe(false);
    const almost = {
      ...ready,
      chapterProgress: { ...ready.chapterProgress, [elem[0]!.id]: { cleared: false, stageWins: { "1": 1 } } },
    };
    expect(graduationBossReady(almost)).toBe(false);
    const onlyJuniorChapters = withChapters(fresh(), gradeChapters("Y7"));
    expect(graduationBossReady(onlyJuniorChapters)).toBe(false);
    expect(primaryGraduationReady(onlyJuniorChapters)).toBe(false);
    const examsOnly = {
      ...save,
      examProgress: Object.fromEntries(examIdList().filter((id) => id.startsWith("exam_g") && !id.includes("_g7_")).map((id) => [id, { cleared: true }])),
    };
    expect(graduationBossReady(examsOnly)).toBe(false);
    expect(juniorGraduationReady(examsOnly)).toBe(false);
  });

  it("does not let a junior graduation block the lighthouse, or a closed year lower the junior gate", () => {
    const configuredGrade7: ContentPack = {
      ...YILIN_GRADE7_PACK,
      graduation: {
        bossId: JUNIOR_GRAD_PROGRESS_KEY,
        name: "held",
        requires: "all-pack-chapters",
        chapterCount: 31,
      },
    };
    const grade8 = yearPack("yilin-g8", "Y8", 8, [2]);
    const grade9 = yearPack("yilin-g9", "Y9", 9, [1, 2]);
    installContentPacks([ELEMENTARY_PACK, configuredGrade7, grade8, grade9]);
    expect(juniorCoverageReport().complete).toBe(true);
    expect(juniorGraduationEntryOpen()).toBe(true);

    const elemReady = withChapters(fresh(["G3", "G4", "G5", "G6", "Y7", "Y8", "Y9"]), elementaryChapters());
    expect(graduationBossReady(elemReady)).toBe(true);
    expect(primaryGraduationReady(elemReady)).toBe(true);
    expect(juniorGraduationReady(elemReady)).toBe(false);
    expect(juniorGraduationState(elemReady).reason).toBe("chapters-open");

    const juniorOnly = setSelectedGrades(withChapters(fresh(), gradeChapters("Y7")), ["Y7"]);
    expect(juniorOnly.gradeScope?.closedPackIds).toEqual(expect.arrayContaining(["yilin-g8", "yilin-g9", "elementary"]));
    const closed = juniorGraduationState(juniorOnly);
    expect(closed.ready).toBe(false);
    expect(closed.blockedByPrimary).toBe(false);
    expect(closed.requiredPackIds).toEqual(["yilin-g7", "yilin-g8", "yilin-g9"]);
    expect(juniorGraduationEntries(juniorOnly).map((entry) => entry.progressKey)).toEqual([JUNIOR_GRAD_PROGRESS_KEY]);
    expect(JSON.stringify(juniorGraduationEntries(juniorOnly))).not.toContain(JUNIOR_GRAD_SHIP_ID);

    const withPrimary = withChapters(juniorOnly, elementaryChapters());
    expect(juniorGraduationState(withPrimary).ready).toBe(closed.ready);
    expect(juniorGraduationState(withPrimary).reason).toBe(closed.reason);
    expect(juniorGraduationState(withPrimary).blockedByPrimary).toBe(false);

    installContentPacks([ELEMENTARY_PACK, configuredGrade7, { ...grade8, enabled: false }, grade9]);
    const paused = setSelectedGrades(withChapters(fresh(), gradeChapters("Y7")), ["Y7"]);
    expect(juniorGraduationState(paused).requiredPackIds).toEqual(["yilin-g7", "yilin-g8", "yilin-g9"]);
    expect(juniorGraduationReady(paused)).toBe(false);
  });
});

describe("inventor follows finals of packs the child has open", () => {
  it("unlocks from a grade 7 final when elementary is enabled but closed", () => {
    const save = fresh(["Y7"]);
    expect(save.gradeScope).toEqual({
      mode: "restricted",
      closedPackIds: ["elementary"],
      openGradeIds: ["Y7"],
    });
    expect(openContentPacks(save).map((pack) => pack.id)).toEqual(["yilin-g7"]);
    expect(inventorFinalExamIds(save)).toEqual(["exam_g7_s1_final", "exam_g7_s2_final"]);
    for (const id of ["exam_g7_s1_final", "exam_g7_s2_final"]) {
      expect(isClassSelectable("inventor", { ...save, examProgress: { [id]: { cleared: true } } }), id).toBe(true);
    }
    expect(isClassSelectable("inventor", { ...save, examProgress: { exam_g7_s1_mid: { cleared: true } } })).toBe(false);
    expect(isClassSelectable("inventor", { ...save, examProgress: { exam_g3_s1_final: { cleared: true } } })).toBe(false);
    expect(isClassSelectable("inventor", { ...save, examProgress: { exam_g6_s2_final: { cleared: true } } })).toBe(false);
    expect(isClassSelectable("inventor", {
      ...save,
      examProgress: {
        [JUNIOR_GRAD_PROGRESS_KEY]: { cleared: true },
        [PRIMARY_GRAD_PROGRESS_KEY]: { cleared: true },
      },
    })).toBe(false);
    const filled = backfillInventorRecord({
      ...save,
      examProgress: { exam_g7_s2_final: { cleared: true, clearedAt: START } },
    });
    expect(filled.unlockedClassIds).toContain("inventor");
    expect(filled.inventorUnlockedBy).toBe("exam_g7_s2_final");
    const graduated = backfillInventorRecord({
      ...save,
      examProgress: {
        [JUNIOR_GRAD_PROGRESS_KEY]: { cleared: true, clearedAt: START },
        [PRIMARY_GRAD_PROGRESS_KEY]: { cleared: true, clearedAt: START },
      },
    });
    expect(graduated.unlockedClassIds ?? []).not.toContain("inventor");

    const exam = examById("exam_g7_s1_final");
    if (!exam) throw new Error("grade 7 final");
    const won = settleExamAttempt(save, {
      examId: exam.id,
      phaseNo: exam.phases,
      now: START,
      won: true,
      schedule: scheduleForPhase(exam, emptySession(), 0, []),
      persistedRaw: serialize(save),
    });
    expect(won.ok).toBe(true);
    expect(won.inventorFresh).toBe(true);
    const closedFinal = examById("exam_g3_s1_final");
    if (!closedFinal) throw new Error("grade 3 final");
    const other = settleExamAttempt(save, {
      examId: closedFinal.id,
      phaseNo: closedFinal.phases,
      now: START,
      won: true,
      schedule: scheduleForPhase(closedFinal, emptySession(), 0, []),
      persistedRaw: serialize(save),
    });
    expect(other.ok).toBe(true);
    expect(other.inventorFresh).toBe(false);
    expect(other.save.unlockedClassIds ?? []).not.toContain("inventor");
  });

  it("still unlocks from an elementary final when that pack is open, and ignores a closed grade 7 final", () => {
    const save = fresh(["G3", "G4", "G5", "G6"]);
    expect(openContentPacks(save).map((pack) => pack.id)).toEqual(["elementary"]);
    expect(inventorFinalExamIds(save)).not.toContain("exam_g7_s2_final");
    expect(isClassSelectable("inventor", { ...save, examProgress: { exam_g3_s1_final: { cleared: true } } })).toBe(true);
    expect(isClassSelectable("inventor", { ...save, examProgress: { exam_g7_s2_final: { cleared: true } } })).toBe(false);
    const bothClosed = fresh([]);
    expect(openContentPacks(bothClosed)).toEqual([]);
    expect(isClassSelectable("inventor", {
      ...bothClosed,
      examProgress: { exam_g3_s1_final: { cleared: true }, exam_g7_s2_final: { cleared: true } },
    })).toBe(false);
  });

  it("leaves the level-2 bridge out of graduation and out of the default word pool", () => {
    const grade = YILIN_GRADE7_PACK.grades[0];
    if (!grade) throw new Error("grade 7");
    const bridge: ContentPack = {
      ...YILIN_GRADE7_PACK,
      id: "curriculum-l2-505",
      role: "curriculum-l2-505",
      title: "bridge",
      wordList: null,
      chapterPlan: null,
      graduation: {
        bossId: JUNIOR_GRAD_PROGRESS_KEY,
        name: "bridge",
        requires: "all-pack-chapters",
        chapterCount: 1,
      },
      grades: [{ ...grade, id: "L2", label: "L2", shortLabel: "L2", estimate: 8, chapterCount: 0 }],
      exams: [{
        id: "bridge_final",
        kind: "final",
        grade: "L2",
        semester: 2,
        chapters: [],
        after: "bridge_01",
        phases: 3,
      }],
      classUnlocks: [],
    };
    installContentPacks([ELEMENTARY_PACK, YILIN_GRADE7_PACK, bridge]);
    expect(enabledGradeIds()).toContain("L2");
    expect(defaultPoolGradeIds()).not.toContain("L2");
    const opened = fresh();
    expect(opened.gradeScope?.mode).toBe("auto");
    expect(opened.selectedGrades).not.toContain("L2");
    expect(wordsForGrades(opened.selectedGrades).some((word) => word.grade === "L2")).toBe(false);
    expect(countableJuniorPacks().map((pack) => pack.id)).not.toContain("curriculum-l2-505");
    expect(juniorCoverageReport().missingSemesters).toEqual([
      { estimate: 8, semester: 2 },
      { estimate: 9, semester: 1 },
      { estimate: 9, semester: 2 },
    ]);
    expect(openContentPacks(opened).map((pack) => pack.id)).not.toContain("curriculum-l2-505");
    expect(inventorFinalExamIds(opened)).not.toContain("bridge_final");
    expect(isClassSelectable("inventor", { ...opened, examProgress: { bridge_final: { cleared: true } } })).toBe(false);
    const chosen = setSelectedGrades(opened, [...opened.selectedGrades, "L2"]);
    expect(chosen.selectedGrades).toContain("L2");
    expect(openContentPacks(chosen).map((pack) => pack.id)).toContain("curriculum-l2-505");
    expect(juniorGraduationState(chosen).entryVisible).toBe(false);
  });
});
