import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "./appearance";
import {
  battleAlsoStudyLine,
  BATTLE_ALSO_STUDY,
  bossGateReminder,
  bossVictoryBanner,
  bossWordsLeftLine,
  bossWordsStillRequired,
  buildResultsView,
  LOSS_ENCOURAGEMENT,
  MAP_PRACTICE_NOTE,
  PRACTICE_LINE_1,
  PRACTICE_LINE_2,
  BATTLE_DROP_ITEM_LINE,
  MASTERY_ITEM_LINE,
  mapResultsFramesReady,
  mapStarCenter,
  moreBadgeLabel,
  practiceItemLine,
  RESULTS_WORD_CHIP,
  resultsFullRowsBottom,
  resultsLowerShift,
  resultsRewardDrop,
  resultsSkipHintState,
  resultsSkipKind,
  resultsStackNudge,
  RESULTS_LAYOUT,
  resultsBoxInsidePanel,
  resultsBoxesOverlap,
  resultsGateButtons,
  resultsPracticeClearance,
  resultsRewardClearance,
  resultsStudyLines,
  type ResultsBox,
  starsFor,
  visibleItems,
  wordsForResults,
  XP_LEVEL_HOLD_MS,
  xpBarSegments,
} from "./battle-results";
import { chapterBossReady, forestPlayChapter, gradeChapters, type PlayChapter } from "./chapter-plan";
import { chapterWordsRemaining } from "./learn-batch";
import { deviceTimeZone, localDayKey } from "./local-day";
import { mapPanel } from "./map-panel";
import { applyBattleOutcome, createSave, levelFromXp, setSelectedGrades } from "./progress";
import { deserialize, serialize } from "./storage";
import { bossReady, requiredWordIds, stageById, stageCleared, stageEncounterId, stageWordsStillToLearn, wordsUntilBoss } from "./stages";
import type { GradeBand, SaveData } from "./types";

const NOW = Date.parse("2026-08-12T03:00:00.000Z");

