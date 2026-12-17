import { RESULTS_WORD_CHIP } from "../domain/battle-results";

export { RESULTS_WORD_CHIP };

export const GAME_W = 1280;
export const GAME_H = 800;

/** Parchment nine-slice top inset is 40 source pixels, drawn at 0.5, so the frame is 20 logical pixels. */
export const PARCHMENT_FRAME = 20;

/** Top of a top-left title that sits fully inside the parchment frame. */
export function parchmentTitleY(centerY: number, height: number, pad = 4): number {
  return centerY - height / 2 + PARCHMENT_FRAME + pad;
}

/** Central 4:3 area inside the 16:10 design buffer. Interactive UI stays here. */
export const SAFE = { x: 107, y: 16, width: 1066, height: 768 };

export const TITLE_START = { x: 640, y: 560 };
export const CREATE_FOCUS = { x: 820, y: 390 };

export interface Place {
  id: string;
  scene: string;
  label: string;
  key: string;
  code: string;
  x: number;
  y: number;
  color: number;
}

export const PLACES: Place[] = [
  { id: "learn", scene: "learn", label: "学堂", key: "1", code: "Digit1", x: 390, y: 300, color: 0xa9432b },
  { id: "battle", scene: "stages", label: "对战", key: "2", code: "Digit2", x: 900, y: 320, color: 0x8c4a3a },
  { id: "collection", scene: "collection", label: "词卡册", key: "3", code: "Digit3", x: 430, y: 470, color: 0x3d6ea8 },
  { id: "review", scene: "review", label: "复习桌", key: "4", code: "Digit4", x: 820, y: 490, color: 0x6d5bd0 },
  { id: "skills", scene: "skills", label: "技能", key: "5", code: "Digit5", x: 320, y: 620, color: 0x1f7a4d },
  { id: "wardrobe", scene: "wardrobe", label: "衣柜", key: "6", code: "Digit6", x: 640, y: 640, color: 0x5b4b6b },
  { id: "duel", scene: "duel", label: "同机练习", key: "7", code: "Digit7", x: 980, y: 610, color: 0x2f6f9f },
  { id: "guide", scene: "guide", label: "给家长", key: "8", code: "Digit8", x: 1040, y: 400, color: 0x8a5a12 },
];

/** Shared screen numbers so the parent list and the study card can be tested without Phaser. */

export const STRUGGLE_LIST = {
  /** Below the page buttons centered at y=520 (they end at 548). */
  firstY: 556,
  pitch: 26,
  fontSize: 15,
  pageSize: 6,
  collapsed: 4,
  /** Bottom actions. Height 56, so the top edge is center − 28. */
  buttonCenter: 756,
  buttonHeight: 56,
  /** Clearance between the last row box and that top edge. */
  gap: 16,
  screenBottom: 800,
} as const;

/** Top edge of 去复习 / 修改年级 / 返回. */
export function struggleButtonTop(): number {
  return STRUGGLE_LIST.buttonCenter - STRUGGLE_LIST.buttonHeight / 2;
}

export interface StruggleWindow {
  total: number;
  expanded: boolean;
  page: number;
  pages: number;
  start: number;
  count: number;
  /** Bottom of the last visible row. Equals firstY when nothing is drawn. */
  bottom: number;
}

export function struggleWindow(total: number, expanded: boolean, page: number): StruggleWindow {
  const pages = expanded ? Math.max(1, Math.ceil(total / STRUGGLE_LIST.pageSize)) : 1;
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const start = expanded ? safePage * STRUGGLE_LIST.pageSize : 0;
  const room = expanded ? STRUGGLE_LIST.pageSize : STRUGGLE_LIST.collapsed;
  const count = Math.max(0, Math.min(room, total - start));
  const bottom = count === 0 ? STRUGGLE_LIST.firstY : STRUGGLE_LIST.firstY + count * STRUGGLE_LIST.pitch;
  return { total, expanded, page: safePage, pages, start, count, bottom };
}

export const STUDY_CARD = {
  noticeY: 178,
  noticeFont: 18,
  /** 「今天先复习更划算」. It sits under the miss notice and above the English word. */
  reviewHintY: 204,
  reviewHintFont: 18,
  englishSize: 88,
  /** meaningRow y. The English word is drawn 70px above it. */
  missedRowY: 348,
  /** Same row as a missed card, so the hint above the word stays clear at full 88px. */
  restingRowY: 348,
  meaningMaxWidth: 640,
} as const;

