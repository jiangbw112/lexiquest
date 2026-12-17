import { describe, expect, it } from "vitest";
import { CLASS_SWITCH_HINT } from "../../src/domain/class-copy";
import { skillIconFrame } from "../../src/domain/skill-card-face";
import { skillsForClass } from "../../src/domain/skills";
import type { ClassId } from "../../src/domain/types";
import { GameNode } from "./node";
import { layoutFrame, type FramePlan } from "./paint";
import { phoneLayoutOf } from "./phone";
import { GameText } from "./text";

const VIEW = { w: 844, h: 390 };
const CLASSES: ClassId[] = ["warrior", "mage", "ranger", "healer", "inventor", "explorer"];

interface SkillScene {
  key: string;
  children: { list: GameNode[] };
  textures: {
    get: (key: string) => {
      missing: boolean;
      image: string;
      packed: string;
      frameRect: (frame: string) => { x: number; y: number; w: number; h: number } | null;
    };
  };
}

function scene(): SkillScene {
  return {
    key: "skills",
    children: { list: [] },
    textures: {
      get(key: string) {
        if (key !== "atlas_skills") {
          return { missing: true, image: "", packed: "", frameRect: () => null };
        }
        return {
          missing: false,
          image: "/assets/atlas_skills.png",
          packed: "atlas_skills.png",
          frameRect: () => ({ x: 0, y: 0, w: 96, h: 96 }),
        };
      },
    },
  };
}

function text(host: SkillScene, x: number, y: number, value: string, size = 20): GameText {
  const node = new GameText(host, x, y, value, { fontFamily: "sans-serif", fontSize: `${size}px`, color: "#3B2A20" });
  node.setOrigin(0.5);
  host.children.list.push(node);
  return node;
}

function button(host: SkillScene, x: number, y: number, label: string): GameNode {
  const node = new GameNode("container", host, x, y);
  node.originX = 0.5;
  node.originY = 0.5;
  node.setSize(120, 56);
  const slice = new GameNode("nineslice", host, 0, 0);
  (slice as GameNode & { frame?: string }).frame = label === "卸下" ? "btn_secondary_normal" : "btn_primary_normal";
  const labelNode = new GameText(host, 0, 0, label, { fontSize: "16px", color: "#3B2A20" });
  labelNode.setOrigin(0.5);
  (node as GameNode & { list: GameNode[] }).list = [slice, labelNode];
  slice.parent = node;
  labelNode.parent = node;
  node.setInteractive();
  host.children.list.push(node);
  return node;
}

function icon(host: SkillScene, x: number, y: number, frame: string): GameNode {
  const node = new GameNode("image", host, x, y);
  node.originX = 0.5;
  node.originY = 0.5;
  node.setSize(68, 68);
  node.displaySized = true;
  (node as GameNode & { texture?: string; frame?: string }).texture = "atlas_skills";
  (node as GameNode & { texture?: string; frame?: string }).frame = frame;
  host.children.list.push(node);
  return node;
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function shown(plan: FramePlan): string[] {
  return plan.items.filter((item) => item.text.length > 0 && item.fontPx > 0).map((item) => item.text);
}

function hits(plan: FramePlan, label: string): number {
  return plan.hits.filter((item) => item.text === label).length;
}

function paintClass(classId: ClassId, lockedLast = false): { plan: FramePlan; host: SkillScene } {
  const host = scene();
  text(host, 160, 80, "技能卡", 36);
  text(
    host,
    160,
    128,
    "技能卡不绑定单词。最多带 3 张。空位会补上基础招式。基础招式更弱，不花能量。答错时，效果只有答对的一半。",
    16,
  );
  text(host, 620, 714, CLASS_SWITCH_HINT, 15);
  button(host, 250, 730, "返回 Esc");
  button(host, 470, 730, "换职业");
  const skills = skillsForClass(classId);
  skills.forEach((skill, index) => {
    const top = 196 + index * 116;
    text(host, 270, top + 16, skill.name, 24);
    text(host, 400, top + 68, skill.description, 16);
    if (index === 0) text(host, 360, top + 22, "★1", 18);
    icon(host, 208, top + 48, skillIconFrame(skill.id));
    if (!(lockedLast && index === skills.length - 1)) {
      button(host, 1040, top + 52, index < 2 ? "卸下" : "装备");
    }
  });
  return { plan: layoutFrame(host, VIEW), host };
}

describe("wechat skills cards", () => {
  it.each(CLASSES)("lays out %s cards, copy, equip buttons, and icons on cream notes", (classId) => {
    const { plan, host } = paintClass(classId);
    const layout = phoneLayoutOf(host);
    const skills = skillsForClass(classId);
    const visible = shown(plan);
    for (const skill of skills) {
      expect(visible).toContain(skill.name);
      expect(visible).toContain(skill.description);
    }
    expect(visible).toContain("技能卡");
    expect(visible).toContain("技能卡不绑定单词，最多带 3 张；答错时效果只有一半。");
    expect(visible.some((item) => item.includes("卡组分开存"))).toBe(true);
    expect(visible).toContain("★1");
    expect(hits(plan, "已装备")).toBe(2);
    expect(hits(plan, "未装备")).toBe(2);
    expect(hits(plan, "换职业")).toBe(1);
    const cards = layout?.chrome?.filter((item) => item.frame === "panel_parchment") ?? [];
    expect(cards).toHaveLength(4);
    const icons = layout?.icons ?? [];
    expect(icons).toHaveLength(4);
    const frames = skills.map((skill) => skillIconFrame(skill.id));
    icons.forEach((image, index) => {
      expect(image.w).toBeGreaterThan(0);
      expect(image.h).toBeGreaterThan(0);
      expect(image.url).toBeTruthy();
      expect(String((image.node as GameNode & { frame?: string }).frame ?? "")).toBe(frames[index]);
    });
    const buried = plan.images.filter((image) => String((image.node as GameNode & { frame?: string }).frame ?? "").startsWith("skill_"));
    expect(buried).toHaveLength(4);
    for (const image of buried) expect(image.w).toBe(0);
    const cream = (layout?.marks ?? []).filter((mark) => mark.kind === "well" && mark.fill === "#FFF4DC");
    expect(cream.length).toBeGreaterThanOrEqual(2);
    const plaque = { x: 160, y: 14, w: 150, h: 44 };
    const job = { x: 628, y: 312, w: 140, h: 48 };
    for (const mark of cream) {
      expect(overlaps(mark, plaque)).toBe(false);
      expect(overlaps(mark, job)).toBe(false);
      for (const card of cards) expect(overlaps(mark, card.box)).toBe(false);
    }
    expect(plan.minHit).toBeGreaterThanOrEqual(44);
    expect(plan.minGap === null || plan.minGap >= 8).toBe(true);
  });

  it("keeps a locked card labeled and still draws its icon", () => {
    const { plan, host } = paintClass("warrior", true);
    const layout = phoneLayoutOf(host);
    expect(shown(plan)).toContain("旋风斩");
    expect(hits(plan, "已装备")).toBe(2);
    expect(hits(plan, "未装备")).toBe(1);
    expect(layout?.captions?.some((caption) => caption.text === "未装备")).toBe(true);
    expect(layout?.icons).toHaveLength(4);
  });
});
