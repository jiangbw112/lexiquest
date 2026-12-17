/**
 * 原来：横屏把按钮收成一排米色方块，村子建筑和羊皮纸都不在画面上。
 * 现在：按已审的 v0.2 844×390 逻辑像素排标题、村子、家长密码、衣柜、学堂、年级、建角色、技能、关卡、战斗、结算和考试。
 * 为什么：这是 Bowen 2026-11-26 审过的横屏稿。坐标是建议，安全区不是实机测量。九宫格仍用仓库里的 @2x 切线，不改契约。
 */

import { SKILLS } from "../../src/domain/skills";
import type { GameNode } from "./node";
import type { PhoneBar, PhoneCaption, PhoneChrome, PhoneContext, PhoneHero, PhoneImage, PhoneLayout, PhoneMark, PhonePortrait, PhoneUnit } from "./phone";
import { framePlacementOf } from "./scene";
import { spellHelpCovered, spellInputValue, spellSlotLetters } from "./spell-help";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function scaler(view: { w: number; h: number }) {
  const sx = view.w / 844;
  const sy = view.h / 390;
  return {
    sx,
    sy,
    box(x: number, y: number, w: number, h: number): Box {
      return { x: x * sx, y: y * sy, w: Math.max(1, w * sx), h: Math.max(1, h * sy) };
    },
  };
}

function place(unit: PhoneUnit, box: Box, font: number, center = false): void {
  unit.x = box.x;
  unit.y = box.y;
  unit.w = box.w;
  unit.h = box.h;
  unit.fontPx = font;
  unit.onPaper = true;
  unit.clip = undefined;
  if (center && unit.node.type !== "container") unit.label = "center";
  if (center) unit.suppressFace = true;
  if (unit.text.trim()) unit.lines = [unit.text];
  const list = (unit.node as GameNode & { list?: GameNode[] }).list;
  const text = list?.find((child) => child.type === "text") as (GameNode & { style?: { fontSize?: string } }) | undefined;
  if (text?.style && font > 0) text.style.fontSize = `${font}px`;
}

function write(ctx: PhoneContext, unit: PhoneUnit, x: number, y: number, maxW: number, font: number): number {
  unit.fontPx = font;
  ctx.fitText(unit, Math.max(font, maxW));
  unit.x = x;
  unit.y = y;
  unit.onPaper = true;
  return y + unit.h;
}

function hide(unit: PhoneUnit): void {
  unit.x = 0;
  unit.y = 0;
  unit.w = 0;
  unit.h = 0;
  unit.fontPx = 0;
  unit.lines = [];
  unit.onPaper = true;
  unit.clip = undefined;
}

function ink(unit: PhoneUnit, color = "#3B2A20"): void {
  const paint = (node: GameNode) => {
    const styled = node as GameNode & { style?: { color?: string } };
    if (styled.style) styled.style.color = color;
    const list = (node as GameNode & { list?: GameNode[] }).list;
    if (!list) return;
    for (const child of list) if (child.type === "text") paint(child);
  };
  paint(unit.node);
}

function find(units: PhoneUnit[], text: string): PhoneUnit | undefined {
  return units.find((unit) => unit.text === text) ?? units.find((unit) => unit.text.includes(text));
}

function textWidth(ctx: PhoneContext, text: string, font: number): number {
  if (ctx.measure) return ctx.measure(text, font, "700", "sans-serif");
  let width = 0;
  for (const char of text) width += char.charCodeAt(0) > 255 ? font : font * 0.56;
  return width;
}

function inkWidth(ctx: PhoneContext, text: string, font: number, weight: string, family: string): number {
  if (ctx.measure) return ctx.measure(text, font, weight, family);
  let width = 0;
  for (const char of text) width += char.charCodeAt(0) > 255 ? font : font * 0.56;
  return width;
}

function worldPoint(node: GameNode): { x: number; y: number } {
  let x = node.x;
  let y = node.y;
  let parent = node.parent;
  while (parent) {
    x += parent.x;
    y += parent.y;
    parent = parent.parent;
  }
  return { x, y };
}

/** 第一个角色图层（cls: 开头、非立绘、非考试玩家）。 */
function findActorSheet(scene: PhoneContext["scene"]): GameNode | null {
  let found: GameNode | null = null;
  const visit = (node: GameNode) => {
    const key = (node as GameNode & { texture?: string }).texture ?? "";
    if (!found && key.startsWith("cls:") && !/portrait/i.test(key) && node.name !== "exam:player" && node.parent) found = node;
    const list = (node as GameNode & { list?: GameNode[] }).list;
    if (list) for (const child of list) visit(child);
  };
  for (const node of scene.children.list) visit(node);
  return found;
}

/** 从根到该节点一路乘下来的缩放 —— 父容器链上每一层都要算。 */
function ancestorScale(node: GameNode): number {
  let scale = 1;
  let at: GameNode | null = node;
  while (at) {
    scale *= Math.abs(at.scaleX || 1) || 1;
    at = at.parent;
  }
  return scale;
}

/**
 * 该图层所属图集帧的源画布高度（脚点就在这张画布的底边）。
 * 读不到就返回 null，由调用方退回 512。
 */
function sheetSourceHeight(node: GameNode): number | null {
  const key = (node as GameNode & { texture?: string }).texture ?? "";
  const frame = (node as GameNode & { frame?: string }).frame ?? "";
  const scene = node.scene as { textures?: { get: (key: string) => { data: unknown; missing: boolean } } } | null;
  const entry = key && scene?.textures ? scene.textures.get(key) : null;
  const placed = entry && !entry.missing ? framePlacementOf(entry.data, frame) : null;
  return placed && placed.sourceH > 0 ? placed.sourceH : null;
}

function placeHero(ctx: PhoneContext, footX: number, footY: number, desired: number): PhoneHero | null {
  const sheet = findActorSheet(ctx.scene);
  if (!sheet || !sheet.parent) return null;
  const at = worldPoint(sheet);
  // 原来：只读 heroNode.scaleX（内层容器是 1，真正的 0.425 在再上一层），
  //       并且把源画布高度写死成 512。俯视角色图的源画布是 256×320，
  //       两处合起来让村子主角只有 desired 的 1/4.3 —— 真机上就是一个小点。
  // 现在：缩放沿整条父链累乘，源画布高度从图集帧里读，读不到才退回 512。
  const chain = ancestorScale(sheet);
  const sourceH = sheetSourceHeight(sheet) ?? 512;
  const scale = desired / (sourceH * chain);
  return { scale, ox: footX - scale * at.x, oy: footY - scale * at.y };
}

function frameOf(image: PhoneImage): string {
  return String((image.node as GameNode & { frame?: string }).frame ?? "");
}

function textureOf(image: PhoneImage): string {
  return String((image.node as GameNode & { texture?: string }).texture ?? "");
}

function keepSceneArt(ctx: PhoneContext): void {
  for (const image of ctx.images) {
    const key = textureOf(image);
    const frame = frameOf(image);
    if (key === "logo_title") {
      image.w = 0;
      image.h = 0;
      image.placed = true;
      continue;
    }
    if (key.startsWith("bg_") || image.w >= ctx.view.w * 0.9) {
      image.placed = true;
      continue;
    }
    if (frame === "panel_parchment" || frame === "panel_wood" || frame === "dialog" || frame === "dialog_shadow" || frame === "list_row" || frame.startsWith("list_row")) {
      image.w = 0;
      image.h = 0;
      image.placed = true;
    }
  }
}

function dropUnplaced(ctx: PhoneContext): void {
  for (const image of ctx.images) {
    if (image.placed) continue;
    image.w = 0;
    image.h = 0;
  }
}

function placeImage(image: PhoneImage, box: Box): void {
  image.x = box.x;
  image.y = box.y;
  image.w = box.w;
  image.h = box.h;
  image.placed = true;
}

/**
 * 章节 boss 在战斗里的落位。
 * 原来：layoutBattle 只摆 /monster|enemy|pawn|spirit/ 这几类图，boss 的图集键是 boss_<章节>_<姿势>，
 *       一个都没匹配上，dropUnplaced 就把它的宽高清成 0 —— 真机上敌人整只消失，只剩底图和血条。
 * 现在：按裁块宽高比给一个高度，脚底压在敌方脚点上，水平居中；比例读不到时退回 1:1。
 */
function bossBox(image: PhoneImage, s: ReturnType<typeof scaler>, footY: number, centerX: number, height: number): Box {
  const node = image.node as GameNode & { texture?: string; frame?: string; scene?: unknown };
  const scene = node.scene as { textures?: { get: (key: string) => { data: unknown; missing: boolean } } } | null;
  const entry = node.texture && scene?.textures ? scene.textures.get(node.texture) : null;
  const placed = entry && !entry.missing ? framePlacementOf(entry.data, node.frame ?? "") : null;
  const aspect = placed && placed.trimW > 0 && placed.trimH > 0 ? placed.trimW / placed.trimH : 1;
  const h = Math.max(1, height * s.sy);
  const w = Math.max(1, h * aspect);
  return { x: centerX * s.sx - w / 2, y: footY * s.sy - h, w, h };
}

function blankFullScreen(ctx: PhoneContext, except: PhoneUnit | null): void {
  for (const unit of ctx.units) {
    if (unit === except || unit.onPaper) continue;
    if (!unit.interactive || unit.text.trim()) continue;
    if (unit.design.w >= 900 || unit.design.h >= 600) hide(unit);
  }
}

function layoutTitle(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const brand = ctx.units.find((unit) => unit.text === "词境练习家");
  const sub = ctx.units.find((unit) => unit.text === "LexiQuest");
  const tag = ctx.units.find((unit) => unit.text.includes("认识单词"));
  const cont = ctx.units.find((unit) => unit.interactive && unit.text.includes("继续"));
  const again = ctx.units.find((unit) => unit.interactive && unit.text.includes("重新开始"));
  const swap = ctx.units.find((unit) => unit.interactive && unit.text === "换角色");
  if (brand) place(brand, s.box(318, 46, 300, 32), 0);
  if (sub) place(sub, s.box(318, 82, 300, 20), 0);
  if (tag) {
    ink(tag);
    place(tag, s.box(232, 136, 380, 28), 14);
  }
  if (cont) place(cont, s.box(222, 300, 168, 48), 17);
  if (again) place(again, s.box(398, 300, 168, 48), 17);
  if (swap) place(swap, s.box(574, 300, 140, 48), 17);
  const plaque = s.box(318, 40, 300, 92);
  for (const image of ctx.images) {
    if (textureOf(image).includes("logo_lexiquest")) placeImage(image, plaque);
  }
  const foot = s.box(158, 336, 0, 0);
  return {
    hero: placeHero(ctx, foot.x, foot.y, 200 * s.sy),
    skipMasks: true,
    chrome,
    logo: s.box(318, 40, 300, 92),
  };
}

const VILLAGE: Array<[string, number, number]> = [
  ["学堂", 168, 78],
  ["对战", 372, 28],
  ["给家长", 598, 72],
  ["词卡册", 96, 168],
  ["复习桌", 640, 156],
  ["技能", 150, 248],
  ["衣柜", 372, 258],
  ["同机练习", 560, 236],
];

const HUD_INK = "#3B2A20";
const HUD_TEAL = "#1F6F64";
const HUD_MUTED = "#46363A";
const HUD_BODY = '"Noto Sans SC", "WenQuanYi Micro Hei", "PingFang SC", sans-serif';
const HUD_TITLE = '"ZCOOL KuaiLe", "Noto Sans SC", sans-serif';

function pushSheet(chrome: PhoneChrome[], box: Box, padX: number, padY: number): void {
  chrome.push({ frame: "panel_wood", box, sourceHalf: true });
  chrome.push({
    frame: "panel_parchment",
    box: { x: box.x + padX, y: box.y + padY, w: Math.max(1, box.w - padX * 2), h: Math.max(1, box.h - padY * 2) },
    sourceHalf: true,
  });
}

/** Opaque cream chip. Marks paint after chrome, so the box must stay off plaques, borders, and buttons. */
function creamWell(marks: PhoneMark[], box: Box, radius = 8): void {
  marks.push({
    kind: "well",
    x: box.x,
    y: box.y,
    w: Math.max(1, box.w),
    h: Math.max(1, box.h),
    radius,
    fill: CREAM,
    stroke: WOOD,
    strokeWidth: 2,
  });
}

function castLine(unit: PhoneUnit, text: string, family: string, size: number, weight: string, color: string): void {
  unit.text = text;
  unit.lines = [text];
  unit.fontPx = size;
  unit.weight = weight;
  unit.family = family;
  face(unit, family, color, weight);
  const node = unit.node as GameNode & { style?: { fontSize?: string } };
  if (node.style) node.style.fontSize = `${size}px`;
}

function pinLine(ctx: PhoneContext, unit: PhoneUnit, x: number, originY: number, size: number): void {
  const sample = unit.lines[0] || unit.text;
  const width = ctx.measure ? ctx.measure(sample, size, unit.weight, unit.family) : textWidth(ctx, sample, size);
  unit.x = x;
  unit.y = originY - size / 2;
  unit.w = Math.max(size, Math.ceil(width) + 2);
  unit.h = size + 2;
  unit.onPaper = true;
}

function captionLine(ctx: PhoneContext, text: string, x: number, originY: number, size: number, color: string, family: string, weight: string): PhoneCaption {
  const width = ctx.measure ? ctx.measure(text, size, weight, family) : textWidth(ctx, text, size);
  return {
    text,
    x,
    y: originY - size / 2,
    w: Math.max(size, Math.ceil(width)),
    h: size,
    color,
    font: size,
    family,
    weight,
  };
}

/** The live goal sentence keeps every character. 「今日目标」 starts the teal run when it is not already the first clause. */
function splitGoal(text: string): { status: string; goal: string } {
  const at = text.indexOf("今日目标");
  if (at > 0) return { status: text.slice(0, at).trim(), goal: text.slice(at).trim() };
  return { status: "", goal: text.trim() };
}

