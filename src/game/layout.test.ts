import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRows, renderContrastDoc } from "../domain/contrast";
import { CHIP_ON, TEAL_DEEP, TERRA, TITLE_PLANK } from "./warm/theme";
import { gradeGate, setSelectedGrades, createSave } from "../domain/progress";
import { DEFAULT_APPEARANCE } from "../domain/appearance";
import { redirectUngraded } from "./grade-route";
import { CATALOG_WORDS, formatMeaning, wordById } from "../domain/catalog";
import { reviewDeskLayout } from "./dev-mode";
import { REVIEW_DESK_LIMIT } from "../domain/review";
import { shellCopy } from "../domain/host-copy";
import { COLLECTION_CARD, FITTED_LINE_GAP, GAME_H, GAME_W, LEARN_CHAPTER_BUTTON, LEARN_CHIP_ROW, LEARN_DAY_METER, LEARN_DRAFT_LABEL, LEARN_GRADE_CHIP_HEIGHT, LEARN_PICK_LABEL, LEARN_TITLE_PLANK, OPTION_BADGE_CENTER, PARENT_GATE_BACK, PARENT_GATE_SIDE_BY_SIDE_MIN, RESULTS_WORD_CHIP, REVIEW_DESK, REVIEW_ROW, SAFE, STUDY_CARD, STRUGGLE_LIST, WARDROBE_TITLE_Y, cjkTextWidth, cjkWrap, fitTextBox, fittedBlockHeight, fittedLineBoxes, gradeChipRow, learnGradeChipRow, learnReadabilityPlate, learnTitleScale, mapHeaderFits, mapLockedBossButtons, meaningScale, optionTextBounds, parentGateLayout, parentProgressFits, pinFormPlacement, resultsGlossBox, reviewEnglishBox, reviewMeaningBox, reviewRowSlice, reviewRowTextY, reviewTextRight, rewardDialogChrome, spotInsidePanel, struggleButtonTop, struggleWindow, studyHintStackGap, studyNoticeGap, studyReviewHintGap, wrapCjkText, type FittedText, type ParentGateLayout, type TextBox } from "./layout";

const START = new Date("2026-03-01T02:00:00Z");

describe("parent struggle list", () => {
  it("keeps 0, 6, 10, and 100 rows inside the screen and off the buttons", () => {
    for (const total of [0, 6, 10, 100]) {
      const collapsed = struggleWindow(total, false, 0);
      expect(collapsed.count).toBe(Math.min(total, STRUGGLE_LIST.collapsed));
      expect(collapsed.bottom).toBeLessThanOrEqual(struggleButtonTop() - STRUGGLE_LIST.gap);
      expect(collapsed.bottom).toBeLessThan(STRUGGLE_LIST.screenBottom);
      const pages = Math.max(1, Math.ceil(total / STRUGGLE_LIST.pageSize));
      let seen = 0;
      for (let page = 0; page < pages; page += 1) {
        const list = struggleWindow(total, true, page);
        expect(list.count).toBeLessThanOrEqual(STRUGGLE_LIST.pageSize);
        expect(list.bottom).toBeLessThanOrEqual(struggleButtonTop() - STRUGGLE_LIST.gap);
        expect(list.bottom).toBeLessThan(STRUGGLE_LIST.screenBottom);
        seen += list.count;
      }
      expect(seen).toBe(total);
    }
    expect(struggleWindow(10, true, 0)).toMatchObject({ pages: 2, count: 6, start: 0 });
    expect(struggleWindow(10, true, 1)).toMatchObject({ count: 4, start: 6 });
    expect(struggleWindow(100, true, 0).pages).toBe(17);
    expect(struggleWindow(100, true, 99)).toMatchObject({ page: 16, count: 4 });
    expect(struggleWindow(0, true, 0)).toMatchObject({ count: 0, pages: 1 });
    expect(struggleWindow(6, true, 0)).toMatchObject({ count: 6, pages: 1 });
  });
});

