/**
 * Browser localStorage cache for this MVP only.
 * Live play writes one file per character (`lexiquest.profile.v1.*`).
 * `lexiquest.save.v1` stays the untouched legacy copy after migration.
 * It is not authoritative progress: another device, a cleared browser, or a
 * future account server would not honor it. Rewards granted here must be
 * re-checked before any server grants the same reward.
 */
import { isAppearance } from "./appearance";
import { backfillInventorRecord, migrateExamRewards } from "./exam-settlement";
import { migrateTitleSave } from "./titles";
import { isKnownGradeId, migrateGradeScope, resolveOpenGradeIds } from "./content/registry";
import { CLASS_IDS } from "./classes";
import { resolvedClassId } from "./class-unlock";
import { withParentDefaults } from "./parent";
import { settleWardrobeWear } from "./wardrobe-list";
import { skillsForClass, starterSkillId } from "./skills";
import type { ClassId, GradeBand, SaveData } from "./types";

export const SAVE_KEY = "lexiquest.save.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBestStars(value: unknown): Record<string, 1 | 2 | 3> {
  if (!isRecord(value)) return {};
  const stars: Record<string, 1 | 2 | 3> = {};
  for (const [key, count] of Object.entries(value)) {
    if (count === 1 || count === 2 || count === 3) stars[key] = count;
  }
  return stars;
}

function readChapterProgress(value: unknown): Record<string, { cleared: boolean; stageWins: Record<string, number> }> {
  if (!isRecord(value)) return {};
  const progress: Record<string, { cleared: boolean; stageWins: Record<string, number> }> = {};
  for (const [id, entry] of Object.entries(value)) {
    if (!/^[a-z0-9_-]+$/.test(id) || !isRecord(entry)) continue;
    progress[id] = { cleared: entry.cleared === true, stageWins: readStageWins(entry.stageWins) };
  }
  return progress;
}

function readSkillIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === "string");
}

function readEquippedByClass(value: unknown): Partial<Record<ClassId, string[]>> {
  if (!isRecord(value)) return {};
  const decks: Partial<Record<ClassId, string[]>> = {};
  for (const [key, deck] of Object.entries(value)) {
    if (!CLASS_IDS.includes(key as ClassId)) continue;
    decks[key as ClassId] = readSkillIds(deck);
  }
  return decks;
}

/** Park a locked inventor deck, then make sure the warrior has cards. */
function parkLockedInventorDeck(save: SaveData, rawClassId: unknown): void {
  if (rawClassId !== "inventor" || save.player.classId === "inventor") return;
  const original = readSkillIds(save.equippedSkillIds);
  const parked = { ...(save.equippedByClass ?? {}), inventor: [...original] };
  const warriorIds = new Set(skillsForClass("warrior").map((skill) => skill.id));
  const storedWarrior = (parked.warrior ?? []).filter((id) => warriorIds.has(id));
  const kept = original.filter((id) => warriorIds.has(id));
  const deck = storedWarrior.length > 0 ? storedWarrior : kept;
  save.equippedByClass = parked;
  save.equippedSkillIds = deck.length > 0 ? [...deck] : [starterSkillId("warrior")];
}

function readGradeBand(value: unknown): GradeBand | undefined {
  return typeof value === "string" && isKnownGradeId(value) ? value : undefined;
}

function readChapterKey(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z0-9_-]+$/.test(value) ? value : undefined;
}

/** Keeps a well-formed pair even when the grade is later paused. The academy decides if it can load. */
function readLearnSelection(value: unknown): SaveData["learnSelection"] {
  if (!isRecord(value)) return undefined;
  const chapterId = readChapterKey(value.chapterId);
  if (!chapterId) return undefined;
  if (value.grade === "mixed") return { grade: "mixed", chapterId };
  const grade = readGradeBand(value.grade);
  return grade ? { grade, chapterId } : undefined;
}

