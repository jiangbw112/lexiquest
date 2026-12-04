import { isChapterExtra, wordById } from "./catalog";
import { chapterBossDisplayName, chapterBossId } from "./chapter-bosses";
import { chapterMinion } from "./chapter-scenes";
import type { ContentPack } from "./content/types";
import { ELEMENTARY_PACK, YILIN_GRADE7_PACK, enabledContentPacks, enabledGradeIds } from "./content/registry";
import { JUNIOR_GRAD_PROGRESS_KEY, PRIMARY_GRAD_PROGRESS_KEY, juniorCoverageReport } from "./junior-graduation";
import yilinChapterFile from "./chapters/yilin_g7_chapters_v1.json";
import { PROVISIONAL } from "./provisional";
import { badgeTone } from "./review";
import { FOREST_CHAPTER_ID, isCleared } from "./clearance";
import {
  FOREST_CHAPTER,
  FOREST_TITLE,
  chapterWordIds,
  BOSS_LEARN_LINE,
  requiredWordIds,
  stageCombat,
  stageStatuses,
  type ForestStage,
  type StageCombat,
} from "./stages";
import type { ClassId, GradeBand, SaveData } from "./types";

/**
 * Elementary chapters come from chapters/chapters_v0.2.json. The file still starts
 * with the forest record so old ids keep resolving. That record is not a battle chapter.
 * Stage words are stages[].word_refs. Boss unlock uses that chapter's word_count.
 * Beijing opera and Mount Taishan stay spellable even though the file lists them.
 * Grade 7 chapters are appended from their own file. Their five stages are an even
 * split of the official word order, so the existing battle machine can play them.
 */
const ELEMENTARY_FILE = ELEMENTARY_PACK.chapterFile;
if (!ELEMENTARY_FILE) throw new Error("elementary pack is missing its chapter file rules");

export const MIN_STAGE_WORDS = ELEMENTARY_FILE.minStageWords;

/** Removed from the file's no-spelling list at load. The JSON bytes stay as shipped. */
export const SPELLING_EXCEPTIONS = ELEMENTARY_FILE.spellingExceptions;

export interface PlayChapter {
  id: string;
  name: string;
  bossName: string;
  grade: GradeBand | "mixed";
  /** 0 for the forest. Grade chapters count from 1 inside that grade. */
  index: number;
  stages: ForestStage[];
  wordIds: string[];
}

export interface ChapterEncounter {
  chapterId: string;
  stageId: number;
  boss: boolean;
}

function elementaryGrade(value: string): boolean {
  return ELEMENTARY_PACK.grades.some((grade) => grade.id === value);
}

interface StageFile {
  id: number;
  name_zh: string;
  type?: string;
  word_refs: string[];
}

interface ChapterFile {
  chapter_id: string;
  grade: string | null;
  name_zh: string;
  boss_name_zh: string;
  word_count: number;
  chapter_index_in_grade?: number;
  word_refs_formal?: string[];
  no_spelling_word_refs?: string[];
  stages: StageFile[];
  in_chapter_stage_swaps?: unknown[];
}

interface GlossPair {
  a: string;
  b: string;
  rules?: string[];
}

interface GlossFile {
  exact: GlossPair[];
  overlap: GlossPair[];
  near_synonym: GlossPair[];
}

/** Pairs whose glosses are not identical but still both count as the answer. */
const NEAR_SYNONYM_COUNT = 11;