describe("study card and option alignment", () => {
  it("leaves a gap between the miss notice and the English word", () => {
    expect(studyNoticeGap()).toBeGreaterThanOrEqual(24);
  });

  it("keeps the daily meter under the title and above the study card", () => {
    const learn = readFileSync(new URL("./scenes/LearnScene.ts", import.meta.url), "utf8");
    expect(learn).toContain("LEARN_DAY_METER");
    expect(learn).toContain("paintDayMeter");
    expect(learn).not.toContain("CARD_GOT.titleY");
    expect(learn).not.toContain("继续本次");
    const titleBottom = LEARN_TITLE_PLANK.y + 29;
    expect(LEARN_DAY_METER.y - 12).toBeGreaterThan(titleBottom);
    const studyPanelTop = 400 - 230;
    expect(LEARN_DAY_METER.hintFont).toBeGreaterThanOrEqual(18);
    const hintTop = LEARN_DAY_METER.hintY - LEARN_DAY_METER.hintFont / 2;
    const hintBottom = LEARN_DAY_METER.hintY + LEARN_DAY_METER.hintFont / 2;
    expect(hintTop).toBeGreaterThanOrEqual(LEARN_DAY_METER.y + 12);
    expect(hintBottom).toBeLessThan(studyPanelTop);
    const hintWidth = cjkTextWidth("今天的新词够啦，想继续认识新朋友也可以。", LEARN_DAY_METER.hintFont);
    const hintLeft = LEARN_DAY_METER.hintX - hintWidth / 2;
    const hintRight = LEARN_DAY_METER.hintX + hintWidth / 2;
    const switchButton = { left: 980 - 70, right: 980 + 70, top: 48 - 28, bottom: 48 + 28 };
    const count = { left: 1100 - 48, right: 1100 + 48, top: 36 - 11, bottom: 36 + 11 };
    expect(hintTop).toBeGreaterThan(switchButton.bottom);
    expect(hintTop).toBeGreaterThan(count.bottom);
    expect(hintRight).toBeLessThan(switchButton.left);
    expect(hintLeft).toBeGreaterThan(0);
    expect(LEARN_DAY_METER.labelX).toBeLessThan(LEARN_DAY_METER.barX - LEARN_DAY_METER.width / 2);
  });

  it("wraps a long part-of-speech gloss inside a battle option and a collection card", () => {
    const measure = (fontSize: number) => (sample: string) => {
      let pixels = 0;
      for (const char of sample) pixels += char.charCodeAt(0) <= 0x7e ? fontSize * 0.55 : fontSize;
      return pixels;
    };
    const about = formatMeaning(wordById("about")!);
    const when = formatMeaning(wordById("when")!);
    const flower = formatMeaning(wordById("flower")!);
    const labels = [about, when, flower];
    const hanRuns = (label: string) => label.match(/\p{Script=Han}{2,}/gu) ?? [];
    const keepsHanTogether = (wrapped: string, label: string) => {
      const lines = wrapped.split("\n");
      return hanRuns(label).every((word) =>
        lines.every((line, index) => {
          const next = lines[index + 1];
          if (!next) return true;
          return !Array.from(word, (_, cut) => cut + 1)
            .slice(0, -1)
            .some((cut) => line.endsWith(word.slice(0, cut)) && next.startsWith(word.slice(cut)));
        }),
      );
    };
    const battle = optionTextBounds(250, 76);
    for (const label of labels) {
      const wrapped = wrapCjkText(label, battle.maxWidth, measure(24));
      expect(wrapped.replaceAll("\n", "")).toBe(label);
      expect(keepsHanTogether(wrapped, label)).toBe(true);
      for (const line of wrapped.split("\n")) expect(measure(24)(line)).toBeLessThanOrEqual(battle.maxWidth);
    }
    expect(hanRuns(about).length).toBeGreaterThan(0);
    const aboutBattle = wrapCjkText(about, battle.maxWidth, measure(24));
    expect(aboutBattle.includes("\n")).toBe(true);
    expect(keepsHanTogether(aboutBattle, about)).toBe(true);
    expect(COLLECTION_CARD.englishInset).toBeGreaterThanOrEqual(24);
    expect(COLLECTION_CARD.englishInset + COLLECTION_CARD.englishWidth).toBeLessThanOrEqual(COLLECTION_CARD.width - 30);
    const card = wrapCjkText(about, COLLECTION_CARD.meaningWidth, measure(13));
    expect(card.replaceAll("\n", "")).toBe(about);
    expect(card.includes("\n")).toBe(true);
    expect(keepsHanTogether(card, about)).toBe(true);
    for (const line of card.split("\n")) expect(measure(13)(line)).toBeLessThanOrEqual(COLLECTION_CARD.meaningWidth);
    const whenCard = wrapCjkText(when, COLLECTION_CARD.meaningWidth, measure(13));
    expect(whenCard.replaceAll("\n", "")).toBe(when);
    expect(keepsHanTogether(whenCard, when)).toBe(true);
    for (const line of whenCard.split("\n")) expect(measure(13)(line)).toBeLessThanOrEqual(COLLECTION_CARD.meaningWidth);
    const kit = readFileSync(new URL("./warm/kit.ts", import.meta.url), "utf8");
    expect(kit).toContain("OPTION_TEXT_LEFT");
    expect(kit).toContain("optionTextBounds");
    expect(kit).toContain("cjkWrap(bounds.maxWidth)");
    const battleScene = readFileSync(new URL("./scenes/BattleScene.ts", import.meta.url), "utf8");
    expect(battleScene).toContain("250, 76");
  });

  it("fits the longest English words and meanings without covering buttons or the study hint", () => {
    const measure = (fontSize: number) => (sample: string) => {
      let pixels = 0;
      for (const char of sample) pixels += char.charCodeAt(0) <= 0x7e ? fontSize * 0.55 : fontSize;
      return pixels;
    };
    interface Box { x: number; y: number; w: number; h: number }
    const hits = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const inside = (inner: Box, item: Box) =>
      item.x >= inner.x && item.y >= inner.y && item.x + item.w <= inner.x + inner.w && item.y + item.h <= inner.y + inner.h;
    const assertFit = (fitted: FittedText, box: TextBox, source: string) => {
      expect(fitted.lines.length, source).toBeGreaterThan(0);
      expect(fitted.lines.length, source).toBeLessThanOrEqual(box.maxLines);
      expect(fitted.fontSize, source).toBeGreaterThanOrEqual(box.minFontSize);
      expect(fitted.fontSize, source).toBeLessThanOrEqual(box.fontSize);
      expect(fitted.text, source).toBe(fitted.lines.join("\n"));
      expect(fitted.text.replaceAll("\n", ""), source).toBe(source);
      expect(fittedBlockHeight(fitted.fontSize, fitted.lines.length), source).toBeLessThanOrEqual(box.maxHeight);
      for (const line of fitted.lines) expect(measure(fitted.fontSize)(line), source).toBeLessThanOrEqual(box.maxWidth);
    };
    const lineWidth = (fitted: FittedText) => fitted.lines.reduce((wide, line) => Math.max(wide, measure(fitted.fontSize)(line)), 0);
    const spellLeft = REVIEW_ROW.spellCenter - REVIEW_ROW.spellWidth / 2;
    const revealLeft = REVIEW_ROW.revealCenter - REVIEW_ROW.revealWidth / 2;
    const reveal: Box = {
      x: revealLeft,
      y: REVIEW_ROW.revealOffset - REVIEW_ROW.revealHeight / 2,
      w: REVIEW_ROW.revealWidth,
      h: REVIEW_ROW.revealHeight,
    };
    const spell: Box = {
      x: spellLeft,
      y: REVIEW_ROW.spellOffset - REVIEW_ROW.spellHeight / 2,
      w: REVIEW_ROW.spellWidth,
      h: REVIEW_ROW.spellHeight,
    };
    const cover: Box = {
      x: REVIEW_ROW.coverCenter - REVIEW_ROW.coverWidth / 2,
      y: REVIEW_ROW.coverOffset - REVIEW_ROW.coverHeight / 2,
      w: REVIEW_ROW.coverWidth,
      h: REVIEW_ROW.coverHeight,
    };
    const rates: Box[] = [0, 1, 2, 3].map((index) => ({
      x: REVIEW_ROW.rateCenter + index * REVIEW_ROW.ratePitch - REVIEW_ROW.rateWidth / 2,
      y: REVIEW_ROW.rateOffset - REVIEW_ROW.rateHeight / 2,
      w: REVIEW_ROW.rateWidth,
      h: REVIEW_ROW.rateHeight,
    }));
    const safeRight = SAFE.x + SAFE.width;
    expect(reviewTextRight()).toBeLessThanOrEqual(spell.x - REVIEW_ROW.gap);
    expect(spell.x + spell.w + REVIEW_ROW.gap).toBeLessThanOrEqual(cover.x);
    expect(cover.x + cover.w + REVIEW_ROW.gap).toBeLessThanOrEqual(rates[0]!.x);
    expect(hits(cover, spell)).toBe(false);
    expect(hits(cover, reveal)).toBe(false);
    expect(hits(cover, rates[0]!)).toBe(false);
    expect(cover.x).toBeGreaterThanOrEqual(SAFE.x);
    expect(cover.x + cover.w).toBeLessThanOrEqual(safeRight);
    expect(rates[3]!.x + rates[3]!.w).toBeLessThanOrEqual(safeRight);
    for (let index = 0; index < rates.length - 1; index += 1) expect(hits(rates[index]!, rates[index + 1]!)).toBe(false);
    expect(spell.x).toBeLessThan(rates[0]!.x);
    expect(REVIEW_ROW.textX + REVIEW_ROW.englishMaxWidth).toBeLessThanOrEqual(reveal.x - REVIEW_ROW.gap);
    expect(REVIEW_ROW.blockHeight).toBeLessThanOrEqual(REVIEW_ROW.statusOffset);
    const byWidth = (pick: (word: (typeof CATALOG_WORDS)[number]) => string, fontSize: number) =>
      CATALOG_WORDS.map((word) => ({ id: word.id, text: pick(word), width: measure(fontSize)(pick(word)) })).sort((a, b) => b.width - a.width);
    const longestMeaning = byWidth((word) => formatMeaning(word), REVIEW_ROW.fontSize);
    const longestEnglish = byWidth((word) => word.english, REVIEW_ROW.fontSize);
    const longestGloss = byWidth((word) => word.chinese, RESULTS_WORD_CHIP.fontSize);
    expect(longestMeaning[0]?.id).toBe("y7:taste");
    expect(longestEnglish[0]?.id).toBe("jinggangshan revolution museum");
    expect(longestEnglish[1]?.id).toBe("hong kong-zhuhai-macao bridge");
    expect(longestGloss[0]?.id).toBe("y7:away");
    const glossBox = resultsGlossBox();
    expect(glossBox.maxWidth).toBe(RESULTS_WORD_CHIP.width - RESULTS_WORD_CHIP.glossX - RESULTS_WORD_CHIP.glossRight);
    expect(glossBox.maxWidth).toBeLessThanOrEqual(156);
    const chipRight = RESULTS_WORD_CHIP.width - RESULTS_WORD_CHIP.glossRight;
    const named = ["took", "stayed", "fell", "cleaned", "office worker", "jinggangshan revolution museum", "hong kong-zhuhai-macao bridge"];
    for (const id of named) expect(wordById(id), id).toBeTruthy();
    for (const word of CATALOG_WORDS) {
      const english = fitTextBox(word.english, reviewEnglishBox(), (sample, size) => measure(size)(sample));
      assertFit(english, reviewEnglishBox(), word.english);
      const englishBox: Box = { x: REVIEW_ROW.textX, y: 0, w: lineWidth(english), h: fittedBlockHeight(english.fontSize, english.lines.length) };
      const meaningBox = reviewMeaningBox(englishBox.w);
      expect(meaningBox.x + meaningBox.maxWidth, word.id).toBeLessThanOrEqual(spell.x - REVIEW_ROW.gap);
      expect(meaningBox.maxWidth, word.id).toBeGreaterThan(0);
      const meaning = fitTextBox(formatMeaning(word), meaningBox, (sample, size) => measure(size)(sample));
      assertFit(meaning, meaningBox, formatMeaning(word));
      const meaningRect: Box = { x: meaningBox.x, y: 0, w: lineWidth(meaning), h: fittedBlockHeight(meaning.fontSize, meaning.lines.length) };
      expect(hits(englishBox, reveal), `${word.id} unopened`).toBe(false);
      expect(hits(englishBox, spell), `${word.id} unopened spell`).toBe(false);
      expect(hits(englishBox, cover), `${word.id} unopened cover`).toBe(false);
      expect(hits(meaningRect, spell), `${word.id} opened spell`).toBe(false);
      expect(hits(meaningRect, cover), `${word.id} opened cover`).toBe(false);
      for (const rate of rates) {
        expect(hits(meaningRect, rate), `${word.id} opened rate`).toBe(false);
        expect(hits(englishBox, rate), `${word.id} english rate`).toBe(false);
      }
      const gloss = fitTextBox(word.chinese, glossBox, (sample, size) => measure(size)(sample));
      assertFit(gloss, glossBox, word.chinese);
      expect(RESULTS_WORD_CHIP.glossX + lineWidth(gloss), word.id).toBeLessThanOrEqual(chipRight);
      const glossInner: Box = {
        x: RESULTS_WORD_CHIP.glossX,
        y: RESULTS_WORD_CHIP.glossY,
        w: glossBox.maxWidth,
        h: glossBox.maxHeight,
      };
      const glossLines = fittedLineBoxes(RESULTS_WORD_CHIP.glossX, RESULTS_WORD_CHIP.glossY, gloss, (line) => measure(gloss.fontSize)(line));
      expect(glossLines.length, word.id).toBe(gloss.lines.length);
      for (const line of glossLines) expect(inside(glossInner, line), `${word.id} gloss inside`).toBe(true);
      for (let index = 0; index < glossLines.length; index += 1) {
        const line = glossLines[index]!;
        expect(line.y + line.h, `${word.id} line ${index}`).toBeLessThanOrEqual(RESULTS_WORD_CHIP.height - RESULTS_WORD_CHIP.glossBottom);
        const next = glossLines[index + 1];
        if (!next) continue;
        expect(hits(line, next), `${word.id} lines overlap`).toBe(false);
        expect(next.y - (line.y + line.h), `${word.id} line gap`).toBeGreaterThanOrEqual(FITTED_LINE_GAP);
      }
    }
    const chipAt = (index: number): Box => ({
      x: 477 + (index % 4) * RESULTS_WORD_CHIP.pitchX,
      y: 220 + Math.floor(index / 4) * RESULTS_WORD_CHIP.pitchY,
      w: RESULTS_WORD_CHIP.width,
      h: RESULTS_WORD_CHIP.height,
    });
    for (let index = 0; index < 3; index += 1) {
      const left = chipAt(index);
      const right = chipAt(index + 1);
      expect(hits(left, right), `chip ${index}`).toBe(false);
      expect(right.x - (left.x + left.w), `chip gap ${index}`).toBeGreaterThanOrEqual(8);
    }
    const row = reviewRowSlice(0);
    const dueStatus: Box = { x: REVIEW_ROW.textX, y: REVIEW_ROW.statusOffset, w: 180, h: 16 };
    const toneStatus: Box = { x: 400, y: REVIEW_ROW.statusOffset, w: 140, h: REVIEW_ROW.statusFont };
    const bottomBorder: Box = { x: 150, y: row.innerBottom, w: 980, h: row.bottom - row.innerBottom };
    for (const [label, status] of [["unopened", dueStatus], ["opened", toneStatus]] as const) {
      expect(status.y, label).toBeGreaterThanOrEqual(row.innerTop + REVIEW_ROW.statusPad);
      expect(status.y + status.h, label).toBeLessThanOrEqual(row.innerBottom - REVIEW_ROW.statusPad);
      expect(hits(status, bottomBorder), label).toBe(false);
    }
    expect(row.pitch).toBeGreaterThanOrEqual(row.height);
    const desk = reviewDeskLayout(false);
    const hint: Box = { x: 170, y: desk.bodyY, w: 440, h: REVIEW_DESK.hintFont };
    const firstRow = reviewRowSlice(reviewRowTextY(desk.bodyY, 0));
    const firstSlice: Box = { x: 150, y: firstRow.top, w: 980, h: firstRow.height };
    expect(firstRow.top, "hint pad").toBeGreaterThanOrEqual(hint.y + hint.h + REVIEW_DESK.hintPad);
    expect(hits(hint, firstSlice), "hint vs row 1").toBe(false);
    const lastRow = reviewRowSlice(reviewRowTextY(desk.bodyY, REVIEW_DESK_LIMIT - 1));
    const lastSlice: Box = { x: 150, y: lastRow.top, w: 980, h: lastRow.height };
    const back: Box = {
      x: REVIEW_DESK.backX - REVIEW_DESK.backWidth / 2,
      y: REVIEW_DESK.backY - REVIEW_DESK.backHeight / 2,
      w: REVIEW_DESK.backWidth,
      h: REVIEW_DESK.backHeight,
    };
    expect(lastRow.bottom, "back pad").toBeLessThanOrEqual(back.y - REVIEW_DESK.backPad);
    expect(hits(lastSlice, back), "full page vs back").toBe(false);
    expect(REVIEW_DESK_LIMIT).toBe(4);
    for (const missed of [false, true]) {
      for (const scale of [1, 0.75, 0.5, 0.35]) {
        expect(studyReviewHintGap(missed, scale), `${missed} ${scale}`).toBeGreaterThanOrEqual(16);
      }
    }
    expect(studyHintStackGap()).toBeGreaterThanOrEqual(8);
    const learn = readFileSync(new URL("./scenes/LearnScene.ts", import.meta.url), "utf8");
    expect(learn).toContain("STUDY_CARD.reviewHintY");
    expect(learn).not.toContain("640, 210,");
    const review = readFileSync(new URL("./scenes/ReviewScene.ts", import.meta.url), "utf8");
    expect(review).toContain("applyFittedText");
    expect(review).toContain("reviewEnglishBox");
    expect(review).toContain("reviewMeaningBox");
    expect(review).toContain("REVIEW_ROW.revealCenter");
    expect(review).toContain("REVIEW_ROW.spellCenter");
    expect(review).toContain("REVIEW_ROW.coverCenter");
    expect(review).toContain("REVIEW_ROW.ratePitch");
    expect(review).toContain("reviewRowSlice");
    expect(review).toContain("reviewRowTextY");
    expect(review).toContain("REVIEW_DESK.backY");
    expect(review).toContain("REVIEW_ROW.statusOffset");
    const results = readFileSync(new URL("./scenes/BattleResultsScene.ts", import.meta.url), "utf8");
    expect(results).toContain("applyFittedText");
    expect(results).toContain("resultsGlossBox");
    expect(results).toContain("RESULTS_WORD_CHIP.pitchX");
    expect(results).toContain("RESULTS_WORD_CHIP.pitchY");
    const layoutSource = readFileSync(new URL("./layout.ts", import.meta.url), "utf8");
    expect(layoutSource).not.toContain("setLineSpacing(-");
    expect(STUDY_CARD.reviewHintY).toBeLessThan(STUDY_CARD.restingRowY);
  });

  it("scales a long Chinese line down to the card width", () => {
    expect(meaningScale(400)).toBe(1);
    expect(meaningScale(800)).toBeCloseTo(0.8);
  });

  it("centers the option index on the circular badge", () => {
    expect(OPTION_BADGE_CENTER).toBe(22);
    const kit = readFileSync(new URL("./warm/kit.ts", import.meta.url), "utf8");
    expect(kit).toContain("OPTION_BADGE_CENTER");
    expect(kit).not.toContain('fontSize: "24px", color: DIS_TEXT');
    expect(kit).toContain('fontSize: "22px", color: DIS_TEXT');
  });
});

