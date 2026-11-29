import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Rating } from "ts-fsrs";
import { DEFAULT_APPEARANCE } from "./appearance";
import { displayTitle, FOREST_REWARDS } from "./chapter-rewards";
import { isMastered } from "./cards";
import { GRADE_REQUIRED_NOTICE, canConfirmGrades, sampleWords, toggleGradeChoice, wordsForGrades } from "./catalog";
import {
  applyBattleOutcome,
  createSave,
  equipSkill,
  gradeGate,
  gradePauseNotice,
  learnedCountInGrade,
  learnWord,
  needsGradeChoice,
  noteBattleAnswer,
  noteIndependentSpelling,
  practiceDuel,
  questLine,
  reviewWord,
  selectedCollected,
  selectionBattleNotice,
  setSelectedGrades,
  unequipSkill,
} from "./progress";
import { newWordsLearnedToday } from "./parent";
import { badgeTone, calendarDay } from "./review";
import { deserialize, serialize } from "./storage";
import { skillsForClass } from "./skills";
import { masteryDecision } from "./review";

const START = new Date("2026-03-01T02:00:00Z");

function learnSample(save: ReturnType<typeof newSave>) {
  let next = save;
  let at = START.getTime();
  for (const word of sampleWords()) {
    let learned = learnWord(next, word.id, new Date(at));
    if (!learned.wordCards[word.id]) {
      at += 86_400_000;
      learned = learnWord(next, word.id, new Date(at));
    }
    next = learned;
  }
  return next;
}

function newSave() {
  return createSave({
    name: "小林",
    classId: "explorer",
    appearance: DEFAULT_APPEARANCE,
    now: START.getTime(),
    grades: ["G3"],
  });
}

