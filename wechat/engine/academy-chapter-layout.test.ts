import { describe, expect, it } from "vitest";
import { GameNode } from "./node";
import { layoutFrame, type FramePlan } from "./paint";
import { GameText } from "./text";

const VIEW = { w: 844, h: 390 };
const CHAPTERS = [
  ["朋友与家人", "3/29"],
  ["动物好朋友", "0/30"],
  ["花园调色盘", "1/32"],
  ["彩虹数数", "0/28"],
  ["认识新朋友", "2/28"],
  ["爱学习的我", "0/28"],
  ["好吃又健康", "4/28"],
  ["玩具与数字", "0/25"],
] as const;
const GRADES = ["三年级", "四年级", "五年级", "六年级", "七年级"];

interface LearnScene {
  key: string;
  phase?: string;
  children: { list: GameNode[] };
  __academyChapterScroll?: number;
  __academyChapterScrollMax?: number;
  __academyChapterKey?: string;
}

function scene(scroll = 0): LearnScene {
  return { key: "learn", children: { list: [] }, __academyChapterScroll: scroll };
}

function text(host: LearnScene, x: number, y: number, value: string, size = 20): GameText {
  const node = new GameText(host, x, y, value, { fontFamily: "sans-serif", fontSize: `${size}px`, color: "#3B2A20" });
  node.setOrigin(0.5);
  host.children.list.push(node);
  return node;
}

function button(host: LearnScene, x: number, y: number, label: string, frame: string, enabled = true, caption = ""): GameNode {
  const node = new GameNode("container", host, x, y);
  node.originX = 0.5;
  node.originY = 0.5;
  node.setSize(caption ? 320 : 140, caption ? 64 : 56);
  const slice = new GameNode("nineslice", host, 0, 0);
  (slice as GameNode & { frame?: string }).frame = frame;
  const labelNode = new GameText(host, 0, caption ? -12 : 0, label, { fontSize: "16px", color: "#3B2A20" });
  labelNode.setOrigin(0.5);
  const children: GameNode[] = [slice, labelNode];
  slice.parent = node;
  labelNode.parent = node;
  if (caption) {
    const captionNode = new GameText(host, 0, 14, caption, { fontSize: "14px", color: "#3B2A20" });
    captionNode.setOrigin(0.5);
    captionNode.parent = node;
    children.push(captionNode);
  }
  (node as GameNode & { list: GameNode[] }).list = children;
  if (enabled) node.setInteractive();
  host.children.list.push(node);
  return node;
}

function picker(host: LearnScene, selectedGrade = "三年级", selectedChapter = "", confirmEnabled = true): void {
  text(host, 560, 48, "学堂 · 三年级 · 朋友与家人", 28);
  text(host, 640, 270, "三年级 · 请选章", 20);
  button(host, 160, 48, "返回", "btn_secondary_normal");
  button(host, 980, 48, "换一章", "btn_secondary_normal");
  GRADES.forEach((grade, index) => {
    button(host, 180 + index * 160, 150, grade, grade === selectedGrade ? "chip_on_normal" : "chip_off_normal");
  });
  CHAPTERS.forEach(([name, progress], index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    button(
      host,
      column === 0 ? 460 : 820,
      336 + row * 74,
      name,
      name === selectedChapter ? "btn_primary_normal" : "btn_secondary_normal",
      true,
      progress,
    );
  });
  button(host, 500, 730, "确认", confirmEnabled ? "btn_primary_normal" : "btn_primary_disabled", confirmEnabled);
  button(host, 780, 730, "取消", "btn_secondary_normal");
}

function shown(plan: FramePlan): string[] {
  return plan.items.filter((item) => item.text.length > 0 && item.fontPx > 0).map((item) => item.text);
}

function hits(plan: FramePlan, label: string) {
  return plan.hits.filter((item) => item.text === label);
}

function assertPhone(plan: FramePlan): void {
  expect(plan.overflow).toBe(0);
  expect(plan.minFont).toBeGreaterThanOrEqual(14);
  expect(plan.minHit).toBeGreaterThanOrEqual(44);
  expect(plan.minGap === null || plan.minGap >= 8).toBe(true);
}