describe("grade gate routing", () => {
  it("opens a new save and sends a parent-closed pack to the parent page", () => {
    const save = createSave({
      name: "小林",
      classId: "warrior",
      appearance: DEFAULT_APPEARANCE,
      now: START.getTime(),
      grades: ["G3"],
    });
    expect(setSelectedGrades(save, []).selectedGrades).toEqual([]);
    expect(save.selectedGrades).toEqual(["G3"]);
    expect(gradeGate(save)).toBe("ready");
    const starts: unknown[] = [];
    const host = { scene: { start: (...args: unknown[]) => { starts.push(args); } } };
    expect(redirectUngraded(host, save)).toBe(false);
    expect(starts).toEqual([]);
    const fresh = createSave({
      name: "小林",
      classId: "warrior",
      appearance: DEFAULT_APPEARANCE,
      now: START.getTime(),
    });
    expect(fresh.selectedGrades).toEqual(["G3", "G4", "G5", "G6", "Y7"]);
    expect(redirectUngraded(host, fresh)).toBe(false);
    const confirmedEmpty = setSelectedGrades(fresh, []);
    expect(gradeGate(confirmedEmpty)).toBe("ask-parent");
    expect(redirectUngraded(host, confirmedEmpty)).toBe(true);
    expect(starts).toEqual([
      ["grades", { mode: "ask-parent" }],
    ]);
    const parent = readFileSync(new URL("./scenes/GuideScene.ts", import.meta.url), "utf8");
    expect(parent).toContain("保存年级");
    expect(parent).toContain("grades:save:open");
    expect(parent).not.toContain("disabled: !canSave");
    expect(parent).toContain("STRUGGLE_LIST.buttonCenter");
    const scene = readFileSync(new URL("./scenes/GradeScene.ts", import.meta.url), "utf8");
    expect(scene).toContain("ask-parent");
    expect(scene).toContain("请家长选年级");
    expect(scene).toContain("去给家长");
    expect(scene).toContain("这一页不能改年级");
  });
});