export function studyRowY(missed: boolean): number {
  return missed ? STUDY_CARD.missedRowY : STUDY_CARD.restingRowY;
}

export function studyEnglishCenterY(missed: boolean): number {
  return studyRowY(missed) - 70;
}

/** Space between the miss notice and the top of the English word. */
export function studyNoticeGap(): number {
  const englishTop = studyEnglishCenterY(true) - STUDY_CARD.englishSize / 2;
  const noticeBottom = STUDY_CARD.noticeY + STUDY_CARD.noticeFont / 2;
  return englishTop - noticeBottom;
}

/**
 * Gap between the review hint and the English word.
 * Scale 1 is the tallest word. A smaller scale only pulls the top down, away from the hint.
 */
export function studyReviewHintGap(missed: boolean, englishScale = 1): number {
  const hintBottom = STUDY_CARD.reviewHintY + STUDY_CARD.reviewHintFont / 2;
  const englishTop = studyEnglishCenterY(missed) - (STUDY_CARD.englishSize * englishScale) / 2;
  return englishTop - hintBottom;
}

/** Gap between 「再看一次」 and the review hint when both are on the card. */
export function studyHintStackGap(): number {
  const missBottom = STUDY_CARD.noticeY + STUDY_CARD.noticeFont / 2;
  const hintTop = STUDY_CARD.reviewHintY - STUDY_CARD.reviewHintFont / 2;
  return hintTop - missBottom;
}

/** Logical inset of the option index. The yellow badge center is texture x=44, shown at half scale. */
export const OPTION_BADGE_CENTER = 22;

/** Label inset inside an option button, clear of the index badge and the right rim. */
export const OPTION_TEXT_LEFT = 78;
export const OPTION_TEXT_RIGHT = 16;
export const OPTION_TEXT_PAD_Y = 10;

export function optionTextBounds(width: number, height: number): { maxWidth: number; maxHeight: number } {
  return {
    maxWidth: Math.max(48, width - OPTION_TEXT_LEFT - OPTION_TEXT_RIGHT),
    maxHeight: Math.max(24, height - OPTION_TEXT_PAD_Y * 2),
  };
}

/** Collection card. The badge sits on the top-right, so the English line stops before it. */
export const COLLECTION_CARD = {
  width: 132,
  height: 96,
  padX: 10,
  /** Past the panel's top-left leaf, and still clear of the badge on the right. */
  englishInset: 28,
  englishWidth: 70,
  englishHeight: 24,
  meaningWidth: 112,
  meaningHeight: 30,
} as const;

export function meaningScale(width: number, max = STUDY_CARD.meaningMaxWidth): number {
  if (width <= max) return 1;
  return max / width;
}

export interface TextBox {
  fontSize: number;
  minFontSize: number;
  maxWidth: number;
  maxHeight: number;
  maxLines: number;
}

export interface FittedText {
  fontSize: number;
  lines: string[];
  text: string;
}

/** Clear space between wrapped lines. Never collapse this to a negative value. */
export const FITTED_LINE_GAP = 6;

/** Line boxes plus the gap between them. Scenes keep that gap; they never pull lines together. */
export function fittedBlockHeight(fontSize: number, lines: number): number {
  if (lines <= 1) return Math.max(0, lines) * fontSize;
  return lines * fontSize + (lines - 1) * FITTED_LINE_GAP;
}

export interface LineBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One rectangle per wrapped line, with {@link FITTED_LINE_GAP} between them. */
export function fittedLineBoxes(
  x: number,
  y: number,
  fitted: FittedText,
  widthOf: (line: string) => number,
): LineBox[] {
  return fitted.lines.map((line, index) => ({
    x,
    y: y + index * (fitted.fontSize + FITTED_LINE_GAP),
    w: widthOf(line),
    h: fitted.fontSize,
  }));
}

/**
 * Fit a label into a box: shrink from fontSize down to minFontSize while it stays one line.
 * If it still does not fit, wrap to at most maxLines, preferring the larger size.
 */