function readBattleChapterByGrade(value: unknown): SaveData["battleChapterByGrade"] {
  if (!isRecord(value)) return undefined;
  const chapters: Partial<Record<GradeBand, string>> = {};
  for (const [grade, raw] of Object.entries(value)) {
    if (!isKnownGradeId(grade)) continue;
    const chapterId = readChapterKey(raw);
    if (chapterId) chapters[grade] = chapterId;
  }
  return chapters;
}

function readStageWins(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const wins: Record<string, number> = {};
  for (const [key, count] of Object.entries(value)) {
    if (typeof count === "number" && Number.isFinite(count) && count >= 0) wins[key] = count;
  }
  return wins;
}

export function deserialize(raw: string): SaveData | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== 1) return null;
    if (!isRecord(value.player)) return null;
    const name = value.player.name;
    const appearance = value.player.appearance;
    if (typeof name !== "string" || name.length < 1 || name.length > 12) return null;
    if (!isAppearance(appearance)) return null;
    if (!isRecord(value.wordCards) || !isRecord(value.memory) || !isRecord(value.skillLevels)) return null;
    if (!Array.isArray(value.equippedSkillIds) || !Array.isArray(value.unlockedSkillIds)) return null;
    if (!Array.isArray(value.ownedOutfitIds) || typeof value.equippedOutfitId !== "string") return null;
    if (!Array.isArray(value.rewardQueue)) return null;
    if (typeof value.xp !== "number" || typeof value.clockOffsetMs !== "number") return null;
    if (typeof value.battlesWon !== "number" || typeof value.battlesLost !== "number") return null;
    const save = value as unknown as SaveData;
    const rawClassId = value.player.classId;
    save.player.classId = resolvedClassId(rawClassId, value);
    if (isRecord(value.equippedByClass)) save.equippedByClass = readEquippedByClass(value.equippedByClass);
    parkLockedInventorDeck(save, rawClassId);
    save.chapterCleared = value.chapterCleared === true;
    save.stageWins = readStageWins(value.stageWins);
    save.bestStars = readBestStars(value.bestStars);
    save.chapterProgress = readChapterProgress(value.chapterProgress);
    save.currentChapterId = readChapterKey(value.currentChapterId);
    const learnSelection = readLearnSelection(value.learnSelection);
    if (learnSelection) save.learnSelection = learnSelection;
    else delete save.learnSelection;
    const battleGrade = readGradeBand(value.battleGrade);
    if (battleGrade) save.battleGrade = battleGrade;
    else delete save.battleGrade;
    const battleChapterByGrade = readBattleChapterByGrade(value.battleChapterByGrade);
    if (battleChapterByGrade && Object.keys(battleChapterByGrade).length > 0) save.battleChapterByGrade = battleChapterByGrade;
    else delete save.battleChapterByGrade;
    save.titles = Array.isArray(value.titles) ? value.titles.filter((item): item is string => typeof item === "string") : [];
    const grades = Array.isArray(value.selectedGrades)
      ? value.selectedGrades.filter((grade): grade is string => typeof grade === "string")
      : [];
    const confirmed = typeof value.gradesConfirmed === "boolean" ? value.gradesConfirmed : grades.length > 0;
    const gradeScope = migrateGradeScope(value.gradeScope, grades, confirmed);
    save.gradeScope = gradeScope;
    save.selectedGrades = resolveOpenGradeIds(gradeScope);
    save.gradesConfirmed = true;
    const titled = migrateTitleSave(save, Date.now());
    return settleWardrobeWear(withParentDefaults(backfillInventorRecord(migrateExamRewards(titled, Date.now()))));
  } catch {
    return null;
  }
}

export function serialize(save: SaveData): string {
  const copy = { ...save } as SaveData & { parentPin?: unknown };
  delete copy.parentPin;
  return JSON.stringify(copy);
}

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return deserialize(raw);
  } catch {
    return null;
  }
}

export function writeSave(save: SaveData | null): boolean {
  try {
    if (!save) localStorage.removeItem(SAVE_KEY);
    else localStorage.setItem(SAVE_KEY, serialize(save));
    return true;
  } catch {
    return false;
  }
}
