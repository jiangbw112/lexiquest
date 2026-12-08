import { describe, expect, it } from "vitest";
import { GameNode } from "./node";
import { layoutFrame, type FramePlan } from "./paint";
import { GameText } from "./text";

const VIEW = { w: 844, h: 390 };
const NAMES = ["小叶", "阿木", "星河", "青禾", "暖暖", "林间"];

interface ProfileScene {
  key: string;
  children: { list: GameNode[] };
  __profilesScroll?: number;
  __profilesScrollMax?: number;
  __profilesClip?: { x: number; y: number; w: number; h: number };
}

function text(scene: ProfileScene, x: number, y: number, value: string, size = 20): GameText {
  const node = new GameText(scene, x, y, value, { fontFamily: "sans-serif", fontSize: `${size}px`, color: "#3B2A20" });
  node.setOrigin(0.5);
  scene.children.list.push(node);
  return node;
}

function button(scene: ProfileScene, x: number, y: number, label: string, frame: string, enabled = true): GameNode {
  const node = new GameNode("container", scene, x, y);
  node.originX = 0.5;
  node.originY = 0.5;
  node.setSize(140, 44);
  const slice = new GameNode("nineslice", scene, 0, 0);
  (slice as GameNode & { frame?: string }).frame = frame;
  const labelNode = new GameText(scene, 0, 0, label, { fontSize: "16px", color: "#3B2A20" });
  labelNode.setOrigin(0.5);
  (node as GameNode & { list: GameNode[] }).list = [slice, labelNode];
  slice.parent = node;
  labelNode.parent = node;
  if (enabled) node.setInteractive();
  scene.children.list.push(node);
  return node;
}

function emptyScene(scroll = 0): ProfileScene {
  return { key: "profiles", children: { list: [] }, __profilesScroll: scroll };
}

function addCard(scene: ProfileScene, index: number, name: string, detail: string, label: string, frame: string, enabled = true): void {
  const column = index % 3;
  const row = Math.floor(index / 3);
  const x = 250 + column * 390;
  const y = 300 + row * 170;
  text(scene, x, y - 42, `${index + 1}  ${name}`);
  text(scene, x, y - 4, detail, 16);
  text(scene, x, y + 28, "每日目标 标准", 16);
  button(scene, x, y + 58, label, frame, enabled);
}

function header(scene: ProfileScene, full: boolean): void {
  text(scene, 640, 78, "先选角色", 48);
  text(scene, 640, 132, "每次打开都先到这里。这台电脑最多 6 个角色。没有角色密码。", 20);
  button(scene, 420, 700, "新建角色", full ? "btn_primary_disabled" : "btn_primary_normal", !full);
  button(scene, 860, 700, "读入存档", full ? "btn_secondary_disabled" : "btn_secondary_normal", !full);
}

function textsOf(plan: FramePlan): string[] {
  return plan.items.filter((item) => item.text.length > 0 && item.fontPx > 0).map((item) => item.text);
}

function hitsOf(plan: FramePlan, label: string): number {
  return plan.hits.filter((item) => item.text === label).length;
}