interface LoadedPlan {
  chapters: PlayChapter[];
  skip: string[];
  blocked: Set<string>;
  status: string;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function loadGloss(file: GlossFile): Set<string> {
  if (!file || !Array.isArray(file.exact) || !Array.isArray(file.overlap) || !Array.isArray(file.near_synonym)) {
    throw new Error("gloss pairs need exact, overlap, and near_synonym");
  }
  const shared = file.overlap.filter((pair) => pair.rules?.includes("R1_shared_sense"));
  const containsOnly = file.overlap.filter((pair) => pair.rules?.includes("R2_contains") && !pair.rules?.includes("R1_shared_sense"));
  if (file.exact.length !== 23 || shared.length !== 26 || containsOnly.length !== 66 || file.overlap.length !== 92) {
    throw new Error(`gloss pair counts ${file.exact.length}/${shared.length}/${containsOnly.length}/${file.overlap.length}`);
  }
  if (file.near_synonym.length !== NEAR_SYNONYM_COUNT) {
    throw new Error(`near synonym count ${file.near_synonym.length}`);
  }
  const blocked = new Set<string>();
  for (const pair of [...file.exact, ...shared]) {
    if (!pair.a || !pair.b) throw new Error("gloss pair is missing a word");
    blocked.add(pairKey(pair.a, pair.b));
  }
  for (const pair of file.near_synonym) {
    if (!pair.a || !pair.b || pair.a === pair.b) throw new Error("near synonym pair is missing a word");
    if (!wordById(pair.a) || !wordById(pair.b)) throw new Error(`near synonym ${pair.a}/${pair.b} is not in the catalog`);
    const key = pairKey(pair.a, pair.b);
    if (blocked.has(key)) throw new Error(`near synonym ${pair.a}/${pair.b} is already an exact or shared-sense pair`);
    blocked.add(key);
  }
  return blocked;
}

function loadPlan(file: ChapterFile[], gloss: GlossFile): LoadedPlan {
  const rules = ELEMENTARY_FILE;
  if (!rules) throw new Error("elementary pack is missing its chapter file rules");
  if (!Array.isArray(file) || file.length !== rules.chaptersInFile) throw new Error(`chapter file needs ${rules.chaptersInFile} chapters`);
  const forestEntry = file[0];
  if (rules.keepsForestRecord && (forestEntry?.chapter_id !== FOREST_CHAPTER.chapter_id || forestEntry.grade !== null)) {
    throw new Error("chapter file must keep the forest as the first chapter");
  }
  const forest = new Set(chapterWordIds());
  const seen = new Set<string>();
  let migrated = 0;
  const chapters: PlayChapter[] = [];
  const perGrade = new Map<GradeBand, number>();
  const rawSkip: string[] = [];
  let swaps = 0;
  for (const source of file.slice(1)) {
    const grade = source.grade ?? "";
    if (!elementaryGrade(grade)) throw new Error(`chapter grade ${String(source.grade)}`);
    if (!/^[a-z0-9_-]+$/.test(source.chapter_id)) throw new Error(`chapter id ${source.chapter_id}`);
    if (!source.name_zh?.trim() || !source.boss_name_zh?.trim()) throw new Error(`chapter name ${source.chapter_id}`);
    if (!Array.isArray(source.stages) || source.stages.length !== rules.stageCount) {
      throw new Error(`chapter ${source.chapter_id} needs ${rules.stageCount} stages`);
    }
    const index = (perGrade.get(grade) ?? 0) + 1;
    perGrade.set(grade, index);
    if (source.chapter_index_in_grade !== index) throw new Error(`chapter ${source.chapter_id} index ${source.chapter_index_in_grade}`);
    const stages: ForestStage[] = source.stages.map((stage, stageIndex) => {
      const boss = stageIndex === 4;
      if (stage.id !== stageIndex + 1) throw new Error(`chapter ${source.chapter_id} stage id ${stage.id}`);
      if ((stage.type === "boss") !== boss) throw new Error(`chapter ${source.chapter_id} boss stage`);
      if (!stage.name_zh?.trim()) throw new Error(`chapter ${source.chapter_id} stage ${stage.id} name`);
      if (!Array.isArray(stage.word_refs) || stage.word_refs.length < MIN_STAGE_WORDS) {
        throw new Error(`chapter ${source.chapter_id} stage ${stage.id} needs at least ${MIN_STAGE_WORDS} words`);
      }
      const wordIds: string[] = [];
      for (const id of stage.word_refs) {
        if (seen.has(id)) throw new Error(`chapter word ${id} is repeated`);
        const word = wordById(id);
        if (!word || word.grade !== grade) throw new Error(`chapter word ${id} is not a ${grade} catalog word`);
        if (forest.has(id)) migrated += 1;
        seen.add(id);
        wordIds.push(id);
      }
      return {
        id: stage.id,
        name_zh: boss ? chapterBossDisplayName(source.chapter_id, stage.name_zh) : stage.name_zh,
        goal_zh: "",
        type: boss ? "boss" : "exploration",
        new_words: wordIds,
        learn_before_fight: boss,
        unlock: boss
          ? { stages_cleared: [1, 2, 3, 4], all_words_learned: true }
          : stageIndex === 0
            ? null
            : { after_stage: stageIndex },
      };
    });
    const wordIds = stages.flatMap((stage) => stage.new_words);
    if (source.word_count !== wordIds.length) throw new Error(`chapter ${source.chapter_id} word_count ${source.word_count}`);
    if (Array.isArray(source.word_refs_formal)) {
      const formal = [...source.word_refs_formal].sort();
      const fromStages = [...wordIds].sort();
      if (formal.length !== fromStages.length || formal.some((id, i) => id !== fromStages[i])) {
        throw new Error(`chapter ${source.chapter_id} stage words differ from word_refs_formal`);
      }
    }
    const listed = source.no_spelling_word_refs ?? [];
    for (const id of listed) {
      if (!wordIds.includes(id)) throw new Error(`chapter ${source.chapter_id} spelling skip ${id} is not in the chapter`);
      rawSkip.push(id);
    }
    swaps += source.in_chapter_stage_swaps?.length ?? 0;
    chapters.push({
      id: source.chapter_id,
      name: source.name_zh,
      bossName: chapterBossDisplayName(source.chapter_id, source.boss_name_zh),
      grade,
      index,
      stages,
      wordIds,
    });
  }
  if (swaps !== rules.stageSwaps) throw new Error(`chapter file has ${swaps} stage swaps`);
  for (const grade of ELEMENTARY_PACK.grades) {
    const count = perGrade.get(grade.id) ?? 0;
    if (count !== grade.chapterCount) throw new Error(`${grade.id} has ${count} chapters`);
  }
  if (seen.size !== rules.chapterWords) throw new Error(`chapter words ${seen.size}`);
  if (migrated !== rules.migratedForestWords) throw new Error(`migrated forest words ${migrated}`);
  for (const id of SPELLING_EXCEPTIONS) {
    if (!rawSkip.includes(id)) throw new Error(`spelling exception ${id} is missing from the chapter file`);
  }
  const skip = [...new Set(rawSkip.filter((id) => !SPELLING_EXCEPTIONS.includes(id as (typeof SPELLING_EXCEPTIONS)[number])))];
  for (const id of skip) {
    if (!wordById(id)) throw new Error(`spelling skip ${id} is not in the catalog`);
  }
  return { chapters, skip, blocked: loadGloss(gloss), status: "v0.2" };
}

interface YilinChapterFile {
  chapters: {
    chapter_id: string;
    grade: string;
    semester: number;
    index: number;
    name_zh: string;
    word_refs: string[];
    no_spelling_word_refs?: string[];
  }[];
}

/** Earlier stages take the remainder so a 22-word chapter is 5,5,4,4,4. */
function evenStageSizes(count: number, stages: number): number[] {
  const base = Math.floor(count / stages);
  const extra = count % stages;
  return Array.from({ length: stages }, (_, index) => base + (index < extra ? 1 : 0));
}

function loadYilinChapters(plan: LoadedPlan): LoadedPlan {
  const rules = YILIN_GRADE7_PACK.chapterFile;
  const file = yilinChapterFile as YilinChapterFile;
  if (!rules || !Array.isArray(file.chapters)) throw new Error("yilin grade 7 chapter file is missing");
  if (file.chapters.length !== rules.chaptersInFile) throw new Error(`yilin chapters ${file.chapters.length}`);
  const seen = new Set(plan.chapters.map((chapter) => chapter.id));
  const wordSeen = new Set<string>();
  const chapters: PlayChapter[] = [];
  const skip: string[] = [];
  for (const source of file.chapters) {
    if (source.grade !== "Y7") throw new Error(`yilin chapter grade ${source.grade}`);
    if (!/^yilin_g7_\d{2}$/.test(source.chapter_id) || seen.has(source.chapter_id)) {
      throw new Error(`yilin chapter id ${source.chapter_id}`);
    }
    const index = chapters.length + 1;
    if (source.index !== index) throw new Error(`yilin chapter ${source.chapter_id} index ${source.index}`);
    if (source.semester !== (index <= 15 ? 1 : 2)) throw new Error(`yilin chapter ${source.chapter_id} semester`);
    if (!source.name_zh?.trim() || /^unit\b/i.test(source.name_zh)) throw new Error(`yilin chapter name ${source.chapter_id}`);
    if (!Array.isArray(source.word_refs) || source.word_refs.length < 22 || source.word_refs.length > 32) {
      throw new Error(`yilin chapter ${source.chapter_id} word count ${source.word_refs?.length}`);
    }
    const sizes = evenStageSizes(source.word_refs.length, rules.stageCount);
    if (sizes.some((size) => size < rules.minStageWords)) throw new Error(`yilin chapter ${source.chapter_id} stage size`);
    const stages: ForestStage[] = [];
    let cursor = 0;
    for (let stageIndex = 0; stageIndex < sizes.length; stageIndex += 1) {
      const boss = stageIndex === sizes.length - 1;
      const wordIds: string[] = [];
      for (const id of source.word_refs.slice(cursor, cursor + sizes[stageIndex]!)) {
        if (wordSeen.has(id)) throw new Error(`yilin word ${id} is repeated`);
        const word = wordById(id);
        if (!word || word.grade !== "Y7") throw new Error(`yilin word ${id} is not a Y7 catalog word`);
        wordSeen.add(id);
        wordIds.push(id);
      }
      cursor += sizes[stageIndex]!;
      const stageId = stageIndex + 1;
      stages.push({
        id: stageId,
        name_zh: boss ? source.name_zh : `第${stageId}关`,
        goal_zh: "",
        type: boss ? "boss" : "exploration",
        new_words: wordIds,
        learn_before_fight: boss,
        unlock: boss
          ? { stages_cleared: [1, 2, 3, 4], all_words_learned: true }
          : stageIndex === 0
            ? null
            : { after_stage: stageIndex },
      });
    }
    if (cursor !== source.word_refs.length) throw new Error(`yilin chapter ${source.chapter_id} stage split`);
    const listed = source.no_spelling_word_refs ?? [];
    const noneIds = source.word_refs.filter((id) => wordById(id)?.spelling === "none");
    if (listed.length !== noneIds.length || listed.some((id, at) => id !== noneIds[at])) {
      throw new Error(`yilin chapter ${source.chapter_id} spelling skip list`);
    }
    for (const id of listed) skip.push(id);
    seen.add(source.chapter_id);
    chapters.push({
      id: source.chapter_id,
      name: source.name_zh,
      bossName: source.name_zh,
      grade: "Y7",
      index,
      stages,
      wordIds: [...source.word_refs],
    });
  }
  if (wordSeen.size !== rules.chapterWords) throw new Error(`yilin chapter words ${wordSeen.size}`);
  if (rules.stageSwaps !== 0 || rules.migratedForestWords !== 0 || rules.spellingExceptions.length !== 0 || rules.keepsForestRecord) {
    throw new Error("yilin chapter file rules");
  }
  return {
    chapters: [...plan.chapters, ...chapters],
    skip: [...plan.skip, ...skip],
    blocked: plan.blocked,
    status: plan.status,
  };
}

let LOADED: LoadedPlan | null = null;

export function installChapterPlan(chapters: unknown, gloss: unknown): void {
  LOADED = loadYilinChapters(loadPlan(chapters as ChapterFile[], gloss as GlossFile));
}

export async function ensureChapterPlan(): Promise<void> {
  if (LOADED) return;
  const pack = enabledContentPacks().find((item) => item.chapterPlan && item.glossPairs);
  if (!pack?.chapterPlan || !pack.glossPairs) {
    LOADED = { chapters: [], skip: [], blocked: new Set(), status: "empty" };
    return;
  }
  const [chapters, gloss] = await Promise.all([
    fetch(new URL(`./chapters/${pack.chapterPlan}`, import.meta.url)).then(readChapterJson),
    fetch(new URL(`./chapters/${pack.glossPairs}`, import.meta.url)).then(readChapterJson),
  ]);
  installChapterPlan(chapters, gloss);
}

async function readChapterJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`chapter data failed to load (${response.status})`);
  return response.json();
}