describe("warm text contrast", () => {
  it("writes the WCAG table from text fill against the fill behind it", () => {
    const doc = readFileSync(new URL("../../docs/contrast_wcag.md", import.meta.url), "utf8");
    expect(doc).toBe(renderContrastDoc());
    expect(contrastRows().length).toBeGreaterThan(40);
    expect(contrastRows().filter((row) => !row.pass)).toEqual([]);
    const approved = [
      ["徽章", "变灰", "#5B4B6B", "#FFF4DC"],
      ["名称", "未解锁", "#5B4B6B", "#FFF4DC"],
      ["确认", "悬停", "#FFF4DC", "#1F6F64"],
      ["技能", "常态", "#FFF4DC", "#A9432B"],
      ["奖励标题", "常态", "#FFF4DC", "#775036"],
      ["招牌", "常态", "#3B2A20", "#FFF4DC"],
      ["确认", "禁用", "#3F2E25", "#CFC4B2"],
    ] as const;
    for (const [control, state, fg, bg] of approved) {
      const row = contrastRows().find((item) => item.control === control && item.state === state && item.fg === fg && item.bg === bg);
      expect(row?.pass, `${control} ${state}`).toBe(true);
      expect(row && row.ratio).toBeGreaterThanOrEqual(4.5);
    }
    const ui = readFileSync(new URL("./ui.ts", import.meta.url), "utf8");
    expect(ui).not.toContain("0x2f9a63");
    expect(doc).not.toContain("Colors were not changed");
    expect(doc).not.toContain("没有改颜色");
    const terra = contrastRows().find((row) => row.control === "赤陶按钮" && row.state === "常态");
    const teal = contrastRows().find((row) => row.control === "深青按钮" && row.state === "常态");
    const chip = contrastRows().find((row) => row.control === "选中芯片" && row.state === "常态");
    const plank = contrastRows().find((row) => row.control === "顶栏标题牌");
    expect(terra?.bg).toBe(TERRA);
    expect(teal?.bg).toBe(TEAL_DEEP);
    expect(chip?.bg).toBe(CHIP_ON);
    expect(plank?.fg).toBe("#3B2A20");
    expect(plank?.bg).toBe(TITLE_PLANK);
    expect(plank?.stroke).toBe("无");
    expect(terra?.pass).toBe(true);
    expect(teal?.pass).toBe(true);
    expect(chip?.pass).toBe(true);
    expect(plank?.pass).toBe(true);
    expect(contrastRows().filter((row) => row.control === "赤陶按钮" || row.control === "深青按钮" || row.control === "选中芯片").every((row) => row.pass)).toBe(true);
  });
});