describe("profiles landscape", () => {
  it("places the accepted subtitle beside the title and keeps an empty list tappable", () => {
    const scene = emptyScene();
    header(scene, false);
    text(scene, 640, 250, "还没有角色。", 22);
    const plan = layoutFrame(scene, VIEW);
    const texts = textsOf(plan);
    expect(texts).toContain("先选角色");
    expect(texts).toContain("每次打开都先到这里。本机最多 6 个角色。没有角色密码。");
    expect(texts).toContain("还没有角色。");
    expect(texts.join("\n")).not.toContain("这台设备");
    expect(texts.join("\n")).not.toContain("这台电脑");
    expect(texts.join("\n")).not.toContain("词境冒险");
    expect(hitsOf(plan, "新建角色")).toBe(1);
    expect(hitsOf(plan, "读入存档")).toBe(1);
    expect(plan.overflow).toBe(0);
    expect(plan.minFont).toBeGreaterThanOrEqual(14);
    expect(plan.minHit).toBeGreaterThanOrEqual(44);
    expect(plan.minGap === null || plan.minGap >= 8).toBe(true);
    const title = plan.texts.find((item) => item.text === "先选角色");
    const sub = plan.texts.find((item) => item.text.includes("本机最多"));
    expect(title && sub && sub.x >= title.x + title.w + 8).toBe(true);
  });

  it("scrolls six rows, clips the third, and disables both bottom actions", () => {
    const scene = emptyScene(0);
    header(scene, true);
    NAMES.forEach((name, index) => addCard(scene, index, name, `三年级  ·  已学 ${index} 个词  ·  未通关`, "选这个", "btn_action_teal_normal"));
    const top = layoutFrame(scene, VIEW);
    expect(textsOf(top)).toEqual(expect.arrayContaining(["小叶", "阿木", "星河"]));
    expect(textsOf(top)).not.toEqual(expect.arrayContaining(["青禾"]));
    expect(textsOf(top).some((item) => item.startsWith("每日目标"))).toBe(false);
    expect(hitsOf(top, "选这个")).toBe(2);
    expect(hitsOf(top, "新建角色")).toBe(0);
    expect(hitsOf(top, "读入存档")).toBe(0);
    expect(textsOf(top)).toEqual(expect.arrayContaining(["新建角色", "读入存档"]));
    expect(scene.__profilesScrollMax).toBe(4);
    expect(top.overflow).toBe(0);
    expect(top.minHit).toBeGreaterThanOrEqual(44);
    expect(top.minGap === null || top.minGap >= 8).toBe(true);

    scene.__profilesScroll = 2;
    const mid = layoutFrame(scene, VIEW);
    expect(textsOf(mid)).toEqual(expect.arrayContaining(["星河", "青禾", "暖暖"]));
    expect(textsOf(mid)).not.toEqual(expect.arrayContaining(["小叶", "林间"]));
    expect(hitsOf(mid, "选这个")).toBe(2);

    scene.__profilesScroll = 4;
    const end = layoutFrame(scene, VIEW);
    expect(textsOf(end)).toEqual(expect.arrayContaining(["暖暖", "林间"]));
    expect(textsOf(end)).not.toEqual(expect.arrayContaining(["青禾", "小叶"]));
    expect(hitsOf(end, "选这个")).toBe(2);
    expect(scene.__profilesScroll).toBe(4);
  });

  it("shows the unreadable sentence in terra and the pressed row well", () => {
    const scene = emptyScene(0);
    header(scene, false);
    addCard(scene, 0, "小叶", "三年级  ·  已学 42 个词  ·  未通关", "选这个", "btn_action_teal_pressed");
    const bad = "这个角色读不了，没有改动已有角色。";
    addCard(scene, 1, "读不了", bad, "请家长删", "btn_action_coral_normal");
    text(scene, 640, 620, "再按一次，删除这个角色", 18);
    const plan = layoutFrame(scene, VIEW);
    expect(textsOf(plan)).toContain(bad);
    expect(textsOf(plan)).toContain("请家长删");
    expect(textsOf(plan)).toContain("再按一次，删除这个角色");
    expect(hitsOf(plan, "请家长删")).toBe(1);
    const detail = scene.children.list.find((node) => (node as GameText).text === bad) as GameText;
    expect(detail.style.color).toBe("#A9432B");
    expect(plan.marks.some((mark) => mark.fill === "#EAD9BC")).toBe(true);
    expect(plan.minHit).toBeGreaterThanOrEqual(44);
  });

  it("paints the parent pin on the canvas without a new official sentence", () => {
    const scene = emptyScene(0);
    header(scene, false);
    addCard(scene, 0, "小叶", "三年级  ·  已学 42 个词  ·  未通关", "选这个", "btn_action_teal_normal");
    const prompt = text(scene, 640, 620, "先输入家长密码。", 18);
    const title = text(scene, 0, 0, "输入家长密码", 18);
    title.name = "pin:title";
    const note = text(scene, 0, 0, "用来避免孩子不小心改掉年级和每日目标。清掉小程序数据后要重新设置。这不是安全登录。", 14);
    note.name = "pin:note";
    const field = text(scene, 0, 0, "密码", 16);
    field.name = "pin:field";
    field.setInteractive();
    const ok = button(scene, 0, 0, "确认", "btn_primary_normal");
    ok.name = "pin:ok";
    const forgot = button(scene, 0, 0, "忘记密码", "btn_secondary_normal");
    forgot.name = "pin:forgot";
    const plan = layoutFrame(scene, VIEW);
    const texts = textsOf(plan);
    expect(texts).toContain("输入家长密码");
    expect(texts).toContain("用来避免孩子不小心改掉年级和每日目标。清掉小程序数据后要重新设置。这不是安全登录。");
    expect(texts).toContain("先输入家长密码。");
    expect(texts).toContain("密码");
    expect(hitsOf(plan, "确认")).toBe(1);
    expect(hitsOf(plan, "忘记密码")).toBe(1);
    expect(hitsOf(plan, "选这个")).toBe(0);
    expect(hitsOf(plan, "新建角色")).toBe(0);
    expect(hitsOf(plan, "读入存档")).toBe(0);
    expect(texts).not.toContain("新建角色");
    expect(texts).not.toContain("读入存档");
    const promptBox = plan.texts.find((item) => item.text === "先输入家长密码。");
    expect(promptBox && promptBox.y).toBeGreaterThan(80);
    expect(promptBox && promptBox.y).toBeLessThan(220);
    expect(prompt.style.color).toBe("#A9432B");
    expect(title.style.color).toBe("#FFFFFF");
    const scrim = plan.marks.find((mark) => mark.alpha === 0.45 && mark.w === VIEW.w && mark.h === VIEW.h);
    const card = plan.marks.find((mark) => mark.fill === "#3B2A20" && mark.kind === "well");
    const fieldMark = plan.marks.find((mark) => mark.fill === "#FFFFFF");
    expect(scrim).toBeTruthy();
    expect(card && Math.round(card.x)).toBe(142);
    expect(card && Math.round(card.y)).toBe(48);
    expect(card && Math.round(card.w)).toBe(560);
    expect(card && Math.round(card.h)).toBe(294);
    expect(fieldMark).toBeTruthy();
    const password = plan.items.find((item) => item.text === "密码");
    expect(password && password.align).not.toBe("center");
    expect(plan.overflow).toBe(0);
    expect(plan.minHit).toBeGreaterThanOrEqual(44);
    expect(plan.minGap === null || plan.minGap >= 8).toBe(true);
  });
});