function plan(): LoadedPlan {
  if (!LOADED) throw new Error("chapter plan is not loaded");
  return LOADED;
}

export function chapterPlanStatus(): string {
  return plan().status;
}

/** Multi-word names that are never spelling questions. The two exceptions are already removed. */
export function spellingSkipIds(): readonly string[] {
  return plan().skip;
}

/** Exact gloss pairs, pairs that share a sense, and the near-synonym list. Contains-only pairs stay available unless that list names them. */
export function glossPairBlocked(a: string, b: string): boolean {
  return plan().blocked.has(pairKey(a, b));
}

export function gradeChapters(grade: GradeBand): PlayChapter[] {
  return plan().chapters.filter((chapter) => chapter.grade === grade);
}

export function forestPlayChapter(): PlayChapter {
  return {
    id: FOREST_CHAPTER.chapter_id,
    name: FOREST_TITLE,
    bossName: PROVISIONAL.chapterEnding.bossName,
    grade: "mixed",
    index: 0,
    stages: FOREST_CHAPTER.stages,
    wordIds: chapterWordIds(),
  };
}

/** Selected grades in enabled-pack order. The forest record is not listed. */
export function visibleChapters(grades: readonly string[] | undefined): PlayChapter[] {
  const selected = new Set(grades ?? []);
  const chapters: PlayChapter[] = [];
  for (const grade of enabledGradeIds()) {
    if (selected.has(grade)) chapters.push(...gradeChapters(grade));
  }
  return chapters;
}