function layoutVillage(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const padX = 8 * s.sx;
  const padY = 8 * s.sy;
  // 三行官方句子写在同一块木框羊皮纸上。牌面盖住学堂屋顶尖，名称牌仍在牌下。
  pushSheet(chrome, s.box(56, 16, 308, 84), padX, padY);
  const lines = ctx.units.filter((unit) => !unit.interactive && unit.text.trim()).sort((a, b) => a.designY - b.designY);
  const title = lines.find((unit) => unit.text.includes("·") && /已学\s*\d+\//.test(unit.text));
  const goal = lines.find((unit) => unit !== title && (unit.text.includes("累计完成") || unit.text.includes("今日目标") || unit.text.includes("也算完成")));
  const captions: PhoneCaption[] = [];
  const textX = s.box(80, 0, 0, 0).x;
  if (title) {
    castLine(title, title.text, HUD_BODY, 15, "600", HUD_INK);
    pinLine(ctx, title, textX, s.box(0, 37, 0, 0).y, 15);
  }
  if (goal) {
    const parts = splitGoal(goal.text);
    if (parts.status) {
      castLine(goal, parts.status, HUD_BODY, 14, "500", HUD_INK);
      pinLine(ctx, goal, textX, s.box(0, 55, 0, 0).y, 14);
      captions.push(captionLine(ctx, parts.goal, textX, s.box(0, 73, 0, 0).y, 14, HUD_TEAL, HUD_BODY, "600"));
    } else {
      castLine(goal, parts.goal, HUD_BODY, 14, "600", HUD_TEAL);
      pinLine(ctx, goal, textX, s.box(0, 55, 0, 0).y, 14);
    }
  }
  for (const line of lines) {
    if (line !== title && line !== goal) hide(line);
  }
  const swap = ctx.units.find((unit) => unit.interactive && unit.text === "换角色");
  if (swap) place(swap, s.box(592, 16, 140, 48), 17);
  // 通关后才出现的「回顾结局」不在 VILLAGE 表里，不排就会按设计坐标浮在技能牌上。
  // 桌面在右上角，手机右上是换角色，所以挨着它左边放一颗小按钮。
  const review = ctx.units.find((unit) => unit.interactive && unit.text === "回顾结局");
  if (review) place(review, s.box(492, 16, 92, 48), 14, true);
  for (const [label, x, y0] of VILLAGE) {
    const unit = ctx.units.find((item) => item.interactive && item.text === label);
    if (!unit) continue;
    place(unit, s.box(x, y0, 112, 104), 14);
    unit.label = "sign";
    face(unit, HUD_TITLE, HUD_INK, "");
  }
  const foot = s.box(430, 214, 0, 0);
  return { hero: placeHero(ctx, foot.x, foot.y, 86 * s.sy), skipMasks: true, chrome, captions };
}

function layoutGuide(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const pins = ctx.units.filter((unit) => String(unit.node.name || "").startsWith("pin:"));
  const unlocked = ctx.units.some((unit) => unit.text.includes("学习进度"));
  const back = ctx.units.find((unit) => unit.interactive && (unit.text === "返回" || unit.text.startsWith("返回")));
  if (!pins.length || unlocked) {
    if (back) place(back, s.box(56, 16, 100, 44), 16);
    const actions = ctx.units.filter((unit) => unit.interactive && unit !== back && unit.text.trim());
    const rowH = s.box(0, 0, 0, 44).h;
    const gap = 8 * s.sx;
    const widths = actions.map((action) => Math.max(s.box(0, 0, 88, 0).w, Math.min(s.box(0, 0, 160, 0).w, textWidth(ctx, action.text, 16) + 28 * s.sx)));
    const maxW = ctx.view.w - s.box(56, 0, 0, 0).x - 8;
    let rows = 1;
    let used = 0;
    for (const width of widths) {
      if (used > 0 && used + width > maxW) {
        rows += 1;
        used = 0;
      }
      used += width + gap;
    }
    const barH = rows * rowH + Math.max(0, rows - 1) * 8 * s.sy;
    let x = s.box(56, 0, 0, 0).x;
    let y = ctx.view.h - 8 - barH;
    actions.forEach((action, index) => {
      const width = widths[index] ?? s.box(0, 0, 100, 0).w;
      if (x > s.box(56, 0, 0, 0).x && x + width > ctx.view.w - 8) {
        x = s.box(56, 0, 0, 0).x;
        y += rowH + 8 * s.sy;
      }
      place(action, { x, y, w: width, h: rowH }, 16);
      x += width + gap;
    });
    const sheet = { x: s.box(56, 0, 0, 0).x, y: s.box(0, 68, 0, 0).y, w: s.box(0, 0, 732, 0).w, h: Math.max(rowH, y - s.box(0, 80, 0, 0).y) };
    chrome.push({ frame: "panel_parchment", box: sheet });
    let textY = sheet.y + 16 * s.sy;
    const textLimit = y - 8;
    for (const unit of ctx.units.filter((item) => !item.interactive && item.text.trim() && !item.onPaper).sort((a, b) => a.designY - b.designY)) {
      if (textY + 14 > textLimit) break;
      ink(unit);
      const next = write(ctx, unit, sheet.x + 24 * s.sx, textY, sheet.w - 48 * s.sx, 14);
      if (next > textLimit) {
        hide(unit);
        break;
      }
      textY = next + 4 * s.sy;
    }
    return { hero: null, skipMasks: true, chrome };
  }
  const panel = s.box(152, 27, 540, 336);
  chrome.push({ frame: "panel_wood", box: panel });
  chrome.push({ frame: "panel_parchment", box: s.box(164, 39, 516, 312) });
  const title = pins.find((unit) => unit.node.name === "pin:title") ?? ctx.units.find((unit) => unit.text === "给家长");
  const dots = pins.find((unit) => unit.node.name === "pin:first");
  const hint = pins.find((unit) => unit.node.name === "pin:hint");
  const error = pins.find((unit) => unit.node.name === "pin:error");
  const again = pins.find((unit) => unit.node.name === "pin:again");
  if (again && !again.text.trim()) hide(again);
  const slots = [0, 1, 2, 3]
    .map((index) => pins.find((unit) => unit.node.name === `pin:slot:${index}`))
    .filter((unit): unit is PhoneUnit => Boolean(unit));
  const reenter = Boolean(title && title.text.startsWith("再输入一次"));
  let y = s.box(0, 46, 0, 0).y;
  const sceneTitle = ctx.units.find((unit) => !unit.interactive && unit.text === "给家长" && unit.node.name !== "pin:title");
  if (reenter && title) {
    if (sceneTitle) hide(sceneTitle);
    ink(title);
    y = write(ctx, title, s.box(176, 0, 0, 0).x, y, s.box(0, 0, 280, 0).w, 22) + 8 * s.sy;
  } else {
    if (sceneTitle) {
      ink(sceneTitle);
      y = write(ctx, sceneTitle, s.box(176, 0, 0, 0).x, y, s.box(0, 0, 240, 0).w, 22) + 8 * s.sy;
    }
    if (title && title !== sceneTitle) {
      ink(title);
      y = write(ctx, title, s.box(176, 0, 0, 0).x, y, s.box(0, 0, 250, 0).w, 14) + 8 * s.sy;
    }
  }
  const field = s.box(176, 0, 200, 48);
  field.y = y;
  if (slots.length === 4) {
    if (dots) hide(dots);
    chrome.push({ frame: "input_normal", box: field });
    const slotW = field.w / slots.length;
    slots.forEach((slot, index) => {
      // 四个槽位原来首尾相接（间距 0），各内缩 4 给相邻圆点留出 8。
      const box = { x: field.x + index * slotW + 4, y: field.y, w: slotW - 8, h: field.h };
      ink(slot);
      place(slot, box, 18, true);
    });
  } else {
    chrome.push({ frame: "input_normal", box: field });
    if (dots) {
      ink(dots);
      place(dots, field, 18, true);
    }
  }
  y = field.y + field.h + 8 * s.sy;
  if (hint && hint.text.trim()) {
    ink(hint, "#61402D");
    y = write(ctx, hint, s.box(176, 0, 0, 0).x, y, s.box(0, 0, 250, 0).w, 14) + 8 * s.sy;
  }
  if (error && error.text.trim()) {
    ink(error, "#A9432B");
    write(ctx, error, s.box(176, 0, 0, 0).x, y, s.box(0, 0, 250, 0).w, 14);
  }
  const note = ctx.units.find((unit) => !unit.interactive && unit.text.includes("不是安全登录"));
  if (note) {
    ink(note);
    write(ctx, note, s.box(176, 0, 0, 0).x, s.box(0, 210, 0, 0).y, s.box(0, 0, 250, 0).w, 14);
  }
  if (back) {
    if (back.text === "返回" || back.text.startsWith("返回")) {
      back.text = "取消";
      back.lines = ["取消"];
    }
    place(back, s.box(176, 300, 100, 44), 16);
  }
  const pad = s.box(452, 70, 224, 216);
  const key = (text: string) => pins.find((unit) => unit.interactive && unit.text === text);
  const digit = s.box(0, 0, 48, 48);
  const gap = 8 * s.sx;
  const rowW = digit.w * 3 + gap * 2;
  const originX = pad.x + (pad.w - rowW) / 2;
  for (let n = 1; n <= 9; n += 1) {
    const unit = key(String(n));
    if (!unit) continue;
    const col = (n - 1) % 3;
    const row = Math.floor((n - 1) / 3);
    place(unit, { x: originX + col * (digit.w + gap), y: pad.y + row * (digit.h + 8 * s.sy), w: digit.w, h: digit.h }, 20);
    chrome.push({ frame: "btn_secondary_normal", box: { x: unit.x, y: unit.y, w: unit.w, h: unit.h } });
  }
  const bottomY = pad.y + 3 * (digit.h + 8 * s.sy);
  const wide = s.box(0, 0, 80, 48);
  const zero = key("0");
  const clear = key("清除");
  const ok = key("确认");
  if (clear) {
    place(clear, { x: pad.x, y: bottomY, w: wide.w, h: digit.h }, 16);
    chrome.push({ frame: "btn_secondary_normal", box: { x: clear.x, y: clear.y, w: clear.w, h: clear.h } });
  }
  if (zero) {
    place(zero, { x: pad.x + (pad.w - digit.w) / 2, y: bottomY, w: digit.w, h: digit.h }, 20);
    chrome.push({ frame: "btn_secondary_normal", box: { x: zero.x, y: zero.y, w: zero.w, h: zero.h } });
  }
  if (ok) {
    const box = { x: pad.x + pad.w - wide.w, y: bottomY, w: wide.w, h: digit.h };
    place(ok, box, 16, true);
    ink(ok, "#FFF4DC");
    chrome.push({ frame: "btn_action_teal_normal", box });
  }
  for (const unit of pins) if (!unit.onPaper) hide(unit);
  for (const unit of ctx.units) {
    if (!unit.onPaper && !unit.interactive && unit.text.trim()) hide(unit);
  }
  return { hero: null, skipMasks: true, chrome };
}

/**
 * 衣柜：桌面是「可滚动的一列槽位 + 右边穿衣镜」，手机上把槽位改成卡片列表。
 * 每张卡：左边一格装备符号，右边名字加说明，最右是「穿着」或「只给战士」。
 * 原来这一页落到文字堆，行与行之间只剩一行字，看不出哪一行能点、哪一行穿着在身上。
 */
function layoutWardrobe(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const marks: PhoneMark[] = [];
  const captions: PhoneCaption[] = [];
  const icons: PhoneImage[] = [];
  const back = ctx.units.find((unit) => unit.interactive && unit.text.startsWith("返回"));
  const title = ctx.units.find((unit) => unit.text === "衣柜");
  if (back) {
    face(back, FONT_TITLE, INK, "");
    place(back, s.box(48, 12, 92, 44), 14, true);
    chrome.push({ frame: "btn_secondary_normal", box: s.box(48, 12, 92, 44) });
  }
  chrome.push({ frame: "panel_wood", box: s.box(158, 10, 150, 46) });
  if (title) {
    castLine(title, "衣柜", FONT_TITLE, 20, "", INK);
    place(title, s.box(158, 10, 150, 46), 20, true);
  }
  // 三句说明并成两行，垫在标题右边的奶油纸上。纸片停在木牌和衣柜面板之间，字不贴描边。
  const notes = ctx.units.filter((unit) => !unit.interactive && /花环|村子只见|这身衣服/.test(unit.text));
  const noteLine1 = "花环戴在帽外，战士只藏羽饰。";
  const noteLine2 = notes[2] ? "村子只见花环；这身衣服先给战士换。" : "村子只见花环。";
  const noteFont = 14;
  const noteLeft = s.box(316, 0, 0, 0).x;
  const noteRight = s.box(590, 0, 0, 0).x;
  const noteWidest = Math.max(inkWidth(ctx, noteLine1, noteFont, "", FONT_BODY), inkWidth(ctx, noteLine2, noteFont, "", FONT_BODY));
  let notePadX = 12 * s.sx;
  if (noteWidest + notePadX * 2 > noteRight - noteLeft) notePadX = 8 * s.sx;
  const notePadY = 8 * s.sy;
  const noteLineH = 18 * s.sy;
  const noteChip = {
    x: noteLeft,
    y: s.box(0, 4, 0, 0).y,
    w: Math.min(noteRight - noteLeft, noteWidest + notePadX * 2),
    h: notePadY * 2 + noteLineH * 2,
  };
  if (notes.length) creamWell(marks, noteChip, 8 * Math.min(s.sx, s.sy));
  const firstNote = notes[0];
  if (firstNote) {
    castLine(firstNote, noteLine1, FONT_BODY, noteFont, "", NOTE);
    write(ctx, firstNote, noteChip.x + notePadX, noteChip.y + notePadY, Math.max(noteFont, noteChip.w - notePadX * 2), noteFont);
  }
  const secondNote = notes[1];
  if (secondNote) {
    castLine(secondNote, noteLine2, FONT_BODY, noteFont, "", NOTE);
    write(ctx, secondNote, noteChip.x + notePadX, noteChip.y + notePadY + noteLineH, Math.max(noteFont, noteChip.w - notePadX * 2), noteFont);
  }
  for (const extra of notes.slice(2)) hide(extra);

  const sheet = s.box(48, 60, 508, 310);
  pushSheet(chrome, sheet, 10, 8);
  const heading = ctx.units.find((unit) => !unit.interactive && unit.text.includes("已有装备"));
  if (heading) {
    // 写在面板内边框下面、装备卡片上面的空白羊皮纸上，不再骑在上沿。
    castLine(heading, "已有装备", FONT_BODY, 16, "700", INK);
    write(ctx, heading, s.box(76, 92, 0, 0).x, s.box(0, 92, 0, 0).y, s.box(0, 0, 200, 0).w, 16);
  }

  // 槽位本体是空文字的容器，名字和说明是它的兄弟节点，只能按世界坐标归到最近的一行。
  // 注意：身上正穿着的那一行点不动（默认衣服不能再脱），它根本不是热区单位。
  // 所以行要从场景树上认，不能从热区单位里认，否则穿着的那一行会整行消失。
  const rowNodes: GameNode[] = [];
  eachSceneNode(ctx.scene, (node) => {
    if (String(node.name || "").startsWith("wardrobe:")) rowNodes.push(node);
  });
  rowNodes.sort((a, b) => worldPoint(a).y - worldPoint(b).y);
  // 穿着中只有 icon_check 这一张图会显示；桌面把这个记号画在行首圆框里。
  const checks = sceneImages(ctx.scene, "icon_check").map((node) => worldPoint(node));
  const loose = ctx.units.filter((unit) => !unit.interactive && unit !== title && unit !== heading && !notes.includes(unit) && unit.text.trim());
  const rows = rowNodes.map((node) => {
    const hit = ctx.units.find((unit) => unit.node === node);
    const center = worldPoint(node);
    const mine = loose
      .filter((unit) => Math.abs(worldPoint(unit.node).y - center.y) < 44)
      .sort((a, b) => a.design.y - b.design.y || worldPoint(a.node).x - worldPoint(b.node).x);
    const mark = mine.find((unit) => /^[整背饰头装]$/.test(unit.text.trim()));
    const rest = mine.filter((unit) => unit !== mark);
    const wornUnit = rest.find((unit) => unit.text.trim() === "穿着");
    const lock = rest.find((unit) => unit.text.includes("只给战士"));
    const words = rest.filter((unit) => unit !== wornUnit && unit !== lock);
    return {
      node,
      hit,
      mark,
      name: words[0],
      note: words[1],
      worn: wornUnit,
      lock,
      equipped: checks.some((point) => Math.abs(point.y - center.y) < 44),
    };
  });
  const titleButtons = ctx.units.filter((unit) => unit.interactive && (unit.text.startsWith("戴 ") || unit.text === "卸下称号"));
  const emptyTitles = ctx.units.find((unit) => !unit.interactive && unit.text.includes("还没有称号"));
  const titleStrip = titleButtons.length > 0 || Boolean(emptyTitles);
  const cap = titleStrip ? 3 : 4;
  const shown = Math.min(rows.length, cap);
  // 单张卡整张下移到内边框下方（顶 116、高 56）。多张卡再把行高压到称号按钮上方，仍留 8 的间距。
  const cardTop = 116;
  const cardGap = 8;
  const cardLimit = titleStrip ? 282 - cardGap : 360;
  let rowH = 56;
  let stride = rowH + cardGap;
  if (shown > 1) {
    const room = cardLimit - cardTop;
    const natural = (shown - 1) * stride + rowH;
    if (natural > room) {
      rowH = Math.max(44, Math.floor((room - cardGap * (shown - 1)) / shown));
      stride = rowH + cardGap;
    }
  }
  rows.slice(0, cap).forEach((row, index) => {
    const box = s.box(66, cardTop + index * stride, 472, rowH);
    marks.push({ kind: "well", x: box.x, y: box.y, w: box.w, h: box.h, radius: 12 * Math.min(s.sx, s.sy), fill: "#F7E8CB", stroke: WOOD, strokeWidth: Math.max(2, 2 * Math.min(s.sx, s.sy)) });
    const iconSize = Math.min(40 * s.sy, Math.max(28 * s.sy, box.h - 8 * s.sy));
    const chip = { x: box.x + 8 * s.sx, y: box.y + Math.max(4 * s.sy, (box.h - iconSize) / 2), w: iconSize, h: iconSize };
    marks.push({ kind: "well", x: chip.x, y: chip.y, w: chip.w, h: chip.h, radius: 10 * Math.min(s.sx, s.sy), fill: "#EAD8BD", stroke: WOOD, strokeWidth: Math.max(2, 1.5 * Math.min(s.sx, s.sy)) });
    const id = String(row.node.name || "").slice("wardrobe:".length);
    // Same frame string as equipIconFrame: equip_{id}, including hyphenated ids.
    const icon = equipIconBlit(sceneImages(ctx.scene, `equip_${id}`)[0], chip);
    if (icon) {
      icons.push(icon);
      if (row.mark) hide(row.mark);
    } else if (row.mark) {
      face(row.mark, FONT_TITLE, NOTE, "");
      place(row.mark, chip, 19, true);
    }
    const textX = chip.x + chip.w + 12 * s.sx;
    if (row.name) {
      face(row.name, FONT_TITLE, INK, "");
      place(row.name, { x: textX, y: box.y + 4 * s.sy, w: 250 * s.sx, h: 22 * s.sy }, 17);
    }
    if (row.note) {
      face(row.note, FONT_BODY, MUTED, "");
      write(ctx, row.note, textX, box.y + Math.min(34 * s.sy, box.h - 16 * s.sy), 268 * s.sx, 14);
    }
    if (row.lock) {
      face(row.lock, FONT_BODY, MUTED, "");
      const width = inkWidth(ctx, "只给战士", 14, "", FONT_BODY);
      place(row.lock, { x: box.x + box.w - 12 * s.sx - width, y: box.y + 18 * s.sy, w: width + 2, h: 20 * s.sy }, 14);
    } else if (row.equipped) {
      const pillH = Math.min(40 * s.sy, Math.max(36 * s.sy, box.h - 8 * s.sy));
      const pill = { x: box.x + box.w - 88 * s.sx, y: box.y + (box.h - pillH) / 2, w: 78 * s.sx, h: pillH };
      // 卡片的底色是 marks 画的，marks 在 chrome 之后落地；不标 over 的话这枚青绿药丸会被卡片盖住。
      chrome.push({ frame: "btn_action_teal_normal", box: pill, layer: "over" });
      const worn = row.worn;
      if (worn) {
        face(worn, FONT_BODY, "#FFF4DC", "700");
        place(worn, pill, 14, true);
      } else {
        // 斗篷这类自带外观的衣服没有「穿着」文案，桌面只画了勾。这里补一颗同款奶白字。
        captions.push({
          text: "穿着",
          x: pill.x,
          y: pill.y + (pill.h - 14 * s.sy) / 2,
          w: pill.w,
          h: 14 * s.sy,
          color: "#FFF4DC",
          font: 14,
          family: FONT_BODY,
          weight: "700",
        });
      }
    }
    // 整行都是热区：槽位本体在桌面就是 680×88 的透明块，手机上按卡片尺寸铺开。
    if (row.hit) {
      row.hit.suppressFace = true;
      place(row.hit, box, 0);
    }
  });
  for (const row of rows.slice(cap)) {
    if (row.hit) hide(row.hit);
    for (const unit of [row.mark, row.name, row.note, row.worn, row.lock]) if (unit) hide(unit);
  }
  if (rows.length === 0) {
    const empty = ctx.units.find((unit) => !unit.interactive && unit.text.includes("还没得到"));
    if (empty) {
      face(empty, FONT_BODY, MUTED, "");
      write(ctx, empty, s.box(80, 110, 0, 0).x, s.box(0, 110, 0, 0).y, s.box(0, 0, 300, 0).w, 15);
    }
  }
  if (rows.length > cap) {
    // 手机一屏只放得下 cap 行，多出来的衣服在右下角报个数，而不是静默消失。
    captions.push({
      text: `还有 ${rows.length - cap} 件`,
      x: s.box(360, 0, 0, 0).x,
      y: s.box(0, 300, 0, 0).y,
      w: s.box(0, 0, 150, 0).w,
      h: s.box(0, 0, 0, 16).h,
      color: MUTED,
      font: 14,
      family: FONT_BODY,
      weight: "",
    });
  }
  // 称号：桌面在列表下面单开一段。手机上压成列表底部一条，只在有称号时占一行。
  const titleLabel = ctx.units.find((unit) => !unit.interactive && unit.text.includes("一次只戴一个"));
  if (titleLabel) {
    castLine(titleLabel, "称号：一次只戴一个。", FONT_BODY, 14, "", NOTE);
    write(ctx, titleLabel, s.box(66, 294, 0, 0).x, s.box(0, 294, 0, 0).y, s.box(0, 0, 220, 0).w, 14);
  }
  titleButtons.slice(0, 2).forEach((unit, index) => {
    const box = s.box(292 + index * 124, 282, 116, 44);
    face(unit, FONT_BODY, unit.text === "卸下称号" ? INK : "#FFF4DC", "700");
    place(unit, box, 14, true);
    chrome.push({ frame: unit.text === "卸下称号" ? "btn_secondary_normal" : "btn_action_teal_normal", box });
  });
  if (emptyTitles && titleButtons.length === 0) {
    face(emptyTitles, FONT_BODY, MUTED, "");
    write(ctx, emptyTitles, s.box(292, 300, 0, 0).x, s.box(0, 300, 0, 0).y, s.box(0, 0, 240, 0).w, 14);
  }

  for (const image of ctx.images) {
    const frame = frameOf(image);
    if (frame.includes("wardrobe_arch")) placeImage(image, s.box(596, 28, 180, 270));
    else if (frame.includes("wardrobe_stage")) placeImage(image, s.box(592, 288, 188, 70));
  }
  const foot = s.box(686, 286, 0, 0);
  return { hero: placeHero(ctx, foot.x, foot.y, 168 * s.sy), skipMasks: true, chrome, marks, captions, icons };
}

function equipIconBlit(node: GameNode | undefined, box: Box): PhoneImage | null {
  if (!node) return null;
  const art = node as GameNode & { texture?: string; frame?: string };
  const host = node.scene as {
    textures?: {
      get: (key: string) => {
        missing?: boolean;
        image?: string;
        packed?: string;
        frameRect?: (frame: string) => { x: number; y: number; w: number; h: number } | null;
      };
    };
  };
  const texture = art.texture ? host.textures?.get(art.texture) : undefined;
  const rect = texture && !texture.missing && art.frame ? texture.frameRect?.(art.frame) : null;
  if (!texture || !rect || rect.w <= 0 || rect.h <= 0) return null;
  return {
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    node,
    placed: true,
    url: texture.image ?? "",
    packed: texture.packed ?? "",
    sx: rect.x,
    sy: rect.y,
    sw: rect.w,
    sh: rect.h,
    alpha: node.alpha,
    rotation: node.rotation,
    flipX: node.flipX,
    tint: node.tint,
  };
}

function atlasHasFrame(scene: PhoneContext["scene"], key: string, frame: string): boolean {
  const host = scene as PhoneContext["scene"] & {
    textures?: { get: (name: string) => { missing?: boolean; frameRect?: (frame: string) => { w?: number } | null } };
  };
  const texture = host.textures?.get(key);
  if (!texture || texture.missing || !texture.frameRect) return false;
  const rect = texture.frameRect(frame);
  return Boolean(rect && (rect.w ?? 0) > 0);
}

function eachSceneNode(scene: PhoneContext["scene"], visit: (node: GameNode) => void): void {
  const walk = (node: GameNode) => {
    if (node.visible === false) return;
    visit(node);
    const list = (node as GameNode & { list?: GameNode[] }).list;
    if (list) for (const child of list) walk(child);
  };
  for (const node of scene.children.list) walk(node);
}

/** 场景里所有可见的某一张图。衣柜的行框带遮罩，这些图不会进 ctx.images。 */
function sceneImages(scene: PhoneContext["scene"], frame: string): GameNode[] {
  const out: GameNode[] = [];
  eachSceneNode(scene, (node) => {
    const art = node as GameNode & { frame?: string };
    if ((node.type === "image" || node.type === "sprite") && String(art.frame ?? "") === frame) out.push(node);
  });
  return out;
}

const SKILL_NAMES = new Set(SKILLS.map((skill) => skill.name));

function skillIconImage(image: PhoneImage): boolean {
  return frameOf(image).startsWith("skill_") || textureOf(image) === "atlas_skills";
}

function layoutSkills(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const marks: PhoneMark[] = [];
  const back = ctx.units.find((unit) => unit.interactive && unit.text.startsWith("返回"));
  const job = ctx.units.find((unit) => unit.interactive && unit.text === "换职业");
  const title = ctx.units.find((unit) => unit.text === "技能卡" || unit.text.startsWith("技能卡"));
  const rule = ctx.units.find((unit) => unit.text.includes("最多带"));
  const hint = ctx.units.find((unit) => unit.text.includes("卡组分开存"));
  if (back) place(back, s.box(56, 16, 100, 44), 16);
  if (title) {
    ink(title);
    place(title, s.box(168, 18, 140, 36), 20);
  }
  const titlePlaque = s.box(160, 14, 150, 44);
  chrome.push({ frame: "panel_wood", box: titlePlaque });
  if (rule) {
    // 桌面这句有 46 个字。手机上压成一句 14 号，垫在标题木牌右边的奶油纸上，不压木牌和卡片。
    const short = "技能卡不绑定单词，最多带 3 张；答错时效果只有一半。";
    if (rule.text !== short) castLine(rule, short, FONT_BODY, 14, "", "#46363A");
    ink(rule, "#46363A");
    write(ctx, rule, s.box(330, 0, 0, 0).x, s.box(0, 22, 0, 0).y, s.box(0, 0, 448, 0).w, 14);
    const padX = 12 * s.sx;
    const padY = 8 * s.sy;
    creamWell(marks, { x: rule.x - padX, y: rule.y - padY, w: rule.w + padX * 2, h: rule.h + padY * 2 }, 8 * Math.min(s.sx, s.sy));
  }
  const captions: PhoneCaption[] = [];
  const toggles = ctx.units.filter((unit) => unit.interactive && (unit.text === "卸下" || unit.text === "装备" || unit.text === "已装备" || unit.text === "未装备"));
  const usedToggles = new Set<PhoneUnit>();
  const texts = ctx.units.filter((unit) => !unit.interactive && unit.text.trim() && unit !== title && unit !== rule && unit !== hint).sort((a, b) => a.designY - b.designY || a.designX - b.designX);
  const used = new Set<PhoneUnit>();
  // 六个职业的技能名都在目录里。写死战士四张时，其他职业对不上名字，卡片、字和按钮会被藏掉。
  const names = texts.filter((unit) => SKILL_NAMES.has(unit.text));
  names.forEach((name, index) => {
    used.add(name);
    const desc = texts.find((unit) => !used.has(unit) && !unit.text.startsWith("★") && unit.text.length > 4 && unit.designY >= name.designY - 8 && unit.designY <= name.designY + 90);
    if (desc) used.add(desc);
    const star = texts.find((unit) => !used.has(unit) && unit.text.startsWith("★") && Math.abs(unit.designY - name.designY) < 48);
    if (star) used.add(star);
    const col = index % 2;
    const line = Math.floor(index / 2);
    const card = s.box(56 + col * 310, 72 + line * 96, 300, 88);
    chrome.push({ frame: "panel_parchment", box: card });
    ink(name);
    place(name, { x: card.x + 64 * s.sx, y: card.y + 10 * s.sy, w: Math.max(58 * s.sx, inkWidth(ctx, name.text, 16, "700", FONT_BODY) + 4), h: 20 * s.sy }, 16);
    if (star) {
      ink(star, "#61402D");
      place(star, { x: name.x + name.w + 8 * s.sx, y: name.y, w: 48 * s.sx, h: 20 * s.sy }, 14);
    }
    if (desc) {
      ink(desc, "#46363A");
      write(ctx, desc, card.x + 64 * s.sx, card.y + 56 * s.sy, card.w - 80 * s.sx, 14);
    }
    // 牌子 44 高：原来 32 的热区低于手机点击的最小尺寸。
    const badge = { x: card.x + card.w - 96 * s.sx, y: card.y + 4 * s.sy, w: 88 * s.sx, h: 44 * s.sy };
    const toggle = toggles
      .filter((unit) => !usedToggles.has(unit))
      .sort((a, b) => Math.abs(a.designY - name.designY) - Math.abs(b.designY - name.designY))[0];
    if (toggle && Math.abs(toggle.designY - name.designY) < 160) {
      usedToggles.add(toggle);
      const equipped = toggle.text === "卸下" || toggle.text === "已装备";
      toggle.text = equipped ? "已装备" : "未装备";
      toggle.lines = [toggle.text];
      ink(toggle, toggle.text === "未装备" ? "#46363A" : "#FFF4DC");
      place(toggle, badge, 14, true);
      chrome.push({ frame: toggle.text === "未装备" ? "btn_secondary_normal" : "btn_action_teal_normal", box: badge });
    } else {
      // 还锁着的卡没有卸下按钮。牌子仍标未装备，不解锁、不改装备张数。
      captions.push({ text: "未装备", x: badge.x, y: badge.y, w: badge.w, h: badge.h, color: "#46363A", font: 14 });
      chrome.push({ frame: "btn_secondary_normal", box: badge });
    }
  });
  for (const toggle of toggles) if (!usedToggles.has(toggle)) hide(toggle);
  for (const unit of texts) if (!used.has(unit)) hide(unit);
  if (hint) {
    ink(hint, "#46363A");
    write(ctx, hint, s.box(68, 280, 0, 0).x, s.box(0, 276, 0, 0).y, s.box(0, 0, 400, 0).w, 14);
    const padX = 10 * s.sx;
    const padY = 8 * s.sy;
    creamWell(marks, { x: hint.x - padX, y: hint.y - padY, w: hint.w + padX * 2, h: hint.h + padY * 2 }, 8 * Math.min(s.sx, s.sy));
  }
  if (job) place(job, s.box(628, 312, 140, 48), 17);
  // 图标要在羊皮纸之后画。只 placeImage 会落在 chrome 下面，牌面把图标盖住。
  const skillIcons = ctx.images
    .filter(skillIconImage)
    .sort((a, b) => (a.node?.y ?? a.y) - (b.node?.y ?? b.y) || (a.node?.x ?? a.x) - (b.node?.x ?? b.x));
  const icons: PhoneImage[] = [];
  skillIcons.forEach((image, index) => {
    const col = index % 2;
    const line = Math.floor(index / 2);
    if (index >= names.length) {
      image.w = 0;
      image.h = 0;
      image.placed = true;
      return;
    }
    const box = s.box(68 + col * 310, 86 + line * 96, 48, 48);
    icons.push({ ...image, x: box.x, y: box.y, w: box.w, h: box.h, placed: true });
    image.w = 0;
    image.h = 0;
    image.placed = true;
  });
  return { hero: null, skipMasks: true, chrome, captions, marks, icons };
}

function chapterNameOf(title: string): string {
  const parts = title.split("·").map((part) => part.trim()).filter(Boolean);
  if (parts[0] === "学堂") parts.shift();
  return parts.join(" · ");
}

/**
 * The book already ends at 732. A live chapter name uses the header slot first.
 * If it still overflows, the header grows to 72 and the name wraps at 16. Never below 14.
 */
function chapterOnBook(ctx: PhoneContext, name: string, maxW: number): { font: number; lines: string[] } {
  const width = (value: string, size: number) => inkWidth(ctx, value, size, "", FONT_TITLE);
  const wrap = (size: number): string[] | null => {
    if (width(name, size) <= maxW + 0.5) return [name];
    const parts = name.split(" · ");
    if (parts.length < 2) return null;
    let left = parts[0] ?? name;
    let index = 1;
    while (index < parts.length) {
      const next = `${left} · ${parts[index]}`;
      if (width(next, size) > maxW) break;
      left = next;
      index += 1;
    }
    const right = parts.slice(index).join(" · ");
    if (!right || width(left, size) > maxW + 0.5 || width(right, size) > maxW + 0.5) return null;
    return [left, right];
  };
  const at16 = wrap(16);
  if (at16) return { font: 16, lines: at16 };
  const at14 = wrap(14);
  if (at14) return { font: 14, lines: at14 };
  return { font: 14, lines: [name] };
}

function phraseLines(ctx: PhoneContext, text: string, font: number, maxW: number, weight: string, family: string): string[] {
  const width = (value: string) => inkWidth(ctx, value, font, weight, family);
  if (width(text) <= maxW) return [text];
  const parts = text.split(/(?<=[。！？，、；])/).map((part) => part.trim()).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const part of parts.length ? parts : [text]) {
    const next = line ? `${line}${part}` : part;
    if (line && width(next) > maxW) {
      lines.push(line);
      line = part;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [text];
}

/**
 * 原来：听一听 / 选意思 两个答题态没有模式页签，studying 判成 false，掉进选章那套排版：
 *       书页框没了，选项变成贴在背景上的一排小胶囊。
 * 现在：先把这两个态认出来，书页、标题、题干、选项网格都排在书里。
 * 为什么：答题是学堂主路径，不能比学一学那张卡还糙。
 */
function layoutLearnAnswer(ctx: PhoneContext, chrome: PhoneChrome[], answerOptions: PhoneUnit[]): PhoneLayout {
  const s = scaler(ctx.view);
  const captions: PhoneCaption[] = [];
  const marks: PhoneMark[] = [];
  const book = s.box(56, 16, 676, 350);
  chrome.push({ frame: "panel_wood", box: book, sourceHalf: true });
  chrome.push({
    frame: "panel_parchment",
    box: {
      x: book.x + 16 * s.sx,
      y: book.y + 10 * s.sy,
      w: Math.max(1, book.w - 32 * s.sx),
      h: Math.max(1, book.h - 20 * s.sy),
    },
    sourceHalf: true,
  });
  const back = ctx.units.find((unit) => unit.interactive && (unit.text.startsWith("返回") || unit.text.startsWith("回村子")) && !unit.text.includes("换一章"));
  if (back) {
    const box = s.box(68, 24, 100, 48);
    face(back, FONT_TITLE, INK, "");
    place(back, box, 16, true);
    chrome.push({ frame: "btn_secondary_normal", box, layer: "over" });
  }
  const titleMid = s.box(0, 48, 0, 0).y;
  const titleX = s.box(202, 0, 0, 0).x;
  const titleW = inkWidth(ctx, "学堂", 20, "", FONT_TITLE);
  captions.push({ text: "学堂", x: titleX, y: titleMid - 10 * s.sy, w: Math.max(20 * s.sx, titleW), h: 20 * s.sy, color: INK, font: 20, family: FONT_TITLE, weight: "" });
  const ruleX = titleX + titleW + 14 * s.sx;
  marks.push({ kind: "rule", x: ruleX, y: s.box(0, 32, 0, 0).y, w: Math.max(2, 2 * s.sx), h: 32 * s.sy, fill: WOOD });
  const heading = ctx.units.find((unit) => !unit.interactive && unit.text.startsWith("学堂"));
  const chapter = heading ? chapterNameOf(heading.text) : "";
  if (heading) {
    if (!chapter) hide(heading);
    else {
      face(heading, FONT_TITLE, INK, "");
      heading.text = chapter;
      heading.lines = [chapter];
      heading.fontPx = 18;
      heading.x = ruleX + 14 * s.sx;
      heading.y = titleMid - 9 * s.sy;
      heading.w = Math.max(24, s.box(560, 0, 0, 0).x - heading.x);
      heading.h = 18 * s.sy;
      heading.onPaper = true;
      heading.label = undefined;
    }
  }
  // 右上角两个计数：本关几分之几、今日几分之几。
  let chipX = s.box(600, 0, 0, 0).x;
  for (const unit of ctx.units.filter((item) => !item.interactive && (/^\d+\/\d+$/.test(item.text.trim()) || item.text.trim().startsWith("今日")))) {
    const label = /^\d+\/\d+$/.test(unit.text.trim()) ? `本关 ${unit.text.trim()}` : unit.text.trim();
    face(unit, FONT_BODY, INK, "500");
    unit.text = label;
    unit.lines = [label];
    unit.fontPx = 13;
    unit.x = chipX;
    unit.y = titleMid - 7 * s.sy;
    unit.w = Math.max(14, inkWidth(ctx, label, 13, "500", FONT_BODY));
    unit.h = 13 * s.sy;
    unit.onPaper = true;
    unit.label = undefined;
    chipX += unit.w + 14 * s.sx;
  }
  const held = new Set<PhoneUnit>(answerOptions);
  if (heading) held.add(heading);
  // 题干优先取带问号的那句。带句号的是旁注（例如「今天的新词够啦」），不能顶掉题干。
  const sentences = ctx.units.filter((unit) => !unit.interactive && !held.has(unit) && (unit.text.includes("？") || unit.text.includes("。")) && !unit.text.includes("本章还可学") && !unit.text.trim().startsWith("今日"));
  const prompt = sentences.find((unit) => unit.text.includes("？")) ?? sentences[0];
  const notes = sentences.filter((unit) => unit !== prompt);
  let promptBottom = s.box(0, 108, 0, 0).y;
  if (prompt) {
    const lines = phraseLines(ctx, prompt.text, 18, s.box(0, 0, 576, 0).w, "600", FONT_BODY);
    face(prompt, FONT_BODY, INK, "600");
    prompt.lines = lines;
    prompt.fontPx = 18;
    prompt.x = s.box(88, 0, 0, 0).x;
    prompt.y = promptBottom;
    prompt.w = s.box(0, 0, 576, 0).w;
    prompt.h = lines.length * 24 * s.sy;
    prompt.onPaper = true;
    prompt.label = undefined;
    promptBottom = prompt.y + prompt.h + 14 * s.sy;
  }
  let noteY = s.box(0, 316, 0, 0).y;
  for (const note of notes) {
    const lines = phraseLines(ctx, note.text, 13, s.box(0, 0, 576, 0).w, "500", FONT_BODY);
    face(note, FONT_BODY, MUTED, "500");
    note.lines = lines;
    note.fontPx = 13;
    note.x = s.box(88, 0, 0, 0).x;
    note.y = noteY;
    note.w = s.box(0, 0, 576, 0).w;
    note.h = lines.length * 17 * s.sy;
    note.onPaper = true;
    note.label = undefined;
    noteY += note.h + 4 * s.sy;
  }
  // 选项：两列，行高 52，最多三行，超出就往下压一点行高。
  const cols = 2;
  const gap = 12 * s.sx;
  const colW = (s.box(0, 0, 576, 0).w - gap) / cols;
  const rows = Math.max(1, Math.ceil(answerOptions.length / cols));
  const rowH = Math.min(52, Math.max(40, (s.box(0, 300, 0, 0).y - promptBottom) / rows - 10 * s.sy));
  answerOptions.forEach((unit, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const box = { x: s.box(88, 0, 0, 0).x + col * (colW + gap), y: promptBottom + row * (rowH + 10 * s.sy), w: colW, h: rowH };
    face(unit, FONT_BODY, INK, "600");
    place(unit, box, 16, true);
    chrome.push({ frame: "btn_secondary_normal", box, layer: "over" });
  });
  const again = ctx.units.find((unit) => unit.interactive && (unit.text.includes("再听一次") || unit.text.includes("再读一次")));
  if (again) {
    const box = s.box(88, 304, 168, 48);
    face(again, FONT_TITLE, INK, "");
    place(again, box, 16, true);
    chrome.push({ frame: "btn_secondary_normal", box, layer: "over" });
  }
  // 答题页只留书页里的东西：返回、选项、再听一次。换一章这类按钮在设计位没重排，留着会压在书角上。
  for (const unit of ctx.units) {
    if (unit.onPaper) continue;
    hide(unit);
  }
  return { hero: null, skipMasks: true, chrome, captions, marks };
}

interface AcademyScroll {
  __academyChapterScroll?: number;
  __academyChapterScrollMax?: number;
  __academyChapterClip?: { x: number; y: number; w: number; h: number };
  __academyChapterPitch?: number;
  __academyChapterKey?: string;
}

function clearAcademyScroll(scene: PhoneContext["scene"]): void {
  (scene as AcademyScroll).__academyChapterClip = undefined;
}

function sliceFrameName(unit: PhoneUnit): string {
  const list = (unit.node as GameNode & { list?: GameNode[] }).list ?? [];
  for (const child of list) {
    if (child.type !== "nineslice" || child.visible === false) continue;
    const frame = String((child as GameNode & { frame?: string }).frame ?? "");
    if (frame) return frame;
  }
  return "";
}

function buttonLines(unit: PhoneUnit): string[] {
  const list = (unit.node as GameNode & { list?: GameNode[] }).list ?? [];
  return list
    .filter((child) => child.type === "text" && child.visible !== false)
    .map((child) => String((child as GameNode & { text?: string }).text ?? "").trim())
    .filter((bit) => bit.length > 0);
}

/** Name plus the caption the scene already computed. The caption is learned/total, not a sample fraction. */
function chapterParts(unit: PhoneUnit): { name: string; progress: string } {
  const lines = buttonLines(unit);
  if (lines.length >= 2) return { name: lines[0] ?? unit.text.trim(), progress: lines.slice(1).join(" ") };
  const text = (lines[0] ?? unit.text).trim();
  const split = text.match(/^(.*\S)\s+(\d+\/\d+|已学完)$/);
  if (split) return { name: split[1] ?? text, progress: split[2] ?? "" };
  return { name: text, progress: "" };
}

function academyPickerOpen(ctx: PhoneContext): boolean {
  return ctx.units.some((unit) => unit.interactive && (sliceFrameName(unit).startsWith("chip_") || /年级$/.test(unit.text.trim())));
}

/**
 * 原来：选章把年级芯片和章节按钮收成同一条换行芯片流，两层看起来是同一种按钮。
 * 现在：上排只放年级筛选，选中的是整颗实心深青；下面一块木框列表，行里是章名和运行时进度。
 * 为什么：v0.10 把年级和章节拆开。深青不再叠半透明奶油。进度沿用场景按钮上已经算好的字幕。
 */
function layoutAcademyPicker(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const sx = s.sx;
  const sy = s.sy;
  const gap = Math.max(8, 8 * Math.min(sx, sy));
  const hit = Math.max(44, 44 * sy);
  const left = 56 * sx;
  const right = ctx.view.w - 56 * sx;
  const width = Math.max(hit, right - left);
  const marks: PhoneMark[] = [];
  const captions: PhoneCaption[] = [];
  const placed = new Set<PhoneUnit>();
  const hold = (unit: PhoneUnit | undefined): unit is PhoneUnit => {
    if (!unit) return false;
    placed.add(unit);
    return true;
  };

  const back = ctx.units.find((unit) => unit.interactive && (unit.text.startsWith("返回") || unit.text.startsWith("回村子")) && !unit.text.includes("换一章"));
  const confirm = ctx.units.find((unit) => unit.interactive && unit.text.trim() === "确认");
  const cancel = ctx.units.find((unit) => unit.interactive && unit.text.trim() === "取消");
  const grades = ctx.units
    .filter((unit) => unit.interactive && (sliceFrameName(unit).startsWith("chip_") || /年级$/.test(chapterParts(unit).name)))
    .sort((a, b) => a.designX - b.designX);
  const pagers = ctx.units
    .filter((unit) => unit.interactive && (unit.text.trim() === "上一页" || unit.text.trim() === "下一页"))
    .sort((a, b) => a.text.localeCompare(b.text, "zh"));
  const reserved = new Set<PhoneUnit>([back, confirm, cancel, ...grades, ...pagers].filter((unit): unit is PhoneUnit => Boolean(unit)));
  const chapters = ctx.units
    .filter((unit) => unit.interactive && !reserved.has(unit) && unit.text.trim().length > 0 && !unit.text.includes("换一章"))
    .sort((a, b) => a.designY - b.designY || a.designX - b.designX);
  const empty = ctx.units.find((unit) => !unit.interactive && unit.text.includes("还没有可学的章"));
  const heading = ctx.units.find((unit) => !unit.interactive && unit.text.startsWith("学堂"));

  let y = 16 * sy;
  if (hold(back)) {
    const box = { x: left, y, w: Math.max(96 * sx, 88), h: hit };
    face(back, FONT_TITLE, INK, "");
    place(back, box, Math.max(14, Math.round(16 * sy)), true);
    back.label = "center";
    chrome.push({ frame: "btn_secondary_normal", box });
  }
  const plaqueW = Math.max(148 * sx, 132);
  const plaque = { x: left + (back ? Math.max(96 * sx, 88) + gap : 0), y, w: plaqueW, h: hit };
  pushSheet(chrome, plaque, 4 * sx, 4 * sy);
  marks.push({
    kind: "dot",
    x: plaque.x + 18 * sx,
    y: plaque.y + plaque.h / 2,
    w: 12 * Math.min(sx, sy),
    h: 12 * Math.min(sx, sy),
    fill: "#4C7A32",
  });
  if (hold(heading)) {
    const font = Math.max(14, Math.round(18 * sy));
    castLine(heading, "学堂", FONT_TITLE, font, "", INK);
    const textW = ctx.measure ? ctx.measure("学堂", font, "", FONT_TITLE) : textWidth(ctx, "学堂", font);
    place(heading, { x: plaque.x + 32 * sx, y: plaque.y + (plaque.h - font) / 2, w: Math.max(font, textW + 2), h: font }, font);
  } else {
    const font = Math.max(14, Math.round(18 * sy));
    const title = captionLine(ctx, "学堂", plaque.x + 32 * sx, plaque.y + plaque.h / 2, font, INK, FONT_TITLE, "");
    captions.push(title);
  }

  y += hit + gap;
  const chipGap = gap;
  const chipW = grades.length > 0 ? Math.max(hit, (width - chipGap * Math.max(0, grades.length - 1)) / grades.length) : hit;
  grades.forEach((chip, index) => {
    hold(chip);
    const box = { x: left + index * (chipW + chipGap), y, w: chipW, h: hit };
    const selected = sliceFrameName(chip).startsWith("chip_on");
    const radius = hit / 2;
    marks.push({
      kind: "well",
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      radius,
      fill: selected ? TEAL : "#FFF9EC",
      stroke: selected ? TEAL : WOOD,
      strokeWidth: Math.max(2, 2 * Math.min(sx, sy)),
    });
    const label = chapterParts(chip).name || chip.text.trim();
    chip.text = label;
    face(chip, FONT_TITLE, selected ? CREAM : INK, "");
    place(chip, box, Math.max(14, Math.round(16 * sy)), true);
    chip.label = "center";
  });

  y += hit + gap;
  const rowH = Math.max(44, 48 * sy);
  const rowGap = gap;
  const pitch = rowH + rowGap;
  const visibleRows = 3;
  const padX = Math.max(12, 14 * sx);
  const padY = Math.max(10, 12 * sy);
  const board = { x: left, y, w: width, h: padY * 2 + visibleRows * rowH + (visibleRows - 1) * rowGap };
  pushSheet(chrome, board, padX, padY);
  const rowX = board.x + padX + 4 * sx;
  const rowW = Math.max(hit, board.w - padX * 2 - 8 * sx);
  const rowTop = board.y + padY;
  const clip = { x: rowX, y: rowTop, w: rowW, h: visibleRows * rowH + (visibleRows - 1) * rowGap };
  const host = ctx.scene as AcademyScroll;
  const pageKey = chapters.map((unit) => chapterParts(unit).name).join("|");
  if (host.__academyChapterKey !== pageKey) {
    if (host.__academyChapterKey !== undefined) host.__academyChapterScroll = 0;
    host.__academyChapterKey = pageKey;
  }
  const maxOffset = Math.max(0, chapters.length - visibleRows);
  const requested = typeof host.__academyChapterScroll === "number" && Number.isFinite(host.__academyChapterScroll) ? Math.round(host.__academyChapterScroll) : 0;
  const offset = Math.max(0, Math.min(maxOffset, requested));
  host.__academyChapterScroll = offset;
  host.__academyChapterScrollMax = maxOffset;
  host.__academyChapterPitch = pitch;
  host.__academyChapterClip = maxOffset > 0 ? clip : undefined;

  const rowFont = Math.max(14, Math.round(16 * sy));
  chapters.forEach((unit, index) => {
    hold(unit);
    const parts = chapterParts(unit);
    unit.text = parts.name;
    if (index < offset || index >= offset + visibleRows) {
      hide(unit);
      return;
    }
    const box = { x: rowX, y: rowTop + (index - offset) * pitch, w: rowW, h: rowH };
    const selected = sliceFrameName(unit).startsWith("btn_primary");
    marks.push({
      kind: "well",
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      radius: 12 * Math.min(sx, sy),
      fill: selected ? "#D6ECE4" : "#FFF7E6",
      stroke: selected ? "#D6ECE4" : "#E7D7B8",
      strokeWidth: Math.max(1, Math.min(sx, sy)),
    });
    face(unit, FONT_TITLE, INK, "");
    place(unit, box, rowFont, true);
    unit.label = "center";
    unit.fontPx = 0;
    unit.lines = [];
    const name = captionLine(ctx, parts.name, box.x + 16 * sx, box.y + box.h / 2, rowFont, INK, FONT_TITLE, "");
    const progress = parts.progress ? captionLine(ctx, parts.progress, 0, box.y + box.h / 2, rowFont, INK, FONT_BODY, "") : null;
    if (progress) progress.x = box.x + box.w - 16 * sx - progress.w;
    const nameLimit = progress ? progress.x - 12 * sx - name.x : box.w - 32 * sx;
    if (name.w > nameLimit && nameLimit > rowFont) {
      name.w = nameLimit;
    }
    captions.push(name);
    if (progress && progress.x > name.x + 8) captions.push(progress);
  });

  if (hold(empty)) {
    if (chapters.length === 0) {
      face(empty, FONT_BODY, MUTED, "");
      place(empty, { x: rowX + 12 * sx, y: rowTop + 12 * sy, w: rowW - 24 * sx, h: Math.max(16 * sy, 18) }, Math.max(14, Math.round(16 * sy)), true);
    } else hide(empty);
  }

  y = board.y + board.h + gap;
  const buttonH = hit;
  const placeBar = (unit: PhoneUnit, box: { x: number; y: number; w: number; h: number }, frame: string, ink: string, enabled: boolean) => {
    hold(unit);
    face(unit, FONT_TITLE, ink, "");
    place(unit, box, Math.max(14, Math.round(16 * sy)), true);
    unit.label = "center";
    unit.interactive = enabled;
    chrome.push({ frame, box });
  };
  if (cancel) {
    const enabled = cancel.node.inputEnabled && !sliceFrameName(cancel).endsWith("_disabled");
    placeBar(cancel, { x: left, y, w: Math.max(112 * sx, 100), h: buttonH }, enabled ? "btn_secondary_normal" : "btn_secondary_disabled", enabled ? INK : "#6D5D51", enabled);
  }
  if (confirm) {
    const enabled = confirm.node.inputEnabled && !sliceFrameName(confirm).endsWith("_disabled");
    const box = { x: left + Math.max(112 * sx, 100) + gap, y, w: Math.max(156 * sx, 140), h: buttonH };
    placeBar(confirm, box, enabled ? "btn_primary_normal" : "btn_primary_disabled", enabled ? INK : "#6D5D51", enabled);
  }
  pagers.forEach((unit, index) => {
    const enabled = unit.node.inputEnabled && !sliceFrameName(unit).endsWith("_disabled");
    const pagerW = Math.max(96 * sx, 88);
    const box = { x: right - pagers.length * pagerW - (pagers.length - 1) * gap + index * (pagerW + gap), y, w: pagerW, h: buttonH };
    const state = sliceFrameName(unit).endsWith("_pressed") ? "pressed" : enabled ? "normal" : "disabled";
    placeBar(unit, box, `btn_secondary_${state}`, enabled ? INK : "#6D5D51", enabled);
  });

  for (const unit of ctx.units) {
    if (!placed.has(unit)) hide(unit);
  }
  return { hero: null, skipMasks: true, chrome, captions, marks };
}

function layoutLearn(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  clearAcademyScroll(ctx.scene);
  const s = scaler(ctx.view);
  const back = ctx.units.find((unit) => unit.interactive && (unit.text.startsWith("返回") || unit.text.startsWith("回村子")) && !unit.text.includes("换一章"));
  const confirm = ctx.units.find((unit) => unit.interactive && unit.text === "确认");
  const cancel = ctx.units.find((unit) => unit.interactive && unit.text === "取消");
  const study = ctx.units.find((unit) => unit.text === "学一学" || unit.node.name === "learn:study");
  const modes = ["听一听", "选意思", "拼一拼"].map((label) => ctx.units.find((unit) => unit.interactive && unit.text === label)).filter((unit): unit is PhoneUnit => Boolean(unit));
  if (study && !modes.length) hide(study);
  const studying = modes.length > 0;
  // 答题态：听一听 / 选意思。这两个态场景里没有模式页签，只看 modes 会误判成选章页。
  const learnPhase = String((ctx.scene as { phase?: string }).phase ?? "study");
  const skipLabels = ["返回", "换一章", "确认", "取消", "求助", "上一个", "下一个", "再听一次", "再读一次"];
  const answerOptions = ctx.units.filter((unit) => unit.interactive && unit.text.trim() && !skipLabels.some((label) => unit.text.includes(label)));
  if ((learnPhase === "listen" || learnPhase === "quiz") && answerOptions.length > 0) return layoutLearnAnswer(ctx, chrome, answerOptions);
  // 选章页才换这套层级。上课、听一听、选意思仍走下面原来的书页。
  if (!studying && academyPickerOpen(ctx)) return layoutAcademyPicker(ctx, chrome);
  if (back) {
    if (studying) {
      const box = s.box(68, 24, 100, 48);
      face(back, FONT_TITLE, INK, "");
      place(back, box, 16, true);
      chrome.push({ frame: "btn_secondary_normal", box, layer: "over" });
    } else place(back, s.box(56, 12, Math.max(100, textWidth(ctx, back.text, 16) + 36), 48), 16);
  }
  const heading = ctx.units.find((unit) => !unit.interactive && (unit.text.startsWith("学堂") || unit.text === "请选章"));
  if (!studying) {
    // 原来：返回按钮的中心在 y=40，木框的中心在 y=36，并排的两个东西差 4px；
    //       木框还写死 x=164，返回文字一变长就会顶到木框上。
    // 现在：返回按木框的中线摆（y=12 + 48/2 = 36），木框从返回的右边缘再留 12px 开始。
    const bannerX = Math.max(164 * s.sx, (back ? back.x + back.w : 0) + 12 * s.sx);
    if (heading) {
      ink(heading);
      place(heading, { x: bannerX + 12 * s.sx, y: 20 * s.sy, w: 280 * s.sx, h: 32 * s.sy }, 20);
    }
    chrome.push({ frame: "panel_wood", box: { x: bannerX, y: 14 * s.sy, w: 320 * s.sx, h: 44 * s.sy } });
  }
  if (studying) {
    // One study book. Title, status, modes, the word, and the actions share this face.
    // Nunito 800 and Noto 500/600 are requested here. Packed faces stay 400 and 700; nothing remaps those weights.
    const captions: PhoneCaption[] = [];
    const marks: PhoneMark[] = [];
    const phase = String((ctx.scene as { phase?: string }).phase ?? "study");
    const selected = phase === "listen" ? "听一听" : phase === "quiz" ? "选意思" : phase === "spell" ? "拼一拼" : "学一学";
    const book = s.box(56, 16, 676, 350);
    chrome.push({ frame: "panel_wood", box: book, sourceHalf: true });
    chrome.push({
      frame: "panel_parchment",
      box: {
        x: book.x + 16 * s.sx,
        y: book.y + 10 * s.sy,
        w: Math.max(1, book.w - 32 * s.sx),
        h: Math.max(1, book.h - 20 * s.sy),
      },
      sourceHalf: true,
    });
    const titleText = "学堂";
    const titleW = inkWidth(ctx, titleText, 20, "", FONT_TITLE);
    const titleX = s.box(202, 0, 0, 0).x;
    const titleMid = s.box(0, 48, 0, 0).y;
    captions.push({
      text: titleText,
      x: titleX,
      y: titleMid - 10 * s.sy,
      w: Math.max(20 * s.sx, titleW),
      h: 20 * s.sy,
      color: INK,
      font: 20,
      family: FONT_TITLE,
      weight: "",
    });
    const ruleX = titleX + titleW + 14 * s.sx;
    marks.push({ kind: "rule", x: ruleX, y: s.box(0, 32, 0, 0).y, w: Math.max(2, 2 * s.sx), h: 32 * s.sy, fill: WOOD });
    if (heading) {
      const chapter = chapterNameOf(heading.text);
      if (!chapter) hide(heading);
      else {
        const textX = ruleX + 36 * s.sx;
        const textMax = Math.max(16, s.box(716, 0, 0, 0).x - 16 * s.sx - textX);
        const laid = chapterOnBook(ctx, chapter, textMax);
        const lineH = laid.font * s.sy;
        const gap = laid.lines.length > 1 ? 4 * s.sy : 0;
        const blockH = laid.lines.length * lineH + Math.max(0, laid.lines.length - 1) * gap;
        const bandTop = s.box(0, 16, 0, 0).y;
        const bandH = (laid.lines.length > 1 ? 72 : 48) * s.sy;
        const y = laid.lines.length > 1 ? bandTop + Math.max(0, (bandH - blockH) / 2) : titleMid - lineH / 2;
        const widest = laid.lines.reduce((wide, line) => Math.max(wide, inkWidth(ctx, line, laid.font, "", FONT_TITLE)), 0);
        face(heading, FONT_TITLE, INK, "");
        heading.text = chapter;
        heading.lines = laid.lines;
        heading.fontPx = laid.font;
        heading.label = undefined;
        heading.x = textX;
        heading.y = y;
        heading.w = Math.max(lineH, Math.min(textMax, Math.ceil(widest) + 2));
        heading.h = blockH;
        heading.onPaper = true;
        const styled = heading.node as GameNode & { style?: { fontSize?: string; lineSpacing?: number } };
        if (styled.style) {
          styled.style.fontSize = `${laid.font}px`;
          styled.style.lineSpacing = laid.lines.length > 1 ? 4 : 0;
        }
      }
    }
    const remaining = ctx.units.find((unit) => !unit.interactive && unit.text.includes("本章还可学"));
    const today = ctx.units.find((unit) => !unit.interactive && unit.text.startsWith("今日"));
    const progress = ctx.units.find((unit) => !unit.interactive && /^\d+\/\d+$/.test(unit.text.trim()));
    let afterChip = s.box(72, 0, 0, 0).x;
    let chipMid = s.box(0, 99, 0, 0).y;
    if (remaining) {
      const label = remaining.text.trim();
      const width = Math.max(142, Math.ceil(inkWidth(ctx, label, 14, "600", FONT_BODY) + 36));
      const box = s.box(72, 80, width, 38);
      chrome.push({ frame: "panel_parchment", box });
      face(remaining, FONT_BODY, TEAL, "600");
      remaining.text = label;
      remaining.lines = [label];
      remaining.fontPx = 14;
      remaining.x = box.x + 20 * s.sx;
      remaining.y = box.y + (box.h - 14 * s.sy) / 2;
      remaining.w = Math.max(14, box.w - 36 * s.sx);
      remaining.h = 14 * s.sy;
      remaining.onPaper = true;
      afterChip = box.x + box.w;
      chipMid = box.y + box.h / 2;
    }
    const inkStatus = (unit: PhoneUnit, label: string, x: number) => {
      face(unit, FONT_BODY, INK, "500");
      unit.text = label;
      unit.lines = [label];
      unit.fontPx = 14;
      unit.x = x;
      unit.y = chipMid - 7 * s.sy;
      unit.w = Math.max(14, Math.ceil(inkWidth(ctx, label, 14, "500", FONT_BODY)) + 2);
      unit.h = 14 * s.sy;
      unit.onPaper = true;
      unit.label = undefined;
    };
    let pen = afterChip + 20 * s.sx;
    if (progress) {
      inkStatus(progress, `本关 ${progress.text.trim()}`, pen);
      pen += progress.w;
    }
    if (progress && today) {
      const dot = 4 * Math.min(s.sx, s.sy);
      marks.push({ kind: "dot", x: pen + 12 * s.sx + dot / 2, y: chipMid, w: dot, h: dot, fill: WOOD });
      pen += 12 * s.sx + dot + 12 * s.sx;
    } else if (today) pen += 8 * s.sx;
    if (today) inkStatus(today, today.text.trim(), pen);
    const well = s.box(72, 126, 440, 48);
    marks.push({
      kind: "well",
      x: well.x,
      y: well.y,
      w: well.w,
      h: well.h,
      radius: 14 * Math.min(s.sx, s.sy),
      fill: "#F6E6C4",
      stroke: WOOD,
      strokeWidth: Math.max(2, 2 * Math.min(s.sx, s.sy)),
    });
    marks.push({
      kind: "rule",
      x: s.box(524, 0, 0, 0).x,
      y: well.y,
      w: Math.max(2, 2 * s.sx),
      h: Math.max(2, s.box(0, 356, 0, 0).y - well.y),
      fill: WOOD,
    });
    const modeSlots: Array<[string, number]> = [["学一学", 84], ["听一听", 188], ["选意思", 292], ["拼一拼", 396]];
    const tabs = modeSlots.map(([label]) => ctx.units.find((unit) => unit.interactive && (unit.text === label || (label === "学一学" && unit.node.name === "learn:study")))).filter((unit): unit is PhoneUnit => Boolean(unit));
    const seen = new Set<PhoneUnit>();
    modeSlots.forEach(([label, x], index) => {
      const tab = tabs.find((unit) => !seen.has(unit) && (unit.text === label || (label === "学一学" && unit.node.name === "learn:study")));
      if (!tab) return;
      seen.add(tab);
      // 四个页签原来 104 宽、彼此贴着，热区边界正好相等；96 宽留出 8 的间距。
      const box = s.box(x, 126, 96, 48);
      face(tab, FONT_TITLE, INK, "");
      place(tab, box, 16, true);
      if (tab.text === selected || (selected === "学一学" && tab.node.name === "learn:study")) {
        const bw = Math.max(44 * s.sx, box.w - 6 * s.sx);
        const bh = 40 * s.sy;
        chrome.push({
          frame: "btn_primary_normal",
          box: { x: box.x + (box.w - bw) / 2, y: box.y + (box.h - bh) / 2, w: bw, h: bh },
          layer: "over",
        });
      } else if (index > 0) {
        marks.push({
          kind: "rule",
          x: box.x,
          y: box.y + 10 * s.sy,
          w: Math.max(2, 2 * s.sx),
          h: Math.max(2, box.h - 20 * s.sy),
          fill: WOOD,
        });
      }
    });
    const aa = s.box(84, 196, 88, 88);
    chrome.push({ frame: "panel_parchment", box: aa });
    if (atlasHasFrame(ctx.scene, "atlas_ui_core", "study_leaf_card")) {
      chrome.push({ frame: "study_leaf_card", box: aa, layer: "over" });
    }
    captions.push({ text: "Aa", x: aa.x, y: aa.y, w: aa.w, h: aa.h, color: MUTED, font: 26, family: FONT_LATIN, weight: "800", layer: "over" });
    const held = new Set<PhoneUnit>([heading, remaining, today, progress].filter((unit): unit is PhoneUnit => Boolean(unit)));
    const latin = ctx.units.filter((unit) => !unit.interactive && !held.has(unit) && /^[A-Za-z][A-Za-z' -]*$/.test(unit.text) && unit.text.length < 24 && !/^(n\.|v\.|adj\.|adv\.|pron\.|prep\.|conj\.|num\.|interj\.|art\.|phr\.|modal v\.)$/.test(unit.text.trim()));
    const word = latin.sort((a, b) => a.text.length - b.text.length)[0];
    const pos = ctx.units.find((unit) => !unit.interactive && !held.has(unit) && /^(n\.|v\.|adj\.|adv\.|pron\.|prep\.|conj\.|num\.|interj\.|art\.|phr\.|modal v\.)$/.test(unit.text.trim()));
    const gloss = ctx.units.find((unit) => !unit.interactive && !held.has(unit) && unit !== word && unit !== pos && /^[\u4e00-\u9fff；，、（）()]{1,16}$/.test(unit.text.trim()));
    const meta = ctx.units.find((unit) => !unit.interactive && !held.has(unit) && unit !== gloss && (unit.text.includes("·") || unit.text.includes("先认读") || unit.text.includes("要会拼")));
    const pinWord = (unit: PhoneUnit, x: number, y: number, font: number, family: string, weight: string, color: string, maxW: number) => {
      let size = font;
      let width = inkWidth(ctx, unit.text, size, weight, family);
      while (size > 14 && width > maxW) {
        size -= 2;
        width = inkWidth(ctx, unit.text, size, weight, family);
      }
      face(unit, family, color, weight);
      unit.fontPx = size;
      unit.lines = [unit.text];
      unit.x = x;
      unit.y = y;
      unit.w = Math.max(size, Math.min(maxW, Math.ceil(width) + 2));
      unit.h = size + 2;
      unit.onPaper = true;
      unit.label = undefined;
    };
    const spelling = phase === "spell";
    const wordX = s.box(220, 0, 0, 0).x;
    const wordMax = Math.max(40, s.box(504, 0, 0, 0).x - wordX);
    if (word && spelling) hide(word);
    // 原来：单词固定在 y=190、字号 52，释义固定在 y=228、字号 40。两行只差 38，52 高的单词压在释义上。
    // 现在：单词 46 / 释义 36，释义跟着单词的实际高度往下排。
    // 为什么：844×390 下 190..244 与 228..270 重叠 16px，单词和中文释义糊成一行。
    const wordTop = s.box(0, 186, 0, 0).y;
    if (word && !spelling) pinWord(word, wordX, wordTop, 46, FONT_LATIN, "800", INK, wordMax);
    const glossTop = word && !spelling ? wordTop + 46 * s.sy + 10 * s.sy : s.box(0, spelling ? 244 : 186, 0, 0).y;
    if (gloss) pinWord(gloss, wordX, glossTop, 36, FONT_TITLE, "", TEAL, wordMax);
    let rowX = wordX;
    const rowY = s.box(0, spelling ? 292 : 288, 0, 0).y;
    if (pos) {
      pinWord(pos, rowX, rowY, 14, FONT_BODY, "500", MUTED, wordMax);
      rowX += pos.w + 8 * s.sx;
      captions.push({ text: "·", x: rowX, y: rowY, w: 8 * s.sx, h: 16 * s.sy, color: MUTED, font: 14, family: FONT_BODY, weight: "500" });
      rowX += 16 * s.sx;
    }
    if (meta) pinWord(meta, rowX, rowY, 14, FONT_BODY, "500", MUTED, Math.max(40, wordX + wordMax - rowX));
    const noted = new Set<PhoneUnit>([word, pos, gloss, meta].filter((unit): unit is PhoneUnit => Boolean(unit)));
    let noteY = s.box(0, 246, 0, 0).y;
    const noteLimit = s.box(0, 300, 0, 0).y;
    const noteX = s.box(540, 0, 0, 0).x;
    const noteW = s.box(0, 0, 160, 0).w;
    for (const unit of ctx.units) {
      if (unit.interactive || unit.onPaper || held.has(unit) || noted.has(unit) || !unit.text.trim()) continue;
      if (unit.text.startsWith("学堂") || unit.text === "请选章") {
        hide(unit);
        continue;
      }
      const lines = phraseLines(ctx, unit.text, 14, noteW, "500", FONT_BODY);
      const block = lines.length * 16 * s.sy;
      if (noteY + block > noteLimit) {
        hide(unit);
        continue;
      }
      face(unit, FONT_BODY, MUTED, "500");
      unit.lines = lines;
      unit.fontPx = 14;
      unit.x = noteX;
      unit.y = noteY;
      unit.w = noteW;
      unit.h = block;
      unit.onPaper = true;
      unit.label = undefined;
      const styled = unit.node as GameNode & { style?: { lineSpacing?: number; fontSize?: string } };
      if (styled.style) {
        styled.style.fontSize = "14px";
        styled.style.lineSpacing = 2;
      }
      noteY += block + 2 * s.sy;
    }
    const column = (unit: PhoneUnit | undefined, x: number, y: number, w: number, h: number, frame: string, font: number) => {
      if (!unit) return;
      const box = s.box(x, y, w, h);
      face(unit, FONT_TITLE, INK, "");
      place(unit, box, font, true);
      chrome.push({ frame, box, layer: "over" });
    };
    const prev = ctx.units.find((unit) => unit.text === "上一个" || unit.node.name === "learn:prev");
    const next = ctx.units.find((unit) => unit.text === "下一个" || unit.node.name === "learn:next");
    const change = ctx.units.find((unit) => unit.interactive && unit.text.includes("换一章"));
    column(prev, 532, 126, 176, 48, "btn_secondary_normal", 16);
    column(next, 532, 190, 176, 48, "btn_secondary_normal", 16);
    // 308+48 正好压在书页下沿上，确认按钮的字被切掉半行。上收 10。
    column(confirm, 532, 298, 176, 46, "btn_primary_normal", 18);
    column(change, 72, 308, 120, 48, "btn_secondary_normal", 16);
    if (spelling && word) {
      // In-progress spelling only. The study card still shows the full word.
      // Nunito 800 is the formal slot weight. The packed Nunito face is still 400, so the ink is not extra-bold.
      const letters = spellSlotLetters(word.text);
      const typed = spellInputValue();
      const shown = Number((ctx.scene as { spellHelpShown?: number }).spellHelpShown ?? 0);
      const cover = spellHelpCovered(word.text, shown, typed);
      const disabled = letters.length > 0 && cover >= letters.length;
      const pressed = Boolean((ctx.scene as { spellHelpPressed?: boolean }).spellHelpPressed) && !disabled;
      const help = ctx.units.find((unit) => unit.node.name === "learn:help" || unit.text === "求助");
      const rowLeft = 216;
      const rowTop = 184;
      const room = 512 - rowLeft;
      let slot = 48;
      let gap = 8;
      let helpW = 120;
      const rowNeed = (size: number, space: number, button: number) => letters.length * size + Math.max(0, letters.length - 1) * space + space + button;
      if (letters.length && rowNeed(slot, gap, helpW) > room) {
        gap = 8;
        slot = Math.floor((room - gap - helpW - Math.max(0, letters.length - 1) * gap) / letters.length);
        if (slot < 28) {
          gap = 4;
          slot = Math.floor((room - gap - helpW - Math.max(0, letters.length - 1) * gap) / letters.length);
        }
        if (slot < 22) {
          helpW = 96;
          slot = Math.floor((room - gap - helpW - Math.max(0, letters.length - 1) * gap) / letters.length);
        }
        slot = Math.max(16, slot);
      }
      letters.forEach((letter, index) => {
        const box = s.box(rowLeft + index * (slot + gap), rowTop, slot, slot);
        marks.push({
          kind: "well",
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          radius: 10 * Math.min(s.sx, s.sy),
          fill: "#F6E6C4",
          stroke: WOOD,
          strokeWidth: Math.max(2, 2 * Math.min(s.sx, s.sy)),
        });
        const typedChar = typed.toLowerCase()[letter.index] ?? "";
        const glyph = index < shown ? letter.ch : typedChar && typedChar !== " " ? typedChar : "";
        if (!glyph) return;
        captions.push({
          text: glyph,
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          color: INK,
          font: slot >= 48 ? 36 : Math.max(14, Math.round(slot * 0.72)),
          family: FONT_LATIN,
          weight: "800",
        });
      });
      if (help && letters.length) {
        const helpX = rowLeft + letters.length * slot + letters.length * gap;
        const box = s.box(helpX, rowTop, helpW, 48);
        face(help, FONT_TITLE, disabled ? "#6D5D51" : INK, "");
        place(help, box, 16, true);
        help.labelDy = pressed ? 2 * s.sy : 0;
        if (disabled) help.interactive = false;
        chrome.push({
          frame: pressed ? "btn_secondary_pressed" : "btn_secondary_normal",
          box,
          layer: "over",
          // Cream highlight #FFF4DC times this tint lands on the formal disabled face #CFC4B2.
          tint: disabled ? 0xcfcdce : undefined,
        });
      }
    }
    for (const unit of ctx.units) if (!unit.onPaper) hide(unit);
    return { hero: null, skipMasks: true, chrome, captions, marks };
  }
  // 原来：取消 y=308/h=48/16px，确认 y=300/h=46/18px。真机截图里两个按钮的上沿差 8px、
  //       高度差 2px、字号差 2px，是这一页最显眼的错位。
  // 现在：同一条基线、同一个高度、同一个字号。
  if (confirm) place(confirm, s.box(604, 300, 180, 46), 17);
  if (cancel) place(cancel, s.box(480, 300, 112, 46), 17);
  const region = s.box(56, 72, 732, 220);
  const backBottom = back ? back.y + back.h : 0;
  let x = region.x;
  let y = Math.max(region.y, backBottom + 8);
  const buttonH = Math.max(44, s.box(0, 0, 0, 44).h);
  const buttonGap = Math.max(8, 8 * s.sx);
  const buttons = ctx.units.filter((unit) => unit.interactive && !unit.onPaper && unit.text.trim());
  for (const button of buttons) {
    const width = Math.max(44, s.box(0, 0, 108, 0).w, Math.min(region.w, textWidth(ctx, button.text, 16) + 32 * s.sx));
    if (x > region.x && x + width > region.x + region.w) {
      x = region.x;
      y += buttonH + buttonGap;
    }
    place(button, { x, y, w: width, h: buttonH }, 16);
    x += width + buttonGap;
  }
  let noteY = y + buttonH + 8;
  for (const unit of ctx.units.filter((item) => !item.onPaper && !item.interactive && item.text.trim())) {
    // 原来：ink(unit) 用默认深棕 #3B2A20，直接压在村子草地的深绿上，真机上几乎看不清。
    // 现在：和 layoutGrades 一样垫一块奶油色纸片，字改成 INK。
    // 为什么：草地是会变色的底图，不能靠运气选颜色，只能给字一个固定的底。
    ink(unit, INK);
    const bottom = write(ctx, unit, region.x, noteY, region.w, 14);
    const padX = 14 * s.sx;
    chrome.push({ frame: "panel_parchment", box: { x: unit.x - padX, y: unit.y - 6 * s.sy, w: unit.w + padX * 2, h: unit.h + 12 * s.sy } });
    noteY = bottom + Math.max(8, 8 * s.sy);
  }
  return { hero: null, skipMasks: true, chrome };
}

function layoutGrades(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const back = ctx.units.find((unit) => unit.interactive && unit.text === "返回");
  const go = ctx.units.find((unit) => unit.interactive && unit.text.includes("选好了"));
  const title = ctx.units.find((unit) => unit.text.includes("先选年级") || unit.text.includes("选年级"));
  if (back && back !== go) place(back, s.box(56, 18, 100, 44), 16);
  if (title) {
    ink(title);
    place(title, s.box(168, 18, 180, 32), 20);
  }
  chrome.push({ frame: "panel_wood", box: s.box(160, 14, 180, 44) });
  // Enabled packs can add a grade. Place every chip, not a fixed four.
  const grades = ctx.units.filter((unit) => unit.interactive && unit.text.endsWith("年级"));
  const chipW = 108;
  const chipGap = 8;
  grades.forEach((chip, index) => {
    place(chip, s.box(56 + index * (chipW + chipGap), 148, chipW, 48), 16);
  });
  if (go) place(go, s.box(250, 248, 240, 52), 16);
  const back2 = ctx.units.find((unit) => unit.interactive && unit.text === "返回" && unit !== back);
  if (back2) place(back2, s.box(506, 248, 120, 52), 16);
  else if (back && go && back.y < 80) {
    /* top back already placed */
  }
  let y = s.box(0, 78, 0, 0).y;
  for (const unit of ctx.units.filter((item) => !item.onPaper && !item.interactive && item.text.trim()).sort((a, b) => a.designY - b.designY)) {
    const chosen = unit.text.includes("已选") || unit.text.includes("至少选");
    // 原来：这一行是深青 #1F6F64 的 14px 字，直接压在村子草地的绿色上，几乎看不清。
    // 现在：垫一块奶油色纸片，字改成 INK；「至少要选」那种提示还是暖红。
    // 为什么：草地是会变色的底图，不能靠运气选颜色，只能给字一个固定的底。
    // 「至少选一个年级」是提示，不是标签：红字留在纸片上，位置和「已选」同一行。
    const notice = chosen && unit.text.includes("至少选");
    ink(unit, notice ? "#834735" : chosen ? INK : "#46363A");
    // 句号会被挤到第二行单独占一行，纸片也跟着变高。这一行只是标签，去掉句末标点。
    if (chosen) unit.text = unit.text.replace(/[。.]\s*$/, "");
    const width = textWidth(ctx, unit.text, 14);
    unit.fontPx = 14;
    ctx.fitText(unit, Math.min(s.box(0, 0, 520, 0).w, Math.max(width + 8, 40)));
    unit.x = (ctx.view.w - unit.w) / 2;
    unit.y = chosen ? s.box(0, 314, 0, 0).y : y;
    if (chosen) {
      const padX = 18 * s.sx;
      chrome.push({ frame: "panel_parchment", box: { x: unit.x - padX, y: unit.y - 7 * s.sy, w: unit.w + padX * 2, h: unit.h + 14 * s.sy } });
    }
    unit.onPaper = true;
    if (!chosen) y += unit.h + 6 * s.sy;
  }
  return { hero: null, skipMasks: true, chrome };
}

const CARD_SHORT: Record<string, string> = {
  战士: "攻击和格挡更强",
  法师: "技能伤害更高",
  游侠: "答对能量来得快",
  治愈师: "治疗更强",
  探险家: "能先看到下一题",
};

function lockLines(text: string): string[] {
  if (text === "打败期末大 Boss 后解锁") return ["打败期末大 Boss", "后解锁"];
  const at = text.lastIndexOf(" ");
  if (at > 0) return [text.slice(0, at), text.slice(at + 1)];
  return [text];
}

/**
 * 立绘框：按原图宽高比等比缩放到 area 里，底边贴住 area 底边，水平居中。
 * 原来的写法是给死一个框（64×46 / 96×92），绘制时直接拉伸到框大小，
 * 而六张职业立绘的宽高比在 0.47–0.74 之间，所以每个人都变形。
 */
function fitPortrait(node: GameNode, area: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const art = node as GameNode & { texture?: string; frame?: string };
  const host = node.scene as {
    textures?: { get: (key: string) => { missing?: boolean; frameRect?: (frame: string) => { w?: number; h?: number } | null } };
  };
  const texture = art.texture ? host.textures?.get(art.texture) : undefined;
  const rect = texture && !texture.missing ? texture.frameRect?.(art.frame ?? "") : null;
  const fw = Number(rect?.w ?? 0);
  const fh = Number(rect?.h ?? 0);
  // 拿不到图集时退回 0.62（六张的平均比例），至少不会拉成横条。
  const ratio = fw > 0 && fh > 0 ? fw / fh : 0.62;
  let w = area.w;
  let h = w / ratio;
  if (h > area.h) {
    h = area.h;
    w = h * ratio;
  }
  return { x: area.x + (area.w - w) / 2, y: area.y + area.h - h, w, h };
}

function layoutCreate(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const captions: PhoneCaption[] = [];
  for (const node of walk(ctx.scene)) {
    const key = (node as GameNode & { texture?: string }).texture ?? "";
    if (key.startsWith("cls:") && !key.includes("portrait")) node.visible = false;
  }
  const back = ctx.units.find((unit) => unit.interactive && unit.text.startsWith("返回"));
  const sign = ctx.units.find((unit) => unit.text.includes("选一个职业"));
  const retry = ctx.units.find((unit) => unit.interactive && unit.text.includes("重选年级"));
  const go = ctx.units.find((unit) => unit.interactive && (unit.text === "出发" || unit.node.name === "name:go"));
  const name = ctx.units.find((unit) => unit.node.name === "name:field" || unit.text === "给角色起个名字");
  if (back) {
    const box = s.box(48, 8, 92, 44);
    face(back, FONT_TITLE, INK, "");
    place(back, box, 16, true);
    chrome.push({ frame: "btn_secondary_normal", box });
  }
  const plate = s.box(152, 8, 372, 44);
  chrome.push({ frame: "panel_wood", box: plate });
  if (sign) {
    face(sign, FONT_TITLE, INK, "");
    place(sign, plate, 20, true);
  }
  const cards = ctx.units.filter((unit) => unit.interactive && !unit.text.trim() && unit.design.w >= 80 && unit.design.w < 400).sort((a, b) => a.designY - b.designY || a.designX - b.designX);
  const sheets = walk(ctx.scene).filter((node) => /portrait/i.test(String((node as GameNode & { texture?: string }).texture ?? "")));
  let selectedX = cards[0]?.node.x ?? 0;
  for (const node of walk(ctx.scene)) {
    if (node.type === "rectangle" && Number(node.data.get("strokeWidth") || 0) >= 6) selectedX = node.x;
  }
  const portraits: PhonePortrait[] = [];
  const rings: Array<{ x: number; y: number; w: number; h: number }> = [];
  let previewName = "";
  let previewBlurb: PhoneUnit | undefined;
  let previewTalent: PhoneUnit | undefined;
  let previewStarter = "";
  let previewSheet: GameNode | null = null;
  const textsOn = (card: PhoneUnit) => ctx.units.filter((unit) => {
    if (unit.interactive || !unit.text.trim() || unit === sign || unit === name) return false;
    if (/选一个职业|已选年级|重选年级|给角色起个名字|给家长/.test(unit.text)) return false;
    const cx = unit.design.x + unit.design.w / 2;
    const cy = unit.design.y + unit.design.h / 2;
    return cx >= card.design.x - 8 && cx <= card.design.x + card.design.w + 8 && cy >= card.design.y - 12 && cy <= card.design.y + card.design.h + 12;
  });
  const isLockedCard = (card: PhoneUnit) => textsOn(card).some((unit) => unit.text.includes("后解锁") || unit.text.includes("打败期末") || unit.text === "藏起来的职业");
  // Accepted board: five open classes in order, locked class in the last cell (bottom right).
  const ordered = [...cards.filter((card) => !isLockedCard(card)), ...cards.filter((card) => isLockedCard(card))];
  ordered.forEach((card, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const box = s.box(48 + col * 164, 60 + row * 128, 152, 120);
    place(card, box, 0);
    chrome.push({ frame: "panel_parchment", box });
    const texts = textsOn(card).sort((a, b) => a.designY - b.designY);
    const starter = texts.find((unit) => unit.text.startsWith("起始卡"));
    const blurb = texts.find((unit) => unit !== starter && /。/.test(unit.text));
    const lock = texts.find((unit) => unit.text.includes("后解锁") || unit.text.includes("打败期末"));
    const title = texts.find((unit) => unit !== starter && unit !== blurb && unit !== lock && (unit.text in CARD_SHORT || unit.text === "藏起来的职业" || unit.text.length <= 4));
    const talent = texts.find((unit) => unit !== starter && unit !== blurb && unit !== lock && unit !== title);
    const locked = Boolean(lock) || title?.text === "藏起来的职业";
    const selected = Math.abs(card.node.x - selectedX) < 80;
    if (title) {
      // 原来：名字压在立绘腰上（+52），下面还排着简介、天赋、起始卡三行。
      // 现在：名字贴到卡片底部，上面整块留给立绘；锁住的卡没有立绘，标题留在顶部。
      // 为什么：手机卡片只有 152×120，挤进四行字以后立绘被塞成 64×46 的扁条。
      face(title, FONT_TITLE, INK, "");
      const titleY = locked ? box.y + 26 * s.sy : box.y + box.h - 26 * s.sy;
      place(title, { x: box.x, y: titleY, w: box.w, h: 18 * s.sy }, locked ? 15 : 16, true);
    }
    if (locked && lock) {
      const lines = lockLines(lock.text);
      face(lock, FONT_BODY, MUTED, "500");
      place(lock, { x: box.x + 8 * s.sx, y: box.y + 57 * s.sy, w: box.w - 16 * s.sx, h: 36 * s.sy }, 14, true);
      lock.lines = lines;
      const styled = lock.node as GameNode & { style?: { lineSpacing?: number } };
      if (styled.style) styled.style.lineSpacing = 4;
      for (const extra of texts) if (extra !== title && extra !== lock) hide(extra);
    } else {
      const sheet = sheets.find((node) => Math.abs(node.x - card.node.x) < 80 && !/locked/i.test(String((node as GameNode & { texture?: string }).texture ?? "")));
      // 原来：立绘固定塞进 64×46 的框，pushImage 直接拉伸，人就被压扁了。
      // 现在：按原图宽高比缩放到名字上方那块区域，底边贴住名字，水平居中。
      // 为什么：六张职业立绘的宽高比从 0.47（治愈师）到 0.74（战士）不等，固定框必然变形。
      if (sheet) {
        portraits.push({ node: sheet, box: fitPortrait(sheet, { x: box.x + 8 * s.sx, y: box.y + 4 * s.sy, w: box.w - 16 * s.sx, h: box.h - 34 * s.sy }) });
      }
      if (selected) {
        rings.push(box);
        previewName = title?.text ?? "";
        previewBlurb = blurb;
        previewTalent = talent;
        previewStarter = starter?.text ?? "";
        previewSheet = sheet ?? null;
      }
      // 卡片里只留角色和名字；简介、天赋、起始卡统一挪到右边预览，只在选中的那张出现。
      for (const extra of texts) if (extra !== title) hide(extra);
    }
  });
  const preview = s.box(536, 8, 260, 208);
  chrome.push({ frame: "panel_parchment", box: preview });
  if (previewName) {
    captions.push({ text: previewName, x: preview.x, y: preview.y + 108 * s.sy, w: preview.w, h: 22 * s.sy, color: INK, font: 18, family: FONT_TITLE, weight: "" });
  }
  // 预览里的立绘同样按原图比例（原来 96×92 也会把瘦高的法师拉宽）。
  if (previewSheet) portraits.push({ node: previewSheet, box: fitPortrait(previewSheet, s.box(556, 12, 220, 90)) });
  const longLines = [previewBlurb, previewTalent].filter((unit): unit is PhoneUnit => Boolean(unit));
  longLines.forEach((unit, index) => {
    face(unit, FONT_BODY, INK, "500");
    unit.lines = [unit.text];
    unit.fontPx = 14;
    unit.label = undefined;
    unit.x = s.box(552, 0, 0, 0).x;
    unit.y = s.box(0, 146 + index * 24, 0, 0).y;
    unit.w = Math.max(14, Math.ceil(inkWidth(ctx, unit.text, 14, "500", FONT_BODY)) + 2);
    unit.h = 16 * s.sy;
    unit.onPaper = true;
  });
  if (previewStarter) {
    const width = Math.max(14, Math.ceil(inkWidth(ctx, previewStarter, 14, "600", FONT_BODY)) + 2);
    captions.push({
      text: previewStarter,
      x: s.box(552, 0, 0, 0).x,
      y: s.box(0, 146 + longLines.length * 24, 0, 0).y,
      w: width,
      h: 16 * s.sy,
      color: TEAL,
      font: 14,
      family: FONT_BODY,
      weight: "600",
    });
  }
  const grade = ctx.units.find((unit) => !unit.interactive && unit.text.includes("已选年级"));
  const gradeNote = ctx.units.find((unit) => !unit.interactive && unit.text.includes("给家长"));
  if (grade) {
    grade.lines = [grade.text];
    face(grade, FONT_BODY, TEAL, "500");
    pinLine(ctx, grade, s.box(48, 0, 0, 0).x, s.box(0, 323, 0, 0).y, 14);
  }
  if (gradeNote) {
    gradeNote.lines = [gradeNote.text];
    face(gradeNote, FONT_BODY, MUTED, "500");
    pinLine(ctx, gradeNote, s.box(48, 0, 0, 0).x, s.box(0, 347, 0, 0).y, 14);
  }
  captions.push({
    text: "名字",
    x: s.box(536, 0, 0, 0).x,
    y: s.box(0, 224, 0, 0).y,
    w: Math.ceil(inkWidth(ctx, "名字", 14, "600", FONT_BODY)) + 2,
    h: 16 * s.sy,
    color: INK,
    font: 14,
    family: FONT_BODY,
    weight: "600",
  });
  if (name) {
    const field = s.box(536, 248, 260, 48);
    chrome.push({ frame: "input_normal", box: field });
    const placeholder = name.text === "给角色起个名字";
    face(name, FONT_BODY, placeholder ? "#766758" : INK, "500");
    name.fontPx = 14;
    name.lines = [name.text];
    // 原来：文字只占 16 高的一条，点输入框上下多半会点空，键盘根本弹不出来。
    // 现在：热区铺满整块输入框，文字用 labelDy 挪回原来的位置。
    // 为什么：名字框现在是点一下才出键盘的入口，热区必须是孩子看到的那一整块。
    name.x = field.x + 16 * s.sx;
    name.y = field.y;
    name.w = Math.max(14, field.w - 28 * s.sx);
    name.h = field.h;
    name.labelDy = Math.max(0, (field.h - 16 * s.sy) / 2);
    name.onPaper = true;
    name.label = undefined;
  }
  if (go) {
    const box = s.box(536, 304, 120, 48);
    face(go, FONT_TITLE, INK, "");
    place(go, box, 18, true);
    chrome.push({ frame: "btn_primary_normal", box });
  }
  if (retry) {
    const box = s.box(668, 304, 128, 48);
    face(retry, FONT_TITLE, INK, "");
    place(retry, box, 16, true);
    chrome.push({ frame: "btn_secondary_normal", box });
  }
  for (const unit of ctx.units) {
    if (unit.onPaper || unit.interactive || !unit.text.trim()) continue;
    hide(unit);
  }
  return { hero: null, skipMasks: true, chrome, captions, portraits, skipSheets: sheets, rings };
}

function walk(scene: PhoneContext["scene"]): GameNode[] {
  const out: GameNode[] = [];
  const visit = (node: GameNode) => {
    out.push(node);
    const list = (node as GameNode & { list?: GameNode[] }).list;
    if (list) for (const child of list) visit(child);
  };
  for (const node of scene.children.list) visit(node);
  return out;
}

function labelExamHits(ctx: PhoneContext): void {
  for (const unit of ctx.units) {
    if (!unit.interactive || unit.text.trim()) continue;
    const frame = String((unit.node as GameNode & { frame?: string }).frame ?? "");
    if (frame.includes("exam_mid")) {
      unit.text = "期中挑战";
      unit.lines = ["期中挑战"];
    } else if (frame.includes("exam_final")) {
      unit.text = "期末大挑战";
      unit.lines = ["期末大挑战"];
    } else if (unit.node.type === "image" || unit.node.type === "sprite") hide(unit);
  }
}

function splitBanner(text: string): { unit: string; learned: string } {
  const at = text.indexOf("：");
  if (at > 0 && text.slice(at + 1).includes("已学")) return { unit: text.slice(0, at).trim(), learned: text.slice(at + 1).trim() };
  return { unit: text.trim(), learned: "" };
}

function statClauses(text: string): { lead: string; stats: string } {
  const parts = text.split(/\s{2,}/).map((part) => part.trim()).filter(Boolean);
  const leadIndex = parts.findIndex((part) => /学堂|真棒|学过|学完/.test(part));
  if (leadIndex < 0) return { lead: "", stats: parts.join("  ·  ") };
  const lead = parts[leadIndex] ?? "";
  const stats = parts.filter((_, index) => index !== leadIndex).join("  ·  ");
  return { lead, stats };
}

function layoutStages(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const banner = ctx.units.find((unit) => !unit.interactive && unit.text.includes("·") && /已学\s*\d+\//.test(unit.text));
  if (!banner) return layoutStagesLoose(ctx, chrome);
  return layoutStagesHud(ctx, chrome, banner);
}

/**
 * 关卡点的中心，落在这一档 844×390 裁切里的路中心线上。
 *
 * 原来这五个点是手摆的「裁切槽位」，和地图上的路没有任何关系 —— 真机上五个点
 * 全部飘在草地上。桌面端的 NODE_AT 是贴着路写的，但手机这一档的裁切和桌面不同
 * （coverFocusFor("stages") = 0.45/0.55），直接换算过来会掉进底栏和左牌里。
 *
 * 现在按路算：把 home 那张图里的路抠出来，取中心线（art 坐标 38,798 → 682,393），
 * 再用 coverBox 的同一套换算落到设计坐标，最后挑五个互不重叠、不压 HUD 的点。
 * 九张章节地图共用同一条路的模板（已逐张比对过），所以一张表够用。
 *
 * 顺序和桌面一致：从路的左下端往右上端走，boss 在尽头。
 */
const STAGE_NODE_CENTERS: Array<[number, number]> = [
  [249, 261],
  [225, 182],
  [211, 80],
  [327, 57],
  [442, 151],
];
const STAGE_NODE_SIZE = 64;
const STAGE_BOSS_NODE_SIZE = 80;

function stageNodeFrame(frame: string): boolean {
  if (!frame.startsWith("map_node_") || frame.includes("exam")) return false;
  return frame === "map_node_current" || frame === "map_node_locked" || frame === "map_node_cleared" || frame.startsWith("map_node_boss");
}

/** One line at the spec origin. A live line that is wider wraps inside the board and stays at least 14. */
function seatLine(ctx: PhoneContext, unit: PhoneUnit, x: number, originY: number, size: number, maxW: number): void {
  const sample = unit.lines[0] || unit.text;
  const width = ctx.measure ? ctx.measure(sample, size, unit.weight, unit.family) : textWidth(ctx, sample, size);
  if (width <= maxW + 0.5) {
    pinLine(ctx, unit, x, originY, size);
    return;
  }
  unit.fontPx = Math.max(14, size);
  ctx.fitText(unit, Math.max(14, maxW));
  unit.x = x;
  unit.y = originY - size / 2;
  unit.onPaper = true;
}

function placeStageNodes(ctx: PhoneContext, s: ReturnType<typeof scaler>): void {
  const images = ctx.images.filter((image) => stageNodeFrame(frameOf(image)));
  images.forEach((image, index) => {
    const center = STAGE_NODE_CENTERS[index];
    if (!center) return;
    const size = frameOf(image).startsWith("map_node_boss") ? STAGE_BOSS_NODE_SIZE : STAGE_NODE_SIZE;
    const box = s.box(center[0] - size / 2, center[1] - size / 2, size, size);
    placeImage(image, box);
    const unit = ctx.units.find((item) => item.node === image.node);
    if (!unit) return;
    unit.x = box.x;
    unit.y = box.y;
    unit.w = box.w;
    unit.h = box.h;
    unit.onPaper = true;
    unit.fontPx = 0;
    unit.lines = [];
  });
}

/**
 * 原来：第一眼把整章统计和本关句子堆在 360×276 的左牌里，右边再空一块羊皮纸。
 * 现在：第一眼只留这一关。整章统计在「本章详情」展开后的右牌上。空右牌收掉。
 * 为什么：方案甲先看这一关。句子用存档里的原文和活数字，不改写，不把示例 3/7、7/7 写死。
 */
function layoutStagesHud(ctx: PhoneContext, chrome: PhoneChrome[], banner: PhoneUnit): PhoneLayout {
  const s = scaler(ctx.view);
  const marks: PhoneMark[] = [];
  const padX = 8 * s.sx;
  const padY = 8 * s.sy;
  const open = (ctx.scene as { __mapChapterDetail?: boolean }).__mapChapterDetail === true;
  // 牌子原来在左上（56,16），正好压在路的上半段上 —— 关卡点要落在路上就只能被牌子盖住。
  // 现在整列挪到右边：路只走到 x≈442，右边是空的。展开的「本章详情」排在它下面。
  pushSheet(chrome, s.box(488, 16, 340, 170), padX, padY);
  if (open) pushSheet(chrome, s.box(488, 186, 340, 110), padX, padY);
  chrome.push({ frame: "panel_wood", box: s.box(56, 300, 732, 64), sourceHalf: true });
  const back = ctx.units.find((unit) => unit.interactive && (unit.text.startsWith("回村子") || unit.text.startsWith("返回")));
  if (back) place(back, s.box(504, 28, 120, 48), 16);
  const detailButton = ctx.units.find((unit) => unit.interactive && unit.text === "本章详情");
  if (detailButton) {
    const box = s.box(632, 28, 136, 48);
    face(detailButton, HUD_TITLE, HUD_INK, "");
    place(detailButton, box, 16, true);
    chrome.push({ frame: open ? "btn_secondary_pressed" : "btn_secondary_normal", box });
  }
  const bar: Array<[string, number, number]> = [
    ["上一章", 64, 154],
    ["下一章", 226, 154],
    ["去学堂", 388, 170],
    ["小战斗", 566, 214],
    ["再战", 566, 214],
  ];
  const placedBar = new Set<PhoneUnit>();
  for (const [label, x, width] of bar) {
    const unit = ctx.units.find((item) => item.interactive && item.text === label && !placedBar.has(item));
    if (!unit) continue;
    placedBar.add(unit);
    place(unit, s.box(x, 308, width, 48), 16);
  }
  const texts = ctx.units.filter((unit) => !unit.interactive && unit.text.trim());
  const duplicate = texts.find((unit) => unit !== banner && banner.text.includes(`· ${unit.text}：`));
  if (duplicate) hide(duplicate);
  for (const unit of texts) {
    if (unit.text.trim() === "?") hide(unit);
  }
  const captions: PhoneCaption[] = [];
  const textX = s.box(512, 0, 0, 0).x;
  const glanceMax = s.box(0, 0, 300, 0).w;
  const parts = splitBanner(banner.text);
  castLine(banner, parts.unit, HUD_BODY, 15, "600", HUD_INK);
  seatLine(ctx, banner, textX, s.box(0, 90, 0, 0).y, 15, glanceMax);
  const detail = texts.find((unit) => unit !== banner && !unit.onPaper && (unit.text.includes("熟练") || unit.text.includes("关通过") || unit.text.includes("没在学堂") || unit.text.includes("真棒")));
  const index = texts.find((unit) => !unit.onPaper && /第\s*\d+\s*\/\s*\d+\s*章/.test(unit.text));
  const stageName = texts.find((unit) => !unit.onPaper && unit !== duplicate && unit !== detail && unit !== index && unit.family.includes("ZCOOL") && unit.text.length <= 12);
  const status = texts.find((unit) => !unit.onPaper && unit !== stageName && /^(进行中|未开启|可挑战|已通过|已学完)$/.test(unit.text));
  const learned = texts.find((unit) => !unit.onPaper && unit !== detail && /^(本关|本章)已学/.test(unit.text));
  const wins = texts.find((unit) => !unit.onPaper && unit.text.includes("小战斗") && unit.text.includes("胜"));
  const hint = texts.find((unit) => !unit.onPaper && unit !== wins && (unit.text.includes("可以去学堂") || unit.text.includes("没有要学的新词") || (unit.text.includes("赢") && unit.text.includes("小战斗"))));
  if (stageName && stageName !== banner) {
    castLine(stageName, stageName.text, HUD_TITLE, 18, "", HUD_INK);
    seatLine(ctx, stageName, textX, s.box(0, 114, 0, 0).y, 18, glanceMax);
    if (status) {
      const stageWidth = ctx.measure ? ctx.measure(stageName.text, 18, "", HUD_TITLE) : textWidth(ctx, stageName.text, 18);
      castLine(status, status.text, HUD_BODY, 14, "600", HUD_TEAL);
      pinLine(ctx, status, textX + stageWidth + 12 * s.sx, s.box(0, 114, 0, 0).y, 14);
    }
  } else if (status) {
    castLine(status, status.text, HUD_BODY, 14, "600", HUD_TEAL);
    pinLine(ctx, status, textX, s.box(0, 114, 0, 0).y, 14);
  }
  if (learned) {
    castLine(learned, learned.text, HUD_BODY, 14, "600", HUD_TEAL);
    seatLine(ctx, learned, textX, s.box(0, 138, 0, 0).y, 14, glanceMax);
  }
  if (hint) {
    castLine(hint, hint.text, HUD_BODY, 14, "500", HUD_MUTED);
    seatLine(ctx, hint, textX, s.box(0, 162, 0, 0).y, 14, glanceMax);
  }
  // 展开牌排在主牌下面（488,186,300,110），行距压到 18 才放得下五句。
  const detailX = s.box(512, 0, 0, 0).x;
  const detailMax = s.box(0, 0, 300, 0).w;
  if (open) {
    if (parts.learned) captions.push(captionLine(ctx, parts.learned, detailX, s.box(0, 219, 0, 0).y, 14, HUD_TEAL, HUD_BODY, "600"));
    if (detail) {
      const stats = statClauses(detail.text);
      if (stats.lead && stats.stats) {
        castLine(detail, stats.lead, HUD_BODY, 14, "500", HUD_INK);
        seatLine(ctx, detail, detailX, s.box(0, 237, 0, 0).y, 14, detailMax);
        captions.push(captionLine(ctx, stats.stats, detailX, s.box(0, 255, 0, 0).y, 14, HUD_MUTED, HUD_BODY, "500"));
      } else if (stats.lead) {
        castLine(detail, stats.lead, HUD_BODY, 14, "500", HUD_INK);
        seatLine(ctx, detail, detailX, s.box(0, 237, 0, 0).y, 14, detailMax);
      } else if (stats.stats) {
        castLine(detail, stats.stats, HUD_BODY, 14, "500", HUD_MUTED);
        seatLine(ctx, detail, detailX, s.box(0, 255, 0, 0).y, 14, detailMax);
      } else hide(detail);
    }
    // 这块牌只有 110 高，放不下五句。「第 x/y 章」和战绩并成一行。
    let tailX = detailX;
    if (index) {
      castLine(index, index.text, HUD_BODY, 14, "500", HUD_MUTED);
      seatLine(ctx, index, tailX, s.box(0, 273, 0, 0).y, 14, detailMax);
      const indexWidth = ctx.measure ? ctx.measure(index.text, 14, "500", HUD_BODY) : textWidth(ctx, index.text, 14);
      tailX += indexWidth + 12 * s.sx;
    }
    if (wins) {
      castLine(wins, wins.text, HUD_BODY, 14, "500", HUD_INK);
      seatLine(ctx, wins, tailX, s.box(0, 273, 0, 0).y, 14, Math.max(14, detailX + detailMax - tailX));
    }
  } else {
    if (detail) hide(detail);
    if (wins) hide(wins);
    if (index) {
      // 没展开时这句原来浮在地图中上方，牌子后来挪到右边，那儿是路。
      // 章号留在左上树丛上，改成贴着字的奶油木框，不再用厚九宫格把字压在边框上。
      castLine(index, index.text, HUD_BODY, 14, "500", HUD_INK);
      seatLine(ctx, index, s.box(62, 0, 0, 0).x, s.box(0, 26, 0, 0).y, 14, detailMax);
      const chipPadX = 10 * s.sx;
      const chipPadY = 5 * s.sy;
      creamWell(
        marks,
        { x: index.x - chipPadX, y: index.y - chipPadY, w: index.w + chipPadX * 2, h: index.h + chipPadY * 2 },
        8 * Math.min(s.sx, s.sy),
      );
    }
  }
  const exams = ctx.units.filter((unit) => unit.interactive && (unit.text === "期中挑战" || unit.text === "期末大挑战"));
  exams.forEach((unit, examIndex) => {
    // 原来在 x=560，展开牌搬过来以后会压住它。挪到路右边的草地上（路在这一段最右只到 x≈280）。
    const box = s.box(320, 248 - examIndex * 56, 148, 48);
    face(unit, HUD_TITLE, HUD_INK, "");
    place(unit, box, 16, true);
    chrome.push({ frame: "btn_primary_normal", box });
  });
  placeStageNodes(ctx, s);
  // 地图上的单词卡在遮罩子树里，手机版根本不画它；热区却还在，
  // 会压住关卡节点和底部木条（间距被算成 -17，点击也会抢走）。
  for (const unit of ctx.units) {
    const frame = String((unit.node as GameNode & { frame?: string }).frame ?? "");
    if (frame === "map_word_card") unit.node.visible = false;
  }
  for (const unit of texts) {
    if (unit.onPaper || !unit.text.trim()) continue;
    hide(unit);
  }
  for (const unit of ctx.units) {
    if (!unit.interactive || unit.onPaper || !unit.text.trim()) continue;
    hide(unit);
  }
  return { hero: null, skipMasks: true, chrome, captions, marks };
}

function layoutStagesLoose(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  for (const unit of ctx.units) {
    if (unit.text.trim() === "?" || unit.text === "本章详情") hide(unit);
  }
  const back = ctx.units.find((unit) => unit.interactive && (unit.text.startsWith("回村子") || unit.text.startsWith("返回")));
  if (back) place(back, s.box(68, 28, Math.max(100, textWidth(ctx, back.text, 16) + 28), 44), 16);
  chrome.push({ frame: "panel_parchment", box: s.box(56, 16, 360, 260) });
  chrome.push({ frame: "panel_parchment", box: s.box(428, 16, 360, 260) });
  const bar = ["上一章", "下一章", "去学堂", "再战", "小战斗", "期中挑战", "期末大挑战"];
  let x = s.box(64, 0, 0, 0).x;
  const y = s.box(0, 312, 0, 0).y;
  const h = s.box(0, 0, 0, 48).h;
  chrome.push({ frame: "panel_wood", box: s.box(56, 300, 732, 64) });
  for (const label of bar) {
    const unit = ctx.units.find((item) => item.interactive && item.text === label);
    if (!unit) continue;
    const exam = label === "期中挑战" || label === "期末大挑战";
    const width = exam ? s.box(0, 0, 148, 0).w : s.box(0, 0, 108, 0).w;
    place(unit, { x, y, w: width, h }, 16, exam);
    if (exam) chrome.push({ frame: "btn_primary_normal", box: { x: unit.x, y: unit.y, w: unit.w, h: unit.h } });
    x += width + 8 * s.sx;
  }
  let extraX = s.box(430, 0, 0, 0).x;
  const extraY = s.box(0, 248, 0, 0).y;
  for (const unit of ctx.units.filter((item) => item.interactive && !item.onPaper && item.text.trim())) {
    const width = Math.max(s.box(0, 0, 96, 0).w, Math.min(s.box(0, 0, 140, 0).w, textWidth(ctx, unit.text, 14) + 24 * s.sx));
    if (extraX + width > ctx.view.w - 8) break;
    place(unit, { x: extraX, y: extraY, w: width, h: s.box(0, 0, 0, 44).h }, 14);
    extraX += width + 8 * s.sx;
  }
  const words = ctx.units.filter((unit) => !unit.onPaper && !unit.interactive && unit.node.name !== "stage:gloss" && /^[A-Za-z][A-Za-z' -]*$/.test(unit.text));
  const glosses = ctx.units.filter((unit) => unit.node.name === "stage:gloss");
  const usedGloss = new Set<PhoneUnit>();
  let wordY = s.box(0, 28, 0, 0).y;
  const wordLimit = s.box(0, 250, 0, 0).y;
  for (const word of words) {
    if (wordY > wordLimit) {
      hide(word);
      continue;
    }
    ink(word);
    place(word, { x: s.box(444, 0, 0, 0).x, y: wordY, w: s.box(0, 0, 120, 0).w, h: s.box(0, 0, 0, 20).h }, 14);
    const gloss = glosses.find((item) => !usedGloss.has(item) && String(item.node.data.get("en") || "") === word.text.toLowerCase());
    if (gloss) {
      usedGloss.add(gloss);
      ink(gloss, "#46363A");
      place(gloss, { x: s.box(570, 0, 0, 0).x, y: wordY, w: s.box(0, 0, 190, 0).w, h: s.box(0, 0, 0, 20).h }, 14);
    }
    wordY += s.box(0, 0, 0, 22).h;
  }
  for (const gloss of glosses) if (!usedGloss.has(gloss)) hide(gloss);
  let yText = s.box(0, 78, 0, 0).y;
  for (const unit of ctx.units.filter((item) => !item.onPaper && !item.interactive && item.text.trim() && item.node.name !== "stage:gloss" && item.text.trim() !== "?").sort((a, b) => a.designY - b.designY)) {
    ink(unit, unit.text.includes("已通过") || unit.text.includes("已学") ? "#1F6F64" : "#3B2A20");
    yText = write(ctx, unit, s.box(76, 0, 0, 0).x, yText, s.box(0, 0, 320, 0).w, unit.text.length <= 8 ? 16 : 14) + 4 * s.sy;
  }
  return { hero: null, skipMasks: true, chrome };
}

function lifeReadout(scene: PhoneContext["scene"]): { asked: number | null; player: number | null; enemy: number | null } {
  const host = scene as {
    state?: { questionsAsked?: number; phase?: string; playerHp?: number; playerMaxHp?: number; enemyHp?: number; enemyMaxHp?: number };
    displayHp?: { playerHp?: number; enemyHp?: number };
  };
  const state = host.state;
  if (!state) return { asked: null, player: null, enemy: null };
  const asked = state.phase === "question" && typeof state.questionsAsked === "number" && Number.isFinite(state.questionsAsked) && state.questionsAsked >= 1
    ? state.questionsAsked
    : null;
  const ratio = (hp: number | undefined, max: number | undefined): number | null => {
    if (typeof hp !== "number" || typeof max !== "number" || !(max > 0) || !Number.isFinite(hp)) return null;
    return Math.max(0, Math.min(1, hp / max));
  };
  const playerHp = typeof host.displayHp?.playerHp === "number" ? host.displayHp.playerHp : state.playerHp;
  const enemyHp = typeof host.displayHp?.enemyHp === "number" ? host.displayHp.enemyHp : state.enemyHp;
  return { asked, player: ratio(playerHp, state.playerMaxHp), enemy: ratio(enemyHp, state.enemyMaxHp) };
}

function parkBar(bars: PhoneBar[], x: number, y: number, w: number, h: number, ratio: number | null, tone: PhoneBar["tone"], floorY: number): void {
  if (ratio == null || !(w > 8) || !(h > 4)) return;
  let top = y;
  if (top + h > floorY - 4) top = floorY - 4 - h;
  if (top < y - 1 || top < 8) return;
  bars.push({ x, y: top, w, h, ratio, tone });
}

function layoutBattle(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  // 角色位置是「基准」，血条和名字都从它推导 —— 不能各写各的常量。
  // 原来主角脚点在 160、血条左边缘 72 宽 168（中心 156），是对齐的；后来主角为了
  // 避开房门挪到 236，血条没跟着走，真机上就成了「人物贴在血条右端，不在正中间」。
  // 敌方同理：血条中心 675，boss 却摆在 700。现在两边都从同一个中心算。
  // 主角用脚点（各姿势下稳定），boss / 小怪用裁块中心（bossBox 已按裁块居中）。
  const HERO_X = 236;
  const ENEMY_X = 700;
  const PLAYER_BAR_W = 168;
  const ENEMY_BAR_W = 110;
  const playerBarX = HERO_X - PLAYER_BAR_W / 2;
  const enemyBarX = ENEMY_X - ENEMY_BAR_W / 2;
  const actions = ["攻击", "格挡", "治疗"];
  const skillish = (text: string) => /★|基础招式|盾击|战吼|坚守|旋风斩/.test(text);
  const prompt = ctx.units.find((unit) => !unit.interactive && (unit.text.includes("意思") || unit.text.includes("？") || unit.text.includes("?") || unit.text.includes("怎么说")));
  const options = ctx.units.filter((unit) => unit.interactive && unit.text.trim() && !actions.includes(unit.text) && !skillish(unit.text) && !unit.text.startsWith("返回") && !unit.text.startsWith("回"));
  if (prompt && options.length) {
    chrome.push({ frame: "panel_parchment", box: s.box(56, 228, 732, 126) });
    ink(prompt);
    place(prompt, s.box(80, 240, 680, 28), 18);
    options.slice(0, 4).forEach((option, index) => {
      const box = s.box(76 + index * 176, 278, 160, 48);
      place(option, box, 16, true);
      // 选项是 container，place 不会给它打 center；不打的话文字会贴在左边，
      // 压在自己的小圆点和左侧描边上。
      if (option.label !== "center") option.label = "center";
      chrome.push({ frame: "option_normal", box });
    });
  }
  const actionUnits = actions.map((label) => ctx.units.find((unit) => unit.interactive && unit.text === label)).filter((unit): unit is PhoneUnit => Boolean(unit));
  if (!prompt && actionUnits.length) {
    actionUnits.forEach((unit, index) => {
      const box = s.box(220 + index * 140, 300, 128, 48);
      // 原来：只换底框不换字色。治疗留着主按钮的奶油白字，压在奶油色副按钮上，等于没字。
      // 现在：主按钮奶油白字，副按钮墨色字。
      face(unit, FONT_TITLE, index === 0 ? "#FFF4DC" : INK);
      place(unit, box, 18, true);
      chrome.push({ frame: index === 0 ? "btn_primary_normal" : "btn_secondary_normal", box });
    });
  }
  const leave = ctx.units.find((unit) => unit.interactive && (unit.text.startsWith("回") || unit.text.includes("再试") || unit.text.includes("结局")));
  if (leave) place(leave, s.box(56, 16, Math.max(100, textWidth(ctx, leave.text, 16) + 24), 44), 16);
  const hud = ctx.units.filter((unit) => !unit.onPaper && !unit.interactive && unit.text.trim());
  const life = lifeReadout(ctx.scene);
  if (prompt && life.asked != null) {
    const name = hud.find((unit) => unit.designX < 500 && unit.designY < 120 && unit.text.length <= 12 && !/[？?题]/.test(unit.text));
    if (name) {
      name.text = `${name.text} · 第${life.asked}题`;
      name.lines = [name.text];
    }
  }
  let leftY = s.box(0, 20, 0, 0).y;
  let rightY = leftY;
  const nameUnits: PhoneUnit[] = [];
  for (const unit of hud.sort((a, b) => a.designY - b.designY)) {
    const top = unit.designY < 160 && unit.text.length <= 22 && !/效果|基础|★|答对/.test(unit.text);
    if (!top) {
      hide(unit);
      continue;
    }
    ink(unit);
    if (unit.designX > 700) rightY = write(ctx, unit, s.box(enemyBarX, 0, 0, 0).x, rightY, s.box(0, 0, 110, 0).w, 14);
    else leftY = write(ctx, unit, s.box(playerBarX, 0, 0, 0).x, leftY, s.box(0, 0, 220, 0).w, 14);
    nameUnits.push(unit);
  }
  // 名字垫不透明奶油纸。纸片底边和血条顶留空隙，不骑在血条描边上。名字仍从血条左缘起笔。
  const marks: PhoneMark[] = [];
  const namePadX = 8 * s.sx;
  const namePadY = 3 * s.sy;
  for (const unit of nameUnits) {
    creamWell(
      marks,
      { x: unit.x - namePadX, y: unit.y - namePadY, w: unit.w + namePadX * 2, h: unit.h + namePadY * 2 },
      8 * Math.min(s.sx, s.sy),
    );
  }
  // 原来：血条只在出题时画。现在：一直画。
  // 为什么：选招式的回合也有血量，看不到血条就不知道谁快没血了。
  const bars: PhoneBar[] = [];
  const barH = 16 * s.sy;
  const floorY = s.box(0, prompt ? 226 : 250, 0, 0).y;
  const barGap = namePadY + 6 * s.sy;
  parkBar(bars, s.box(playerBarX, 0, 0, 0).x, leftY + barGap, PLAYER_BAR_W * s.sx, barH, life.player, "teal", floorY);
  parkBar(bars, s.box(enemyBarX, 0, 0, 0).x, rightY + barGap, ENEMY_BAR_W * s.sx, barH, life.enemy, "coral", floorY);
  // 原来：三张招式卡挤在 y=148 的 64 宽小格里，12px 字压在树上。现在：各有羊皮纸底、13px 字。
  const skills = ctx.units.filter((unit) => unit.interactive && !unit.onPaper && unit.text.trim());
  skills.slice(0, 3).forEach((unit, index) => {
    const box = s.box(292 + index * 118, prompt ? 150 : 208, 108, 52);
    chrome.push({ frame: "panel_parchment", box });
    face(unit, FONT_TITLE, INK, "");
    place(unit, box, 13, true);
  });
  for (const unit of skills.slice(3)) hide(unit);
  for (const image of ctx.images) {
    const key = `${textureOf(image)} ${frameOf(image)}`;
    if (/monster|enemy|pawn|spirit/i.test(key) && !/card_frame_|skill_/.test(key)) placeImage(image, s.box(ENEMY_X - 70, 64, 140, 140));
    // boss 的键是 boss_<章节>_<姿势>，和上面的正则一个都不沾边；不摆就被 dropUnplaced 清成 0。
    else if (/^boss_/i.test(textureOf(image)) && !/glow|badge|fx|shadow|cloak|cover|crown|compass/i.test(key)) {
      placeImage(image, bossBox(image, s, 204, ENEMY_X, 160));
    }
  }
  // 原来脚点 x=160 落在小屋门口。现在往右挪到草地上，不压住房门和招式卡。
  const foot = s.box(HERO_X, 202, 0, 0);
  return { hero: placeHero(ctx, foot.x, foot.y, 138 * s.sy), skipMasks: true, chrome, bars, marks };
}

interface ResultsWord {
  english?: string;
  gloss?: string;
  correct?: boolean;
}

interface ResultsCard {
  id?: string;
  name?: string;
  from?: number;
  to?: number;
}

interface ResultsItem {
  id?: string;
  heading?: string;
  line?: string;
  atlas?: string;
  frame?: string;
}

interface ResultsView {
  won?: boolean;
  correct?: number;
  total?: number;
  words?: ResultsWord[];
  xpBefore?: number;
  xpAfter?: number;
  practiceOnly?: boolean;
  card?: ResultsCard | null;
  items?: ResultsItem[];
}

interface ResultsHost {
  view?: ResultsView;
  __resultsWordScroll?: number;
  __resultsWordMax?: number;
  __resultsWordClip?: Box;
  __resultsRewardScroll?: number;
  __resultsRewardMax?: number;
  __resultsRewardClip?: Box;
}

const FONT_TITLE = '"ZCOOL KuaiLe", "Noto Sans SC", sans-serif';
const FONT_BODY = '"Noto Sans SC", "WenQuanYi Micro Hei", sans-serif';
const FONT_LATIN = '"Nunito", "Noto Sans SC", sans-serif';
/** ZCOOL 「胜利！」 ink center is 275 units left of the advance center, and 21 units below the em center. upem 1000. */
const VICTORY_INK_LEFT_EM = 275 / 1000;
const VICTORY_INK_BELOW_EM = 21 / 1000;
const TEAL = "#1F6F64";
const INK = "#3B2A20";
const CREAM = "#FFF4DC";
const MUTED = "#46363A";
const WOOD = "#9A6B47";
const NOTE = "#61402D";
const LOSS_LINE = "打输了不会丢东西，放心再来！";

function resultsView(ctx: PhoneContext): ResultsView | null {
  const view = (ctx.scene as ResultsHost).view;
  if (!view || typeof view !== "object") return null;
  if (typeof view.won !== "boolean" && !Array.isArray(view.words)) return null;
  return view;
}

function wonBattle(ctx: PhoneContext): boolean {
  const view = resultsView(ctx);
  if (view && typeof view.won === "boolean") return view.won;
  return ctx.units.some((unit) => unit.text.includes("胜利") || unit.text.includes("打败了"));
}

function skillFrame(id: string): string {
  if (id.endsWith("-base") || id.startsWith("basic-")) return "skill_base";
  return `skill_${id.split("-").join("_")}`;
}

function face(unit: PhoneUnit, family: string, color: string, weight = ""): void {
  unit.family = family;
  unit.weight = weight;
  const paint = (node: GameNode) => {
    const styled = node as GameNode & { style?: { fontFamily?: string; color?: string; fontStyle?: string } };
    if (!styled.style) styled.style = {};
    styled.style.fontFamily = family;
    styled.style.color = color;
    styled.style.fontStyle = weight;
    const list = (node as GameNode & { list?: GameNode[] }).list;
    if (!list) return;
    for (const child of list) paint(child);
  };
  paint(unit.node);
}

function characterSheets(scene: PhoneContext["scene"]): GameNode[] {
  const sheets: GameNode[] = [];
  const visit = (node: GameNode) => {
    const key = String((node as GameNode & { texture?: string }).texture ?? "");
    if (key.startsWith("cls:")) sheets.push(node);
    const list = (node as GameNode & { list?: GameNode[] }).list;
    if (list) for (const child of list) visit(child);
  };
  for (const node of scene.children.list) visit(node);
  return sheets;
}

/**
 * 原来：胜利页把桌面的「答对 / 一共 / 经验 / 获得物品」再堆进一张小木牌。
 * 现在：按已采用的 v0.3 结算稿排横屏胜利页。分数、单词和奖励读这一场的结果。
 * 为什么：稿上的 5/5 和 flower 只是样子。坐标是稿面假设，不是实机安全区。
 */
function layoutVictory(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const view = resultsView(ctx);
  const host = ctx.scene as ResultsHost;
  for (const fill of ctx.fills) {
    fill.w = 0;
    fill.h = 0;
  }
  const board = s.box(56, 72, 732, 228);
  chrome.push({ frame: "panel_parchment", box: board });
  ctx.fills.push({
    x: 372 * s.sx,
    y: 116 * s.sy,
    w: Math.max(1, 2 * s.sx),
    h: 168 * s.sy,
    color: 0xd9c7a6,
    role: "sheet",
  });

  const cont = ctx.units.find((unit) => unit.interactive && (unit.text === "继续" || unit.text.includes("结局")));
  const academy = ctx.units.find((unit) => unit.interactive && unit !== cont && /学堂/.test(unit.text));
  const title = ctx.units.find((unit) => !unit.interactive && (unit.text.includes("胜利") || unit.text.includes("打败了")));
  const used = new Set<PhoneUnit>();
  if (title) used.add(title);
  if (cont) used.add(cont);
  if (academy) used.add(academy);
  const claim = (pred?: (unit: PhoneUnit) => boolean): PhoneUnit | null => {
    const found = ctx.units.find((unit) => !unit.interactive && !used.has(unit) && (!pred || pred(unit)));
    if (!found) return null;
    used.add(found);
    return found;
  };
  const widthOf = (text: string, font: number, weight: string, family: string): number => {
    if (ctx.measure) return Math.max(1, Math.ceil(ctx.measure(text, font, weight, family)));
    return Math.max(1, Math.ceil(textWidth(ctx, text, font)));
  };
  for (const unit of ctx.units) hide(unit);

  if (cont) {
    const box = s.box(628, 308, 160, 48);
    place(cont, box, 18 * s.sy, true);
    face(cont, FONT_TITLE, INK, "");
    chrome.push({ frame: "btn_primary_normal", box });
  }
  if (academy) {
    const font = 16 * s.sy;
    const width = Math.max(120 * s.sx, Math.min(200 * s.sx, widthOf(academy.text || "去学堂", font, "700", FONT_BODY) + 28 * s.sx));
    const box = { x: 628 * s.sx - 8 * s.sx - width, y: 308 * s.sy, w: width, h: 48 * s.sy };
    place(academy, box, font, true);
    face(academy, FONT_BODY, INK, "700");
    chrome.push({ frame: "btn_secondary_normal", box });
  }

  const floats: PhoneImage[] = [];
  const take = (pred: (image: PhoneImage) => boolean): PhoneImage | null => {
    const index = ctx.images.findIndex(pred);
    if (index < 0) return null;
    const [image] = ctx.images.splice(index, 1);
    return image ?? null;
  };
  const floatAt = (image: PhoneImage | null, box: Box) => {
    if (!image) return;
    placeImage(image, box);
    floats.push(image);
  };
  const banner = take((image) => frameOf(image) === "result_banner" || frameOf(image) === "result_banner_boss");
  const bossBanner = banner ? frameOf(banner) === "result_banner_boss" : false;
  const bannerBox = bossBanner ? s.box(122, 12, 600, 99) : s.box(162, 20, 520, 82);
  floatAt(banner, bannerBox);

  if (title) {
    const victoryMark = title.text === "胜利！";
    const font = (victoryMark ? 28 : 22) * s.sy;
    const plaqueCx = victoryMark ? 421.75 * s.sx : bannerBox.x + bannerBox.w / 2;
    const plaqueCy = victoryMark ? 58.25 * s.sy : bannerBox.y + bannerBox.h * 0.46;
    const typoCx = plaqueCx + (victoryMark ? VICTORY_INK_LEFT_EM * font : 0);
    const typoCy = plaqueCy - (victoryMark ? VICTORY_INK_BELOW_EM * font : 0);
    const textW = widthOf(title.text, font, "", FONT_TITLE) + 2;
    place(title, { x: typoCx - textW / 2, y: typoCy - font / 2, w: textW, h: font }, font, true);
    face(title, FONT_TITLE, CREAM, "");
  }

  const correct = typeof view?.correct === "number" ? view.correct : null;
  const total = typeof view?.total === "number" ? view.total : null;
  const scoreText = correct !== null && total !== null ? `${correct}/${total}` : "";
  const scoreUnit = claim((unit) => /答对/.test(unit.text)) ?? (scoreText ? claim() : null);
  claim((unit) => /一共/.test(unit.text));
  const scoreBox = s.box(88, 110, 36, 36);
  floatAt(take((image) => textureOf(image) === "results_ico_score"), scoreBox);
  if (scoreUnit && scoreText) {
    const font = 22 * s.sy;
    scoreUnit.text = scoreText;
    const textW = widthOf(scoreText, font, "700", FONT_LATIN);
    place(scoreUnit, { x: scoreBox.x + scoreBox.w + 8 * s.sx, y: scoreBox.y + (scoreBox.h - font) / 2, w: textW + 2, h: font }, font);
    face(scoreUnit, FONT_LATIN, TEAL, "700");
  }

  const words = (view?.words ?? []).filter((word) => word.english).map((word) => ({
    en: String(word.english),
    zh: word.gloss ? String(word.gloss) : "",
  }));
  const heading = words.length ? claim((unit) => unit.text.includes("本场单词")) ?? claim() : null;
  if (heading) {
    const font = 16 * s.sy;
    heading.text = "本场单词";
    const textW = widthOf(heading.text, font, "700", FONT_BODY);
    place(heading, { x: 88 * s.sx, y: 147 * s.sy, w: textW + 2, h: font }, font);
    face(heading, FONT_BODY, INK, "700");
  }

  const rowFont = 15 * s.sy;
  const pitch = 23 * s.sy;
  const clip: Box = { x: 72 * s.sx, y: 171 * s.sy, w: 290 * s.sx, h: 117 * s.sy };
  const maxScroll = Math.max(0, words.length * pitch - clip.h);
  const scroll = Math.max(0, Math.min(maxScroll, host.__resultsWordScroll || 0));
  host.__resultsWordScroll = scroll;
  host.__resultsWordMax = maxScroll;
  host.__resultsWordClip = maxScroll > 0 ? clip : undefined;
  words.forEach((word, index) => {
    const y = clip.y + index * pitch - scroll;
    const enUnit = claim((unit) => unit.text === word.en) ?? claim();
    const zhUnit = word.zh ? claim((unit) => unit.text === word.zh) ?? claim() : null;
    const visible = y >= clip.y - 0.5 && y + rowFont <= clip.y + clip.h + 0.5;
    if (!visible) return;
    const enW = Math.min(140 * s.sx, widthOf(word.en, rowFont, "700", FONT_LATIN));
    const zhW = word.zh ? Math.min(108 * s.sx, widthOf(word.zh, rowFont, "", FONT_BODY)) : 0;
    const enX = 88 * s.sx;
    let zhX = 348 * s.sx - zhW;
    if (word.zh && zhX < enX + enW + 8 * s.sx) zhX = enX + enW + 8 * s.sx;
    if (enUnit) {
      enUnit.text = word.en;
      place(enUnit, { x: enX, y, w: Math.max(enW, 8), h: rowFont }, rowFont);
      face(enUnit, FONT_LATIN, INK, "700");
      enUnit.clip = clip;
    }
    if (zhUnit && word.zh) {
      zhUnit.text = word.zh;
      place(zhUnit, { x: zhX, y, w: Math.max(zhW, 8), h: rowFont }, rowFont);
      face(zhUnit, FONT_BODY, INK, "");
      zhUnit.clip = clip;
    }
  });

  interface RewardRow {
    id: string;
    label: string;
    image: PhoneImage | null;
  }
  const rows: RewardRow[] = [];
  const seen = new Set<string>();
  const addRow = (row: RewardRow) => {
    if (!row.label || seen.has(row.id)) return;
    seen.add(row.id);
    rows.push(row);
  };
  if (view && typeof view.xpBefore === "number" && typeof view.xpAfter === "number") {
    const delta = Math.round(view.xpAfter - view.xpBefore);
    if (delta > 0) addRow({ id: "xp", label: `+${delta}`, image: take((image) => textureOf(image) === "results_ico_xp") });
  } else if (view && !view.practiceOnly) {
    addRow({ id: "xp", label: "+经验", image: take((image) => textureOf(image) === "results_ico_xp") });
  }
  const items = view?.items ?? [];
  const labelOf = (item: ResultsItem): string => {
    if (item.id === "forest-cape" || item.frame === "thumb_outfit_forest_cape") return "林间斗篷";
    if (item.atlas === "atlas_skills") {
      const name = (item.line || "").trim();
      if (!name || /新技能|获得|升级|已经穿上|经验/.test(name)) return "";
      return name.includes("★") ? name : `${name} ★1`;
    }
    const named = (item.heading || "").includes("·") ? (item.heading || "").split("·").pop()?.trim() || "" : "";
    if (!named || /新外观|新称号|获得|已经穿上|升级|经验/.test(named)) return "";
    return named;
  };
  for (const item of items) {
    if (item.id !== "forest-cape" && item.frame !== "thumb_outfit_forest_cape") continue;
    addRow({
      id: "forest-cape",
      label: "林间斗篷",
      image: take((image) => frameOf(image) === (item.frame || "thumb_outfit_forest_cape")),
    });
  }
  for (const item of items) {
    if (item.atlas === "atlas_skills" || item.id === "forest-cape" || item.frame === "thumb_outfit_forest_cape") continue;
    addRow({
      id: item.id || item.frame || labelOf(item),
      label: labelOf(item),
      image: item.frame ? take((image) => frameOf(image) === item.frame && (!item.atlas || textureOf(image) === item.atlas)) : null,
    });
  }
  if (view?.card?.name) {
    const card = view.card;
    const from = Math.round(card.from ?? 1);
    const to = Math.round(card.to ?? from);
    addRow({
      id: card.id || card.name || "",
      label: `${card.name} ★${from}→★${to}`,
      image: card.id ? take((image) => frameOf(image) === skillFrame(card.id || "") && textureOf(image) === "atlas_skills") ?? null : null,
    });
  }
  for (const item of items) {
    if (item.atlas !== "atlas_skills") continue;
    addRow({
      id: item.id || item.frame || item.line || "",
      label: labelOf(item),
      image: item.frame ? take((image) => frameOf(image) === item.frame && textureOf(image) === "atlas_skills") : null,
    });
  }

  // 原来：五行 36px 奖励把行距压到大约 2px，才能塞进右栏。
  // 现在：多于一行时行距固定 8px。放不下就在羊皮纸里滚动，裁切和左侧单词列一样。
  // 为什么：2px 读不清。不能画出板外，也不能盖住继续、无字印章和胶囊。
  const icon = 36 * s.sy;
  const gap = rows.length <= 1 ? 0 : 8 * s.sy;
  const iconTop = 110 * s.sy;
  const column: Box = {
    x: 380 * s.sx,
    y: iconTop,
    w: Math.max(1, (772 - 380) * s.sx),
    h: Math.max(1, 292 * s.sy - iconTop),
  };
  const content = rows.length * icon + Math.max(0, rows.length - 1) * gap;
  const rewardMax = Math.max(0, content - column.h);
  const rewardScroll = Math.max(0, Math.min(rewardMax, host.__resultsRewardScroll || 0));
  host.__resultsRewardScroll = rewardScroll;
  host.__resultsRewardMax = rewardMax;
  host.__resultsRewardClip = rewardMax > 0 ? column : undefined;
  const scrolling = rewardMax > 0;
  const hitsColumn = (top: number, height: number) => top + height > column.y + 0.5 && top < column.y + column.h - 0.5;
  const fitsColumn = (top: number, height: number) => top >= column.y - 0.5 && top + height <= column.y + column.h + 0.5;
  rows.forEach((row, index) => {
    const y = iconTop + index * (icon + gap) - rewardScroll;
    const iconBox = { x: 396 * s.sx, y, w: icon, h: icon };
    const font = 15 * s.sy;
    const textY = y + (icon - font) / 2;
    const iconHits = !scrolling || hitsColumn(y, icon);
    // 整字才画，和左侧单词列一样。半截「+20」会读成别的字。
    const textFits = !scrolling || fitsColumn(textY, font);
    if (!iconHits && !textFits) return;
    if (row.image && iconHits) {
      if (scrolling) row.image.clip = column;
      floatAt(row.image, iconBox);
    }
    if (!textFits) return;
    const label = claim();
    if (!label) return;
    label.text = row.label;
    const textW = Math.min(300 * s.sx, widthOf(row.label, font, "700", FONT_BODY));
    place(label, { x: iconBox.x + iconBox.w + 8 * s.sx, y: textY, w: textW + 2, h: font }, font);
    face(label, FONT_BODY, TEAL, "700");
    if (scrolling) label.clip = column;
  });

  floatAt(take((image) => textureOf(image) === "results_ico_stamp"), s.box(744, 80, 28, 28));
  return { hero: null, skipMasks: true, chrome, floats, skipSheets: characterSheets(ctx.scene) };
}

function layoutResults(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  if (wonBattle(ctx)) return layoutVictory(ctx, chrome);
  return layoutResultsLoss(ctx, chrome);
}

interface LossWordRow {
  en: string;
  zh: string;
  ok: boolean;
}

function lossFacts(ctx: PhoneContext): { correct: number; words: LossWordRow[] } {
  const view = resultsView(ctx);
  if (view && view.won === false) {
    return {
      correct: typeof view.correct === "number" ? view.correct : 0,
      words: (view.words ?? []).filter((word) => word.english).map((word) => ({
        en: String(word.english),
        zh: word.gloss ? String(word.gloss) : "",
        ok: word.correct === true,
      })),
    };
  }
  const page = (ctx.scene as ResultsHost & { __lossPage?: { correct?: number; words?: LossWordRow[] } }).__lossPage;
  if (page && typeof page.correct === "number" && Array.isArray(page.words)) {
    return { correct: page.correct, words: page.words.filter((word) => word.en) };
  }
  return { correct: 0, words: [] };
}

/**
 * 原来：失败页把桌面的安慰句和经验再堆进木牌，题数还会带上总题数。
 * 现在：按失败结算 r2 排。标题「差一点点！」，题数是本场答对数「答对 N 题」，右栏只有心和整句。
 * 为什么：不写总题数，也不放假奖励。再试一次和回地图在板外。考试未通过走同一页。按钮和其他页一样用 14。
 */
function layoutResultsLoss(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const facts = lossFacts(ctx);
  const host = ctx.scene as ResultsHost;
  const gapX = Math.max(8, 8 * s.sx);
  const gapY = Math.max(8, 8 * s.sy);
  for (const fill of ctx.fills) {
    fill.w = 0;
    fill.h = 0;
  }
  chrome.push({ frame: "panel_parchment", box: s.box(56, 72, 732, 228) });
  ctx.fills.push({
    x: 332 * s.sx,
    y: 96 * s.sy,
    w: Math.max(1, s.sx),
    h: (284 - 96) * s.sy,
    color: 0xb4966e,
    role: "sheet",
  });

  const retry = ctx.units.find((unit) => unit.interactive && unit.text.includes("再试一次"));
  const map = ctx.units.find((unit) => unit.interactive && /^回地图/.test(unit.text));
  for (const unit of ctx.units) {
    if (unit === retry || unit === map) continue;
    hide(unit);
  }
  const margin = Math.max(8, 56 * s.sx);
  const retryW = Math.max(44, 168 * s.sx);
  const mapW = Math.max(44, 140 * s.sx);
  const buttonH = Math.max(44, 48 * s.sy);
  const buttonY = 300 * s.sy + gapY;
  const retryX = ctx.view.w - margin - retryW;
  const mapX = retryX - gapX - mapW;
  if (retry) {
    const box = { x: retryX, y: buttonY, w: retryW, h: buttonH };
    place(retry, box, 14, true);
    face(retry, FONT_TITLE, INK, "");
    chrome.push({ frame: "btn_primary_normal", box });
  }
  if (map) {
    const box = { x: mapX, y: buttonY, w: mapW, h: buttonH };
    place(map, box, 14, true);
    face(map, FONT_TITLE, INK, "");
    chrome.push({ frame: "btn_secondary_normal", box });
  }

  const used = new Set<PhoneUnit>();
  const claim = (pred?: (unit: PhoneUnit) => boolean): PhoneUnit | null => {
    const found = ctx.units.find((unit) => !unit.interactive && !used.has(unit) && unit.text.trim() && (!pred || pred(unit)));
    if (!found) return null;
    used.add(found);
    return found;
  };
  const widthOf = (text: string, font: number, weight: string, family: string): number => {
    if (ctx.measure) return Math.max(1, Math.ceil(ctx.measure(text, font, weight, family)));
    return Math.max(1, Math.ceil(textWidth(ctx, text, font)));
  };
  const title = claim((unit) => unit.text.includes("差一点点")) ?? claim((unit) => unit.text.includes("没关系"));
  const calm = claim((unit) => unit.text.includes("打输了不会丢东西")) ?? claim((unit) => unit.text.includes("不会丢东西"));
  const heading = facts.words.length ? claim((unit) => unit.text.includes("本场单词")) : null;
  const scorePrefix = claim((unit) => unit.text === "答对" || /^答对 \d+ 题$/.test(unit.text) || unit.text.startsWith("这次的词"));
  const rows = facts.words.map((word) => ({
    word,
    en: claim((unit) => unit.text === word.en),
    zh: word.zh ? claim((unit) => unit.text === word.zh) : null,
    note: word.ok ? null : claim((unit) => unit.text === "下次再见"),
  }));
  const scoreNum = claim((unit) => unit.text === String(facts.correct));
  const scoreSuffix = claim((unit) => unit.text === "题");

  const floats: PhoneImage[] = [];
  const take = (pred: (image: PhoneImage) => boolean): PhoneImage | null => {
    const index = ctx.images.findIndex(pred);
    if (index < 0) return null;
    const [image] = ctx.images.splice(index, 1);
    return image ?? null;
  };
  const floatAt = (image: PhoneImage | null, box: Box) => {
    if (!image) return;
    placeImage(image, box);
    floats.push(image);
  };
  floatAt(take((image) => frameOf(image) === "result_banner"), s.box(162, 20, 520, 82));
  if (title) {
    const font = 22;
    title.text = "差一点点！";
    const textW = widthOf(title.text, font, "", FONT_TITLE) + 2;
    const plaqueCx = 422 * s.sx;
    const plaqueCy = 58.25 * s.sy;
    place(title, { x: plaqueCx - textW / 2, y: plaqueCy - font / 2, w: textW, h: font }, font, true);
    face(title, FONT_TITLE, CREAM, "");
  }

  const scoreBox = s.box(92, 100, 36, 36);
  floatAt(take((image) => textureOf(image) === "results_ico_score"), scoreBox);
  const scoreY = 118 * s.sy;
  let scoreX = 136 * s.sx;
  const writeScore = (unit: PhoneUnit | null, text: string, font: number, family: string, weight: string) => {
    const piece = unit ?? claim();
    if (!piece) return;
    piece.text = text;
    const textW = widthOf(text, font, weight, family) + 2;
    place(piece, { x: scoreX, y: scoreY - font / 2, w: textW, h: font }, font);
    face(piece, family, TEAL, weight);
    scoreX += textW + gapX;
  };
  writeScore(scorePrefix, "答对", 16, FONT_BODY, "700");
  writeScore(scoreNum, String(facts.correct), 22, FONT_LATIN, "700");
  writeScore(scoreSuffix, "题", 16, FONT_BODY, "700");

  if (heading) {
    const font = 15;
    heading.text = "本场单词";
    const textW = widthOf(heading.text, font, "", FONT_TITLE) + 2;
    place(heading, { x: 92 * s.sx, y: 144 * s.sy, w: textW, h: font }, font);
    face(heading, FONT_TITLE, INK, "");
  }

  const checks: PhoneImage[] = [];
  for (;;) {
    const image = take((item) => textureOf(item) === "results_ico_word_check" || frameOf(item) === "icon_check");
    if (!image) break;
    checks.push(image);
  }
  const rowFont = 15;
  const noteFont = 14;
  const pitch = rowFont + gapY;
  const rowTop0 = 175 * s.sy;
  const listBottom = 284 * s.sy;
  const clip: Box = { x: 80 * s.sx, y: rowTop0 - 8 * s.sy, w: 244 * s.sx, h: Math.max(1, listBottom - (rowTop0 - 8 * s.sy)) };
  const maxScroll = Math.max(0, facts.words.length === 0 ? 0 : rowTop0 + (facts.words.length - 1) * pitch + rowFont - listBottom);
  const scroll = Math.max(0, Math.min(maxScroll, host.__resultsWordScroll || 0));
  host.__resultsWordScroll = scroll;
  host.__resultsWordMax = maxScroll;
  host.__resultsWordClip = maxScroll > 0 ? clip : undefined;
  host.__resultsRewardScroll = 0;
  host.__resultsRewardMax = 0;
  host.__resultsRewardClip = undefined;
  const columnRight = 324 * s.sx;
  rows.forEach((row, index) => {
    const word = row.word;
    const y = rowTop0 + index * pitch - scroll;
    const visible = y + 0.5 >= rowTop0 && y + rowFont <= listBottom + 0.5;
    if (!visible) return;
    const en = row.en ?? claim();
    const zh = word.zh ? row.zh ?? claim() : null;
    const note = word.ok ? null : row.note ?? claim();
    const enX = 116 * s.sx;
    const enW = Math.min(108 * s.sx, widthOf(word.en, rowFont, "700", FONT_LATIN));
    const naturalZh = word.zh ? widthOf(word.zh, rowFont, "", FONT_BODY) : 0;
    const noteW = note ? widthOf("下次再见", noteFont, "", FONT_BODY) : 0;
    let zhX = Math.max(230 * s.sx, enX + enW + gapX);
    let noteX = columnRight;
    if (note) {
      noteX = Math.max(252 * s.sx, zhX + naturalZh + gapX);
      if (noteX + noteW > columnRight) noteX = Math.max(zhX + gapX, columnRight - noteW);
    }
    const zhMax = Math.max(0, (note ? noteX - gapX : columnRight) - zhX);
    if (word.ok && checks.length) {
      const icon = checks.shift() ?? null;
      if (icon) {
        if (maxScroll > 0) icon.clip = clip;
        floatAt(icon, { x: 92 * s.sx, y: y - 8 * s.sy, w: 16 * s.sx, h: 16 * s.sy });
      }
    }
    if (en) {
      en.text = word.en;
      place(en, { x: enX, y, w: Math.max(enW, 8), h: rowFont }, rowFont);
      face(en, FONT_LATIN, word.ok ? INK : MUTED, "700");
      if (maxScroll > 0) en.clip = clip;
    }
    if (zh && word.zh) {
      zh.text = word.zh;
      const zhW = Math.min(zhMax, widthOf(word.zh, rowFont, "", FONT_BODY));
      place(zh, { x: zhX, y, w: zhW, h: rowFont }, rowFont);
      face(zh, FONT_BODY, MUTED, "");
      if (maxScroll > 0) zh.clip = clip;
    }
    if (note) {
      note.text = "下次再见";
      place(note, { x: noteX, y: y + (rowFont - noteFont) / 2, w: Math.max(noteW, 8), h: noteFont }, noteFont);
      face(note, FONT_BODY, NOTE, "");
      if (maxScroll > 0) note.clip = clip;
    }
  });

  const heart = take((image) => textureOf(image) === "results_ico_heart") ?? take((image) => frameOf(image) === "icon_heart");
  const heartBox = s.box(356, 164, 36, 36);
  floatAt(heart, heartBox);
  const calmUnit = calm ?? claim();
  if (calmUnit) {
    const font = 16;
    calmUnit.text = LOSS_LINE;
    const textW = widthOf(LOSS_LINE, font, "", FONT_TITLE) + 2;
    const mid = 182 * s.sy;
    place(calmUnit, { x: heartBox.x + heartBox.w + gapX, y: mid - font / 2, w: textW, h: font }, font);
    face(calmUnit, FONT_TITLE, INK, "");
  }
  return { hero: null, skipMasks: true, chrome, floats, skipSheets: characterSheets(ctx.scene) };
}

function bossArt(image: PhoneImage): boolean {
  return /boss_exam|exam:boss/i.test(`${textureOf(image)} ${frameOf(image)} ${image.node?.name ?? ""}`);
}

function bossBody(image: PhoneImage): boolean {
  if (!bossArt(image)) return false;
  if (image.node?.name === "exam:boss") return true;
  const name = `${textureOf(image)} ${frameOf(image)}`;
  if (/badge|glow|fx|cloak|cover|crown|compass|shadow/i.test(name)) return false;
  return /body/i.test(frameOf(image));
}

function placeBoss(ctx: PhoneContext, box: Box): void {
  const bodies = ctx.images.filter(bossBody);
  const portrait = bodies.find((image) => image.node?.name !== "exam:boss") ?? bodies[0];
  if (portrait) placeImage(portrait, box);
  for (const image of ctx.images) {
    if (!bossArt(image) || image === portrait) continue;
    image.x = 0;
    image.y = 0;
    image.w = 0;
    image.h = 0;
    image.placed = true;
  }
}

/**
 * 原来：考试打完以后的三块画面（胜利结算、休息一下、称号换好啦）没有手机排法。
 *       layoutExam 只认开场、题面和守护者，结算的标题、经验行、新称号全被
 *       「长度 > 22 或设计稿 y > 180」那条 HUD 规则藏掉，只剩「要戴上这个称号？」一行，
 *       两个按钮的热区还留在上一题的位置（76,278 / 252,278）。失败那条更糟：
 *       notice("休息一下") 是居中的一行字加一个「回地图」，字被藏掉，屏幕上只剩一个看不见的按钮。
 * 现在：三块画面共用一张 844×390 的羊皮纸对话框：标题、经验/称号行、提示按内容高度居中，
 *       按钮固定贴底排成一行（第一个是主按钮，第二个是次按钮）。
 * 为什么：这三块本质上是同一件事——一件事一句话加一两个出口，没必要各写一套坐标。
 */
type ExamOverlay = "results" | "wear" | "notice";

function examOverlayKind(ctx: PhoneContext): ExamOverlay | null {
  const texts = ctx.units.filter((unit) => !unit.interactive && unit.text.trim());
  if (texts.some((unit) => /完成啦|称号收好|又完成一次挑战/.test(unit.text))) return "results";
  if (texts.some((unit) => /称号换好/.test(unit.text))) return "wear";
  if (texts.some((unit) => /^休息一下$|记录对不上|还没存好|没有可用题目/.test(unit.text.trim()))) return "notice";
  return null;
}

function layoutExamDialog(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const left = 108;
  const width = 628;
  const inner = width - 56;
  chrome.push({ frame: "panel_parchment", box: s.box(left, 26, width, 338) });
  // 结算时 wipe() 已经把打架的东西清掉了，但贴图节点还挂在场景上（守护者、背景、角色纸片），
  // 不藏就会像截图里那样有一张卷轴怪浮在右上角。背景整屏的底纹留着无所谓，暗色底罩会盖住它。
  for (const image of ctx.images) {
    image.w = 0;
    image.h = 0;
    image.placed = true;
  }

  const buttons = ctx.units.filter((unit) => unit.interactive && unit.text.trim());
  const btnW = 168;
  const btnGap = 18;
  const rowW = buttons.length * btnW + Math.max(0, buttons.length - 1) * btnGap;
  const rowLeft = left + (width - rowW) / 2;
  buttons.forEach((unit, index) => {
    const box = s.box(rowLeft + index * (btnW + btnGap), 296, btnW, 46);
    place(unit, box, 17, true);
    face(unit, FONT_TITLE, INK, "");
    chrome.push({ frame: index === 0 ? "btn_primary_normal" : "btn_secondary_normal", box });
  });

  const fitFont = (text: string, base: number, weight: string): number => {
    let font = base;
    while (font > 12) {
      const wide = ctx.measure ? ctx.measure(text, font, weight, FONT_BODY) : text.length * font;
      if (wide <= inner) break;
      font -= 1;
    }
    return font;
  };
  const rows: Array<{ unit: PhoneUnit; font: number; color: string; weight: string }> = [];
  const texts = ctx.units.filter((unit) => !unit.interactive && unit.text.trim()).sort((a, b) => a.designY - b.designY);
  for (const unit of texts) {
    const text = unit.text.trim();
    if (/完成啦|称号换好|^休息一下$/.test(text)) rows.push({ unit, font: fitFont(text, 26, "700"), color: INK, weight: "700" });
    else if (/经验/.test(text)) rows.push({ unit, font: fitFont(text, 18, "700"), color: "#2F6F63", weight: "700" });
    else if (/要戴上/.test(text)) rows.push({ unit, font: fitFont(text, 16, ""), color: "#6B4A2A", weight: "" });
    else rows.push({ unit, font: fitFont(text, 19, "700"), color: "#8A5A12", weight: "700" });
  }
  const ROW_GAP = 9;
  const sum = rows.reduce((total, row) => total + row.font, 0);
  const top = 46;
  const bottom = 288;
  // 一次考试可能收下四五个新称号（前缀 + 后缀 + 本段新件），固定 9px 行距会把最后一行怼到按钮上。
  // 行距按剩余高度收，最多收到 4px；再挤就让它自己顶出去，不去缩字。
  const gap = rows.length > 1 ? Math.max(4, Math.min(ROW_GAP, Math.floor((bottom - top - sum) / (rows.length - 1)))) : 0;
  const total = sum + gap * Math.max(0, rows.length - 1);
  let y = top + Math.max(0, (bottom - top - total) / 2);
  for (const row of rows) {
    place(row.unit, { x: (left + 28) * s.sx, y: Math.round(y), w: inner * s.sx, h: Math.round(row.font) }, row.font, true);
    face(row.unit, FONT_BODY, row.color, row.weight);
    y += row.font + gap;
  }
  return { hero: null, skipMasks: true, chrome, skipSheets: characterSheets(ctx.scene) };
}

/** 题面、血条和「第 N 题」的公共尾巴：拼写题和选择题原来各抄了一份，改一处忘另一处。 */
function examHud(
  ctx: PhoneContext,
  s: ReturnType<typeof scaler>,
  options: { nameQuestion: boolean; bars: boolean },
): { captions: PhoneCaption[]; bars: PhoneBar[]; life: { asked: number | null; player: number | null; enemy: number | null } } {
  const captions: PhoneCaption[] = [];
  const life = lifeReadout(ctx.scene);
  let hudY = s.box(0, 22, 0, 0).y;
  let named = false;
  for (const unit of ctx.units) {
    if (unit.onPaper || unit.interactive || !unit.text.trim()) continue;
    if (unit.text.length > 22 || unit.designY > 180) {
      hide(unit);
      continue;
    }
    if (options.nameQuestion && life.asked != null && !named && unit.designX < 500 && !/[？?]/.test(unit.text)) {
      unit.text = `${unit.text} · 第${life.asked}题`;
      unit.lines = [unit.text];
      named = true;
    }
    ink(unit);
    hudY = write(ctx, unit, s.box(108, 0, 0, 0).x, hudY, s.box(0, 0, 220, 0).w, 14);
  }
  if (options.nameQuestion && life.asked != null && !named) {
    const tag = { x: s.box(108, 0, 0, 0).x, y: hudY, w: 140 * s.sx, h: 22 * s.sy };
    captions.push({ text: `第${life.asked}题`, x: tag.x, y: tag.y, w: tag.w, h: tag.h, color: "#3B2A20", font: 14 });
    hudY = tag.y + tag.h;
  }
  const bars: PhoneBar[] = [];
  if (options.bars) {
    const barH = 16 * s.sy;
    parkBar(bars, s.box(108, 0, 0, 0).x, hudY + 4 * s.sy, 150 * s.sx, barH, life.player, "teal", s.box(0, 68, 0, 0).y);
    parkBar(bars, s.box(620, 0, 0, 0).x, s.box(0, 50, 0, 0).y, 110 * s.sx, barH, life.enemy, "coral", s.box(0, 70, 0, 0).y);
  }
  return { captions, bars, life };
}

function layoutExam(ctx: PhoneContext, chrome: PhoneChrome[], intro: PhoneUnit | null): PhoneLayout {
  const s = scaler(ctx.view);
  if (intro) {
    chrome.push({ frame: "panel_parchment", box: s.box(100, 85, 480, 140) });
    const start = s.box(250, 292, 180, 52);
    place(intro, start, 18, true);
    chrome.push({ frame: "btn_primary_normal", box: start });
    const title = ctx.units.find((unit) => unit !== intro && (unit.text.includes("期中") || unit.text.includes("期末")));
    if (title) {
      ink(title);
      place(title, s.box(140, 100, 400, 28), 20);
    }
    const body = ctx.units.find((unit) => /准备好了|最近学过|这次练习/.test(unit.text));
    if (body) {
      ink(body, "#46363A");
      write(ctx, body, s.box(130, 136, 0, 0).x, s.box(0, 145, 0, 0).y, s.box(0, 0, 420, 0).w, 14);
    }
    placeBoss(ctx, s.box(600, 36, 170, 220));
    const portraits = placeExamAvatar(ctx, s, true);
    return { hero: placeHero(ctx, s.box(180, 220, 0, 0).x, s.box(0, 220, 0, 0).y, 130 * s.sy), skipMasks: true, chrome, portraits, skipSheets: portraits.map((item) => item.node) };
  }
  const attackEarly = ctx.units.find((unit) => unit.interactive && unit.text === "攻击");
  const overlay = examOverlayKind(ctx);
  if (overlay && !attackEarly) return layoutExamDialog(ctx, chrome);
  const promptEarly = ctx.units.find((unit) => !unit.interactive && (unit.text.includes("意思") || unit.text.includes("？") || unit.text.includes("怎么说") || unit.text.includes("?")));
  const blocked = ctx.units.find((unit) => !unit.interactive && /守护者|没有可用|先打败/.test(unit.text));
  if (!attackEarly && !promptEarly && blocked) {
    chrome.push({ frame: "panel_parchment", box: s.box(80, 80, 680, 180) });
    ink(blocked);
    write(ctx, blocked, s.box(110, 0, 0, 0).x, s.box(0, 120, 0, 0).y, s.box(0, 0, 620, 0).w, 18);
    const back = ctx.units.find((unit) => unit.interactive && /回地图|返回/.test(unit.text));
    if (back) {
      const box = s.box(332, 200, 180, 48);
      place(back, box, 16, true);
      chrome.push({ frame: "btn_secondary_normal", box });
    }
    for (const unit of ctx.units) if (!unit.onPaper) hide(unit);
    return { hero: null, skipMasks: true, chrome };
  }
  for (const unit of ctx.units) {
    if (!unit.interactive && /准备好了|最近学过|这次练习/.test(unit.text)) hide(unit);
  }
  chrome.push({ frame: "panel_parchment", box: s.box(604, 16, 184, 32) });
  const right = ctx.units.find((unit) => unit.text === "期中挑战" || unit.text === "期末大挑战");
  if (right) {
    ink(right);
    place(right, s.box(604, 16, 184, 32), 14, true);
  }
  // 原来：题面只认「意思」「？」「怎么说」「?」。拼写题「用键盘拼出…」一个都没有，面板、槽位和血条整块跳过。
  // 现在：kind === "spelling" 单独一支。这一支自己声明 captions，写下题面、完成键提示和槽位，血条、守护者和头像仍用原来的位置。
  // 为什么：再往关键字里加词会把别的句子卷进来。已输入的字母在 bundle 的 spell-input 上，页面里的 document 没有这个字段。
  const spellQuestion = (ctx.scene as { state?: { question?: { kind?: string; prompt?: string; answer?: string; hint?: string | null } } }).state?.question;
  if (spellQuestion?.kind === "spelling") {
    const captions: PhoneCaption[] = [];
    const marks: PhoneMark[] = [];
    // 纸心其实只有 232–330（上下各一圈约 20px 描边），48px 槽位要求上沿多让 4px。
    chrome.push({ frame: "panel_parchment", box: s.box(56, 224, 732, 130) });
    // 48px 槽位比原来的 18px 高一行，纸心只有 232–330，整块往上收：题面 232、提示 256、槽位 276–324。
    // 为什么：panel_parchment 上下各有一圈约 20px 的描边，字放进描边上会被压住。
    const stem = s.box(80, 232, 680, 22);
    captions.push({ text: spellQuestion.prompt ?? "", x: stem.x, y: stem.y, w: stem.w, h: stem.h, color: INK, font: 18, family: FONT_BODY });
    const tip = s.box(80, 256, 680, 18);
    // 原来：这一行写死成「拼好后点键盘上的「完成」」，题面里的「连字符和撇号要原样输入。」跟着整句一起被藏掉。
    // 现在：把题目自带的 hint 接在同一行后面。hard-working、ice-skate、o'clock、T-shirt、ping-pong 才看得到规则。
    // 为什么：hint 只在这一题有值时存在，空格和槽位都不用动，面板也不会被撑高。
    const mark = spellQuestion.hint ? ` · ${spellQuestion.hint}` : "";
    captions.push({ text: `拼好后点键盘上的「完成」${mark}`, x: tip.x, y: tip.y, w: tip.w, h: tip.h, color: "#46363A", font: 14, family: FONT_BODY });
    const typed = spellInputValue();
    const answer = spellQuestion.answer ?? "";
    // 原来：整行拼成 `_ _ _ _` 用一行 18px 字画，看着不像格子，打进去的字母也没处对。
    // 现在：和学堂同一套 48px 圆角槽位（奶油底 + 木色描边，字母 36px）。
    // 为什么：考试和学堂是同一个打字行为，槽位样式不该两套；长单词按可用宽度等比缩小，最小 20。
    const letters = spellSlotLetters(answer);
    const room = 684;
    let slot = 48;
    let gap = 8;
    if (letters.length && letters.length * slot + Math.max(0, letters.length - 1) * gap > room) {
      gap = 4;
      slot = Math.max(20, Math.floor((room - Math.max(0, letters.length - 1) * gap) / letters.length));
    }
    const rowW = letters.length * slot + Math.max(0, letters.length - 1) * gap;
    const rowLeft = 80 + (room - rowW) / 2;
    const rowTop = 276;
    letters.forEach((letter, index) => {
      const box = s.box(rowLeft + index * (slot + gap), rowTop, slot, slot);
      marks.push({
        kind: "well",
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        radius: 10 * Math.min(s.sx, s.sy),
        fill: "#F6E6C4",
        stroke: WOOD,
        strokeWidth: Math.max(2, 2 * Math.min(s.sx, s.sy)),
      });
      const got = typed.toLowerCase()[letter.index] ?? "";
      if (!got || got === " ") return;
      captions.push({
        text: got,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        color: INK,
        font: slot >= 48 ? 36 : Math.max(14, Math.round(slot * 0.72)),
        family: FONT_LATIN,
        weight: "800",
      });
    });
    for (const unit of ctx.units) {
      if (!unit.interactive && (unit.text.includes("用键盘拼出") || unit.text.includes("然后 Enter") || unit.text.includes("输入框"))) hide(unit);
    }
    const hud = examHud(ctx, s, { nameQuestion: true, bars: true });
    // 守护者也对在它自己的血条下面：血条 620 起、110 宽（中心 675），150 宽的身体从 600 起才居中。
    // 玩家那一侧同理（血条 108 起、150 宽，见 placeExamAvatar）。两边同一条地面线，各自对各自的血条。
    placeBoss(ctx, hud.life.enemy != null ? s.box(600, 70, 150, 148) : s.box(620, 48, 160, 170));
    const portraits = placeExamAvatar(ctx, s, false);
    return {
      hero: placeHero(ctx, s.box(150, 190, 0, 0).x, s.box(0, 190, 0, 0).y, 120 * s.sy),
      skipMasks: true,
      chrome,
      bars: hud.bars,
      marks,
      captions: captions.concat(hud.captions),
      portraits,
      skipSheets: portraits.map((item) => item.node),
    };
  }
  const prompt = ctx.units.find((unit) => !unit.interactive && (unit.text.includes("意思") || unit.text.includes("？") || unit.text.includes("怎么说") || unit.text.includes("?")));
  const options = ctx.units.filter((unit) => unit.interactive && unit.text.trim() && unit.text !== "攻击" && !/返回|回地图|休息/.test(unit.text));
  if (prompt) {
    chrome.push({ frame: "panel_parchment", box: s.box(56, 228, 732, 126) });
    ink(prompt);
    place(prompt, s.box(80, 240, 680, 28), 18);
    options.slice(0, 4).forEach((option, index) => {
      const box = s.box(76 + index * 176, 278, 160, 48);
      place(option, box, 16, true);
      chrome.push({ frame: "option_normal", box });
    });
  }
  const attack = ctx.units.find((unit) => unit.interactive && unit.text === "攻击");
  if (attack && !prompt) {
    const box = s.box(332, 300, 160, 48);
    place(attack, box, 18, true);
    chrome.push({ frame: "btn_primary_normal", box });
  }
  const hud = examHud(ctx, s, { nameQuestion: Boolean(prompt), bars: Boolean(prompt) });
  placeBoss(ctx, prompt && hud.life.enemy != null ? s.box(600, 70, 150, 148) : s.box(620, 48, 160, 170));
  const portraits = placeExamAvatar(ctx, s, false);
  return { hero: placeHero(ctx, s.box(150, 190, 0, 0).x, s.box(0, 190, 0, 0).y, 120 * s.sy), skipMasks: true, chrome, bars: hud.bars, captions: hud.captions, portraits, skipSheets: portraits.map((item) => item.node) };
}

function placeExamAvatar(ctx: PhoneContext, s: ReturnType<typeof scaler>, intro: boolean): PhonePortrait[] {
  const node = walk(ctx.scene).find((item) => item.name === "exam:player");
  if (!node) return [];
  const image = ctx.images.find((item) => item.node === node);
  if (image) {
    image.w = 0;
    image.h = 0;
    image.placed = true;
  }
  // 原来：出题时把玩家贴在 16,48 的 72×100 格子里，头顶着「期中挑战」，脚悬在半空的相框上，整个人贴着左框。
  // 现在：和守护者同一条地面线，并且横向对在玩家血条正下方。脚 y=218，104×146（和旧格同是 0.72 比例）。
  // 为什么：玩家血条是 parkBar 从 108 起、150 宽，中心 183；183-52=131 起，104 宽的人才正好居中。
  //       顶边 72 压在血条（48–64）下面，不挡「第 N 题」和血条。
  return [{ node, box: intro ? s.box(16, 240, 80, 112) : s.box(131, 72, 104, 146) }];
}

/**
 * 原来：词卡册、复习桌、同机练习没有手机排，落到 layoutGeneric —— 把桌面上的每一行文字
 *       按设计稿的先后顺序堆进一块羊皮纸，按钮排成一排挤到纸外面。
 * 现在：各自有 844×390 的排法。这三个场景的内容形状差别太大，共用一套「往下堆」只会三边都不像。
 * 为什么：桌面上它们是 1280×800 的七列卡阵和四行清单，手机横屏只有 390 高，必须重新分栏。
 */

/** 词卡册一页的张数。和 src/game/scenes/CollectionScene.ts 的 PAGE_SIZE 必须一致，否则会被静默藏掉。 */
const COLLECTION_PAGE = 20;
/** 一页 5 列 × 4 行。102 宽的 6 列放不下「单词 + 未熟练」，124 宽才够。 */
const MASTERY_TEXT = new Set(["未熟练", "熟练", "熟练·待复习"]);

function layoutCollection(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const floats: PhoneImage[] = [];
  const book = s.box(56, 16, 676, 350);
  pushSheet(chrome, book, 16, 10);
  const back = ctx.units.find((unit) => unit.interactive && /^(返回|回村子)/.test(unit.text));
  if (back) {
    const box = s.box(68, 22, 96, 44);
    face(back, FONT_TITLE, INK, "");
    place(back, box, 15, true);
    chrome.push({ frame: "btn_secondary_normal", box, layer: "over" });
  }
  const title = ctx.units.find((unit) => !unit.interactive && unit.text.trim() === "词卡册");
  const count = ctx.units.find((unit) => !unit.interactive && unit.text.includes("已收集"));
  if (title) {
    // 标题顶落到羊皮纸内侧细边框下面，外框和浅棕细线保持连续。
    castLine(title, "词卡册", FONT_TITLE, 20, "", INK);
    pinLine(ctx, title, s.box(180, 0, 0, 0).x, s.box(0, 52, 0, 0).y, 20);
  }
  // 卡片从 74 起：返回按钮下沿在 66，留 8 的间距。
  let top = s.box(0, 74, 0, 0).y;
  if (count) {
    // 标题在左，计数跟在同一行往右排，同样落在内侧细边框下面。
    ink(count, "#46363A");
    const next = write(ctx, count, s.box(258, 0, 0, 0).x, s.box(0, 45, 0, 0).y, s.box(0, 0, 454, 0).w, 14);
    top = Math.max(top, next + 4 * s.sy);
  }
  // 桌面上每张卡都有一枚熟练度徽章，卡心在徽章心左边 51、下边 33 的位置。
  // 用徽章当锚点比按 7 列 145 的格距反推更稳：卡片少一张、多一张都不会错位。
  // 注意取 node 上的坐标：PhoneImage 的 x/y 已经是屏幕坐标（被桌面适配缩放过），
  // 只有 node.x / node.y 和 unit.design 一样是设计稿的 1280×800 坐标，两者才能比。
  const cards = ctx.images
    .filter((image) => frameOf(image).startsWith("badge_mastery"))
    .map((image) => ({ x: (image.node ? image.node.x : image.x) - 51, y: (image.node ? image.node.y : image.y) + 33, badge: image, texts: [] as PhoneUnit[] }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const loose: PhoneUnit[] = [];
  for (const unit of ctx.units) {
    if (unit.interactive || !unit.text.trim() || unit === title || unit === count) continue;
    const card = cards.find(
      (item) => unit.design.x >= item.x - 72 && unit.design.x <= item.x + 72 && unit.design.y >= item.y - 52 && unit.design.y <= item.y + 52,
    );
    if (card) card.texts.push(unit);
    else loose.push(unit);
  }
  for (const unit of loose) hide(unit);
  const colW = s.box(0, 0, 124, 0).w;
  const rowH = s.box(0, 0, 0, 66).h;
  const gapX = 6 * s.sx;
  const gapY = 4 * s.sy;
  const left = s.box(72, 0, 0, 0).x;
  cards.slice(0, COLLECTION_PAGE).forEach((card, index) => {
    const box = {
      x: left + (index % 5) * (colW + gapX),
      y: top + Math.floor(index / 5) * (rowH + gapY),
      w: colW,
      h: rowH,
    };
    chrome.push({ frame: "panel_parchment", box });
    const tone = card.texts.find((unit) => MASTERY_TEXT.has(unit.text.trim()));
    const rest = card.texts.filter((unit) => unit !== tone);
    const english = rest.find((unit) => /^[A-Za-z][A-Za-z' -]*$/.test(unit.text.trim())) ?? rest[0];
    const meaning = rest.find((unit) => unit !== english);
    if (english) {
      ink(english);
      place(english, { x: box.x + 8 * s.sx, y: box.y + 2 * s.sy, w: box.w - 40 * s.sx, h: 18 * s.sy }, 16);
    }
    // 徽章走 floats：卡片底是 chrome 画的，场景里的图在 chrome 之前落地，直接放会被卡片盖住。
    if (card.badge) {
      const at = ctx.images.indexOf(card.badge);
      if (at >= 0) ctx.images.splice(at, 1);
      placeImage(card.badge, { x: box.x + box.w - 30 * s.sx, y: box.y + 3 * s.sy, w: 24 * s.sx, h: 24 * s.sy });
      floats.push(card.badge);
    }
    // 徽章占右上角，三行字左对齐往下排：英文、释义、熟练度。
    // 释义用 place 不折行（write 会把长释义折到第三行，压在熟练度上）。
    if (meaning) {
      ink(meaning, "#46363A");
      place(meaning, { x: box.x + 8 * s.sx, y: box.y + 28 * s.sy, w: box.w - 16 * s.sx, h: 14 * s.sy }, 14);
    }
    if (tone) {
      const width = inkWidth(ctx, tone.text, 14, "", FONT_BODY);
      ink(tone, tone.text === "熟练·待复习" ? "#5C2B4A" : "#46363A");
      place(tone, { x: box.x + 8 * s.sx, y: box.y + 50 * s.sy, w: width + 2, h: 14 * s.sy }, 14);
    }
  });
  for (const card of cards.slice(COLLECTION_PAGE)) {
    for (const unit of card.texts) hide(unit);
    const at = ctx.images.indexOf(card.badge);
    if (at >= 0) ctx.images.splice(at, 1);
  }
  return { hero: null, skipMasks: true, chrome, floats };
}

/** 复习桌的「大约 10 分钟后」「现在可以复习」就是每行的到期句，用它当行键。 */
const DUE_TEXT = /现在可以复习|大约\s*\d+\s*(分钟|小时|天)后/;
const RATE_TEXT = new Set(["还没记住", "有点难", "记得", "很熟"]);

function layoutReview(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const book = s.box(56, 16, 676, 350);
  pushSheet(chrome, book, 16, 10);
  const back = ctx.units.find((unit) => unit.interactive && /^(返回|回村子)/.test(unit.text));
  if (back) {
    const box = s.box(68, 22, 96, 44);
    face(back, FONT_TITLE, INK, "");
    place(back, box, 15, true);
    chrome.push({ frame: "btn_secondary_normal", box, layer: "over" });
  }
  const title = ctx.units.find((unit) => !unit.interactive && unit.text.trim() === "复习桌");
  const subtitle = ctx.units.find((unit) => !unit.interactive && unit.text.includes("点亮徽章"));
  const hint = ctx.units.find((unit) => !unit.interactive && unit.text.includes("第一个到时间的词"));
  const extra = ctx.units.find((unit) => !unit.interactive && unit.text.includes("也到了复习时间"));
  const empty = ctx.units.find((unit) => !unit.interactive && (unit.text.includes("还没有词卡") || unit.text.includes("没有要复习的词") || unit.text.includes("没有到复习时间")));
  if (title) {
    // 标题顶落到羊皮纸内侧细边框下面。
    castLine(title, "复习桌", FONT_TITLE, 20, "", INK);
    pinLine(ctx, title, s.box(180, 0, 0, 0).x, s.box(0, 50, 0, 0).y, 20);
  }
  // 行键：到期句和徽章文字在同一行的 statusY；英文和释义在 statusY 往上 50。
  const rows = new Map<number, { english?: PhoneUnit; meaning?: PhoneUnit; tone?: PhoneUnit; due?: PhoneUnit }>();
  const rowAt = (key: number) => {
    const hit = [...rows.keys()].find((item) => Math.abs(item - key) <= 6);
    const use = hit ?? key;
    if (!rows.has(use)) rows.set(use, {});
    return rows.get(use)!;
  };
  for (const unit of ctx.units) {
    if (unit.interactive || !unit.text.trim() || unit === title || unit === subtitle || unit === empty || unit === hint || unit === extra) continue;
    if (MASTERY_TEXT.has(unit.text.trim())) rowAt(Math.round(unit.design.y)).tone = unit;
    else if (DUE_TEXT.test(unit.text)) rowAt(Math.round(unit.design.y)).due = unit;
    else {
      const row = rowAt(Math.round(unit.design.y) + 50);
      if (!row.english || unit.design.x < row.english.designX) {
        row.meaning = row.english;
        row.english = unit;
      } else row.meaning = unit;
    }
  }
  const keys = [...rows.keys()].sort((a, b) => a - b).slice(0, 4);
  // 标题和说明下移以后，行从 88 起，行距收到 6，四行仍停在纸的下沿里面。
  const top = s.box(0, 88, 0, 0).y;
  const rowH = s.box(0, 0, 0, 64).h;
  const rowGap = 6 * s.sy;
  const left = s.box(84, 0, 0, 0).x;
  const textW = s.box(0, 0, 296, 0).w;
  const placedButtons = new Set<PhoneUnit>();
  // 行高按内容算：有释义 64，没释义 42。固定 64 时第四行会顶到纸的下沿。
  let cursorY = top;
  keys.forEach((key) => {
    const row = rows.get(key)!;
    const y = cursorY;
    // 没有释义的行只放一行字和一颗 44 高的按钮，行高就是按钮高。
    const rowBox = row.meaning ? rowH : 44 * s.sy;
    cursorY += rowBox + rowGap;
    // 这一行已有的按钮：翻看释义（到期未翻）、四个评分（翻过之后）、拼写/盖住拼（点亮徽章后）。
    const mine = ctx.units
      .filter((unit) => unit.interactive && unit !== back && Math.abs(unit.design.y - key) < 55)
      .filter((unit) => unit.text === "翻看释义" || unit.text === "拼写" || unit.text === "盖住拼" || RATE_TEXT.has(unit.text));
    const ratings = mine.filter((unit) => RATE_TEXT.has(unit.text)).sort((a, b) => a.design.x - b.design.x);
    const others = mine.filter((unit) => !RATE_TEXT.has(unit.text)).sort((a, b) => a.design.x - b.design.x);
    if (row.english) {
      ink(row.english);
      write(ctx, row.english, left, y, textW, 18);
    }
    if (row.meaning) {
      ink(row.meaning, "#46363A");
      write(ctx, row.meaning, left, y + 26 * s.sy, textW, 14);
    }
    // 没有释义的行（大部分词要翻看才有），状态行直接跟在英文下面，不留一段空。
    const statusY = y + (row.meaning ? 48 : 26) * s.sy;
    if (row.tone) {
      ink(row.tone, row.tone.text === "熟练·待复习" ? "#5C2B4A" : "#46363A");
      place(row.tone, { x: left, y: statusY, w: 96 * s.sx, h: 16 * s.sy }, 14);
    }
    if (row.due) {
      ink(row.due, "#46363A");
      place(row.due, { x: left + 104 * s.sx, y: statusY, w: 190 * s.sx, h: 16 * s.sy }, 14);
    }
    // 右边一列放按钮。评分要四个并排（4×84），会给拼写留不下位置；
    // 这一帧先只给评分，评完这条词就不再到期，下一帧拼写自己会回来，没有哪个动作被永久藏掉。
    const strip = ratings.length ? ratings : others;
    let cursor = s.box(388, 0, 0, 0).x;
    strip.forEach((unit) => {
      const wide = unit.text === "翻看释义";
      const width = (wide ? 112 : 80) * s.sx;
      const box = { x: cursor, y: y + (row.meaning ? 13 * s.sy : 0), w: width, h: 44 * s.sy };
      cursor += width + 8 * s.sx;
      face(unit, FONT_TITLE, INK, "");
      place(unit, box, 15, true);
      chrome.push({ frame: wide || unit.text === "记得" ? "btn_action_teal_normal" : "btn_secondary_normal", box });
      placedButtons.add(unit);
    });
    for (const unit of mine) if (!placedButtons.has(unit)) hide(unit);
  });
  for (const [key, row] of rows) {
    if (keys.includes(key)) continue;
    for (const unit of [row.english, row.meaning, row.tone, row.due]) if (unit) hide(unit);
  }
  // 不在视口里的行，它们的按钮也要收掉，否则会照设计稿的坐标飘在纸外面。
  for (const unit of ctx.units) {
    if (!unit.interactive || unit === back || placedButtons.has(unit)) continue;
    if (unit.text === "翻看释义" || unit.text === "拼写" || unit.text === "盖住拼" || RATE_TEXT.has(unit.text)) hide(unit);
  }
  if (subtitle) {
    // 手机上把这一句压短：原句 33 个字在 844 宽里要折两行，会压到第一行。
    const short = "两天都记住才点亮徽章；同一天多练不算。";
    if (subtitle.text !== short) castLine(subtitle, short, FONT_BODY, 14, "", "#46363A");
    ink(subtitle, "#46363A");
    write(ctx, subtitle, s.box(180, 0, 0, 0).x, s.box(0, 68, 0, 0).y, s.box(0, 0, 340, 0).w, 14);
  }
  if (extra) {
    const short = extra.text.replace(/·.*$/, "").replace("也到了复习时间", "也到期").replace(/。.*$/, "");
    if (extra.text !== short) castLine(extra, short, FONT_BODY, 14, "", "#46363A");
    ink(extra, "#46363A");
    write(ctx, extra, s.box(530, 0, 0, 0).x, s.box(0, 68, 0, 0).y, s.box(0, 0, 240, 0).w, 14);
  }
  if (hint) hide(hint);
  if (empty) {
    ink(empty, "#46363A");
    write(ctx, empty, left, s.box(0, 120, 0, 0).y, s.box(0, 0, 600, 0).w, 16);
  }
  return { hero: null, skipMasks: true, chrome };
}

/**
 * 同机练习：三步（发牌 → 出题 → 结算）。桌面上这三步共用一块 1040×740 的纸，
 * 选项排在纸外面。手机上按步分开：发牌给一张大字卡和一颗按钮，出题把选项竖排成三行。
 */
function layoutDuel(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const book = s.box(56, 16, 676, 350);
  pushSheet(chrome, book, 16, 10);
  const back = ctx.units.find((unit) => unit.interactive && /^(返回|回村子)/.test(unit.text));
  if (back) {
    const box = s.box(68, 22, 96, 44);
    face(back, FONT_TITLE, INK, "");
    place(back, box, 15, true);
    chrome.push({ frame: "btn_secondary_normal", box, layer: "over" });
  }
  const title = ctx.units.find((unit) => !unit.interactive && unit.text.trim() === "同机练习");
  if (title) {
    // 标题顶落到羊皮纸内侧细边框下面，不再压上沿外框。
    castLine(title, "同机练习", FONT_TITLE, 20, "", INK);
    pinLine(ctx, title, s.box(180, 0, 0, 0).x, s.box(0, 47, 0, 0).y, 20);
  }
  const round = ctx.units.find((unit) => !unit.interactive && /^第 \d+ \/ \d+ 题$/.test(unit.text.trim()));
  if (round) {
    ink(round, "#46363A");
    place(round, s.box(612, 40, 132, 20), 14);
  }
  const rules = ctx.units.find((unit) => !unit.interactive && unit.text.includes("两个朋友轮流"));
  const seat = ctx.units.find((unit) => !unit.interactive && /请把(设备|电脑)交给/.test(unit.text));
  const prompt = ctx.units.find((unit) => !unit.interactive && !unit.text.includes("两个朋友") && /什么|怎么说|意思/.test(unit.text));
  const winner = ctx.units.find((unit) => !unit.interactive && /赢了|打平/.test(unit.text));
  // 结算的两行是「小朋友甲：答对 3，用时 5.2 秒」。不能用 includes("答对")：
  // 规则那段也有「答对题数多的赢」，会被当成结算行放到纸中间。
  const tally = ctx.units.filter((unit) => !unit.interactive && /答对\s*\d+\s*[，,]/.test(unit.text));
  const ready = ctx.units.find((unit) => unit.interactive && unit.text.startsWith("我准备好了"));
  const options = ctx.units
    .filter((unit) => unit.interactive && unit !== back && unit !== ready && unit.text.trim())
    .sort((a, b) => a.design.y - b.design.y || a.design.x - b.design.x);
  const placed = new Set<PhoneUnit>();
  // 规则那一段只有「发牌」这一步有用。出题和结算时它会被三个选项压住，直接收掉。
  const playing = Boolean(prompt) || options.length > 0 || Boolean(winner);
  if (rules) {
    if (playing) hide(rules);
    else {
      ink(rules, "#46363A");
      write(ctx, rules, s.box(96, 0, 0, 0).x, s.box(0, 90, 0, 0).y, s.box(0, 0, 590, 0).w, 14);
    }
  }
  if (seat) {
    face(seat, FONT_TITLE, INK, "");
    place(seat, s.box(96, 116, 596, 34), 22, true);
    placed.add(seat);
  }
  if (ready) {
    const box = s.box(292, 218, 260, 56);
    face(ready, FONT_TITLE, "#FFF4DC", "");
    place(ready, box, 18, true);
    chrome.push({ frame: "btn_action_teal_normal", box });
    placed.add(ready);
  }
  if (prompt) {
    face(prompt, FONT_TITLE, INK, "");
    place(prompt, s.box(96, 104, 596, 40), 22, true);
    placed.add(prompt);
  }
  options.slice(0, 3).forEach((unit, index) => {
    const box = s.box(120, 156 + index * 62, 540, 50);
    face(unit, FONT_TITLE, INK, "");
    place(unit, box, 17, true);
    chrome.push({ frame: "btn_secondary_normal", box });
    placed.add(unit);
  });
  if (winner) {
    face(winner, FONT_TITLE, INK, "");
    place(winner, s.box(96, 118, 596, 40), 24, true);
    placed.add(winner);
  }
  tally.slice(0, 2).forEach((unit, index) => {
    face(unit, FONT_BODY, INK, "");
    place(unit, s.box(140, 180 + index * 44, 500, 30), 17, true);
    placed.add(unit);
  });
  for (const unit of ctx.units) {
    if (unit === back || placed.has(unit) || unit.onPaper) continue;
    hide(unit);
  }
  return { hero: null, skipMasks: true, chrome };
}

const PROFILE_NOTICE = new Set([
  "先输入家长密码。",
  "再按一次，删除这个角色",
  "已经有 6 个角色，没有写入。",
  "已加入一个新角色。",
  "已删掉读不了的角色。",
  "没有删掉，这个角色还在。",
  "这个存档读不了，没有改动已有角色。",
  "这个存档和已有角色重复，没有写入。",
  "没有存进去，已有角色保持原样。",
  "角色名单读不了，没有改动存档。",
  "原来的存档读不了，文件还在，没有新建角色。",
  "没有找到这个角色，没有改动已有角色。",
]);

const PROFILE_AVATAR = ["#7FA36A", "#D4655A", "#C4A574", "#3E8E84", "#E0B15A", "#A67C52"];
const PROFILE_LEAF = "#4C7A32";
const PROFILE_TERRA = "#A9432B";
const PROFILE_DIS = "#3F2E25";

interface ProfileScroll {
  __profilesScroll?: number;
  __profilesScrollMax?: number;
  __profilesClip?: { x: number; y: number; w: number; h: number };
  __profilesRowPitch?: number;
}

interface ProfileRow {
  index: number;
  name: PhoneUnit;
  detail?: PhoneUnit;
  button?: PhoneUnit;
}

function profileFieldValue(id: string): string {
  const doc = typeof document === "undefined" ? undefined : (document as unknown as { getElementById?: (name: string) => { value?: string } | null });
  const node = doc?.getElementById?.(id);
  return typeof node?.value === "string" ? node.value : "";
}

function profileSliceState(unit: PhoneUnit): "normal" | "pressed" | "disabled" {
  const list = (unit.node as GameNode & { list?: GameNode[] }).list ?? [];
  let state: "normal" | "pressed" | "disabled" = unit.node.inputEnabled ? "normal" : "disabled";
  for (const child of list) {
    if (child.type !== "nineslice" || child.visible === false) continue;
    const frame = String((child as GameNode & { frame?: string }).frame ?? "");
    if (frame.endsWith("_pressed")) return "pressed";
    if (frame.endsWith("_disabled")) state = "disabled";
  }
  return state;
}

function profileButtonFrame(label: string, state: "normal" | "pressed" | "disabled"): string {
  const face = state === "pressed" ? "pressed" : state === "disabled" ? "disabled" : "normal";
  if (label === "选这个") return `btn_action_teal_${face === "disabled" ? "disabled" : face}`;
  if (label === "请家长删" || label === "再按一次") return `btn_action_coral_${face === "disabled" ? "normal" : face}`;
  if (label === "读入存档" || label === "忘记密码") return `btn_secondary_${face}`;
  return `btn_primary_${face}`;
}

function profileButtonInk(label: string, state: "normal" | "pressed" | "disabled"): string {
  if (state === "disabled") return PROFILE_DIS;
  if (label === "选这个" || label === "请家长删" || label === "再按一次" || label === "确认") return CREAM;
  return INK;
}

function takeClosest(items: PhoneUnit[], origin: PhoneUnit, used: Set<PhoneUnit>): PhoneUnit | undefined {
  const ox = origin.design.x + origin.design.w / 2;
  const oy = origin.design.y + origin.design.h / 2;
  let best: PhoneUnit | undefined;
  let score = 280;
  for (const item of items) {
    if (used.has(item)) continue;
    const dx = item.design.x + item.design.w / 2 - ox;
    const dy = item.design.y + item.design.h / 2 - oy;
    const dist = Math.hypot(dx, dy);
    if (dist < score) {
      score = dist;
      best = item;
    }
  }
  if (best) used.add(best);
  return best;
}

/**
 * 原来：先选角色落到通用羊皮纸，六张桌面卡一次铺开，副文被改成「这台设备」。
 * 现在：横屏一块名单，窗口里大约两行再露出第三行一截；满 6 个时新建和读入不可按。
 * 为什么：这是审定的 v0.8 先选角色。头像仍是姓氏加叶子的占位，不是定妆。
 */
function layoutProfiles(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const captions: PhoneCaption[] = [];
  const marks: PhoneMark[] = [];
  const pinned = new Set(ctx.units.filter((unit) => String(unit.node.name || "").startsWith("pin:")));
  const title = ctx.units.find((unit) => unit.text === "先选角色");
  const subtitle = ctx.units.find((unit) => unit.text.includes("每次打开都先到这里"));
  const empty = ctx.units.find((unit) => unit.text === "还没有角色。");
  const create = ctx.units.find((unit) => unit.text === "新建角色");
  const load = ctx.units.find((unit) => unit.text === "读入存档");
  const notice = ctx.units.find((unit) => {
    if (pinned.has(unit) || unit.interactive || !unit.text.trim()) return false;
    if (PROFILE_NOTICE.has(unit.text)) return true;
    return unit.design.y + unit.design.h / 2 > 560;
  });
  for (const unit of ctx.units) {
    if (unit.text.startsWith("每日目标")) hide(unit);
  }
  const names = ctx.units.filter((unit) => !pinned.has(unit) && !unit.interactive && /^\d+\s+\S/.test(unit.text));
  names.sort((a, b) => Number(/^(\d+)/.exec(a.text)?.[1] ?? 0) - Number(/^(\d+)/.exec(b.text)?.[1] ?? 0));
  const details = ctx.units.filter((unit) => !pinned.has(unit) && !unit.interactive && (unit.text.includes("已学") || unit.text.includes("这个角色读不了")));
  const buttons = ctx.units.filter((unit) => unit.interactive && (unit.text === "选这个" || unit.text === "请家长删" || unit.text === "再按一次"));
  const used = new Set<PhoneUnit>();
  const rows: ProfileRow[] = names.map((name) => {
    const index = Number(/^(\d+)/.exec(name.text)?.[1] ?? 1) - 1;
    return {
      index,
      name,
      detail: takeClosest(details, name, used),
      button: takeClosest(buttons, name, used),
    };
  });

  const plaque = s.box(56, 16, 168, 44);
  pushSheet(chrome, plaque, 4 * s.sx, 4 * s.sy);
  marks.push({
    kind: "dot",
    x: plaque.x + 16 * s.sx,
    y: plaque.y + plaque.h / 2,
    w: 12 * s.sx,
    h: 12 * s.sy,
    fill: PROFILE_LEAF,
  });
  if (title) {
    face(title, FONT_TITLE, INK, "");
    place(title, plaque, Math.round(20 * s.sy), true);
  }
  if (subtitle) {
    // 说明垫在天空上的奶油纸片里，左边让开标题木牌，下边不压角色面板。
    const chip = s.box(230, 16, 472, 34);
    creamWell(marks, chip, 8 * Math.min(s.sx, s.sy));
    face(subtitle, FONT_BODY, MUTED, "500");
    place(subtitle, {
      x: chip.x + 12 * s.sx,
      y: chip.y + 8 * s.sy,
      w: chip.w - 24 * s.sx,
      h: Math.max(14, chip.h - 16 * s.sy),
    }, Math.max(14, Math.round(14 * s.sy)));
  }

  const board = s.box(56, 96, 676, 204);
  pushSheet(chrome, board, 8 * s.sx, 8 * s.sy);
  const clip = s.box(68, 106, 640, 172);
  const pitch = s.box(0, 0, 0, 64).h;
  const rowH = s.box(0, 0, 0, 56).h;
  const host = ctx.scene as ProfileScroll;
  const maxOffset = Math.max(0, rows.length - 2);
  const rawScroll = host.__profilesScroll;
  const requested = typeof rawScroll === "number" && Number.isFinite(rawScroll) ? Math.round(rawScroll) : 0;
  const offset = Math.max(0, Math.min(maxOffset, requested));
  host.__profilesScroll = offset;
  host.__profilesScrollMax = maxOffset;
  host.__profilesRowPitch = pitch;
  host.__profilesClip = maxOffset > 0 ? { x: clip.x, y: clip.y, w: clip.w, h: clip.h } : undefined;

  const dialogOpen = ctx.units.some((unit) => unit.node.name === "pin:title");
  const banner = notice && !dialogOpen ? s.box(148, 246, 492, 40) : null;
  const rowClip = banner ? { x: clip.x, y: clip.y, w: clip.w, h: Math.max(pitch, banner.y - 8 * s.sy - clip.y) } : clip;
  const dialogBox = dialogOpen ? s.box(142, 48, 560, 294) : null;
  const paintClip = dialogBox
    ? { x: rowClip.x, y: rowClip.y, w: Math.max(1, Math.min(rowClip.w, dialogBox.x - rowClip.x)), h: rowClip.h }
    : rowClip;
  const contentTop = s.box(0, 110, 0, 0).y;

  rows.forEach((row, listIndex) => {
    const nick = row.name.text.replace(/^\d+\s+/, "");
    if (listIndex < offset) {
      hide(row.name);
      if (row.detail) hide(row.detail);
      if (row.button) hide(row.button);
      return;
    }
    const rowTop = contentTop + (listIndex - offset) * pitch;
    if (rowTop >= rowClip.y + rowClip.h - 4) {
      hide(row.name);
      if (row.detail) hide(row.detail);
      if (row.button) hide(row.button);
      return;
    }
    const visibleBottom = Math.min(rowTop + rowH, rowClip.y + rowClip.h);
    const unreadable = row.detail?.text.includes("这个角色读不了") === true;
    const state = row.button ? profileSliceState(row.button) : "normal";
    if (state === "pressed") {
      marks.push({ kind: "well", x: clip.x + 4, y: rowTop, w: clip.w - 28 * s.sx, h: Math.min(rowH, visibleBottom - rowTop), radius: 12, fill: "#EAD9BC", stroke: WOOD, strokeWidth: 2 });
    }
    const avatar = s.box(0, 0, 44, 44);
    avatar.x = s.box(84, 0, 0, 0).x;
    avatar.y = rowTop + 6 * s.sy;
    avatar.h = Math.max(8, Math.min(avatar.h, visibleBottom - avatar.y));
    const fill = unreadable ? "#C4B4A4" : PROFILE_AVATAR[row.index % PROFILE_AVATAR.length] ?? PROFILE_AVATAR[0];
    marks.push({ kind: "well", x: avatar.x, y: avatar.y, w: avatar.w, h: avatar.h, radius: avatar.w / 2, fill, stroke: INK, strokeWidth: 2 });
    const letter = unreadable ? "?" : Array.from(nick)[0] ?? "";
    if (letter && avatar.h >= 28 * s.sy) {
      const cap = captionLine(ctx, letter, 0, avatar.y + Math.min(avatar.h, 44 * s.sy) / 2, Math.max(14, Math.round(16 * s.sy)), CREAM, FONT_TITLE, "");
      cap.x = avatar.x + (avatar.w - cap.w) / 2;
      captions.push(cap);
      if (!unreadable && avatar.h >= 36 * s.sy) {
        marks.push({
          kind: "dot",
          x: avatar.x + avatar.w - 4 * s.sx,
          y: avatar.y + 6 * s.sy,
          w: 10 * s.sx,
          h: 10 * s.sy,
          fill: PROFILE_LEAF,
        });
      }
    }
    face(row.name, FONT_TITLE, INK, "");
    castLine(row.name, nick, FONT_TITLE, Math.max(14, Math.round(16 * s.sy)), "", INK);
    place(row.name, { x: s.box(140, 0, 0, 0).x, y: rowTop + 4 * s.sy, w: s.box(0, 0, 200, 0).w, h: 18 * s.sy }, Math.max(14, Math.round(16 * s.sy)));
    row.name.clip = paintClip;
    if (row.detail) {
      face(row.detail, FONT_BODY, unreadable ? PROFILE_TERRA : MUTED, "");
      place(row.detail, { x: s.box(140, 0, 0, 0).x, y: rowTop + 30 * s.sy, w: s.box(0, 0, 400, 0).w, h: 16 * s.sy }, Math.max(14, Math.round(14 * s.sy)));
      row.detail.clip = paintClip;
    }
    if (row.button) {
      const buttonTop = rowTop + 6 * s.sy;
      const buttonH = 44 * s.sy;
      const seen = Math.min(buttonTop + buttonH, rowClip.y + rowClip.h) - buttonTop;
      const box = { x: s.box(572, 0, 0, 0).x, y: buttonTop, w: s.box(0, 0, 120, 0).w, h: Math.max(8 * s.sy, seen) };
      const ink = profileButtonInk(row.button.text, state);
      face(row.button, FONT_TITLE, ink, "");
      place(row.button, box, Math.max(14, Math.round(16 * s.sy)), true);
      row.button.label = "center";
      row.button.clip = paintClip;
      row.button.labelDy = state === "pressed" ? 2 * s.sy : 0;
      row.button.interactive = state !== "disabled" && seen >= 44 * s.sy - 0.5;
      chrome.push({ frame: profileButtonFrame(row.button.text, state), box, ...(state === "pressed" ? { layer: "over" as const } : {}) });
    }
    if (visibleBottom >= rowTop + rowH - 1 && listIndex < rows.length - 1) {
      marks.push({ kind: "rule", x: clip.x + 8, y: rowTop + rowH, w: clip.w - 36 * s.sx, h: Math.max(1, 2 * s.sy), fill: "#E2D2B4" });
    }
    if (dialogOpen) {
      hide(row.name);
      if (row.detail) hide(row.detail);
      if (row.button) hide(row.button);
    }
  });

  if (empty && rows.length === 0) {
    face(empty, FONT_BODY, MUTED, "");
    place(empty, s.box(180, 168, 428, 28), Math.max(14, Math.round(16 * s.sy)), true);
  } else if (empty) hide(empty);

  const placeAction = (unit: PhoneUnit | undefined, logical: Box) => {
    if (!unit) return;
    const state = profileSliceState(unit);
    const box = s.box(logical.x, logical.y, logical.w, logical.h);
    face(unit, FONT_TITLE, profileButtonInk(unit.text, state), "");
    place(unit, box, Math.max(14, Math.round(16 * s.sy)), true);
    unit.label = "center";
    unit.labelDy = state === "pressed" ? 2 * s.sy : 0;
    unit.interactive = state !== "disabled";
    chrome.push({ frame: profileButtonFrame(unit.text, state), box });
  };
  if (dialogOpen) {
    if (create) hide(create);
    if (load) hide(load);
  } else {
    placeAction(create, { x: 56, y: 316, w: 168, h: 48 });
    placeAction(load, { x: 236, y: 316, w: 168, h: 48 });
  }

  if (banner && notice) {
    marks.push({ kind: "well", x: banner.x, y: banner.y, w: banner.w, h: banner.h, radius: 16, fill: CREAM, stroke: WOOD, strokeWidth: 2 });
    face(notice, FONT_BODY, PROFILE_TERRA, "");
    place(notice, banner, Math.max(14, Math.round(14 * s.sy)), true);
  }

  if (maxOffset > 0) {
    const track = { x: clip.x + clip.w - 10 * s.sx, y: clip.y + 6, w: 4 * s.sx, h: clip.h - 12 };
    marks.push({ kind: "well", x: track.x, y: track.y, w: track.w, h: track.h, radius: 2, fill: "#E6D7BC" });
    const thumbH = Math.max(18 * s.sy, track.h * Math.min(1, 2 / rows.length));
    const travel = Math.max(0, track.h - thumbH);
    const thumbY = track.y + (maxOffset === 0 ? 0 : (offset / maxOffset) * travel);
    marks.push({ kind: "well", x: track.x, y: thumbY, w: track.w, h: thumbH, radius: 2, fill: WOOD });
  }

  layoutProfilePin(ctx, chrome, marks, notice && dialogOpen ? notice : null);
  if (notice && !notice.onPaper) hide(notice);

  for (const unit of ctx.units) {
    if (!unit.onPaper) hide(unit);
  }
  return { hero: null, skipMasks: true, chrome, captions, marks };
}

function layoutProfilePin(ctx: PhoneContext, chrome: PhoneChrome[], marks: PhoneMark[], prompt: PhoneUnit | null): void {
  const title = ctx.units.find((unit) => unit.node.name === "pin:title");
  if (!title) {
    if (prompt) hide(prompt);
    return;
  }
  const s = scaler(ctx.view);
  const dialog = s.box(142, 48, 560, 294);
  const headerH = 52 * s.sy;
  marks.push({ kind: "rule", x: 0, y: 0, w: ctx.view.w, h: ctx.view.h, fill: "#3B2A20", alpha: 0.45 });
  marks.push({
    kind: "well",
    x: dialog.x,
    y: dialog.y,
    w: dialog.w,
    h: dialog.h,
    radius: 16 * Math.min(s.sx, s.sy),
    fill: "#3B2A20",
    stroke: "#3B2A20",
    strokeWidth: 2,
  });
  const rim = 3 * Math.min(s.sx, s.sy);
  marks.push({
    kind: "well",
    x: dialog.x + rim,
    y: dialog.y + headerH,
    w: dialog.w - rim * 2,
    h: Math.max(1, dialog.h - headerH - rim),
    radius: 12 * Math.min(s.sx, s.sy),
    fill: CREAM,
    stroke: CREAM,
    strokeWidth: 1,
  });
  marks.push({
    kind: "rule",
    x: dialog.x + rim,
    y: dialog.y + headerH,
    w: dialog.w - rim * 2,
    h: 14 * s.sy,
    fill: CREAM,
  });
  face(title, FONT_TITLE, "#FFFFFF", "");
  place(title, { x: dialog.x + 96 * s.sx, y: dialog.y + 14 * s.sy, w: dialog.w - 192 * s.sx, h: 28 * s.sy }, Math.max(14, Math.round(18 * s.sy)), true);
  const note = ctx.units.find((unit) => unit.node.name === "pin:note");
  let cursor = dialog.y + headerH + 12 * s.sy;
  if (note) {
    face(note, FONT_BODY, INK, "");
    note.fontPx = Math.max(14, Math.round(14 * s.sy));
    cursor = write(ctx, note, dialog.x + 28 * s.sx, cursor, dialog.w - 56 * s.sx, note.fontPx) + 8 * s.sy;
  }
  if (prompt) {
    face(prompt, FONT_BODY, PROFILE_TERRA, "");
    prompt.fontPx = Math.max(14, Math.round(14 * s.sy));
    cursor = write(ctx, prompt, dialog.x + 28 * s.sx, cursor, dialog.w - 56 * s.sx, prompt.fontPx) + 8 * s.sy;
  }
  const placeLine = (unit: PhoneUnit | undefined, secret: boolean) => {
    if (!unit) return cursor;
    const shown = secret ? profileSecret(unit.node.name === "pin:again" ? "pin-confirm" : "pin-input") : unit.text;
    const placeholder = shown === "密码" || shown === "再输入一次";
    const font = Math.max(14, Math.round(16 * s.sy));
    face(unit, FONT_BODY, placeholder ? MUTED : INK, "");
    castLine(unit, shown, FONT_BODY, font, "", placeholder ? MUTED : INK);
    const box = { x: dialog.x + 28 * s.sx, y: cursor, w: dialog.w - 56 * s.sx, h: Math.max(44, 44 * s.sy) };
    const pad = 14 * s.sx;
    marks.push({
      kind: "well",
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      radius: 8 * Math.min(s.sx, s.sy),
      fill: "#FFFFFF",
      stroke: "#3B2A20",
      strokeWidth: Math.max(1, s.sy),
    });
    place(unit, { x: box.x + pad, y: box.y, w: box.w - pad * 2, h: box.h }, font, false);
    unit.labelDy = Math.max(0, (box.h - font) / 2);
    return cursor + box.h + 8 * s.sy;
  };
  const field = ctx.units.find((unit) => unit.node.name === "pin:field");
  const again = ctx.units.find((unit) => unit.node.name === "pin:again");
  const challenge = ctx.units.find((unit) => unit.node.name === "pin:challenge");
  cursor = placeLine(field, true);
  cursor = placeLine(again, true);
  if (challenge && challenge.text.trim()) {
    face(challenge, FONT_BODY, INK, "");
    challenge.fontPx = Math.max(14, Math.round(14 * s.sy));
    cursor = write(ctx, challenge, dialog.x + 28 * s.sx, cursor, dialog.w - 56 * s.sx, challenge.fontPx) + 8 * s.sy;
  } else if (challenge) hide(challenge);
  const error = ctx.units.find((unit) => unit.node.name === "pin:error");
  if (error && error.text.trim()) {
    face(error, FONT_BODY, PROFILE_TERRA, "");
    error.fontPx = Math.max(14, Math.round(14 * s.sy));
    cursor = write(ctx, error, dialog.x + 28 * s.sx, cursor, dialog.w - 56 * s.sx, error.fontPx) + 4 * s.sy;
  } else if (error) hide(error);
  const cooldown = ctx.units.find((unit) => unit.node.name === "pin:cooldown");
  if (cooldown && cooldown.text.trim()) {
    face(cooldown, FONT_BODY, MUTED, "");
    cooldown.fontPx = Math.max(14, Math.round(14 * s.sy));
    write(ctx, cooldown, dialog.x + 28 * s.sx, cursor, dialog.w - 56 * s.sx, cooldown.fontPx);
  } else if (cooldown) hide(cooldown);
  const buttonY = dialog.y + dialog.h - 64 * s.sy;
  const placePinButton = (unit: PhoneUnit | undefined) => {
    if (!unit) return;
    const box = { x: unit.node.name === "pin:forgot" ? dialog.x + 212 * s.sx : dialog.x + 28 * s.sx, y: buttonY, w: 168 * s.sx, h: Math.max(44, 48 * s.sy) };
    face(unit, FONT_TITLE, profileButtonInk(unit.text, "normal"), "");
    place(unit, box, Math.max(14, Math.round(16 * s.sy)), true);
    unit.label = "center";
    chrome.push({ frame: profileButtonFrame(unit.text, "normal"), box, layer: "over" });
  };
  placePinButton(ctx.units.find((unit) => unit.node.name === "pin:ok"));
  placePinButton(ctx.units.find((unit) => unit.node.name === "pin:forgot"));
}

function profileSecret(id: string): string {
  const value = profileFieldValue(id);
  if (!value) return id === "pin-confirm" ? "再输入一次" : "密码";
  return "●".repeat(Math.min(6, value.length));
}

/** 还没单独排过的场景：把文字按设计稿顺序堆进一块羊皮纸，按钮排在纸下面。 */
function layoutGeneric(ctx: PhoneContext, chrome: PhoneChrome[]): PhoneLayout {
  const s = scaler(ctx.view);
  const back = ctx.units.find((unit) => unit.interactive && /^(返回|回村子|回地图|取消)/.test(unit.text));
  if (back) place(back, s.box(56, 16, Math.max(100, textWidth(ctx, back.text, 16) + 28), 44), 16);
  chrome.push({ frame: "panel_parchment", box: s.box(56, 68, 732, 220) });
  let y = s.box(0, 92, 0, 0).y;
  for (const unit of ctx.units.filter((item) => !item.onPaper && !item.interactive && item.text.trim()).sort((a, b) => a.designY - b.designY)) {
    ink(unit);
    y = write(ctx, unit, s.box(80, 0, 0, 0).x, y, s.box(0, 0, 680, 0).w, 14) + 8 * s.sy;
  }
  let x = s.box(56, 0, 0, 0).x;
  const by = s.box(0, 308, 0, 0).y;
  for (const unit of ctx.units.filter((item) => item.interactive && !item.onPaper && item.text.trim())) {
    const width = Math.max(s.box(0, 0, 100, 0).w, Math.min(s.box(0, 0, 220, 0).w, textWidth(ctx, unit.text, 16) + 32 * s.sx));
    place(unit, { x, y: by, w: width, h: s.box(0, 0, 0, 48).h }, 16);
    x += width + 8 * s.sx;
  }
  return { hero: null, skipMasks: true, chrome };
}

function quietDim(ctx: PhoneContext): void {
  if (ctx.key !== "battle-results") return;
  for (const fill of ctx.fills) {
    if (fill.w >= ctx.view.w * 0.9 && fill.h >= ctx.view.h * 0.9) {
      fill.w = 0;
      fill.h = 0;
    }
  }
}

function bindButtonLabels(ctx: PhoneContext): void {
  if (ctx.key !== "exam-battle") return;
  const labels = ctx.units.filter((unit) => !unit.interactive && unit.node.type === "text" && unit.text.trim().length > 0 && unit.text.length <= 24);
  for (const unit of ctx.units) {
    if (!unit.interactive || unit.text.trim()) continue;
    if (unit.node.type !== "rectangle" && unit.node.type !== "zone") continue;
    if (unit.design.w >= 900 || unit.design.h >= 200) continue;
    const host = unit.design;
    const label = labels.find((item) => {
      if (!item.text.trim() || /什么|意思|怎么说|准备好了|最近学过|这次练习/.test(item.text)) return false;
      const cx = item.design.x + item.design.w / 2;
      const cy = item.design.y + item.design.h / 2;
      return cx >= host.x - 4 && cx <= host.x + host.w + 4 && cy >= host.y - 4 && cy <= host.y + host.h + 4;
    });
    if (!label) continue;
    unit.text = label.text;
    unit.lines = [label.text];
    label.text = "";
    label.lines = [];
  }
}

export function composeV2(ctx: PhoneContext): PhoneLayout {
  keepSceneArt(ctx);
  quietDim(ctx);
  bindButtonLabels(ctx);
  labelExamHits(ctx);
  const chrome: PhoneChrome[] = [];
  const intro = ctx.key === "exam-battle" ? claimIntro(ctx) : null;
  blankFullScreen(ctx, intro);
  let layout: PhoneLayout;
  if (ctx.key === "title") layout = layoutTitle(ctx, chrome);
  else if (ctx.key === "overworld") layout = layoutVillage(ctx, chrome);
  else if (ctx.key === "guide") layout = layoutGuide(ctx, chrome);
  else if (ctx.key === "wardrobe") layout = layoutWardrobe(ctx, chrome);
  else if (ctx.key === "skills") layout = layoutSkills(ctx, chrome);
  else if (ctx.key === "learn") layout = layoutLearn(ctx, chrome);
  else if (ctx.key === "grades") layout = layoutGrades(ctx, chrome);
  else if (ctx.key === "create") layout = layoutCreate(ctx, chrome);
  else if (ctx.key === "stages") layout = layoutStages(ctx, chrome);
  else if (ctx.key === "collection") layout = layoutCollection(ctx, chrome);
  else if (ctx.key === "review") layout = layoutReview(ctx, chrome);
  else if (ctx.key === "duel") layout = layoutDuel(ctx, chrome);
  else if (ctx.key === "battle") layout = layoutBattle(ctx, chrome);
  else if (ctx.key === "battle-results") layout = layoutResults(ctx, chrome);
  else if (ctx.key === "exam-battle") layout = (ctx.scene as { __failShare?: boolean }).__failShare ? layoutResultsLoss(ctx, chrome) : layoutExam(ctx, chrome, intro);
  else if (ctx.key === "profiles") layout = layoutProfiles(ctx, chrome);
  else layout = layoutGeneric(ctx, chrome);
  for (const unit of ctx.units) {
    if (!unit.onPaper && !unit.interactive) hide(unit);
  }
  dropUnplaced(ctx);
  return layout;
}

function claimIntro(ctx: PhoneContext): PhoneUnit | null {
  if (ctx.units.some((unit) => unit.text === "攻击")) return null;
  const zone = ctx.units.find((unit) => unit.interactive && !unit.text.trim() && unit.design.w >= 900);
  if (!zone) return null;
  zone.text = "开始答题";
  zone.lines = ["开始答题"];
  return zone;
}