describe("boot and renderer guards", () => {
  it("counts the files the boot scene loads and forces WebGL", () => {
    const budget = readFileSync(new URL("../../tools/boot-budget.mjs", import.meta.url), "utf8");
    expect(budget).toContain("bg_village_2x.webp");
    expect(budget).toContain("atlas_village");
    expect(budget).toContain("bg_home_2x.webp");
    expect(budget).not.toContain("bg_forest_battle");
    const boot = readFileSync(new URL("./scenes/BootScene.ts", import.meta.url), "utf8");
    expect(boot).toContain("bg_village");
    expect(boot).not.toContain("bg_forest");
    const battle = readFileSync(new URL("./scenes/BattleScene.ts", import.meta.url), "utf8");
    expect(battle).toContain("bg_forest");
    expect(budget).toContain("actors.png");
    expect(budget).toContain("chapter/forest/v0.1/atlas");
    const main = readFileSync(new URL("./../main.ts", import.meta.url), "utf8");
    expect(main).toContain("Phaser.WEBGL");
    expect(main).not.toContain("Phaser.AUTO");
    expect(main).toContain("WEBGL_REQUIRED_MESSAGE");
    const probe = readFileSync(new URL("./../nineslice-probe.ts", import.meta.url), "utf8");
    expect(probe).toContain("Phaser.WEBGL");
    expect(probe).not.toContain("Phaser.CANVAS");
    const map = readFileSync(new URL("./scenes/StageMapScene.ts", import.meta.url), "utf8");
    expect(map).toContain("playStatuses");
    expect(map).toContain("battleReturn");
    expect(map).toContain("上一章");
    expect(map).toContain("this.tweens.killAll()");
    expect(map).toContain("studyBanner");
    expect(map).toContain("battleClearLine");
    expect(map).toContain("studyBanner(save, chapter)");
    expect(map).not.toContain("FOREST_WORD_COUNT");
  });
});

