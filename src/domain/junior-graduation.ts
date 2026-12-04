/**
 * Junior graduation framework. The battle is not wired in this batch.
 *
 * Primary (`grad_primary`, the elementary lighthouse) and junior (`grad_junior`)
 * are separate progress lines. Neither is a gate for the other. Do not reuse
 * `grad_primary` for junior, and do not treat every enabled pack that has a
 * graduation block as one combined gate.
 *
 * A full junior graduation is every countable Yilin pack from grade 7 through
 * grade 9, all of its chapters cleared. A parent turning a year off only
 * pauses study. It does not drop that pack out of the gate. The optional
 * curriculum level-2 505 bridge, when a pack with role `curriculum-l2-505`
 * exists, stays out of the gate and out of the default word pool. This batch
 * does not ship that pack.
 *
 * Grade 8 semester 2, grade 9 semester 1, and grade 9 semester 2 word lists
 * are not in this build, and the countable packs are not all written. Grade 7
 * keeps `graduation: null`. Until that coverage is complete there is no junior
 * entry, no placeholder entry, and no placeholder id. The ship
 * `junior_grad_pavilion_ship` (扬帆楼船) is chosen and is not the elementary
 * lighthouse. It is not attached to a map node, an exam backdrop, or a battle.
 *
 * Locked for the later battle, not implemented here:
 * - Four segments. They share the exam question engine. Spelling share and HP
 *   are their own table, set when the word lists are complete. Do not hardcode 1262.
 * - The scroll wax-seal exit plays only when segment 4 is cleared.
 * - Before the battle is connected, the graduation path must not fail a healer
 *   who answered every question correctly, and must not refill HP when the
 *   player re-enters mid-fight.
 * - Backdrop and map node are a separate piece of work. Do not hang a
 *   placeholder node and do not borrow an exam backdrop.
 * - A midterm or final clear is not a graduation gate.
 * - Each segment's first clear is +20 XP. Nothing in this batch settles that.
 *   Do not treat the constant as a live reward.
 *
 * The title reads 扬帆的初中毕业生. The claim line is 你完成了初中毕业挑战！
 * Both live in title-parts.json. They are not a live grant until the entry is
 * legally open, and this batch does not open it.
 */
import catalogFile from "./title-parts.json";
import { installedContentPacks, isCurriculumBridgePack } from "./content/registry";
import type { ContentPack } from "./content/types";

export const PRIMARY_GRAD_PROGRESS_KEY = "grad_primary";
export const JUNIOR_GRAD_PROGRESS_KEY = "grad_junior";
/** Chosen ship. Not a progress key, not a map node, and not wired. */
export const JUNIOR_GRAD_SHIP_ID = "junior_grad_pavilion_ship";
export const JUNIOR_GRAD_SEGMENT_COUNT = 4;
/**
 * First clear of one segment. Settlement is not connected.
 * Owning this constant does not pay the reward.
 */
export const JUNIOR_GRAD_SEGMENT_FIRST_CLEAR_XP = 20;

const JUNIOR_ESTIMATES = [7, 8, 9] as const;
const REQUIRED_SEMESTERS: readonly { estimate: number; semester: 1 | 2 }[] = [
  { estimate: 8, semester: 2 },
  { estimate: 9, semester: 1 },
  { estimate: 9, semester: 2 },
];

interface JuniorCatalog {
  juniorGraduation: {
    progressKey: string;
    claim: string;
  };
}

const catalog = catalogFile as JuniorCatalog;

export function juniorGraduationClaimLine(): string {
  return catalog.juniorGraduation.claim;
}

export interface JuniorCoverageReport {
  complete: boolean;
  packs: readonly ContentPack[];
  countablePackIds: string[];
  missingEstimates: number[];
  missingSemesters: { estimate: number; semester: 1 | 2 }[];
  unconfiguredPackIds: string[];
}

function gradeIdsForEstimate(pack: ContentPack, estimate: number): string[] {
  return pack.grades.filter((grade) => grade.estimate === estimate).map((grade) => grade.id);
}

function coversSemester(pack: ContentPack, estimate: number, semester: 1 | 2): boolean {
  const ids = new Set(gradeIdsForEstimate(pack, estimate));
  if (ids.size === 0) return false;
  return pack.exams.some((exam) => exam.semester === semester && ids.has(exam.grade));
}

/** Installed Yilin grades 7–9. A disabled or parent-closed pack still counts. The bridge does not. */
export function countableJuniorPacks(packs: readonly ContentPack[] = installedContentPacks()): ContentPack[] {
  return packs.filter((pack) => {
    if (isCurriculumBridgePack(pack)) return false;
    return pack.grades.some((grade) => grade.estimate === 7 || grade.estimate === 8 || grade.estimate === 9);
  });
}

function graduationConfigured(pack: ContentPack): boolean {
  const graduation = pack.graduation;
  if (!graduation) return false;
  if (graduation.bossId !== JUNIOR_GRAD_PROGRESS_KEY) return false;
  if (graduation.requires !== "all-pack-chapters") return false;
  if (graduation.chapterCount <= 0) return false;
  if (!pack.wordList || !pack.chapterPlan) return false;
  return true;
}

/**
 * Legal open needs every countable year, the three unfinished semester lists,
 * and a real `grad_junior` graduation on each countable pack.
 * Grade 7 has no graduation, and grades 8 and 9 are not written, so this
 * build is incomplete. Closing a year does not remove it from the report.
 */
export function juniorCoverageReport(packs: readonly ContentPack[] = installedContentPacks()): JuniorCoverageReport {
  const countable = countableJuniorPacks(packs);
  const estimates = new Set(
    countable.flatMap((pack) => pack.grades.map((grade) => grade.estimate)).filter((estimate): estimate is number => estimate !== null),
  );
  const missingEstimates = JUNIOR_ESTIMATES.filter((estimate) => !estimates.has(estimate));
  const missingSemesters = REQUIRED_SEMESTERS.filter((need) => !countable.some((pack) => coversSemester(pack, need.estimate, need.semester)));
  const unconfiguredPackIds = countable.filter((pack) => !graduationConfigured(pack)).map((pack) => pack.id);
  const complete = missingEstimates.length === 0
    && missingSemesters.length === 0
    && unconfiguredPackIds.length === 0
    && countable.length > 0;
  return {
    complete,
    packs: countable,
    countablePackIds: countable.map((pack) => pack.id),
    missingEstimates: [...missingEstimates],
    missingSemesters: missingSemesters.map((need) => ({ estimate: need.estimate, semester: need.semester })),
    unconfiguredPackIds,
  };
}

/** True only when a junior entry is allowed to exist. This build is not there. */
export function juniorGraduationEntryOpen(packs: readonly ContentPack[] = installedContentPacks()): boolean {
  return juniorCoverageReport(packs).complete;
}
