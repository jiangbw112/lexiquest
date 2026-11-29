import elementaryFile from "./elementary-pack.json";
import yilinGrade7File from "./yilin-grade7-pack.json";
import type { ContentPack, PackExamArt } from "./types";
import type { GradeScope } from "../types";
import { uiLabel } from "../ui-label";

/**
 * Built-in packs. Add a later pack to this list and set enabled.
 * Elementary is enabled. The Yilin grade 7 file is one year-long scaffold:
 * it is registered, disabled, and has no word list, chapters, exams, or
 * graduation boss. Set its enabled flag when that catalog is supplied.
 * This build does not ship a second word list or a second graduation boss.
 * Tests can install another pack in place of this list.
 */
const BUILTIN: readonly ContentPack[] = [
  elementaryFile as ContentPack,
  yilinGrade7File as ContentPack,
];

let packs: readonly ContentPack[] = BUILTIN;

export const ELEMENTARY_PACK: ContentPack = BUILTIN[0]!;
export const YILIN_GRADE7_PACK: ContentPack = BUILTIN[1]!;

export function installedContentPacks(): readonly ContentPack[] {
  return packs;
}

export function enabledContentPacks(): readonly ContentPack[] {
  return packs.filter((pack) => pack.enabled);
}

/** Test hook. Production keeps the built-in list. */
export function installContentPacks(next: readonly ContentPack[]): void {
  packs = next;
}

export function resetContentPacks(): void {
  packs = BUILTIN;
}

export function enabledGradeIds(): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const pack of enabledContentPacks()) {
    for (const grade of pack.grades) {
      if (!grade.selectable || seen.has(grade.id)) continue;
      seen.add(grade.id);
      ids.push(grade.id);
    }
  }
  return ids;
}

export function isKnownGradeId(id: string): boolean {
  return installedContentPacks().some((pack) => pack.grades.some((grade) => grade.id === id));
}

export function isSelectableGradeId(id: string): boolean {
  return enabledGradeIds().includes(id);
}

export function gradeRecord(id: string) {
  for (const pack of installedContentPacks()) {
    const grade = pack.grades.find((item) => item.id === id);
    if (grade) return grade;
  }
  return undefined;
}

/**
 * Title-font hook for the four elementary names already in the subset.
 * The words themselves come from the pack. A later pack label is returned as stored.
 */
export function gradeLabel(id: string): string {
  const label = gradeRecord(id)?.label ?? id;
  if (label === "三年级") return uiLabel("三年级");
  if (label === "四年级") return uiLabel("四年级");
  if (label === "五年级") return uiLabel("五年级");
  if (label === "六年级") return uiLabel("六年级");
  return label;
}

export function gradeShortLabel(id: string): string {
  return gradeRecord(id)?.shortLabel ?? "";
}

export function gradeBands(): { id: string; label: string }[] {
  return enabledGradeIds().map((id) => ({ id, label: gradeLabel(id) }));
}

export function gradeExamArt(id: string): PackExamArt {
  return gradeRecord(id)?.examArt ?? { badgeHex: "EBC873", cloakHex: "379786" };
}

export function gradeIdForEstimate(estimate: number): string | null {
  for (const pack of installedContentPacks()) {
    const grade = pack.grades.find((item) => item.estimate === estimate);
    if (grade) return grade.id;
  }
  return null;
}

export function declaredWordLists(): ReadonlySet<string> {
  const names = new Set<string>();
  for (const pack of installedContentPacks()) {
    if (pack.wordList) names.add(pack.wordList);
  }
  return names;
}

export function autoGradeScope(): GradeScope {
  return { mode: "auto", closedPackIds: [], openGradeIds: [] };
}

export function defaultOpenGradeIds(): string[] {
  return resolveOpenGradeIds(autoGradeScope());
}

export function resolveOpenGradeIds(scope: GradeScope | undefined): string[] {
  if (!scope || scope.mode === "auto") return enabledGradeIds();
  const closed = new Set(scope.closedPackIds);
  const open = new Set(scope.openGradeIds);
  const ids: string[] = [];
  for (const pack of enabledContentPacks()) {
    if (closed.has(pack.id)) continue;
    for (const grade of pack.grades) {
      if (!grade.selectable || !open.has(grade.id)) continue;
      ids.push(grade.id);
    }
  }
  return ids;
}

/** Parent checkboxes, or an explicit create list. A full open set stays on auto. */
export function scopeForGradeIds(ids: readonly string[]): GradeScope {
  const wanted = new Set(ids);
  const openGradeIds: string[] = [];
  const closedPackIds: string[] = [];
  let narrowed = false;
  for (const pack of enabledContentPacks()) {
    const selectable = pack.grades.filter((grade) => grade.selectable);
    if (selectable.length === 0) continue;
    const kept = selectable.filter((grade) => wanted.has(grade.id));
    if (kept.length === 0) {
      closedPackIds.push(pack.id);
      narrowed = true;
      continue;
    }
    if (kept.length !== selectable.length) narrowed = true;
    for (const grade of kept) openGradeIds.push(grade.id);
  }
  if (!narrowed) return autoGradeScope();
  return { mode: "restricted", closedPackIds, openGradeIds };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * Missing scope on an old save: a stored non-empty list is that parent's choice.
 * An unconfirmed empty list uses the new default and opens enabled packs.
 * A confirmed empty list stays closed.
 */
export function migrateGradeScope(raw: unknown, grades: readonly string[], confirmed: boolean): GradeScope {
  if (isRecord(raw) && (raw.mode === "auto" || raw.mode === "restricted")) {
    if (raw.mode === "auto") return autoGradeScope();
    return {
      mode: "restricted",
      closedPackIds: stringList(raw.closedPackIds),
      openGradeIds: stringList(raw.openGradeIds),
    };
  }
  if (!confirmed && grades.length === 0) return autoGradeScope();
  return scopeForGradeIds(grades);
}

export function packForGrade(id: string): ContentPack | undefined {
  return installedContentPacks().find((pack) => pack.grades.some((grade) => grade.id === id));
}

export function inventorUnlockConfigured(): boolean {
  return enabledContentPacks().some((pack) =>
    pack.classUnlocks.some((rule) => rule.classId === "inventor" && rule.requires === "any-final-exam-boss"),
  );
}