export function independentForestId(chapterId: string | undefined): boolean {
  return chapterId === FOREST_CHAPTER_ID;
}

export function allGradeChapters(): PlayChapter[] {
  return enabledGradeIds().flatMap((grade) => gradeChapters(grade));
}

/**
 * One pack's own chapters, all cleared, and the count matches the pack.
 * Forest wins, exams, and the other track do not count.
 * An empty chapter list never counts, so a missing word list cannot pass.
 */
function packChaptersCleared(save: SaveData, pack: ContentPack): boolean {
  const graduation = pack.graduation;
  if (!graduation || graduation.requires !== "all-pack-chapters" || graduation.chapterCount <= 0) return false;
  const chapters = pack.grades.flatMap((grade) => gradeChapters(grade.id));
  if (chapters.length !== graduation.chapterCount) return false;
  return chapters.every((chapter) => isCleared(save, { kind: "chapter", chapterId: chapter.id }));
}

/**
 * Primary graduation only. The pack is the one whose key is grad_primary.
 * Junior progress is not a gate, and a junior graduation block on another
 * enabled pack must not hold this closed. Do not fold every graduating pack
 * into one every() check.
 */
export function primaryGraduationReady(save: SaveData): boolean {
  const pack = enabledContentPacks().find((item) => item.graduation?.bossId === PRIMARY_GRAD_PROGRESS_KEY);
  if (!pack) return false;
  return packChaptersCleared(save, pack);
}