function fresh(): SaveData {
  return createSave({ name: "小林", classId: "warrior", appearance: DEFAULT_APPEARANCE, now: NOW });
}

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("battle results stars and words", () => {
  it("BR-A9 gives stars only for a win, using the integer thresholds", () => {
    expect(starsFor(4, 4, true)).toBe(3);
    expect(starsFor(3, 4, true)).toBe(3);
    expect(starsFor(4, 5, true)).toBe(3);
    expect(starsFor(4, 6, true)).toBe(2);
    expect(starsFor(8, 10, true)).toBe(3);
    expect(starsFor(10, 13, true)).toBe(2);
    expect(starsFor(6, 10, true)).toBe(2);
    expect(starsFor(5, 10, true)).toBe(1);
    expect(starsFor(20, 20, true)).toBe(3);
    expect(starsFor(0, 0, true)).toBe(3);
    expect(starsFor(4, 4, false)).toBeNull();
  });

  it("BR-A14 and BR-A32 keep a mixed word as correct, cap the chips, and hide the miss mark", () => {
    const many = ["tree", "bird", "fish", "sun", "map", "run", "big", "red", "river"];
    const answers = [
      ...many.map((wordId) => ({ wordId, correct: false, kind: "meaning" })),
      { wordId: "tree", correct: true, kind: "meaning" },
    ];
    const words = wordsForResults(answers);
    expect(words.words[0]?.wordId).toBe("tree");
    expect(words.words[0]?.correct).toBe(true);
    expect(words.words).toHaveLength(8);
    expect(words.extra).toBe(1);
    expect(words.correct).toBe(1);
    expect(words.total).toBe(10);
    expect(words.words.filter((word) => !word.correct).every((word) => word.gloss.length > 0)).toBe(true);
  });

  it("BR-A2 BR-A10 and BR-A28 keep a loss from changing rewards or the record", () => {
    const save = { ...fresh(), bestStars: { "1": 2 as const }, xp: 40, stageWins: { "1": 1 } };
    const lost = applyBattleOutcome(save, "loss", NOW, stageEncounterId(1), 3, 1);
    expect(lost.xp).toBe(40);
    expect(lost.bestStars).toEqual({ "1": 2 });
    expect(lost.replayWinsByDay).toBeUndefined();
    expect(lost.battlesLost).toBe(1);
    expect(lost.battlesWon).toBe(0);
    expect(lost.rewardQueue).toEqual(save.rewardQueue);
  });

  it("BR-A25 through BR-A31 stores the best stars and the practice card without a village notice", () => {
    let save = fresh();
    const encounter = stageEncounterId(1);
    save = applyBattleOutcome(save, "win", NOW, encounter, 2, 1);
    expect(save.bestStars?.["1"]).toBe(2);
    expect(save.xp).toBeGreaterThan(0);
    expect(save.rewardQueue.every((notice) => notice.title !== "对战胜利")).toBe(true);
    const again = applyBattleOutcome(save, "win", NOW, encounter, 2, 1);
    expect(again.bestStars?.["1"]).toBe(2);
    const raised = applyBattleOutcome(again, "win", NOW, encounter, 3, 1);
    expect(raised.bestStars?.["1"]).toBe(3);
    const kept = applyBattleOutcome(raised, "win", NOW, encounter, 1, 1);
    expect(kept.bestStars?.["1"]).toBe(3);
    const day = localDayKey(new Date(NOW), deviceTimeZone());
    const practiced = { ...kept, replayWinsByDay: { [day]: 3 } };
    const beforeXp = practiced.xp;
    const fourth = applyBattleOutcome(practiced, "win", NOW, encounter, 3, 1);
    expect(fourth.xp).toBe(beforeXp);
    expect(fourth.bestStars?.["1"]).toBe(3);
    const view = buildResultsView({
      before: practiced,
      after: fourth,
      answers: [
        { wordId: "tree", correct: true, kind: "meaning" },
        { wordId: "bird", correct: false, kind: "meaning" },
      ],
      stageId: 1,
      boss: false,
      now: NOW,
    });
    expect(view.practiceOnly).toBe(true);
    expect(view.stars).toBe(3);
    expect(view.card).toBeNull();
    expect(view.words.find((word) => word.wordId === "bird")?.correct).toBe(false);
    const first = buildResultsView({
      before: { ...fresh(), bestStars: {} },
      after: { ...save, bestStars: { "1": 2 } },
      answers: [{ wordId: "tree", correct: true, kind: "meaning" }],
      stageId: 1,
      boss: false,
      now: NOW,
    });
    expect(first.newRecord).toBe(false);
    const record = buildResultsView({
      before: save,
      after: raised,
      answers: [{ wordId: "tree", correct: true, kind: "meaning" }],
      stageId: 1,
      boss: false,
      now: NOW,
    });
    expect(record.newRecord).toBe(true);
    expect(record.thirdReplayReward).toBe(false);
    const third = buildResultsView({
      before: raised,
      after: kept,
      answers: [{ wordId: "tree", correct: true, kind: "meaning" }],
      stageId: 1,
      boss: false,
      now: NOW,
    });
    expect(third.thirdReplayReward).toBe(true);
    expect(third.newRecord).toBe(false);
  });

  it("BR-A13 keeps the review path's cosmetic notice and the battle path silent", () => {
    const before = fresh();
    const after = {
      ...before,
      battlesWon: 1,
      ownedOutfitIds: [...before.ownedOutfitIds, "forest-cape"],
      unlockedSkillIds: [...before.unlockedSkillIds, "warrior-shout"],
      xp: before.xp + 20,
    };
    const view = buildResultsView({
      before,
      after,
      answers: [],
      stageId: 1,
      boss: false,
      now: NOW,
    });
    expect(view.items.map((item) => item.id)).toEqual(["forest-cape", "warrior-shout"]);
    expect(view.items[0]?.line).toContain("已经穿上啦");
    expect(visibleItems(view.items, false).extra).toBe(0);
    const overflow = visibleItems([...view.items, ...view.items], false);
    expect(overflow.shown).toHaveLength(3);
    expect(overflow.extra).toBe(1);
    expect(moreBadgeLabel(overflow.extra)).toBe("+1 件");
    expect(moreBadgeLabel(2)).toBe("+2 件");
    expect(moreBadgeLabel(overflow.extra)).not.toMatch(/衣柜|卡册/);
    expect(PRACTICE_LINE_1).toContain("再战");
    expect(PRACTICE_LINE_2).toBe("练习也很棒！");
    expect(LOSS_ENCOURAGEMENT).toContain("不会丢东西");
  });

  it("BR-A20 uses the real level progress for the bar", () => {
    const progress = levelFromXp(55);
    expect(progress.into / progress.span).toBe(15 / 40);
  });

  it("grows the XP bar in one segment, and fills then resets when a level is crossed", () => {
    expect(xpBarSegments(55, 70)).toEqual([{ from: 15 / 40, to: 30 / 40, ms: 600 }]);
    expect(xpBarSegments(0, 0)).toEqual([{ from: 0, to: 0, ms: 600 }]);
    expect(xpBarSegments(10, 90).map(({ from, to }) => ({ from, to }))).toEqual([
      { from: 10 / 40, to: 1 },
      { from: 1, to: 1 },
      { from: 0, to: 10 / 40 },
    ]);
  });

  it("holds a full XP bar for about 150ms before resetting, including a level that ends empty", () => {
    const crossed = xpBarSegments(10, 90);
    const fillAt = crossed.findIndex((segment) => segment.to === 1 && segment.from < 1);
    const holdAt = crossed.findIndex((segment) => segment.from === 1 && segment.to === 1);
    const restAt = crossed.findIndex((segment) => segment.from === 0);
    expect(fillAt).toBeLessThan(holdAt);
    expect(holdAt).toBeLessThan(restAt);
    expect(crossed[holdAt]?.ms).toBe(XP_LEVEL_HOLD_MS);
    expect(XP_LEVEL_HOLD_MS).toBeGreaterThanOrEqual(140);
    expect(XP_LEVEL_HOLD_MS).toBeLessThanOrEqual(160);

    const exact = xpBarSegments(220, 240);
    const exactFill = exact.findIndex((segment) => segment.to === 1 && segment.from < 1);
    const exactHold = exact.findIndex((segment) => segment.from === 1 && segment.to === 1);
    const exactEmpty = exact.findIndex((segment) => segment.from === 0 && segment.to === 0);
    expect(exactFill).toBeLessThan(exactHold);
    expect(exactHold).toBeLessThan(exactEmpty);
    expect(exact[exactHold]?.ms).toBe(XP_LEVEL_HOLD_MS);
    expect(exact[exactEmpty]?.ms).toBe(0);
  });

  it("picks the practice item line for a mastery cosmetic, a cape, or both", () => {
    expect(practiceItemLine([{ id: "acorn_pin" }])).toBe(MASTERY_ITEM_LINE);
    expect(practiceItemLine([{ id: "forest_wreath" }])).toBe(MASTERY_ITEM_LINE);
    expect(practiceItemLine([{ id: "forest-cape" }])).toBe(BATTLE_DROP_ITEM_LINE);
    expect(practiceItemLine([{ id: "forest-cape" }, { id: "acorn_pin" }])).toBe(MASTERY_ITEM_LINE);
    expect(practiceItemLine([{ id: "warrior-hold" }])).toBe(MASTERY_ITEM_LINE);
  });

  it("grants the forest cape on a practice win after the daily quota is full", () => {
    const day = localDayKey(new Date(NOW), deviceTimeZone());
    const before: SaveData = {
      ...fresh(),
      stageWins: { "1": 1 },
      xp: 80,
      battlesWon: 2,
      skillLevels: { "warrior-bash": 3 },
      replayWinsByDay: { [day]: 3 },
      ownedOutfitIds: ["traveler"],
      equippedOutfitId: "traveler",
    };
    const after = applyBattleOutcome(before, "win", NOW, stageEncounterId(1), 2, 1);
    expect(after.xp).toBe(80);
    expect(after.skillLevels["warrior-bash"]).toBe(3);
    expect(after.ownedOutfitIds).toContain("forest-cape");
    expect(after.equippedOutfitId).toBe("forest-cape");
    const view = buildResultsView({
      before,
      after,
      answers: [{ wordId: "tree", correct: true, kind: "meaning" }],
      stageId: 1,
      boss: false,
      now: NOW,
    });
    expect(view.practiceOnly).toBe(true);
    expect(view.card).toBeNull();
    expect(view.items.map((item) => item.id)).toContain("forest-cape");
    expect(view.items.find((item) => item.id === "forest-cape")?.heading).toContain("林间斗篷");
  });

  it("does not grant the forest cape again once it is owned", () => {
    const day = localDayKey(new Date(NOW), deviceTimeZone());
    const before: SaveData = {
      ...fresh(),
      stageWins: { "1": 1 },
      xp: 80,
      battlesWon: 3,
      skillLevels: { "warrior-bash": 3 },
      replayWinsByDay: { [day]: 4 },
      ownedOutfitIds: ["traveler", "forest-cape"],
      equippedOutfitId: "forest-cape",
    };
    const after = applyBattleOutcome(before, "win", NOW, stageEncounterId(1), 2, 1);
    expect(after.xp).toBe(80);
    expect(after.ownedOutfitIds.filter((id) => id === "forest-cape")).toHaveLength(1);
    const view = buildResultsView({
      before,
      after,
      answers: [{ wordId: "tree", correct: true, kind: "meaning" }],
      stageId: 1,
      boss: false,
      now: NOW,
    });
    expect(view.practiceOnly).toBe(true);
    expect(view.items.some((item) => item.id === "forest-cape")).toBe(false);
  });

  it("BR-A26 reads an old save and drops a bad star", () => {
    const save = fresh();
    const raw = JSON.parse(serialize(save)) as Record<string, unknown>;
    delete raw.bestStars;
    const loaded = deserialize(JSON.stringify(raw));
    expect(loaded?.version).toBe(1);
    expect(loaded?.bestStars).toEqual({});
    raw.bestStars = { "1": 4, "2": 2, "3": "3" };
    expect(deserialize(JSON.stringify(raw))?.bestStars).toEqual({ "2": 2 });
    raw.version = 2;
    expect(deserialize(JSON.stringify(raw))).toBeNull();
  });

  it("BR-A15 shows the practice note on a cleared stage once today's quota is full", () => {
    const day = localDayKey(new Date(), deviceTimeZone());
    const save = { ...setSelectedGrades(fresh(), []), stageWins: { "1": 1 }, replayWinsByDay: { [day]: 3 }, bestStars: { "1": 2 as const } };
    const panel = mapPanel(save, stageById(1)!, "cleared");
    expect(panel.note).toBe(MAP_PRACTICE_NOTE);
    expect(panel.bestStars).toBe(2);
    expect(panel.buttons.find((button) => button.id === "fight")?.enabled).toBe(true);
    const boss = mapPanel(save, stageById(5)!, "cleared");
    expect(boss.note).toBeNull();
    expect(boss.bestStars).toBeNull();
  });

  it("hides the corner skip hint and its hit on every open settlement", () => {
    const kinds = ["practice", "win", "loss", "boss"] as const;
    for (const kind of kinds) {
      expect(resultsSkipHintState(kind)).toEqual({ visible: false, interactive: false });
    }
    expect(resultsSkipKind({ won: true, boss: false, practiceOnly: true })).toBe("practice");
    expect(resultsSkipKind({ won: true, boss: false, practiceOnly: false })).toBe("win");
    expect(resultsSkipKind({ won: false, boss: false, practiceOnly: false })).toBe("loss");
    expect(resultsSkipKind({ won: true, boss: true, practiceOnly: false })).toBe("boss");
    const scene = source("../game/scenes/BattleResultsScene.ts");
    const open = scene.slice(scene.indexOf("create():"), scene.indexOf("private applySkipHint"));
    expect(open).toContain("点一下看全部");
    expect(open.indexOf("this.applySkipHint()")).toBeGreaterThan(open.indexOf("点一下看全部"));
    expect(open.indexOf("this.applySkipHint()")).toBeLessThan(open.indexOf("this.tweens.add"));
    const handler = open.slice(open.indexOf("dim.on(\"pointerdown\""), open.indexOf("this.drawGlow"));
    expect(handler).toContain("if (!resultsSkipHintState(resultsSkipKind(this.view)).interactive) return;");
    expect(handler.indexOf("finishMotion")).toBeGreaterThan(handler.indexOf("interactive) return"));
    expect(open).toContain("dim.setInteractive()");
    expect(open.indexOf("dim.setInteractive()")).toBeLessThan(open.indexOf("dim.on(\"pointerdown\""));
  });

  it("BR-A1 BR-A22 and BR-A34 keep the forbidden words off the results page", () => {
    const scene = source("../game/scenes/BattleResultsScene.ts");
    const model = source("./battle-results.ts");
    const battle = source("../game/scenes/BattleScene.ts");
    const boot = source("../game/scenes/BootScene.ts");
    const main = source("../main.ts");
    const map = source("../game/scenes/StageMapScene.ts");
    const marks = [0x2713, 0x2714, 0x2611, 0x221a].map((code) => String.fromCodePoint(code));
    // Built from code points so the assertion itself is not a font-subset source.
    const phrases = [
      [0x590d, 0x4e60, 0x8bb0, 0x5fc6],
      [0x8bb0, 0x5fc6, 0x66f2, 0x7ebf],
      [0x7a33, 0x5b9a, 0x5ea6],
      [0x96be, 0x5ea6, 0x503c],
      [0x4fdd, 0x6301, 0x7387],
      [0x95f4, 0x9694, 0x91cd, 0x590d],
      [0x6539, 0x52a8, 0x4efb, 0x4f55, 0x8bcd, 0x5361],
      [0x590d, 0x4e60, 0x6218],
    ].map((codes) => String.fromCodePoint(...codes));
    const banned = ["FSRS", ...phrases, ...marks];
    for (const word of banned) {
      expect(scene.includes(word), word).toBe(false);
      expect(model.includes(word), word).toBe(false);
    }
    expect(scene).toContain("battle:results:open");
    expect(scene).toContain("battle:results:final");
    expect(scene).toContain("battle:results:retry");
    expect(scene).toContain("battle:results:continue");
    expect(scene).not.toContain("再试一次 Esc");
    expect(scene).not.toContain("回地图 Esc");
    expect(scene).not.toContain("mutate");
    expect(scene).not.toContain("saveGame");
    expect(scene).not.toContain("atlas_wardrobe");
    expect(battle).toContain('scene.launch("battle-results"');
    expect(battle).toContain("atlas_results");
    expect(battle).not.toContain("atlas_wardrobe");
    expect(boot).not.toContain("atlas_results");
    expect(main).toContain("BattleResultsScene");
    expect(map).toContain("retryStageId");
    expect(RESULTS_LAYOUT.continueButton.y).toBe(744);
    const gate = resultsGateButtons();
    for (const box of [gate.academy, gate.next, gate.plate]) expect(resultsBoxInsidePanel(box, 12)).toBe(true);
    const gapX = Math.abs(gate.academy.x - gate.next.x) - (gate.academy.w + gate.next.w) / 2;
    expect(gapX).toBeGreaterThanOrEqual(16);
    expect(gate.plate.y + gate.plate.h / 2).toBeLessThanOrEqual(gate.academy.y - gate.academy.h / 2);
    expect(RESULTS_LAYOUT.practiceItems.y + RESULTS_LAYOUT.practiceItems.h / 2 + 30)
      .toBeLessThanOrEqual(RESULTS_LAYOUT.continueButton.y - RESULTS_LAYOUT.continueButton.h / 2);
    expect(mapStarCenter(0)).toEqual({ x: 294, y: 711 });
    expect(mapStarCenter(1)).toEqual({ x: 430, y: 581 });
    expect(mapStarCenter(2)).toEqual({ x: 250, y: 441 });
    expect(mapStarCenter(3)).toEqual({ x: 470, y: 311 });
    expect(mapStarCenter(4)).toEqual({ x: 690, y: 512 });
    expect(scene).not.toContain("还有 ${extra} 样");
    expect(scene).toContain("moreBadgeLabel");
    expect(scene).toContain("xpBarSegments");
    expect(scene).toContain("this.finishing.push(plate)");
    expect(scene.indexOf("this.finishing.push(plate, label)")).toBeGreaterThan(scene.indexOf("新纪录！"));
    expect(scene).toContain("skillIconFrame");
    expect(scene).toContain("resultsLowerShift");
    expect(scene).toContain("resultsStackNudge");
    expect(scene).toContain("resultsRewardClearance");
    expect(scene).toContain("resultsPracticeClearance");
    expect(scene).toContain("drawCompactReward");
    expect(scene).toContain("drawPracticeIn");
    expect(battle.indexOf("this.concealBattleActors()")).toBeLessThan(battle.indexOf('scene.launch("battle-results"'));
  });

  it("moves the reward block up for a one-row word list and leaves two rows in place", () => {
    const oneRow = resultsFullRowsBottom() - (220 + RESULTS_WORD_CHIP.height);
    expect(resultsLowerShift(1, 0)).toBe(oneRow);
    expect(resultsLowerShift(4, 0)).toBe(oneRow);
    expect(resultsLowerShift(5, 0)).toBe(0);
    expect(resultsLowerShift(8, 2)).toBe(0);
    expect(resultsLowerShift(0, 0)).toBe(resultsFullRowsBottom() - 186);
    expect(resultsRewardDrop()).toBe(resultsFullRowsBottom() - 360);
  });

  it("centers a short practice or XP stack and leaves a filled reward block where it is", () => {
    expect(resultsStackNudge(1, 0, "tall")).toBe(0);
    expect(resultsStackNudge(5, 0, "tall")).toBe(0);
    expect(resultsStackNudge(5, 0, "practice")).toBe(44);
    expect(resultsStackNudge(1, 0, "xp")).toBe(117);
    expect(resultsStackNudge(4, 0, "xp")).toBe(117);
    const shift = resultsLowerShift(1, 0);
    const nudge = resultsStackNudge(1, 0, "xp");
    const wordBottom = 220 + RESULTS_WORD_CHIP.height + nudge;
    const xp = 430 + resultsRewardDrop() - shift + nudge;
    expect(xp - wordBottom).toBe(70);
  });

  it("names the chapter boss on a victory banner", () => {
    const forest = bossVictoryBanner(forestPlayChapter().bossName);
    expect(forest).toContain("林心守护者");
    expect(forest).toBe("打败了林心守护者！");
    const club = gradeChapters("G5")[0]!;
    expect(club.id).toBe("pep_g5_01");
    expect(club.bossName).toBe("笑脸心情灵");
    const banner = bossVictoryBanner(club.bossName);
    expect(banner).toContain("笑脸心情灵");
    expect(banner).toBe("打败了笑脸心情灵！");
    expect(banner).not.toContain("林心守护者");
    const scene = source("../game/scenes/BattleResultsScene.ts");
    expect(scene).toContain("bossVictoryBanner(");
    expect(scene).not.toContain("打败了林心守护者！");
  });

  it("refuses to paint map nodes until the results atlas frames are loaded", () => {
    expect(mapResultsFramesReady(() => false)).toBe(false);
    expect(mapResultsFramesReady((frame) => frame !== "map_star_on")).toBe(false);
    expect(mapResultsFramesReady((frame) => frame !== "map_star_off")).toBe(false);
    expect(mapResultsFramesReady((frame) => frame !== "map_node_boss_cleared")).toBe(false);
    expect(mapResultsFramesReady(() => true)).toBe(true);
    const map = source("../game/scenes/StageMapScene.ts");
    const boot = source("../game/scenes/BootScene.ts");
    const guard = map.indexOf("if (!this.mapArtReady())");
    const paint = map.indexOf('warmBackground(this, "bg_map")');
    expect(boot).not.toContain("atlas_map_results");
    expect(map).toContain('queueWarm(this, ["atlas_ui_core", "atlas_map", "atlas_map_results"');
    expect(map).toContain("mapResultsFramesReady");
    expect(guard).toBeGreaterThan(0);
    expect(paint).toBeGreaterThan(guard);
  });
});