export function fitTextBox(
  text: string,
  box: TextBox,
  measure: (sample: string, fontSize: number) => number,
): FittedText {
  for (let size = box.fontSize; size >= box.minFontSize; size -= 1) {
    if (measure(text, size) <= box.maxWidth && fittedBlockHeight(size, 1) <= box.maxHeight) {
      return { fontSize: size, lines: [text], text };
    }
  }
  for (let size = box.fontSize; size >= box.minFontSize; size -= 1) {
    if (fittedBlockHeight(size, box.maxLines) > box.maxHeight) continue;
    const wrapped = wrapCjkText(text, box.maxWidth, (sample) => measure(sample, size));
    const lines = wrapped.split("\n");
    if (lines.length <= box.maxLines && lines.every((line) => measure(line, size) <= box.maxWidth)) {
      return { fontSize: size, lines, text: lines.join("\n") };
    }
  }
  const size = box.minFontSize;
  const wrapped = wrapCjkText(text, box.maxWidth, (sample) => measure(sample, size));
  const lines = wrapped.split("\n").slice(0, box.maxLines);
  return { fontSize: size, lines, text: lines.join("\n") };
}

/** Review desk. The meaning column stops before the 拼写 button, and the status sits inside the row. */
export const REVIEW_ROW = {
  textX: 170,
  gap: 8,
  englishMaxWidth: 168,
  fontSize: 22,
  minFontSize: 13,
  maxLines: 2,
  /** Due date and tone. The fitted block must end above this. */
  statusOffset: 50,
  /** Taller of the two status labels (未熟练 is 18, the due date is 16). */
  statusFont: 18,
  /** Space between the status glyphs and the row's inner bottom. */
  statusPad: 8,
  blockHeight: 44,
  /**
   * list_row nine-slice inset is 40 source pixels, drawn at 0.5,
   * so the painted border is 20 logical pixels.
   */
  sliceBorder: 20,
  /** Inner top, relative to the word text top. */
  innerTop: -8,
  /** Gap between one row slice and the next. */
  rowGap: 4,
  spellCenter: 560,
  spellWidth: 96,
  spellOffset: 36,
  spellHeight: 48,
  /** Beside 拼写. The rating row shifts right so both stay inside the safe area. */
  coverCenter: 666,
  coverWidth: 100,
  coverOffset: 36,
  coverHeight: 48,
  revealCenter: 430,
  revealWidth: 140,
  revealOffset: 18,
  revealHeight: 40,
  rateCenter: 779,
  rateWidth: 110,
  ratePitch: 112,
  rateOffset: 40,
  rateHeight: 48,
} as const;

/** Row slice and the padded interior the status text has to stay inside. */
export function reviewRowSlice(textY = 0): {
  top: number;
  bottom: number;
  height: number;
  centerY: number;
  innerTop: number;
  innerBottom: number;
  pitch: number;
} {
  const innerBottom = textY + REVIEW_ROW.statusOffset + REVIEW_ROW.statusFont + REVIEW_ROW.statusPad;
  const top = textY + REVIEW_ROW.innerTop - REVIEW_ROW.sliceBorder;
  const bottom = innerBottom + REVIEW_ROW.sliceBorder;
  const height = bottom - top;
  return {
    top,
    bottom,
    height,
    centerY: top + height / 2,
    innerTop: textY + REVIEW_ROW.innerTop,
    innerBottom,
    pitch: height + REVIEW_ROW.rowGap,
  };
}

/** Keyboard hint and the back button on the review desk. */
export const REVIEW_DESK = {
  hintFont: 16,
  /** Clear space between the hint glyphs and the first row's top border. */
  hintPad: 8,
  backX: 250,
  backY: 730,
  backWidth: 180,
  backHeight: 56,
  /** Clear space between the last row's bottom border and the back button. */
  backPad: 8,
} as const;

/**
 * Word-text top for one review row. Row 0 starts below the hint at `bodyY`,
 * and later rows step by the slice pitch.
 */
export function reviewRowTextY(bodyY: number, index: number): number {
  const firstTop = bodyY + REVIEW_DESK.hintFont + REVIEW_DESK.hintPad;
  const textInset = REVIEW_ROW.sliceBorder - REVIEW_ROW.innerTop;
  return firstTop + textInset + index * reviewRowSlice().pitch;
}

