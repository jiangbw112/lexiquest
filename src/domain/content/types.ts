/**
 * A content pack is the source of grades, textbook words, chapter packing,
 * exams, and the graduation boss. The software does not keep its own grade list.
 * A later pack can be enabled on its own. yilin-grade7-pack.json is registered
 * and disabled. It is not a word list and it has no graduation boss.
 */
export interface PackExamArt {
  badgeHex: string;
  cloakHex: string;
}

export interface PackGrade {
  id: string;
  label: string;
  shortLabel: string;
  selectable: boolean;
  /** Textbook grade number, when this pack's word list uses one. */
  estimate: number | null;
  chapterCount: number;
  /** Null keeps the shared exam attack. Elementary grades 3 and 4 use 2. */
  examSpellingCounter: number | null;
  examArt: PackExamArt | null;
}

export interface PackExam {
  id: string;
  kind: "mid" | "final";
  grade: string;
  semester: 1 | 2;
  chapters: string[];
  /** Chapter the quiz node sits on. A chapter not listed has no quiz. */
  after: string;
  phases: number;
  showsCompass?: boolean;
}

export interface PackGraduation {
  bossId: string;
  name: string;
  requires: "all-pack-chapters";
  chapterCount: number;
}

export interface PackClassUnlock {
  classId: "inventor";
  requires: "any-final-exam-boss";
}

export interface PackChapterFile {
  keepsForestRecord: boolean;
  chaptersInFile: number;
  stageCount: number;
  minStageWords: number;
  stageSwaps: number;
  chapterWords: number;
  migratedForestWords: number;
  spellingExceptions: string[];
}

export interface ContentPack {
  id: string;
  title: string;
  enabled: boolean;
  textbookId: string | null;
  /** Null means this pack ships no word list. */
  wordList: string | null;
  /** Null means this pack ships no chapter file. */
  chapterPlan: string | null;
  glossPairs: string | null;
  sceneSetId: string | null;
  grades: PackGrade[];
  /**
   * Grades do not block each other.
   * Inside one grade, the next chapter opens when the previous one is cleared.
   */
  unlock: {
    gradesBlockEachOther: boolean;
    inGrade: "previous-chapter-cleared";
  };
  exams: PackExam[];
  /** Null means this pack has no graduation boss. */
  graduation: PackGraduation | null;
  classUnlocks: PackClassUnlock[];
  chapterFile: PackChapterFile | null;
}