function graded(grades: GradeBand[], chapter?: PlayChapter): SaveData {
  return {
    ...fresh(),
    selectedGrades: grades,
    gradesConfirmed: true,
    ...(chapter ? { currentChapterId: chapter.id } : {}),
  };
}

function withCards(save: SaveData, ids: readonly string[]): SaveData {
  const wordCards = { ...save.wordCards };
  for (const id of ids) wordCards[id] = { wordId: id, collectedAt: NOW, masteryBadge: false };
  return { ...save, wordCards };
}

describe("stage 4 rewards clear the missing-word plate", () => {
  it("keeps reward frames, the word plate, and both buttons apart for 1 to 8 missing words", () => {
    const gate = resultsGateButtons();
    const modes = ["card", "item", "both"] as const;
    for (const missingCount of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const wordCount of [1, 4, 5, 8]) {
        for (const mode of modes) {
          const layout = resultsRewardClearance({
            wordCount,
            extraWords: 0,
            missingCount,
            card: mode !== "item",
            item: mode !== "card",
          });
          const rewards = [layout.card, layout.item].filter((box): box is ResultsBox => box !== null);
          const label = `${mode} missing ${missingCount} shown ${wordCount}`;
          expect(rewards, label).toHaveLength(mode === "both" ? 2 : 1);
          const regions = [layout.xp, layout.plate, layout.academy, layout.next, layout.words, ...rewards].filter(
            (box): box is ResultsBox => box !== null,
          );
          for (let i = 0; i < regions.length; i += 1) {
            for (let j = i + 1; j < regions.length; j += 1) {
              expect(resultsBoxesOverlap(regions[i]!, regions[j]!), label).toBe(false);
            }
          }
          for (const reward of rewards) {
            expect(reward.h, label).toBeGreaterThanOrEqual(64);
            expect(resultsBoxInsidePanel(reward, 8), label).toBe(true);
            expect(reward.y + reward.h / 2, label).toBeLessThanOrEqual(layout.plate.y - layout.plate.h / 2 - 8);
          }
          expect(layout.academy, label).toEqual(gate.academy);
          expect(layout.next, label).toEqual(gate.next);
          expect(layout.plate.h, label).toBe(gate.plate.h);
          expect(layout.plate.y + layout.plate.h / 2, label).toBeLessThanOrEqual(layout.academy.y - layout.academy.h / 2 - 8);
          expect(resultsBoxInsidePanel(layout.plate, 12), label).toBe(true);
          expect(resultsBoxInsidePanel(layout.academy, 12), label).toBe(true);
          expect(resultsBoxInsidePanel(layout.next, 12), label).toBe(true);
        }
      }
    }
  });
});