/** Right edge of the english and meaning text. Clears the 拼写 button by `gap`. */
export function reviewTextRight(): number {
  return REVIEW_ROW.spellCenter - REVIEW_ROW.spellWidth / 2 - REVIEW_ROW.gap;
}

export function reviewEnglishBox(): TextBox {
  return {
    fontSize: REVIEW_ROW.fontSize,
    minFontSize: REVIEW_ROW.minFontSize,
    maxWidth: REVIEW_ROW.englishMaxWidth,
    maxHeight: REVIEW_ROW.blockHeight,
    maxLines: REVIEW_ROW.maxLines,
  };
}

/** Meaning starts after the fitted english word and ends at {@link reviewTextRight}. */
export function reviewMeaningBox(englishWidth: number): TextBox & { x: number } {
  const width = Math.min(englishWidth, REVIEW_ROW.englishMaxWidth);
  const x = REVIEW_ROW.textX + width + REVIEW_ROW.gap;
  return {
    x,
    fontSize: REVIEW_ROW.fontSize,
    minFontSize: REVIEW_ROW.minFontSize,
    maxWidth: reviewTextRight() - x,
    maxHeight: REVIEW_ROW.blockHeight,
    maxLines: REVIEW_ROW.maxLines,
  };
}

/** Gloss box inside the victory chip. Two lines have to fit here with padding. */
export function resultsGlossBox(): TextBox {
  return {
    fontSize: RESULTS_WORD_CHIP.fontSize,
    minFontSize: RESULTS_WORD_CHIP.minFontSize,
    maxWidth: RESULTS_WORD_CHIP.width - RESULTS_WORD_CHIP.glossX - RESULTS_WORD_CHIP.glossRight,
    maxHeight: RESULTS_WORD_CHIP.height - RESULTS_WORD_CHIP.glossY - RESULTS_WORD_CHIP.glossBottom,
    maxLines: RESULTS_WORD_CHIP.maxLines,
  };
}

export function applyFittedText(
  target: {
    setFontSize(size: string): unknown;
    setText(value: string): unknown;
    setLineSpacing(padding: number): unknown;
    width: number;
    height: number;
  },
  content: string,
  box: TextBox,
): FittedText {
  const measure = (sample: string, fontSize: number) => {
    target.setFontSize(`${fontSize}px`);
    target.setLineSpacing(FITTED_LINE_GAP);
    target.setText(sample);
    return target.width;
  };
  let fitted = fitTextBox(content, box, measure);
  const paint = (next: FittedText) => {
    target.setFontSize(`${next.fontSize}px`);
    target.setLineSpacing(FITTED_LINE_GAP);
    target.setText(next.text);
  };
  paint(fitted);
  while (target.height > box.maxHeight && fitted.fontSize > box.minFontSize) {
    const size = fitted.fontSize - 1;
    fitted = fitTextBox(content, { ...box, fontSize: size }, measure);
    paint(fitted);
    if (fitted.fontSize > size) break;
  }
  return fitted;
}

/** Phaser's basic wrap does not break Chinese. Advanced wrap honors `width`. */
const LINE_START_PUNCT = new Set("，。！？；：、」』）】》".split(""));
const UNBROKEN_WORDS = ["这台电脑", "浏览器"];
const HAN = /\p{Script=Han}/u;

function isHan(char: string): boolean {
  return HAN.test(char);
}

/**
 * Split at Latin words and the phrases that must stay whole.
 * Every other character, including each Han character, is its own token.
 */
function breakTokens(text: string): string[] {
  const tokens: string[] = [];
  let index = 0;
  while (index < text.length) {
    const kept = UNBROKEN_WORDS.find((word) => text.startsWith(word, index));
    if (kept) {
      tokens.push(kept);
      index += kept.length;
      continue;
    }
    const char = text[index] ?? "";
    if (/[A-Za-z0-9]/.test(char)) {
      let word = char;
      index += 1;
      while (index < text.length && /[A-Za-z0-9]/.test(text[index] ?? "")) {
        word += text[index];
        index += 1;
      }
      tokens.push(word);
      continue;
    }
    tokens.push(char);
    index += 1;
  }
  return tokens;
}

/**
 * Same as {@link breakTokens}, except a run of Han characters is one word.
 * A run stops before 这台电脑 or 浏览器 so those phrases stay intact.
 * Wrap breaks at punctuation and at these word boundaries. A word wider than
 * the line is the only case that falls back to characters.
 */