describe("reward dialog header", () => {
  it("keeps the 22px title inside the opaque header and above the cream body", () => {
    const chrome = rewardDialogChrome();
    const half = 11;
    expect(chrome.top).toBe(120);
    expect(chrome.titleY - half).toBeGreaterThanOrEqual(chrome.fillTop);
    expect(chrome.titleY + half).toBeLessThanOrEqual(chrome.fillBottom);
    expect(chrome.fillBottom).toBeLessThanOrEqual(chrome.headerBottom);
    expect(chrome.titleY + half).toBeLessThan(chrome.headerBottom);
    expect(chrome.fillWidth).toBeGreaterThanOrEqual(860 - 16);
    expect(chrome.fillWidth).toBeLessThanOrEqual(860);
  });
});

describe("wardrobe title chip", () => {
  it("ends above the wreath on the preview", () => {
    expect(WARDROBE_TITLE_Y + 18).toBeLessThan(330);
    const wardrobe = readFileSync(new URL("./scenes/WardrobeScene.ts", import.meta.url), "utf8");
    expect(wardrobe).toContain("drawEquippedTitle(this, 1000, WARDROBE_TITLE_Y, save.equippedTitleId, 440)");
  });
});

describe("Chinese line wrap", () => {
  const measure = (sample: string) => {
    let pixels = 0;
    for (const char of sample) pixels += char.charCodeAt(0) <= 0x7e ? 10 : 18;
    return pixels;
  };

  it("asks Phaser to break CJK at the given width", () => {
    const wrap = cjkWrap(960);
    expect(wrap.width).toBe(960);
    expect(wrap.useAdvancedWrap).toBe(true);
    expect(wrap.callback("浏览器会记住进度，明天还能继续。", { style: { fontSize: "18px" } })).toContain("浏览器");
  });

  it("does not start a line with fullwidth punctuation", () => {
    const wrapped = wrapCjkText("同机练习，两个人轮流答。", 18 * 4, measure);
    for (const line of wrapped.split("\n")) {
      expect(line.startsWith("，")).toBe(false);
      expect(line.startsWith("。")).toBe(false);
    }
    expect(wrapped).toContain("，");
  });

  it("keeps 这台电脑 on one line", () => {
    const wrapped = wrapCjkText("清掉这台电脑上的数据后要重新设置。", 18 * 5, measure);
    for (const line of wrapped.split("\n")) {
      expect(line.endsWith("这")).toBe(false);
      expect(line.endsWith("这台")).toBe(false);
      expect(line.endsWith("这台电")).toBe(false);
      expect(line.startsWith("台电脑")).toBe(false);
      expect(line.startsWith("电脑")).toBe(false);
    }
    expect(wrapped).toContain("这台电脑");
  });

  it("keeps 浏览器 on one line", () => {
    const wrapped = wrapCjkText("进度存在这台电脑的浏览器里。", 18 * 6, measure);
    for (const line of wrapped.split("\n")) {
      expect(line.endsWith("浏")).toBe(false);
      expect(line.startsWith("览器")).toBe(false);
    }
    expect(wrapped).toContain("浏览器");
  });
});