describe("stage 4 practice card clears the missing-word plate", () => {
  it("keeps the practice card, rewards, the plate, and both buttons apart", () => {
    const gate = resultsGateButtons();
    const modes = [
      { card: false, item: false },
      { card: false, item: true },
      { card: true, item: false },
      { card: true, item: true },
    ] as const;
    for (const missingCount of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const wordCount of [1, 2, 3, 4, 5, 6, 7, 8]) {
        for (const mode of modes) {
          const layout = resultsPracticeClearance({
            wordCount,
            extraWords: 0,
            missingCount,
            card: mode.card,
            item: mode.item,
          });
          const label = `practice card ${mode.card} item ${mode.item} missing ${missingCount} shown ${wordCount}`;
          expect(layout.practice.h, label).toBeGreaterThanOrEqual(88);
          expect(resultsBoxInsidePanel(layout.practice, 8), label).toBe(true);
          expect(layout.practice.y + layout.practice.h / 2, label).toBeLessThanOrEqual(layout.plate.y - layout.plate.h / 2 - 8);
          const extras = [layout.card, layout.item].filter((box): box is ResultsBox => box !== null);
          expect(extras, label).toHaveLength(Number(mode.card) + Number(mode.item));
          const regions = [layout.practice, layout.plate, layout.academy, layout.next, layout.words, ...extras].filter(
            (box): box is ResultsBox => box !== null,
          );
          for (let i = 0; i < regions.length; i += 1) {
            for (let j = i + 1; j < regions.length; j += 1) {
              expect(resultsBoxesOverlap(regions[i]!, regions[j]!), label).toBe(false);
            }
          }
          expect(layout.academy, label).toEqual(gate.academy);
          expect(layout.next, label).toEqual(gate.next);
          expect(layout.plate.h, label).toBe(gate.plate.h);
          expect(resultsBoxInsidePanel(layout.plate, 12), label).toBe(true);
          expect(resultsBoxInsidePanel(layout.academy, 12), label).toBe(true);
          expect(resultsBoxInsidePanel(layout.next, 12), label).toBe(true);
        }
      }
    }
  });
});