/** Primary track. Callers that mean the lighthouse keep this name. */
export function graduationBossReady(save: SaveData): boolean {
  return primaryGraduationReady(save);
}

export interface JuniorGraduationState {
  entryVisible: boolean;
  ready: boolean;
  /** Primary clearance is not read. This stays false. */
  blockedByPrimary: boolean;
  reason: "coverage-incomplete" | "chapters-open" | "ready";
  requiredPackIds: readonly string[];
  missingEstimates: readonly number[];
}

/**
 * Junior track. Countable packs come from the installed list, including a
 * year the parent turned off. Primary clearance is not consulted.
 * The entry stays hidden until coverage is complete. This build is not.
 */
export function juniorGraduationState(save: SaveData): JuniorGraduationState {
  const report = juniorCoverageReport();
  if (!report.complete) {
    return {
      entryVisible: false,
      ready: false,
      blockedByPrimary: false,
      reason: "coverage-incomplete",
      requiredPackIds: report.countablePackIds,
      missingEstimates: report.missingEstimates,
    };
  }
  const ready = report.packs.every((pack) => packChaptersCleared(save, pack));
  return {
    entryVisible: true,
    ready,
    blockedByPrimary: false,
    reason: ready ? "ready" : "chapters-open",
    requiredPackIds: report.countablePackIds,
    missingEstimates: [],
  };
}