describe("parent gate columns", () => {
  const safeRight = SAFE.x + SAFE.width;
  const safeBottom = SAFE.y + SAFE.height;
  const noteFont = 20;

  function measure(sample: string): number {
    let pixels = 0;
    for (const char of sample) pixels += char.charCodeAt(0) <= 0x7e ? noteFont * 0.55 : noteFont;
    return pixels;
  }

  function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function inside(box: { x: number; y: number; w: number; h: number }, outer: { x: number; y: number; w: number; h: number }): boolean {
    return box.x >= outer.x && box.y >= outer.y && box.x + box.w <= outer.x + outer.w && box.y + box.h <= outer.y + outer.h;
  }

  function noteBottom(layout: ParentGateLayout, text: string): number {
    const lines = wrapCjkText(text, layout.note.wrap, measure).split("\n");
    return layout.note.y + lines.length * 32;
  }

  it("uses the desktop minimum window as the fitted-canvas cutoff", () => {
    const main = readFileSync(new URL("../../desktop/main.mjs", import.meta.url), "utf8");
    expect(main).toContain(`const MIN_WIDTH = ${PARENT_GATE_SIDE_BY_SIDE_MIN}`);
    expect(parentGateLayout(PARENT_GATE_SIDE_BY_SIDE_MIN).mode).toBe("columns");
    expect(parentGateLayout(PARENT_GATE_SIDE_BY_SIDE_MIN - 1).mode).toBe("stack");
    expect(parentGateLayout(0).mode).toBe("columns");
  });

  it("puts the note on the left and the password card on the right, both inside the safe area", () => {
    const layout = parentGateLayout(1280);
    const back = {
      x: layout.back.x - PARENT_GATE_BACK.width / 2,
      y: layout.back.y - PARENT_GATE_BACK.height / 2,
      w: PARENT_GATE_BACK.width,
      h: PARENT_GATE_BACK.height,
    };
    expect(layout.mode).toBe("columns");
    expect(layout.pin.x).toBeGreaterThanOrEqual(layout.dialog.x + layout.dialog.w + 24);
    expect(inside(layout.dialog, { x: SAFE.x, y: SAFE.y, w: SAFE.width, h: SAFE.height })).toBe(true);
    expect(inside(layout.pin, { x: SAFE.x, y: SAFE.y, w: SAFE.width, h: SAFE.height })).toBe(true);
    expect(inside(back, layout.dialog)).toBe(true);
    expect(overlaps(layout.dialog, layout.pin)).toBe(false);
    expect(overlaps(back, layout.pin)).toBe(false);
    for (const text of [shellCopy(false).gradeGateNote, shellCopy(true).gradeGateNote]) {
      const wrapped = wrapCjkText(text, layout.note.wrap, measure);
      for (const line of wrapped.split("\n")) expect(measure(line)).toBeLessThanOrEqual(layout.note.wrap);
      expect(noteBottom(layout, text) + 16).toBeLessThanOrEqual(back.y);
      expect(layout.note.x).toBeGreaterThanOrEqual(layout.dialog.x + 20);
      expect(layout.note.x + layout.note.wrap).toBeLessThanOrEqual(layout.dialog.x + layout.dialog.w - 20);
    }
  });

  it("stacks the note above the password card without leaving the canvas", () => {
    const layout = parentGateLayout(800);
    const back = {
      x: layout.back.x - PARENT_GATE_BACK.width / 2,
      y: layout.back.y - PARENT_GATE_BACK.height / 2,
      w: PARENT_GATE_BACK.width,
      h: PARENT_GATE_BACK.height,
    };
    expect(layout.mode).toBe("stack");
    expect(layout.pin.y).toBeGreaterThanOrEqual(layout.dialog.y + layout.dialog.h + 16);
    expect(layout.dialog.y).toBeLessThan(layout.pin.y);
    expect(inside(layout.dialog, { x: SAFE.x, y: SAFE.y, w: SAFE.width, h: SAFE.height })).toBe(true);
    expect(inside(layout.pin, { x: SAFE.x, y: SAFE.y, w: SAFE.width, h: SAFE.height })).toBe(true);
    expect(inside(back, layout.dialog)).toBe(true);
    expect(overlaps(layout.dialog, layout.pin)).toBe(false);
    expect(back.x).toBeGreaterThanOrEqual(layout.note.x + layout.note.wrap + 16);
    for (const text of [shellCopy(false).gradeGateNote, shellCopy(true).gradeGateNote]) {
      expect(noteBottom(layout, text)).toBeLessThanOrEqual(layout.dialog.y + layout.dialog.h - 8);
    }
    expect(layout.pin.y + layout.pin.h).toBeLessThanOrEqual(safeBottom);
    expect(layout.pin.x + layout.pin.w).toBeLessThanOrEqual(safeRight);
  });

  it("shrinks the password card only when its height would leave the canvas", () => {
    const pin = parentGateLayout(800).pin;
    const canvas = { left: 12, top: 40, width: 800 };
    const fitted = pinFormPlacement(canvas, pin, pin.h);
    expect(fitted.scale).toBeCloseTo(800 / GAME_W);
    expect(fitted.left).toBeCloseTo(12 + pin.x * (800 / GAME_W));
    expect(fitted.top).toBeCloseTo(40 + pin.y * (800 / GAME_W));
    expect(fitted.width).toBe(pin.w);
    const tall = pinFormPlacement(canvas, pin, 900);
    expect(tall.scale).toBeLessThan(fitted.scale);
    const visualBottom = tall.top + 900 * tall.scale;
    expect(visualBottom).toBeLessThanOrEqual(40 + (GAME_H - 16) * (800 / GAME_W) + 0.01);
    expect(pinFormPlacement(canvas, pin, 0).scale).toBeCloseTo(800 / GAME_W);
  });

  it("does not draw the protected parent page before the password card closes", () => {
    const guide = readFileSync(new URL("./scenes/GuideScene.ts", import.meta.url), "utf8");
    const start = guide.indexOf("if (!this.pinSession.unlocked)");
    const locked = guide.slice(start, guide.indexOf("warmTab", start));
    expect(locked).toContain("parentGateLayout");
    expect(locked).toContain("gradeGateNote");
    expect(locked).toContain("positionPinForm");
    expect(locked).toContain("return;");
    expect(locked).not.toContain("drawProgress");
    expect(locked).not.toContain("drawNotes");
    expect(guide).toContain("每日目标从明天的新一天起改档。今天的数量不会变多。");
    expect(guide).toContain("applyIfParentUnlocked");
    expect(guide).toContain('width: PARENT_GATE_BACK.width');
  });
});