describe("stage hint beside the chapter list", () => {
  it("hides the stage line when the chapter list is shown, and keeps it when the list is absent", () => {
    const forest = forestPlayChapter();
    const open = graded(["G3"]);
    const stage4 = stageById(4);
    const stage1 = stageById(1);
    if (!stage4 || !stage1) throw new Error("forest stage missing");
    const before = { ...open, stageWins: { "1": 1, "2": 1, "3": 1 } };
    const after = applyBattleOutcome(before, "win", NOW, stageEncounterId(4), 2, 4);
    expect(stageWordsStillToLearn(after, stage4)).toBeGreaterThan(0);
    const stageLine = resultsStudyLines(after, 4, false).learnMoreLine;
    expect(stageLine).toContain("这一关还有");
    const listed = buildResultsView({
      before,
      after,
      answers: [
        { wordId: "tree", correct: true, kind: "meaning" },
        { wordId: "bird", correct: false, kind: "meaning" },
      ],
      stageId: 4,
      boss: false,
      now: NOW,
      chapterId: forest.id,
    });
    expect(listed.bossGateWords.length).toBeGreaterThan(0);
    expect(listed.bossGateLine).toContain("没在学堂学过");
    expect(listed.learnMoreLine).toBeNull();

    const early = applyBattleOutcome(open, "win", NOW, stageEncounterId(1), 2, 1);
    expect(stageWordsStillToLearn(early, stage1)).toBeGreaterThan(0);
    const kept = resultsStudyLines(early, 1, false, forest.id).learnMoreLine;
    expect(kept).toContain("这一关还有");
    const plain = buildResultsView({
      before: open,
      after: early,
      answers: [
        { wordId: "tree", correct: true, kind: "meaning" },
        { wordId: "bird", correct: true, kind: "meaning" },
        { wordId: "fish", correct: false, kind: "meaning" },
      ],
      stageId: 1,
      boss: false,
      now: NOW,
      chapterId: forest.id,
    });
    expect(plain.bossGateWords).toEqual([]);
    expect(plain.bossGateLine).toBeNull();
    expect(plain.learnMoreLine).toBe(kept);
  });
});