export function juniorGraduationReady(save: SaveData): boolean {
  return juniorGraduationState(save).ready;
}

/** The only junior entry list. Empty unless coverage is legally complete. No ship id, no map node. */
export function juniorGraduationEntries(save: SaveData): readonly { progressKey: typeof JUNIOR_GRAD_PROGRESS_KEY }[] {
  if (!juniorGraduationState(save).entryVisible) return [];
  return [{ progressKey: JUNIOR_GRAD_PROGRESS_KEY }];
}

export function isChapterCleared(save: SaveData, chapter: PlayChapter): boolean {
  return isCleared(save, { kind: "chapter", chapterId: chapter.id });
}

/**
 * The independent forest chapter is not a battle destination.
 * A cleared grade chapter stays open.
 * The first chapter of each selected grade is open.
 * Inside one grade, the next chapter opens when the previous one is cleared.
 */
export function isChapterUnlocked(save: SaveData, chapter: PlayChapter, list: readonly PlayChapter[] = visibleChapters(save.selectedGrades)): boolean {
  if (independentForestId(chapter.id) || chapter.grade === "mixed") return false;
  const index = list.findIndex((item) => item.id === chapter.id);
  if (index < 0) return false;
  if (isChapterCleared(save, chapter)) return true;
  const sameGrade = list.filter((item) => item.grade === chapter.grade);
  const at = sameGrade.findIndex((item) => item.id === chapter.id);
  if (at <= 0) return true;
  const previous = sameGrade[at - 1];
  return previous ? isChapterCleared(save, previous) : false;
}

function usableChapter(save: SaveData, chapter: PlayChapter | undefined, list: readonly PlayChapter[]): chapter is PlayChapter {
  return Boolean(chapter && isChapterUnlocked(save, chapter, list));
}

export function activeChapter(save: SaveData): PlayChapter {
  const list = visibleChapters(save.selectedGrades);
  const current = list.find((chapter) => chapter.id === save.currentChapterId);
  if (current) return current;
  const grade = save.battleGrade;
  if (grade && list.some((chapter) => chapter.grade === grade)) {
    const inGrade = list.filter((chapter) => chapter.grade === grade);
    const anchor = inGrade.find((chapter) => chapter.id === save.battleChapterByGrade?.[grade]);
    if (usableChapter(save, anchor, list)) return anchor;
    const open = inGrade.find((chapter) => usableChapter(save, chapter, list) && !isChapterCleared(save, chapter));
    if (open) return open;
    const cleared = inGrade.filter((chapter) => usableChapter(save, chapter, list) && isChapterCleared(save, chapter));
    const last = cleared[cleared.length - 1];
    if (last) return last;
  }
  const open = list.find((chapter) => usableChapter(save, chapter, list) && !isChapterCleared(save, chapter));
  if (open) return open;
  const any = list.find((chapter) => usableChapter(save, chapter, list));
  if (any) return any;
  return list[0] ?? allGradeChapters()[0] ?? forestPlayChapter();
}

export function findPlayChapter(save: SaveData, chapterId?: string): PlayChapter {
  // An explicit forest id still resolves for old settlement math. It is not a listed battle chapter.
  if (independentForestId(chapterId)) return forestPlayChapter();
  if (chapterId) {
    const found = visibleChapters(save.selectedGrades).find((chapter) => chapter.id === chapterId)
      ?? allGradeChapters().find((chapter) => chapter.id === chapterId);
    if (found) return found;
  }
  return activeChapter(save);
}

export function playStageWins(save: SaveData, chapter: PlayChapter, stageId: number): number {
  if (chapter.id === FOREST_CHAPTER.chapter_id) return save.stageWins[String(stageId)] ?? 0;
  return save.chapterProgress?.[chapter.id]?.stageWins[String(stageId)] ?? 0;
}