export function cjkTokens(text: string): string[] {
  const tokens: string[] = [];
  let index = 0;
  while (index < text.length) {
    const kept = UNBROKEN_WORDS.find((word) => text.startsWith(word, index));
    if (kept) {
      tokens.push(kept);
      index += kept.length;
      continue;
    }
    const char = text[index] ?? "";
    if (/[A-Za-z0-9]/.test(char)) {
      let word = char;
      index += 1;
      while (index < text.length && /[A-Za-z0-9]/.test(text[index] ?? "")) {
        word += text[index];
        index += 1;
      }
      tokens.push(word);
      continue;
    }
    if (isHan(char)) {
      let word = char;
      index += 1;
      while (index < text.length && isHan(text[index] ?? "") && !UNBROKEN_WORDS.some((kept) => text.startsWith(kept, index))) {
        word += text[index];
        index += 1;
      }
      tokens.push(word);
      continue;
    }
    tokens.push(char);
    index += 1;
  }
  return tokens;
}

/**
 * Wrap Chinese so a line never starts with a fullwidth punctuation mark,
 * and a Han word is not cut unless that word alone is wider than the line.
 * Punctuation stays with the previous word. If that would spill past the width,
 * the whole previous word moves down with the punctuation.
 */
export function wrapCjkText(text: string, maxWidth: number, measure: (sample: string) => number): string {
  const lines: string[] = [];
  let line = "";
  const pending = cjkTokens(text);
  while (pending.length > 0) {
    const token = pending.shift() ?? "";
    if (token === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    if (measure(token) > maxWidth && token.length > 1 && !UNBROKEN_WORDS.includes(token)) {
      const pieces = breakTokens(token);
      if (pieces.length > 1) {
        pending.unshift(...pieces);
        continue;
      }
    }
    const next = line + token;
    if (!(line && measure(next) > maxWidth)) {
      line = next;
      continue;
    }
    if (!LINE_START_PUNCT.has(token)) {
      lines.push(line);
      line = token;
      continue;
    }
    const parts = cjkTokens(line);
    const last = parts.length > 1 ? parts[parts.length - 1] ?? "" : "";
    const rest = last ? parts.slice(0, -1).join("") : "";
    const moved = last + token;
    if (rest && last && !LINE_START_PUNCT.has(last) && measure(rest) <= maxWidth && measure(moved) <= maxWidth) {
      lines.push(rest);
      line = moved;
    } else {
      line = next;
    }
  }
  if (line || lines.length === 0) lines.push(line);
  return lines.join("\n");
}

export function cjkWrap(width: number): {
  width: number;
  useAdvancedWrap: true;
  callback: (
    text: string,
    gameObject?: { context?: { measureText(sample: string): { width: number } }; style?: { fontSize?: string | number } },
  ) => string;
} {
  return {
    width,
    useAdvancedWrap: true,
    callback(text, gameObject) {
      const fontSize = Number.parseFloat(String(gameObject?.style?.fontSize ?? "18")) || 18;
      const measure = (sample: string) => {
        if (gameObject?.context) return gameObject.context.measureText(sample).width;
        let pixels = 0;
        for (const char of sample) pixels += char.charCodeAt(0) <= 0x7e ? fontSize * 0.55 : fontSize;
        return pixels;
      };
      return wrapCjkText(text, width, measure);
    },
  };
}

/**
 * Wardrobe preview only. The chip is 36 logical pixels tall, so a center of 200
 * ends at 218, above the head and the wreath (the wreath sits near y=330).
 */
export const WARDROBE_TITLE_Y = 200;

/** Village reward dialog. The slice is drawn at this size, centered on x/y. */
export const REWARD_DIALOG = { x: 640, y: 230, width: 860, height: 220 } as const;

/** Left of the default toast so the bar stays clear of the boss and both health bars. */
export const ATTACK_HINT_TOAST = { x: 560, y: 420 } as const;

/**
 * Opaque header behind the dialog art. The wood grain has transparent stripes,
 * so the title is painted on this fill (#775036), not on the cream body.
 */
export const DIALOG_HEADER = 0x775036;

export interface RewardDialogChrome {
  top: number;
  titleY: number;
  fillX: number;
  fillY: number;
  fillWidth: number;
  fillHeight: number;
  fillTop: number;
  fillBottom: number;
  /** Bottom of the wood band, before the cream body. */
  headerBottom: number;
}

export function rewardDialogChrome(): RewardDialogChrome {
  const top = REWARD_DIALOG.y - REWARD_DIALOG.height / 2;
  const fillHeight = 40;
  const fillTop = top + 4;
  return {
    top,
    titleY: top + 26,
    fillX: REWARD_DIALOG.x,
    fillY: fillTop + fillHeight / 2,
    fillWidth: REWARD_DIALOG.width - 16,
    fillHeight,
    fillTop,
    fillBottom: fillTop + fillHeight,
    headerBottom: top + 48,
  };
}

/**
 * Locked parent page. The parchment note is the dialog; the password card sits beside it.
 *
 * The canvas is 1280×800 and Phaser.Scale.FIT scales it uniformly, centered.
 * Pass `scale.displaySize.width` (the fitted canvas CSS width), not the raw
 * window width: a short window letterboxes, and the canvas is then narrower
 * than the window.
 *
 * 1024 is the desktop window's minimum content width (`MIN_WIDTH` in
 * desktop/main.mjs). At that fitted width the 420px password card is still
 * 336 CSS pixels wide. Below it, the note is placed above the card so the
 * two regions keep dialog-then-password order and do not overlap.
 */
export const PARENT_GATE_SIDE_BY_SIDE_MIN = 1024;

export const PARENT_GATE_BACK = { width: 160, height: 56 } as const;

const PARENT_GATE_LEFT = 112;
const PARENT_GATE_RIGHT = 1168;
const PARENT_GATE_GAP = 32;
const PARENT_GATE_PIN_W = 420;
/** Matches `#pin-form` min-height. The card can grow; placement shrinks it to stay on the canvas. */
const PARENT_GATE_PIN_H = 520;

export interface ParentGateBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ParentGateLayout {
  mode: "columns" | "stack";
  /** Parchment panel, top-left in game pixels. */
  dialog: ParentGateBox;
  /** Password card, top-left in game pixels. */
  pin: ParentGateBox;
  note: { x: number; y: number; wrap: number };
  /** Center of 返回. */
  back: { x: number; y: number };
}

export function parentGateLayout(canvasDisplayWidth: number): ParentGateLayout {
  const columns = !(canvasDisplayWidth > 0) || canvasDisplayWidth >= PARENT_GATE_SIDE_BY_SIDE_MIN;
  if (columns) {
    const y = 132;
    const dialogW = PARENT_GATE_RIGHT - PARENT_GATE_LEFT - PARENT_GATE_GAP - PARENT_GATE_PIN_W;
    const dialog: ParentGateBox = { x: PARENT_GATE_LEFT, y, w: dialogW, h: 300 };
    const pin: ParentGateBox = {
      x: dialog.x + dialog.w + PARENT_GATE_GAP,
      y,
      w: PARENT_GATE_PIN_W,
      h: PARENT_GATE_PIN_H,
    };
    return {
      mode: "columns",
      dialog,
      pin,
      note: { x: dialog.x + 40, y: dialog.y + 44, wrap: dialog.w - 80 },
      back: {
        x: dialog.x + 40 + PARENT_GATE_BACK.width / 2,
        y: dialog.y + dialog.h - 36 - PARENT_GATE_BACK.height / 2,
      },
    };
  }
  const dialog: ParentGateBox = {
    x: PARENT_GATE_LEFT,
    y: 96,
    w: PARENT_GATE_RIGHT - PARENT_GATE_LEFT,
    h: 144,
  };
  const back = {
    x: dialog.x + dialog.w - 32 - PARENT_GATE_BACK.width / 2,
    y: dialog.y + dialog.h / 2,
  };
  const noteX = dialog.x + 36;
  return {
    mode: "stack",
    dialog,
    pin: {
      x: Math.round((GAME_W - PARENT_GATE_PIN_W) / 2),
      y: dialog.y + dialog.h + 16,
      w: PARENT_GATE_PIN_W,
      h: PARENT_GATE_PIN_H,
    },
    note: { x: noteX, y: dialog.y + 40, wrap: back.x - PARENT_GATE_BACK.width / 2 - 24 - noteX },
    back,
  };
}

export interface PinFormPlacement {
  left: number;
  top: number;
  width: number;
  scale: number;
}

/** Map the password card onto the fitted canvas. Shrink only if the card would pass the bottom margin. */
/** CJK width used by the academy title and chip layout tests. ASCII is a bit narrower. */
/** Map header sits in the panel centered at x=930, width 540. Text starts at 680 and must end by 1200. */
export const MAP_HEADER = {
  textLeft: 680,
  textRight: 1200,
  learnedX: 680,
  masteryX: 860,
  dueX: 1040,
  titleSize: 20,
  subSize: 14,
} as const;

export const MAP_STAGE_PANEL = { x: 1024, y: 450, w: 300, h: 560 } as const;

export interface PanelButtonSpot {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Stack from the bottom of the map panel. Two buttons (one grade entry plus the boss) stay inside. */
export function mapLockedBossButtons(count: number): PanelButtonSpot[] {
  const height = 52;
  const gap = 8;
  const pad = 16;
  const bottom = MAP_STAGE_PANEL.y + MAP_STAGE_PANEL.h / 2;
  const width = MAP_STAGE_PANEL.w - 52;
  const step = height + gap;
  return Array.from({ length: count }, (_, index) => {
    const fromBottom = count - 1 - index;
    return {
      x: MAP_STAGE_PANEL.x,
      y: bottom - pad - height / 2 - fromBottom * step,
      width,
      height,
    };
  });
}

export function spotInsidePanel(spot: PanelButtonSpot, panel = MAP_STAGE_PANEL, pad = 0): boolean {
  const left = panel.x - panel.w / 2 + pad;
  const right = panel.x + panel.w / 2 - pad;
  const top = panel.y - panel.h / 2 + pad;
  const bottom = panel.y + panel.h / 2 - pad;
  return spot.x - spot.width / 2 >= left - 0.01
    && spot.x + spot.width / 2 <= right + 0.01
    && spot.y - spot.height / 2 >= top - 0.01
    && spot.y + spot.height / 2 <= bottom + 0.01;
}

/** Two full-width lines. The named count is line 1. Encouragement and battle progress share line 2. */
export function mapHeaderFits(title: string, sub: string): boolean {
  const width = MAP_HEADER.textRight - MAP_HEADER.textLeft;
  return cjkTextWidth(title, MAP_HEADER.titleSize) <= width
    && cjkTextWidth(sub, MAP_HEADER.subSize) <= width;
}

/** Parent week line starts at 140. The learned count starts at 720 and must stay inside 1140. */
export function parentProgressFits(week: string, learned: string): boolean {
  const weekEnd = 140 + cjkTextWidth(week, 16);
  const learnedEnd = 720 + cjkTextWidth(learned, 16);
  return weekEnd <= 700 && learnedEnd <= 1140;
}

export function cjkTextWidth(text: string, fontSize: number): number {
  let pixels = 0;
  for (const char of text) pixels += char.charCodeAt(0) <= 0x7e ? fontSize * 0.55 : fontSize;
  return pixels;
}

/** Wood plank behind the academy title. warmTitlePlank scales text into width − inset. */
export const LEARN_TITLE_PLANK = { x: 560, y: 48, width: 560, inset: 48, fontSize: 28 } as const;

/**
 * Daily new-word meter on the academy screen.
 * The bar sits under the title plank and above the study panel, which starts at y 170.
 */
export const LEARN_DAY_METER = {
  labelX: 500,
  barX: 690,
  y: 108,
  width: 260,
  hintX: 640,
  hintY: 148,
  hintFont: 20,
} as const;

export function learnTitleScale(textWidth: number, plankWidth = LEARN_TITLE_PLANK.width, inset = LEARN_TITLE_PLANK.inset): number {
  const limit = Math.max(1, plankWidth - inset);
  if (textWidth <= limit) return 1;
  return limit / textWidth;
}

/** Opaque cream plate behind a short academy label. pad keeps the glyphs off the wood stroke. */
export const LEARN_CREAM_PLATE = { padX: 14, padY: 8, radius: 8 } as const;

/** 「请选章」 while the chapter picker is open. The closed gate already sits on a parchment panel. */
export const LEARN_PICK_LABEL = { x: 640, y: 150, fontSize: 22 } as const;

/** Grade line under the chips, for example 「三年级 · 请选章」. */
export const LEARN_DRAFT_LABEL = { x: 640, y: 270, fontSize: 20 } as const;

/** warmChip is 56 tall and centered on LEARN_CHIP_ROW.y. */
export const LEARN_GRADE_CHIP_HEIGHT = 56;

/** First chapter row in the picker. Captioned buttons are 64 tall. */
export const LEARN_CHAPTER_BUTTON = { y: 336, height: 64 } as const;

export function learnReadabilityPlate(
  centerX: number,
  centerY: number,
  textWidth: number,
  textHeight: number,
): { x: number; y: number; w: number; h: number } {
  const w = Math.max(1, textWidth) + LEARN_CREAM_PLATE.padX * 2;
  const h = Math.max(1, textHeight) + LEARN_CREAM_PLATE.padY * 2;
  return { x: centerX - w / 2, y: centerY - h / 2, w, h };
}

export const LEARN_CHIP_ROW = {
  y: 210,
  centerX: 640,
  minWidth: 148,
  maxWidth: 420,
  gap: 12,
  fontSize: 24,
  /** Room for the selected check, so the label stays inside the chip. */
  textInset: 72,
  /** Fits inside the 1280-wide canvas with a margin past the safe frame. */
  rowWidth: 1040,
} as const;

export interface LearnChipPlacement {
  x: number;
  width: number;
  textScale: number;
}

/** Places grade chips on one row. Long labels shrink instead of leaving the chip or the screen. */
export function learnGradeChipRow(labels: readonly string[], measure: (label: string) => number): LearnChipPlacement[] {
  if (labels.length === 0) return [];
  const inset = LEARN_CHIP_ROW.textInset;
  const natural = labels.map((label) => {
    const wanted = measure(label) + inset;
    return Math.min(LEARN_CHIP_ROW.maxWidth, Math.max(LEARN_CHIP_ROW.minWidth, wanted));
  });
  const gaps = LEARN_CHIP_ROW.gap * (labels.length - 1);
  const raw = natural.reduce((sum, width) => sum + width, 0) + gaps;
  const fit = raw > LEARN_CHIP_ROW.rowWidth ? LEARN_CHIP_ROW.rowWidth / raw : 1;
  const widths = natural.map((width) => width * fit);
  const total = widths.reduce((sum, width) => sum + width, 0) + gaps;
  let cursor = LEARN_CHIP_ROW.centerX - total / 2;
  return labels.map((label, index) => {
    const width = widths[index] ?? LEARN_CHIP_ROW.minWidth;
    const inner = Math.max(1, width - inset);
    const text = measure(label);
    const textScale = text > inner ? inner / text : 1;
    const x = cursor + width / 2;
    cursor += width + LEARN_CHIP_ROW.gap;
    return { x, width, textScale };
  });
}

/** Grade chips for the first-pick screen and the parent page. Extra grades shrink onto the same row. */
export function gradeChipRow(count: number, bounds: { left: number; right: number; width: number; gap: number }): { x: number; width: number }[] {
  if (count <= 0) return [];
  const room = Math.max(1, bounds.right - bounds.left);
  const natural = count * bounds.width + (count - 1) * bounds.gap;
  const scale = natural > room ? room / natural : 1;
  const width = bounds.width * scale;
  const gap = bounds.gap * scale;
  const row = count * width + (count - 1) * gap;
  let cursor = bounds.left + (room - row) / 2;
  return Array.from({ length: count }, () => {
    const x = cursor + width / 2;
    cursor += width + gap;
    return { x, width };
  });
}

export function pinFormPlacement(
  canvas: { left: number; top: number; width: number },
  pin: Pick<ParentGateBox, "x" | "y" | "w">,
  formHeight: number,
): PinFormPlacement {
  const raw = canvas.width > 0 ? canvas.width / GAME_W : 1;
  const maxLogical = Math.max(1, GAME_H - 16 - pin.y);
  const fit = formHeight > maxLogical ? maxLogical / formHeight : 1;
  return {
    left: canvas.left + pin.x * raw,
    top: canvas.top + pin.y * raw,
    width: pin.w,
    scale: raw * fit,
  };
}
