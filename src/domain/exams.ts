/**
 * Midterm and final exams come from enabled content packs.
 * The elementary pack has fifteen ids and no grade-6 semester-2 midterm.
 * Grade 7 adds four exams. Any final of a pack the child currently has open
 * counts toward inventor. A closed pack's finals do not. A midterm does not.
 * Passing an exam does not open graduation.
 * Positions are that pack's table, not a runtime half-count.
 */
import { enabledContentPacks, gradeLabel, openContentPacks, type PackScopeSave } from "./content/registry";
import { gradeChapters, isChapterCleared } from "./chapter-plan";
import { PROVISIONAL } from "./provisional";
import type { ClassId, GradeBand, SaveData } from "./types";

export type ExamKind = "mid" | "final";

export interface ExamDef {
  id: string;
  kind: ExamKind;
  grade: GradeBand;
  semester: 1 | 2;
  /** Pool and, for these rows, the chapter-boss gate. Midterm is the chapters before the node. */
  chapters: readonly string[];
  /** Map page that shows the node: the chapter the node sits after. */
  after: string;
  phases: number;
  showsCompass: boolean;
}

function readExams(): ExamDef[] {
  const list: ExamDef[] = [];
  for (const pack of enabledContentPacks()) {
    for (const exam of pack.exams) {
      if ((exam.kind !== "mid" && exam.kind !== "final") || (exam.semester !== 1 && exam.semester !== 2)) continue;
      list.push({
        id: exam.id,
        kind: exam.kind,
        grade: exam.grade,
        semester: exam.semester,
        chapters: exam.chapters,
        after: exam.after,
        phases: exam.phases,
        showsCompass: exam.showsCompass === true,
      });
    }
  }
  return list;
}

/** Exams from the packs enabled right now. */
export function exams(): readonly ExamDef[] {
  return readExams();
}

export function examIdList(): readonly string[] {
  return exams().map((exam) => exam.id);
}

export function finalExamIds(): readonly string[] {
  return exams().filter((exam) => exam.kind === "final").map((exam) => exam.id);
}

/**
 * Finals that open inventor: every final on a pack this child has open.
 * No scope means the default open set. Graduation ids are not exams.
 */
export function inventorFinalExamIds(save?: PackScopeSave | null): readonly string[] {
  const open = new Set(openContentPacks(save).map((pack) => pack.id));
  const ids: string[] = [];
  for (const pack of enabledContentPacks()) {
    if (!open.has(pack.id)) continue;
    for (const exam of pack.exams) {
      if (exam.kind === "final") ids.push(exam.id);
    }
  }
  return ids;
}

export const EXAM_ATTACK = 4;
export const EXAM_SHAKEN_AFTER = 10;
export const EXAM_INTRO_MS = 1300;
export const EXAM_BOSS_SCALE = 0.5;
export const EXAM_BOSS_X = 980;
export const EXAM_BOSS_Y = 520;

export function examById(id: string): ExamDef | undefined {
  return exams().find((exam) => exam.id === id);
}

export function isExamId(id: string): boolean {
  return exams().some((exam) => exam.id === id);
}

export function examsOnChapter(chapterId: string): ExamDef[] {
  return exams().filter((exam) => exam.after === chapterId);
}

/** True when the pack put a quiz node on this chapter. */
export function chapterHasQuiz(chapterId: string): boolean {
  return examsOnChapter(chapterId).length > 0;
}

/** Compass layer is pack-configured. The elementary grade-6 semester-2 final sets it. */
export function examShowsCompass(examId: string): boolean {
  return examById(examId)?.showsCompass === true;
}

export function examEnemyName(kind: ExamKind): string {
  return kind === "mid" ? "期中守护者" : "期末守护者";
}

export function examBannerTitle(exam: ExamDef): string {
  const half = exam.semester === 1 ? "上" : "下";
  const kind = exam.kind === "mid" ? "期中挑战" : "期末大挑战";
  return `${gradeLabel(exam.grade)}${half} · ${kind}`;
}

/**
 * Chapter bosses keep the phase suffix. Exam fights do not.
 * The two spaces match the existing chapter label.
 */
export function battleEnemyName(name: string, phaseIndex: number, phaseCount: number, exam: boolean): string {
  if (exam || phaseCount <= 1) return name;
  return `${name}  阶段 ${phaseIndex + 1}/${phaseCount}`;
}

export function examPhaseHp(classId: ClassId, kind: ExamKind, losses: number): number {
  const table = kind === "mid"
    ? PROVISIONAL.chapterEnding.examBossPhaseHp.midterm
    : PROVISIONAL.chapterEnding.examBossPhaseHp.final;
  const base = table[classId];
  const factor = losses >= 3 ? 0.7 : losses >= 2 ? 0.85 : 1;
  return Math.round(base * factor);
}

/** The pack sets the spelling counter. Elementary grades 3 and 4 use 2. Others keep the exam attack of 4. */
export function examSpellingCounter(grade: GradeBand): number | null {
  for (const pack of enabledContentPacks()) {
    const found = pack.grades.find((item) => item.id === grade);
    if (found) return found.examSpellingCounter;
  }
  return null;
}

export function examUnlocked(save: SaveData, exam: ExamDef): boolean {
  return exam.chapters.every((id) => {
    const chapter = gradeChapters(exam.grade).find((item) => item.id === id);
    return chapter ? isChapterCleared(save, chapter) : false;
  });
}

export type ExamNodeStatus = "hidden" | "locked" | "ready" | "cleared";

export function examNodeStatus(save: SaveData, exam: ExamDef): ExamNodeStatus {
  if (!save.selectedGrades.includes(exam.grade)) return "hidden";
  if (save.examProgress?.[exam.id]?.cleared === true) return "cleared";
  if (examUnlocked(save, exam)) return "ready";
  return "locked";
}

export function hasClearedAnyFinal(save: (PackScopeSave & {
  examProgress?: Record<string, { cleared?: boolean } | undefined>;
}) | null | undefined): boolean {
  return inventorFinalExamIds(save).some((id) => save?.examProgress?.[id]?.cleared === true);
}

export function examIntroParts(open: boolean): { hud: boolean; phase: boolean; question: boolean; answers: boolean } {
  if (open) return { hud: false, phase: false, question: false, answers: false };
  return { hud: true, phase: true, question: true, answers: true };
}

/** Shown once the next question is about to be dealt. Same words as the chapter line. */
export function examShakenLine(enemyName: string, lastPhase: boolean): string {
  return lastPhase
    ? `${enemyName}动摇了！答对并出手攻击，就能赢！`
    : `${enemyName}动摇了！答对并出手攻击，就能突破！`;
}

/** A banner click only closes the banner. It never answers the question. */
export function deliverExamPointer(open: boolean, onClose: () => void): void {
  if (open) onClose();
}

/** Next phase to play. A cleared exam replays from phase 1. bestPhase is the next unpassed phase. */
export function resumeExamPhase(save: SaveData, exam: ExamDef): number {
  const entry = save.examProgress?.[exam.id];
  if (entry?.cleared === true) return 1;
  const best = entry?.bestPhase;
  if (typeof best === "number" && Number.isInteger(best) && best >= 1 && best <= exam.phases) return best;
  return 1;
}