describe("academy title and grade chips", () => {
  it("scales a long forest title and keeps every grade chip inside the safe area", () => {
    const grades = "三年级、四年级、五年级、六年级";
    const title = `学堂 · ${grades} · 森林冒险`;
    const titleWidth = cjkTextWidth(title, LEARN_TITLE_PLANK.fontSize);
    const scale = learnTitleScale(titleWidth);
    expect(titleWidth).toBeGreaterThan(LEARN_TITLE_PLANK.width - LEARN_TITLE_PLANK.inset);
    expect(titleWidth * scale).toBeLessThanOrEqual(LEARN_TITLE_PLANK.width - LEARN_TITLE_PLANK.inset + 0.01);
    expect(learnTitleScale(cjkTextWidth("学堂 · 三年级 · 森林冒险", LEARN_TITLE_PLANK.fontSize))).toBe(1);
    const labels = [`森林冒险（${grades}）`, "三年级", "四年级", "五年级", "六年级"];
    const row = learnGradeChipRow(labels, (label) => cjkTextWidth(label, LEARN_CHIP_ROW.fontSize));
    expect(row).toHaveLength(labels.length);
    for (const [index, chip] of row.entries()) {
      const text = cjkTextWidth(labels[index] ?? "", LEARN_CHIP_ROW.fontSize) * chip.textScale;
      expect(text).toBeLessThanOrEqual(chip.width - LEARN_CHIP_ROW.textInset + 0.01);
      expect(chip.x - chip.width / 2).toBeGreaterThanOrEqual(SAFE.x);
      expect(chip.x + chip.width / 2).toBeLessThanOrEqual(SAFE.x + SAFE.width);
    }
    const learn = readFileSync(new URL("./scenes/LearnScene.ts", import.meta.url), "utf8");
    expect(learn).toContain("learnGradeChipRow");
    expect(learn).toContain("LEARN_TITLE_PLANK");
    expect(learn).toContain("warmTitlePlank");
    const five = learnGradeChipRow(["三年级", "四年级", "五年级", "六年级", `${String.fromCodePoint(0x4e03)}年级`], (label) => cjkTextWidth(label, LEARN_CHIP_ROW.fontSize));
    expect(five).toHaveLength(5);
    for (const chip of five) {
      expect(chip.x - chip.width / 2).toBeGreaterThanOrEqual(SAFE.x);
      expect(chip.x + chip.width / 2).toBeLessThanOrEqual(SAFE.x + SAFE.width);
    }
    const picker = learn.slice(learn.indexOf("private drawPicker"), learn.indexOf("private meaningRow"));
    expect(picker).toContain("pageSize = 10");
    expect(picker).toContain("上一页");
    expect(picker).toContain("paintCreamPlate");
    expect(learn).toContain("learnReadabilityPlate");
  });

  it("pads 请选章 and the grade line on cream plates that stay off the buttons", () => {
    const gradeTop = LEARN_CHIP_ROW.y - LEARN_GRADE_CHIP_HEIGHT / 2;
    const gradeBottom = LEARN_CHIP_ROW.y + LEARN_GRADE_CHIP_HEIGHT / 2;
    const chapterTop = LEARN_CHAPTER_BUTTON.y - LEARN_CHAPTER_BUTTON.height / 2;
    const plankBottom = LEARN_TITLE_PLANK.y + 29;
    const pick = learnReadabilityPlate(
      LEARN_PICK_LABEL.x,
      LEARN_PICK_LABEL.y,
      cjkTextWidth("请选章", LEARN_PICK_LABEL.fontSize),
      LEARN_PICK_LABEL.fontSize,
    );
    const draft = learnReadabilityPlate(
      LEARN_DRAFT_LABEL.x,
      LEARN_DRAFT_LABEL.y,
      cjkTextWidth("三年级 · 请选章", LEARN_DRAFT_LABEL.fontSize),
      LEARN_DRAFT_LABEL.fontSize,
    );
    const longDraft = learnReadabilityPlate(
      LEARN_DRAFT_LABEL.x,
      LEARN_DRAFT_LABEL.y,
      cjkTextWidth("三年级、五年级、六年级 · 请选章", LEARN_DRAFT_LABEL.fontSize),
      LEARN_DRAFT_LABEL.fontSize,
    );
    expect(pick.y).toBeGreaterThan(plankBottom);
    expect(pick.y + pick.h).toBeLessThan(gradeTop);
    expect(draft.y).toBeGreaterThan(gradeBottom);
    expect(draft.y + draft.h).toBeLessThan(chapterTop);
    expect(longDraft.y).toBeGreaterThan(gradeBottom);
    expect(longDraft.y + longDraft.h).toBeLessThan(chapterTop);
    expect(pick.w).toBeGreaterThan(cjkTextWidth("请选章", LEARN_PICK_LABEL.fontSize));
    expect(draft.w).toBeGreaterThan(cjkTextWidth("三年级 · 请选章", LEARN_DRAFT_LABEL.fontSize));
  });

  it("keeps five grade chips inside the first-pick panel and clear of the parent save button", () => {
    const first = gradeChipRow(5, { left: 180, right: 1100, width: 160, gap: 16 });
    const parent = gradeChipRow(5, { left: 150, right: 1000, width: 156, gap: 12 });
    expect(first).toHaveLength(5);
    expect(parent).toHaveLength(5);
    for (const chip of first) {
      expect(chip.x - chip.width / 2).toBeGreaterThanOrEqual(180);
      expect(chip.x + chip.width / 2).toBeLessThanOrEqual(1100);
    }
    for (const chip of parent) {
      expect(chip.x - chip.width / 2).toBeGreaterThanOrEqual(150);
      expect(chip.x + chip.width / 2).toBeLessThanOrEqual(1000);
    }
    const grade = readFileSync(new URL("./scenes/GradeScene.ts", import.meta.url), "utf8");
    const guide = readFileSync(new URL("./scenes/GuideScene.ts", import.meta.url), "utf8");
    expect(grade).toContain("gradeChipRow");
    expect(guide).toContain("gradeChipRow");
    expect(grade).not.toContain("三到六年级");
  });
});

describe("learning progress stays inside the map header and the parent row", () => {
  it("keeps the longest learning and battle labels from overlapping", () => {
    const fourGrades = "三、四、五、六年级 · 森林冒险：已学 28/28 个词";
    expect(mapHeaderFits(
      "六年级 · 不一样的朋友：已学 28/28 个词",
      "本章全学会了，真棒！  战斗 5/5 关通过  熟练 28/28  到期 99",
    )).toBe(true);
    expect(mapHeaderFits(
      fourGrades,
      "还有 28 个没在学堂学过  战斗 4/5 关通过  熟练 28/28  到期 99",
    )).toBe(true);
    expect(720 + cjkTextWidth("还有 28 个没在学堂学过。对战里要先打完上一章。", 14)).toBeLessThanOrEqual(1240);
    expect(cjkTextWidth("本章已学 0/28 个词", 16)).toBeLessThanOrEqual(252);
    expect(cjkTextWidth("在学堂学完本章词就能挑战", 15)).toBeLessThanOrEqual(252);
    expect(parentProgressFits(
      "近 7 天：新学 128 个 · 复习过 128 个词",
      "三年级 · 森林冒险：已学 10/16 个词",
    )).toBe(true);
    expect(parentProgressFits(
      "近 7 天：新学 128 个 · 复习过 128 个词",
      fourGrades,
    )).toBe(true);
    const spots = mapLockedBossButtons(2);
    expect(spots).toHaveLength(2);
    for (const spot of spots) expect(spotInsidePanel(spot, undefined, 12)).toBe(true);
    const [learn, fight] = spots;
    expect(learn && fight).toBeTruthy();
    expect(learn!.y + learn!.height / 2).toBeLessThanOrEqual(fight!.y - fight!.height / 2);
    expect(cjkTextWidth("本关已学 21/21 个词", 16)).toBeLessThanOrEqual(252);
  });
});