/** Same check as stageCleared. A missing card does not keep the stage open. */
function playStageCleared(save: SaveData, chapter: PlayChapter, stage: ForestStage): boolean {
  return isCleared(save, { kind: "stage", chapterId: chapter.id, stage });
}

function chapterWordsStudied(save: SaveData, wordIds: readonly string[]): boolean {
  return wordIds.length > 0 && wordIds.every((id) => save.wordCards[id]);
}

/**
 * A studied chapter opens all five stages, including the boss.
 * Chapter-to-chapter locks stay. While words remain, stages still open one at a time.
 */
export function playStatuses(save: SaveData, chapter: PlayChapter): Array<"locked" | "open" | "cleared" | "skipped"> {
  if (chapter.id === FOREST_CHAPTER.chapter_id) return stageStatuses(save);
  if (!isChapterUnlocked(save, chapter)) return chapter.stages.map(() => "locked");
  if (chapterWordsStudied(save, chapter.wordIds)) {
    return chapter.stages.map((stage) => {
      if (stage.type === "boss") return isChapterCleared(save, chapter) ? "cleared" : "open";
      return playStageCleared(save, chapter, stage) ? "cleared" : "open";
    });
  }
  const statuses: Array<"locked" | "open" | "cleared" | "skipped"> = [];
  let gateOpen = true;
  for (const stage of chapter.stages) {
    if (stage.type === "boss") {
      if (isChapterCleared(save, chapter)) statuses.push("cleared");
      else if (gateOpen && chapterBossReady(save, chapter.id)) statuses.push("open");
      else statuses.push("locked");
      continue;
    }
    if (!gateOpen) {
      statuses.push("locked");
      continue;
    }
    if (playStageCleared(save, chapter, stage)) statuses.push("cleared");
    else {
      statuses.push("open");
      gateOpen = false;
    }
  }
  return statuses;
}

export function chapterBossReady(save: SaveData, chapterId: string): boolean {
  if (save.selectedGrades.length === 0) return false;
  const chapter = visibleChapters(save.selectedGrades).find((item) => item.id === chapterId);
  if (!chapter || chapter.id === FOREST_CHAPTER.chapter_id) return false;
  if (chapterWordsStudied(save, chapter.wordIds)) return true;
  const exploration = chapter.stages.filter((stage) => stage.type !== "boss");
  if (!exploration.every((stage) => playStageCleared(save, chapter, stage))) return false;
  return false;
}

/** Forest stars stay keyed by "1"…"5". Later chapters use their own key. */
export function starKey(chapterId: string, stageId: number): string {
  return chapterId === FOREST_CHAPTER.chapter_id ? String(stageId) : `${chapterId}:${stageId}`;
}

export function parseChapterEncounter(encounterId: string | undefined): ChapterEncounter | null {
  if (!encounterId) return null;
  const boss = /^chapter:([a-z0-9_-]+):boss$/.exec(encounterId);
  if (boss?.[1]) return { chapterId: boss[1], stageId: 5, boss: true };
  const stage = /^chapter:([a-z0-9_-]+):stage:([1-5])$/.exec(encounterId);
  if (!stage?.[1] || !stage[2]) return null;
  return { chapterId: stage[1], stageId: Number(stage[2]), boss: false };
}

export function stageCombatFor(chapter: PlayChapter, stage: ForestStage, classId: ClassId = "warrior"): StageCombat {
  const minion = chapter.id === FOREST_CHAPTER.chapter_id ? null : chapterMinion(chapter.id);
  const combat = stageCombat(stage, classId, minion?.id ?? "inkling");
  if (chapter.id === FOREST_CHAPTER.chapter_id) return combat;
  const encounterId = stage.type === "boss"
    ? `chapter:${chapter.id}:boss`
    : `chapter:${chapter.id}:stage:${stage.id}`;
  const enemyName = stage.type === "boss" ? chapter.bossName : minion?.name ?? combat.enemyName;
  const sprite = stage.type === "boss" ? chapterBossId(chapter.id) : combat.sprite;
  const phases = stage.type === "boss" && combat.phases
    ? combat.phases.map((phase) => ({
        hp: phase.hp,
        note: phase.note.split(PROVISIONAL.chapterEnding.bossName).join(enemyName),
      }))
    : combat.phases;
  return { ...combat, encounterId, enemyName, sprite, phases };
}