describe("saved progress", () => {
  it("gives a word card on learning without a mastery badge, and learning does not equip that word", () => {
    const save = learnWord(newSave(), "tree", START);
    expect(save.wordCards.tree).toMatchObject({ masteryBadge: false, collectedAt: START.getTime() });
    expect(save.memory.tree?.reviewInstants).toEqual([START.getTime()]);
    expect(save.equippedSkillIds).not.toContain("tree");
    expect(save.equippedSkillIds).toEqual([skillsForClass("explorer")[0]!.id]);
    expect(learnWord(save, "tree", START).wordCards).toBe(save.wordCards);
  });

  it("leaves memory and cards untouched when a battle is won or lost", () => {
    let save = newSave();
    for (const word of sampleWords().slice(0, 4)) save = learnWord(save, word.id, START);
    const won = applyBattleOutcome(save, "win", START.getTime());
    expect(won.memory).toBe(save.memory);
    expect(won.wordCards).toBe(save.wordCards);
    expect(won.battlesWon).toBe(1);
    expect(won.ownedOutfitIds).toContain("forest-cape");
    expect(won.xp).toBeGreaterThan(save.xp);
    const again = applyBattleOutcome(won, "win", START.getTime() + 1);
    expect(again.ownedOutfitIds.filter((id) => id === "forest-cape")).toHaveLength(1);

    const lost = applyBattleOutcome(save, "loss", START.getTime());
    expect(lost.memory).toBe(save.memory);
    expect(lost.wordCards).toBe(save.wordCards);
    expect(lost.battlesLost).toBe(1);
    expect(lost.ownedOutfitIds).toEqual(save.ownedOutfitIds);
    expect(lost.xp).toBe(save.xp);
  });

  it("adds a mastery badge across days without deleting the card", () => {
    let save = learnWord(newSave(), "tree", START);
    const collectedAt = save.wordCards.tree?.collectedAt;
    let guard = 0;
    while (!save.wordCards.tree?.masteryBadge && guard < 8) {
      const due = new Date(save.memory.tree!.fsrs.due);
      const before = masteryDecision(save.memory.tree!);
      save = reviewWord(save, "tree", Rating.Good, due);
      if (!save.wordCards.tree?.masteryBadge) {
        expect(before.award || masteryDecision(save.memory.tree!).award).toBe(false);
      }
      guard += 1;
    }
    expect(save.wordCards.tree?.masteryBadge).toBe(true);
    expect(save.wordCards.tree?.collectedAt).toBe(collectedAt);
    const dueMs = new Date(save.memory.tree!.fsrs.due).getTime();
    const heldCard = save.wordCards.tree;
    expect(badgeTone(heldCard, save.memory.tree, new Date(dueMs - 1_000))).toBe("bright");
    expect(badgeTone(heldCard, save.memory.tree, new Date(dueMs))).toBe("grey");
    expect(save.wordCards.tree).toBe(heldCard);

    const lapsed = reviewWord(save, "tree", Rating.Again, new Date(dueMs));
    expect(lapsed.wordCards.tree?.wordId).toBe("tree");
    expect(lapsed.wordCards.tree?.collectedAt).toBe(collectedAt);
    expect(lapsed.wordCards.tree?.masteryBadge).toBe(true);
    expect(badgeTone(lapsed.wordCards.tree, lapsed.memory.tree, new Date(dueMs))).toBe("grey");
    const restored = reviewWord(lapsed, "tree", Rating.Good, new Date(lapsed.memory.tree!.fsrs.due));
    expect(restored.wordCards.tree?.masteryBadge).toBe(true);
    expect(restored.wordCards.tree?.collectedAt).toBe(collectedAt);
    const restoredDue = new Date(restored.memory.tree!.fsrs.due).getTime();
    expect(badgeTone(restored.wordCards.tree, restored.memory.tree, new Date(restoredDue - 1_000))).toBe("bright");
    expect(calendarDay(restored.memory.tree!.reviewInstants[0]!, "Asia/Shanghai")).not.toBe(
      calendarDay(restored.memory.tree!.reviewInstants.at(-1)!, "Asia/Shanghai"),
    );
  });

  it("unlocks more skills over time but never equips a fourth", () => {
    let save = newSave();
    const skills = skillsForClass("explorer");
    expect(save.unlockedSkillIds).toEqual([skills[0]!.id]);
    for (const word of sampleWords().slice(0, 3)) save = learnWord(save, word.id, START);
    expect(save.unlockedSkillIds).toContain(skills[1]!.id);
    save = applyBattleOutcome(save, "win", START.getTime());
    expect(save.unlockedSkillIds).toContain(skills[2]!.id);
    expect(save.unlockedSkillIds).not.toContain(skills[3]!.id);
    save = learnWord(save, sampleWords()[3]!.id, START);
    expect(save.unlockedSkillIds).toContain(skills[3]!.id);

    save = unequipSkill(save, save.equippedSkillIds[0]!);
    for (const id of save.unlockedSkillIds) {
      const result = equipSkill(save, id);
      if (result.ok) save = result.save;
    }
    expect(save.equippedSkillIds.length).toBeLessThanOrEqual(3);
    const blocked = equipSkill(save, save.unlockedSkillIds.find((id) => !save.equippedSkillIds.includes(id))!);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe("limit");
    expect(blocked.save.equippedSkillIds).toEqual(save.equippedSkillIds);
  });

  it("grants the earned sash when every sample card is collected", () => {
    let save = setSelectedGrades(newSave(), ["G3", "G4", "G5", "G6"]);
    save = learnSample(save);
    expect(Object.keys(save.wordCards)).toHaveLength(sampleWords().length);
    expect(save.ownedOutfitIds).toContain("star-sash");
    expect(Object.values(save.wordCards).every((card) => card.masteryBadge === false)).toBe(true);
  });

  it("keeps 1v1 practice from changing FSRS memory", () => {
    const save = learnWord(newSave(), "map", START);
    const result = practiceDuel(
      save,
      [{ correct: true, responseMs: 500 }, { correct: false, responseMs: 100 }],
      [{ correct: true, responseMs: 800 }],
    );
    expect(result.save).toBe(save);
    expect(result.save.memory).toBe(save.memory);
    expect(result.save.wordCards).toBe(save.wordCards);
    expect(result.comparison.winner).toBe("a");
  });

  it("round-trips a save through JSON", () => {
    const save = learnWord(newSave(), "fish", START);
    const loaded = deserialize(serialize(save));
    expect(loaded).toEqual(save);
    expect(deserialize("{")).toBeNull();
    const legacy = JSON.parse(serialize(save)) as {
      chapterCleared?: boolean;
      selectedGrades?: string[];
      gradeScope?: unknown;
      stageWins?: unknown;
      titles?: unknown;
    };
    delete legacy.chapterCleared;
    delete legacy.selectedGrades;
    delete legacy.gradeScope;
    delete legacy.stageWins;
    delete legacy.titles;
    const restored = deserialize(JSON.stringify(legacy));
    expect(restored?.chapterCleared).toBe(false);
    expect(restored?.selectedGrades).toEqual([]);
    expect(needsGradeChoice(restored!)).toBe(true);
    expect(restored?.stageWins).toEqual({});
    expect(restored?.titles).toEqual([]);
  });

  it("states the forest quest and clears the chapter only after the boss", () => {
    let save = setSelectedGrades(newSave(), ["G3", "G4", "G5", "G6"]);
    expect(questLine(save)).toContain("朋友与家人：已学 0/29 个词");
    expect(questLine(save)).toContain("还有 29 个没在学堂学过");
    expect(questLine(save)).not.toContain("森林冒险");
    for (const word of sampleWords().slice(0, 4)) save = learnWord(save, word.id, START);
    const earlyBoss = applyBattleOutcome(save, "win", START.getTime() + 1, "canopy");
    expect(earlyBoss.chapterCleared).toBe(false);
    expect(earlyBoss.memory).toBe(save.memory);
    expect(earlyBoss.wordCards).toBe(save.wordCards);

    save = learnSample(save);
    expect(questLine(save)).toContain("朋友与家人：已学 1/29 个词");
    save = { ...save, stageWins: { "1": 1, "2": 1, "3": 1, "4": 1 } };
    const memory = save.memory;
    const cards = save.wordCards;
    const cleared = applyBattleOutcome(save, "win", START.getTime() + 2, "canopy");
    expect(cleared.chapterCleared).toBe(true);
    expect(cleared.memory).toBe(memory);
    expect(cleared.wordCards).toBe(cards);
    expect(cleared.clearRewardClaimed).toBe(true);
    expect(cleared.unlockedCosmeticIds).toContain("forest_leaf_cape");
    expect(cleared.unlockedTitleIds).toContain("title_forest_trekker");
    expect(cleared.titles).toContain(displayTitle(FOREST_REWARDS, FOREST_REWARDS.clear_reward.title_id).shownZh);
    expect(cleared.rewardQueue.filter((notice) => notice.title === "外观奖励")).toHaveLength(0);
    expect(cleared.rewardQueue.filter((notice) => notice.title === "对战胜利")).toHaveLength(0);
    expect(questLine(cleared)).toContain("朋友与家人：已学 1/29 个词");
    expect(questLine(cleared)).not.toContain("这一章打完啦");
    expect(cleared.chapterProgress?.pep_g3_01?.cleared).not.toBe(true);
    const again = applyBattleOutcome(cleared, "win", START.getTime() + 3, "canopy");
    expect(again.rewardQueue.filter((notice) => notice.title === "外观奖励")).toHaveLength(0);
    expect(again.clearRewardClaimed).toBe(true);
    expect(again.titles).toEqual(cleared.titles);
  });

  it("opens every grade in the enabled pack on a new save", () => {
    const save = createSave({
      name: "小林",
      classId: "warrior",
      appearance: DEFAULT_APPEARANCE,
      now: START.getTime(),
    });
    expect(save.selectedGrades).toEqual(["G3", "G4", "G5", "G6", "Y7"]);
    expect(save.gradeScope).toEqual({ mode: "auto", closedPackIds: [], openGradeIds: [] });
    expect(save.gradesConfirmed).toBe(true);
    expect(canConfirmGrades(save.selectedGrades)).toBe(true);
  });

  it("lets a draft clear every grade, and a parent save can turn the pack off", () => {
    let grades = toggleGradeChoice([], "G3");
    grades = toggleGradeChoice(grades, "G5");
    expect(grades).toEqual(["G3", "G5"]);
    grades = toggleGradeChoice(grades, "G3");
    grades = toggleGradeChoice(grades, "G5");
    expect(grades).toEqual([]);
    expect(canConfirmGrades(grades)).toBe(false);
    const kept = newSave();
    const closed = setSelectedGrades(kept, grades);
    expect(closed.selectedGrades).toEqual([]);
    expect(closed.gradeScope).toEqual({ mode: "restricted", closedPackIds: ["elementary", "yilin-g7"], openGradeIds: [] });
    expect(kept.selectedGrades).toEqual(["G3"]);
  });

  it("disables continue and shows 至少选一个年级 while the selection is empty", () => {
    expect(canConfirmGrades([])).toBe(false);
    expect(canConfirmGrades(["G4"])).toBe(true);
    expect(GRADE_REQUIRED_NOTICE).toBe("至少选一个年级");
    const picker = readFileSync(new URL("./../game/scenes/GradeScene.ts", import.meta.url), "utf8");
    expect(picker).toContain("GRADE_REQUIRED_NOTICE");
    expect(picker).toContain("disabled: !ready");
    expect(picker).not.toContain('["G3"]');
    const parent = readFileSync(new URL("./../game/scenes/GuideScene.ts", import.meta.url), "utf8");
    expect(parent).toContain("grades:save:open");
    expect(parent).toContain("保存年级");
    expect(parent).not.toContain("grades:save:blocked");
    expect(parent).not.toContain('["G3"]');
    expect(parent).not.toContain("留下三年级");
  });

  it("opens an older unconfirmed save and keeps a parent-closed save shut", () => {
    const current = newSave();
    expect(current.gradesConfirmed).toBe(true);
    const raw = JSON.parse(serialize(current)) as { selectedGrades?: string[]; gradesConfirmed?: boolean; gradeScope?: unknown };
    delete raw.selectedGrades;
    delete raw.gradesConfirmed;
    delete raw.gradeScope;
    const migrated = deserialize(JSON.stringify(raw));
    expect(migrated?.selectedGrades).toEqual(["G3", "G4", "G5", "G6", "Y7"]);
    expect(migrated?.gradesConfirmed).toBe(true);
    expect(migrated?.gradeScope?.mode).toBe("auto");
    expect(gradeGate(migrated!)).toBe("ready");
    expect(needsGradeChoice(migrated!)).toBe(false);
    expect(learnWord(migrated!, "tree", START).wordCards.tree).toBeTruthy();
    const kept = setSelectedGrades(current, []);
    expect(kept.selectedGrades).toEqual([]);
    expect(gradeGate(kept)).toBe("ask-parent");
    const closedPayload = JSON.parse(serialize(current)) as { selectedGrades?: string[]; gradesConfirmed?: boolean; gradeScope?: unknown };
    closedPayload.selectedGrades = [];
    closedPayload.gradesConfirmed = true;
    delete closedPayload.gradeScope;
    const alreadyEmpty = deserialize(JSON.stringify(closedPayload));
    expect(alreadyEmpty?.selectedGrades).toEqual([]);
    expect(gradeGate(alreadyEmpty!)).toBe("ask-parent");
    const picked = setSelectedGrades(migrated!, ["G5", "G3"]);
    expect(picked.selectedGrades).toEqual(["G3", "G5"]);
    expect(picked.gradesConfirmed).toBe(true);
    expect(needsGradeChoice(picked)).toBe(false);
    expect(gradeGate(picked)).toBe("ready");
    expect(learnWord(picked, "tree", START).wordCards.tree).toBeTruthy();
    const fresh = createSave({
      name: "小林",
      classId: "explorer",
      appearance: DEFAULT_APPEARANCE,
      now: START.getTime(),
    });
    expect(fresh.gradesConfirmed).toBe(true);
    expect(fresh.selectedGrades).toEqual(["G3", "G4", "G5", "G6", "Y7"]);
    expect(gradeGate(fresh)).toBe("ready");
  });

  it("filters new learning to the selected grades and keeps a card that was already collected", () => {
    let save = createSave({
      name: "小林",
      classId: "warrior",
      appearance: DEFAULT_APPEARANCE,
      now: START.getTime(),
      grades: ["G6", "G3", "nope"],
    });
    expect(save.selectedGrades).toEqual(["G3", "G6"]);
    expect(wordsForGrades(["G3"])).toHaveLength(228);
    expect(wordsForGrades([])).toHaveLength(0);
    expect(selectionBattleNotice(2)).toContain("再选一个年级");
    expect(selectionBattleNotice(wordsForGrades(["G6"]).length)).toBeNull();

    const empty = createSave({
      name: "小林",
      classId: "warrior",
      appearance: DEFAULT_APPEARANCE,
      now: START.getTime(),
      grades: [],
    });
    expect(setSelectedGrades(save, []).selectedGrades).toEqual([]);
    expect(save.selectedGrades).toEqual(["G3", "G6"]);
    expect(needsGradeChoice(empty)).toBe(true);
    expect(learnWord(empty, "explore", START)).toBe(empty);
    expect(learnWord(empty, "tree", START)).toBe(empty);
    save = setSelectedGrades(empty, ["G3"]);
    expect(needsGradeChoice(save)).toBe(false);
    save = learnWord(save, "tree", START);
    expect(save.wordCards.tree?.masteryBadge).toBe(false);
    save = learnWord(save, "bridge", START);
    expect(save.wordCards.bridge?.wordId).toBe("bridge");
    expect(learnWord(save, "explore", START).wordCards.explore).toBeUndefined();
    save = setSelectedGrades(save, ["G6"]);
    expect(save.wordCards.tree).toBeTruthy();
    expect(learnedCountInGrade(save, "G3")).toBe(1);
    expect(gradePauseNotice("三年级", 1)).toBe(
      "取消三年级后，已学的1个单词卡会保留，但战斗里不会再考这些词，到期复习也会暂停；重新勾选即可恢复。",
    );
    const pausedMemory = save.memory.tree;
    const paused = reviewWord(save, "tree", Rating.Good, new Date(save.memory.tree!.fsrs.due));
    expect(paused).toBe(save);
    expect(paused.memory.tree).toBe(pausedMemory);
    save = setSelectedGrades(save, ["G3", "G6"]);
    expect(save.memory.tree).toBe(pausedMemory);
    const reviewed = reviewWord(save, "tree", Rating.Good, new Date(save.memory.tree!.fsrs.due));
    expect(reviewed.memory.tree).not.toBe(pausedMemory);
    expect(reviewed.wordCards.tree?.wordId).toBe("tree");
    save = setSelectedGrades(reviewed, ["G6"]);
    save = learnWord(save, "village", START);
    expect(save.wordCards.village).toBeTruthy();
    expect(save.wordCards.tree).toBeTruthy();
    expect(selectedCollected(save)).toBe(false);
  });

  it("keeps a correct meaning choice as recognized and marks mastery only after a hidden spelling", () => {
    let save = setSelectedGrades(newSave(), ["G3"]);
    save = learnWord(save, "about", START);
    expect(save.wordCards.about?.wordId).toBe("about");
    expect(isMastered(save.wordCards.about)).toBe(false);
    save = reviewWord(save, "about", Rating.Good, new Date(save.memory.about!.fsrs.due));
    expect(isMastered(save.wordCards.about)).toBe(false);
    const spelled = noteIndependentSpelling(save, "about", START);
    expect(isMastered(spelled.wordCards.about)).toBe(true);
    expect(spelled.memory.about).toBe(save.memory.about);
    const fromBattle = noteBattleAnswer(save, {
      wordId: "about",
      correct: true,
      now: START,
      dueAtStart: [],
      spelling: true,
    });
    expect(isMastered(fromBattle.wordCards.about)).toBe(true);
    expect(fromBattle.memory.about?.fsrs.due).toBe(save.memory.about?.fsrs.due);
  });

  it("does not put an unlearned battle word into cards, review, or the daily new-word count", () => {
    const save = setSelectedGrades(newSave(), ["G3"]);
    const correct = noteBattleAnswer(save, {
      wordId: "bird",
      correct: true,
      now: START,
      dueAtStart: ["bird"],
      spelling: false,
    });
    const wrong = noteBattleAnswer(save, {
      wordId: "bird",
      correct: false,
      now: START,
      dueAtStart: ["bird"],
      spelling: false,
    });
    const spelled = noteBattleAnswer(save, {
      wordId: "bird",
      correct: true,
      now: START,
      dueAtStart: ["bird"],
      spelling: true,
    });
    expect(correct).toBe(save);
    expect(wrong).toBe(save);
    expect(spelled).toBe(save);
    expect(spelled.wordCards.bird).toBeUndefined();
    expect(spelled.memory.bird).toBeUndefined();
    expect(isMastered(spelled.wordCards.bird)).toBe(false);
    expect(newWordsLearnedToday(spelled, START)).toBe(0);
    const won = applyBattleOutcome(spelled, "win", START.getTime(), "inkling", 2, 1);
    expect(won.wordCards).toEqual(save.wordCards);
    expect(won.memory).toBe(save.memory);
    expect(newWordsLearnedToday(won, START)).toBe(0);
    expect(won.dueAnswers).toEqual(save.dueAnswers);
  });
});