describe("academy chapter select", () => {
  it("keeps grade chips on one row and chapters in a wider list", () => {
    const host = scene();
    picker(host, "三年级", "朋友与家人", true);
    const plan = layoutFrame(host, VIEW);
    const gradeHits = GRADES.map((label) => hits(plan, label)[0]);
    expect(gradeHits.every(Boolean)).toBe(true);
    const gradeY = gradeHits[0]!.y;
    expect(gradeHits.every((hit) => Math.abs(hit!.y - gradeY) < 0.5)).toBe(true);
    const chapter = hits(plan, "朋友与家人")[0];
    const chip = gradeHits[0]!;
    expect(chapter).toBeTruthy();
    expect(chapter!.y).toBeGreaterThan(chip.y + chip.h);
    expect(chapter!.w).toBeGreaterThan(chip.w * 2);
    expect(shown(plan)).toContain("学堂");
    expect(shown(plan)).toContain("3/29");
    expect(shown(plan)).not.toContain("学堂 · 三年级 · 朋友与家人");
    expect(shown(plan)).not.toContain("三年级 · 请选章");
    expect(hits(plan, "换一章")).toHaveLength(0);
    expect(hits(plan, "确认")).toHaveLength(1);
    expect(hits(plan, "取消")).toHaveLength(1);
    expect(hits(plan, "返回")).toHaveLength(1);
    const selected = plan.marks.find((mark) => mark.fill === "#1F6F64");
    expect(selected?.kind).toBe("well");
    expect(selected?.alpha).toBeUndefined();
    expect(selected?.stroke).toBe("#1F6F64");
    expect(Math.abs((selected?.y ?? 0) - chip.y)).toBeLessThan(0.5);
    expect(plan.marks.some((mark) => mark.fill === "#FFF9EC")).toBe(true);
    expect(plan.marks.some((mark) => mark.fill === "#D6ECE4" && Math.abs(mark.y - chapter!.y) < 0.5)).toBe(true);
    expect(plan.marks.some((mark) => mark.fill === "#1F6F64" && mark.alpha !== undefined && mark.alpha < 1)).toBe(false);
    assertPhone(plan);
  });

  it("scrolls by whole rows and copies the caption the button already has", () => {
    const host = scene(5);
    picker(host);
    const plan = layoutFrame(host, VIEW);
    const labels = shown(plan);
    expect(labels).toEqual(expect.arrayContaining(["爱学习的我", "好吃又健康", "玩具与数字", "0/28", "4/28", "0/25"]));
    expect(labels).not.toContain("朋友与家人");
    expect(labels).not.toContain("3/29");
    expect(host.__academyChapterScroll).toBe(5);
    expect(host.__academyChapterScrollMax).toBe(5);
    host.__academyChapterScroll = 0;
    const top = layoutFrame(host, VIEW);
    expect(shown(top)).toContain("朋友与家人");
    expect(shown(top)).toContain("3/29");
    expect(shown(top)).not.toContain("爱学习的我");
    assertPhone(top);
  });

  it("leaves an empty grade as an empty list and keeps confirm visible while disabled", () => {
    const host = scene();
    text(host, 560, 48, "学堂", 28);
    button(host, 160, 48, "返回", "btn_secondary_normal");
    button(host, 400, 150, "七年级", "chip_on_normal");
    text(host, 640, 360, "这一年级还没有可学的章", 22);
    button(host, 500, 730, "确认", "btn_primary_disabled", false);
    button(host, 780, 730, "取消", "btn_secondary_normal");
    const plan = layoutFrame(host, VIEW);
    expect(shown(plan)).toContain("这一年级还没有可学的章");
    expect(hits(plan, "七年级")).toHaveLength(1);
    expect(hits(plan, "确认")).toHaveLength(0);
    expect(shown(plan)).toContain("确认");
    expect(plan.marks.some((mark) => mark.fill === "#1F6F64" && mark.alpha === undefined)).toBe(true);
    expect(plan.hits.filter((hit) => hit.w > 400 && !hit.text.endsWith("年级"))).toHaveLength(0);
    assertPhone(plan);
  });

  it("does not restyle the study page as a chapter picker", () => {
    const host = scene();
    text(host, 560, 48, "学堂 · 三年级 · 朋友与家人", 28);
    button(host, 160, 48, "返回", "btn_secondary_normal");
    button(host, 360, 540, "听一听", "btn_secondary_normal");
    button(host, 580, 540, "选意思", "btn_primary_normal");
    button(host, 820, 540, "拼一拼", "btn_secondary_normal");
    const plan = layoutFrame(host, VIEW);
    expect(hits(plan, "听一听")).toHaveLength(1);
    expect(plan.marks.some((mark) => mark.fill === "#1F6F64")).toBe(false);
    assertPhone(plan);
  });

  it("keeps the picker inside the short landscape views", () => {
    for (const view of [
      { w: 667, h: 375 },
      { w: 915, h: 412 },
      { w: 1024, h: 768 },
    ]) {
      const host = scene();
      picker(host, "三年级", "朋友与家人", true);
      assertPhone(layoutFrame(host, view));
    }
  });
});