export interface MapStageCounts {
  wins: number;
  bestStars: 1 | 2 | 3 | null;
  /** Shown only while this stage is locked. */
  lockedLine?: string;
  bossLabel?: string;
}

/** Forest returns undefined so the map keeps its existing panel. */
export function mapCounts(save: SaveData, chapter: PlayChapter, stage: ForestStage): MapStageCounts | undefined {
  if (chapter.id === FOREST_CHAPTER.chapter_id) return undefined;
  const record = save.bestStars?.[starKey(chapter.id, stage.id)];
  const lockedChapter = !isChapterUnlocked(save, chapter);
  const lockedLine = lockedChapter
    ? "通过上一章后开启"
    : stage.type === "boss"
      ? BOSS_LEARN_LINE
      : undefined;
  return {
    wins: playStageWins(save, chapter, stage.id),
    bestStars: record === 1 || record === 2 || record === 3 ? record : null,
    lockedLine,
    bossLabel: `挑战${chapter.bossName}`,
  };
}

/**
 * A fight draws from the chapter the child is standing on.
 * Unlearned ids in this list can be asked. Seeing them does not create a card.
 */
export function battleWordIds(save: SaveData): string[] {
  const chapter = activeChapter(save);
  if (chapter.id === FOREST_CHAPTER.chapter_id) return requiredWordIds(save);
  return [...chapter.wordIds];
}

/**
 * Words whose chapter is already open. The forest contributes only the words
 * that count for the selected grades, plus every forest extra. A meaning
 * question prefers this list's same grade. When that grade is short it may
 * show another word from the same chapter, then an adjacent grade in the same content pack.
 * A distractor is display-only: it is not learned and it does not create a card.
 */
export function unlockedWordIds(save: SaveData): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const push = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };
  for (const chapter of visibleChapters(save.selectedGrades)) {
    if (!isChapterUnlocked(save, chapter)) continue;
    const words = chapter.id === FOREST_CHAPTER.chapter_id ? requiredWordIds(save) : chapter.wordIds;
    for (const id of words) push(id);
  }
  return ids;
}

/**
 * Review keeps every collected card whose grade is still selected, including a
 * card whose later chapter is not open yet. Forest extras stay. A paused grade
 * stays out, matching the old grade pause.
 */
export function reviewWordIds(save: SaveData): string[] {
  const grades = new Set(save.selectedGrades);
  const ids = new Set(unlockedWordIds(save));
  for (const id of Object.keys(save.wordCards)) {
    if (isChapterExtra(id)) {
      ids.add(id);
      continue;
    }
    const word = wordById(id);
    if (word && grades.has(word.grade)) ids.add(id);
  }
  return [...ids];
}

/** Parent page: forest words that count, plus every later chapter of the selected grades. */
export function scopeWordIds(save: SaveData): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  const push = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };
  for (const id of requiredWordIds(save)) push(id);
  for (const chapter of visibleChapters(save.selectedGrades)) {
    if (chapter.id === FOREST_CHAPTER.chapter_id) continue;
    for (const id of chapter.wordIds) push(id);
  }
  return ids;
}

export function scopeBadgeCount(save: SaveData, now: Date): { lit: number; total: number; clearedChapters: number; chapters: number } {
  const ids = scopeWordIds(save);
  const chapters = visibleChapters(save.selectedGrades);
  return {
    lit: ids.filter((id) => badgeTone(save.wordCards[id], save.memory[id], now) === "bright").length,
    total: ids.length,
    clearedChapters: chapters.filter((chapter) => isChapterCleared(save, chapter)).length,
    chapters: chapters.length,
  };
}

/** Forest order, then later chapters, then any card the chapters do not list. */
export function collectedCardIds(save: SaveData): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  const push = (id: string) => {
    if (seen.has(id) || !save.wordCards[id] || !wordById(id)) return;
    seen.add(id);
    ids.push(id);
  };
  for (const chapter of visibleChapters(save.selectedGrades)) {
    for (const id of chapter.wordIds) push(id);
  }
  for (const id of Object.keys(save.wordCards)) push(id);
  return ids;
}