describe("stage 4 boss word reminder", () => {
  it("names the same missing words as the boss gate, and only after a stage 4 win", () => {
    const forest = forestPlayChapter();
    const open = graded(["G3"]);
    const forestLeft = wordsUntilBoss(open);
    expect(forestLeft).toBeGreaterThan(0);
    expect(bossWordsStillRequired(open, forest.id)).toBe(forestLeft);
    expect(chapterWordsRemaining(open, forest)).toBe(forestLeft);
    expect(requiredWordIds(open).filter((id) => !open.wordCards[id])).toHaveLength(forestLeft);
    expect(bossReady(open)).toBe(false);
    expect(bossGateReminder(open, 4, true, forest.id)).toBe(bossWordsLeftLine(forestLeft));
    expect(bossWordsLeftLine(forestLeft)).toBe(`Boss 要先在学堂学完本章词，还有 ${forestLeft} 个没在学堂学过。`);
    for (const stageId of [1, 2, 3, 5]) expect(bossGateReminder(open, stageId, true, forest.id)).toBeNull();
    expect(bossGateReminder(open, 4, false, forest.id)).toBeNull();

    const learned = withCards(open, requiredWordIds(open));
    expect(bossWordsStillRequired(learned, forest.id)).toBe(0);
    expect(bossGateReminder(learned, 4, true, forest.id)).toBeNull();
    const forestWon = {
      ...learned,
      stageWins: { "1": 1, "2": 1, "3": 1, "4": 1 },
    };
    expect(bossReady(forestWon)).toBe(true);
    expect(bossGateReminder(forestWon, 4, true, forest.id)).toBeNull();

    const before = { ...open, stageWins: { "1": 1, "2": 1, "3": 1 } };
    const after = applyBattleOutcome(before, "win", NOW, stageEncounterId(4), 2, 4);
    const stage = stageById(4);
    if (!stage) throw new Error("stage 4 missing");
    expect(stageCleared(after, stage)).toBe(true);
    expect(bossReady(after)).toBe(false);
    const view = buildResultsView({
      before,
      after,
      answers: [],
      stageId: 4,
      boss: false,
      now: NOW,
      chapterId: forest.id,
    });
    expect(view.won).toBe(true);
    expect(view.bossGateLine).toBe(bossWordsLeftLine(forestLeft));
    expect(view.bossBattleHint).toBeNull();
    const answered = requiredWordIds(after).find((id) => !after.wordCards[id]);
    if (!answered) throw new Error("missing word");
    const hinted = buildResultsView({
      before,
      after,
      answers: [{ wordId: answered, correct: true, kind: "meaning" }],
      stageId: 4,
      boss: false,
      now: NOW,
      chapterId: forest.id,
    });
    expect(hinted.bossBattleHint).toBe(BATTLE_ALSO_STUDY);
    expect(battleAlsoStudyLine([answered], [{ wordId: "other", correct: true }])).toBeNull();
    expect(after.wordCards[answered]).toBeUndefined();
    for (const stageId of [1, 2, 3]) {
      const quiet = buildResultsView({
        before,
        after: applyBattleOutcome(before, "win", NOW, stageEncounterId(stageId), 2, stageId),
        answers: [],
        stageId,
        boss: false,
        now: NOW,
        chapterId: forest.id,
      });
      expect(quiet.won).toBe(true);
      expect(quiet.bossGateLine).toBeNull();
    }

    const chapter = gradeChapters("G4").find((item) => item.id === "pep_g4_08");
    if (!chapter) throw new Error("pep_g4_08 missing");
    const gradeOpen = graded(["G4"], chapter);
    const gradeLeft = chapter.wordIds.filter((id) => !gradeOpen.wordCards[id]).length;
    expect(gradeLeft).toBe(chapter.wordIds.length);
    expect(bossWordsStillRequired(gradeOpen, chapter.id)).toBe(gradeLeft);
    expect(chapterBossReady(gradeOpen, chapter.id)).toBe(false);
    expect(bossGateReminder(gradeOpen, 4, true, chapter.id)).toBe(bossWordsLeftLine(gradeLeft));
    for (const stageId of [1, 2, 3, 5]) expect(bossGateReminder(gradeOpen, stageId, true, chapter.id)).toBeNull();

    const almost = withCards(gradeOpen, chapter.wordIds.slice(0, -1));
    const oneLeft = chapter.wordIds.filter((id) => !almost.wordCards[id]).length;
    expect(oneLeft).toBe(1);
    expect(bossGateReminder(almost, 4, true, chapter.id)).toBe(bossWordsLeftLine(1));
    const ready = {
      ...withCards(gradeOpen, chapter.wordIds),
      chapterCleared: true,
      chapterProgress: { [chapter.id]: { cleared: false, stageWins: { "1": 1, "2": 1, "3": 1, "4": 1 } } },
    };
    expect(chapterBossReady(ready, chapter.id)).toBe(true);
    expect(bossGateReminder(ready, 4, true, chapter.id)).toBeNull();
    const gradeView = buildResultsView({
      before: gradeOpen,
      after: applyBattleOutcome(gradeOpen, "win", NOW, `chapter:${chapter.id}:stage:4`, 1, 4),
      answers: [],
      stageId: 4,
      boss: false,
      now: NOW,
      chapterId: chapter.id,
    });
    expect(gradeView.won).toBe(true);
    expect(gradeView.bossGateLine).toBe(bossWordsLeftLine(gradeLeft));

    const scene = source("../game/scenes/BattleResultsScene.ts");
    expect(scene).toContain("bossGateLine");
    expect(scene).toContain("去学堂");
    expect(scene).toContain("forestStageId: this.view.stageId");
    expect(scene).toContain("practiceWordIds");
    expect(scene).not.toContain("mutate");
  });
});
