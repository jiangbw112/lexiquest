import Phaser from "phaser";
import { gradeBands, normalizeGrades } from "../../domain/catalog";
import { defaultOpenGradeIds } from "../../domain/content/registry";
import { CLASSES } from "../../domain/classes";
import { classPrimaryStroke, LOCKED_CARD_STROKE, starterCardLine } from "../../domain/class-picker";
import {
  INVENTOR_LOCK_BUTTON,
  INVENTOR_LOCK_NOTE,
  INVENTOR_LOCK_TIP,
  INVENTOR_LOCK_TITLE,
  isClassUnlocked,
  lockedCardTip,
  resolvedClassId,
  selectClass,
} from "../../domain/class-unlock";
import { createSave } from "../../domain/progress";
import { sanitizeName } from "../../domain/appearance";
import type { ClassId, GradeBand } from "../../domain/types";
import { PORTRAIT_LOCKED_ATLAS, PORTRAIT_LOCKED_FRAME, portraitFrame } from "../art/class-atlas";
import { queueClassPortraits } from "../art/class-load";
import { cjkWrap } from "../layout";
import { P0_APPEARANCE } from "../p0";
import { probeEnter, probeNote } from "../probe";
import { createProfile, getSave } from "../session";
import { FONT, listenKeys, paper } from "../ui";
import { warmButton, warmPanel } from "../warm/kit";
import { paintRoom, queueWarm } from "../warm/load";
import { INK, MUTED } from "../warm/theme";

const CARD_KEYS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6"];

export class CreateScene extends Phaser.Scene {
  private grades: GradeBand[] = [];
  private classId: ClassId = "warrior";
  private lockTip: Phaser.GameObjects.Container | null = null;

  constructor() {
    super("create");
  }

  preload(): void {
    queueWarm(this, ["atlas_ui_core"], ["bg_room"]);
    queueClassPortraits(this);
  }

  init(data: { grades?: readonly string[] } = {}): void {
    this.grades = Array.isArray(data.grades) ? normalizeGrades(data.grades) : defaultOpenGradeIds();
    this.classId = "warrior";
    this.lockTip = null;
  }

  create(): void {
    probeEnter("create");
    this.draw();
    probeNote(`grades:${this.grades.join(",")}`);
    const form = document.getElementById("name-form");
    const input = document.getElementById("hero-name");
    const error = document.getElementById("name-error");
    form?.classList.add("open");
    if (input instanceof HTMLInputElement) {
      input.value = "学习者";
      // 原来：一进建角色就 setTimeout(() => input.focus(), 30)。
      // 现在：只有网页宿主自动聚焦。小程序宿主装了 __LEXI_NATIVE_INPUT__，focus() 会让页面把原生输入框
      //      拉起来并抢焦点，孩子刚进「新建角色」输入法就顶到脸上。
      // 为什么：真机反馈「新建角色一进去，输入法就跳出来了」。名字默认值已经填好，点一下输入框再改。
      const nativeInput = (globalThis as { __LEXI_NATIVE_INPUT__?: unknown }).__LEXI_NATIVE_INPUT__;
      if (typeof nativeInput !== "function") window.setTimeout(() => input.focus(), 30);
    }
    if (error) error.textContent = "";
    const submit = (event: Event) => {
      event.preventDefault();
      const name = input instanceof HTMLInputElement ? sanitizeName(input.value) : null;
      if (!name) {
        if (error) error.textContent = "名字用 1 到 12 个字。";
        return;
      }
      const classId = resolvedClassId(this.classId, getSave());
      const added = createProfile(createSave({ name, classId, appearance: P0_APPEARANCE, now: Date.now(), grades: this.grades }));
      if (!added.ok) {
        if (error) {
          error.textContent = added.reason === "full"
            ? "已经有 6 个角色，没有写入。"
            : "没有存进去，已有角色保持原样。";
        }
        return;
      }
      probeNote(`class:${this.classId}`);
      this.leave("overworld");
    };
    form?.addEventListener("submit", submit);
    listenKeys(this, (event) => {
      if (event.target instanceof HTMLInputElement) return;
      const index = CARD_KEYS.indexOf(event.code);
      if (index < 0) return;
      this.pick(CLASSES[index].id);
    });
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.code !== "Digit5") return;
      if (!lockedCardTip("inventor", getSave())) return;
      event.preventDefault();
      this.showLockTip();
    };
    window.addEventListener("keydown", onWindowKey, true);
    this.events.once("shutdown", () => {
      form?.removeEventListener("submit", submit);
      form?.classList.remove("open");
      window.removeEventListener("keydown", onWindowKey, true);
    });
  }

  private pick(id: ClassId): void {
    if (lockedCardTip(id, getSave())) {
      this.showLockTip();
      return;
    }
    const next = selectClass(this.classId, id, getSave());
    if (next === this.classId) return;
    this.classId = next;
    this.draw();
  }

  private showLockTip(): void {
    this.lockTip?.destroy(true);
    const form = document.getElementById("name-form");
    form?.classList.remove("open");
    const root = this.add.container(0, 0).setDepth(20);
    const veil = this.add.rectangle(640, 400, 1280, 800, 0x24180f, 0.45).setInteractive();
    const panel = this.add.rectangle(640, 400, 980, 320, 0xfff6e4).setStrokeStyle(4, 0x3b2a20);
    const copy = this.add.text(640, 360, INVENTOR_LOCK_TIP, {
      fontFamily: FONT,
      fontSize: "26px",
      color: INK,
      align: "center",
      wordWrap: cjkWrap(880),
    }).setOrigin(0.5);
    const button = this.add.rectangle(640, 500, 168, 52, 0xc4533a).setInteractive({ useHandCursor: true });
    const label = this.add.text(640, 500, INVENTOR_LOCK_BUTTON, { fontFamily: FONT, fontSize: "22px", color: "#fff8ee" }).setOrigin(0.5);
    const close = () => {
      root.destroy(true);
      if (this.lockTip === root) this.lockTip = null;
      if (this.scene.isActive()) form?.classList.add("open");
    };
    veil.on("pointerdown", close);
    button.on("pointerdown", (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      close();
    });
    root.add([veil, panel, copy, button, label]);
    this.lockTip = root;
  }

  private leave(scene: string): void {
    document.getElementById("name-form")?.classList.remove("open");
    this.scene.start(scene);
  }

  private draw(): void {
    this.lockTip = null;
    this.children.removeAll(true);
    if (!paintRoom(this)) paper(this);
    warmPanel(this, 640, 400, 1040, 740);
    const progress = getSave();
    CLASSES.forEach((def, index) => {
      const cx = 124 + index * 206;
      const unlocked = isClassUnlocked(def.id, progress);
      const selected = unlocked && def.id === this.classId;
      const box = this.add.rectangle(cx, 132, 196, 220, unlocked ? 0xfff4dc : 0xc8bfb0, selected ? 0.96 : 0.55);
      const stroke = !unlocked ? LOCKED_CARD_STROKE : selected ? classPrimaryStroke(def) : 0x3b2a20;
      box.setStrokeStyle(selected ? 6 : 2, stroke);
      const portrait = unlocked
        ? this.add.image(cx, 118, "cls:portraits", portraitFrame(def.id, "side"))
        : this.add.image(cx, 118, PORTRAIT_LOCKED_ATLAS, PORTRAIT_LOCKED_FRAME);
      portrait.setOrigin(0.5, 0.875);
      portrait.setScale(0.18);
      if (unlocked) {
        this.add.text(cx, 134, `${index + 1} ${def.name}`, {
          fontFamily: FONT,
          fontSize: "18px",
          color: INK,
        }).setOrigin(0.5, 0);
        this.add.text(cx, 160, def.blurb, {
          fontFamily: FONT,
          fontSize: "13px",
          color: MUTED,
          align: "center",
          wordWrap: cjkWrap(176),
        }).setOrigin(0.5, 0);
        this.add.text(cx, 184, def.talent, {
          fontFamily: FONT,
          fontSize: "13px",
          color: INK,
          align: "center",
          wordWrap: cjkWrap(176),
        }).setOrigin(0.5, 0);
        this.add.text(cx, 210, starterCardLine(def.id), {
          fontFamily: FONT,
          fontSize: "13px",
          color: INK,
          align: "center",
          wordWrap: cjkWrap(176),
        }).setOrigin(0.5, 0);
      } else {
        this.add.text(cx, 148, INVENTOR_LOCK_TITLE, {
          fontFamily: FONT,
          fontSize: "18px",
          color: MUTED,
        }).setOrigin(0.5, 0);
        this.add.text(cx, 176, INVENTOR_LOCK_NOTE, {
          fontFamily: FONT,
          fontSize: "13px",
          color: MUTED,
          align: "center",
          wordWrap: cjkWrap(176),
        }).setOrigin(0.5, 0);
      }
      const zone = this.add.zone(cx, 132, 196, 220).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => this.pick(def.id));
    });
    const chosen = this.grades.map((id) => gradeBands().find((grade) => grade.id === id)?.label ?? id).join("、");
    this.add.text(160, 320, "选一个职业", { fontFamily: FONT, fontSize: "32px", color: INK });
    this.add.text(160, 368, "按 1 到 6，或点一张卡片。名字在右边输入。", {
      fontFamily: FONT,
      fontSize: "18px",
      color: MUTED,
      wordWrap: cjkWrap(280),
    });
    this.add.text(160, 500, `已选年级：${chosen}`, { fontFamily: FONT, fontSize: "22px", color: INK });
    this.add.text(160, 548, "Enter 出发。年级可以稍后在给家长里改。", {
      fontFamily: FONT,
      fontSize: "18px",
      color: MUTED,
      wordWrap: cjkWrap(280),
    });
    warmButton(this, 250, 640, "重选年级", () => this.scene.start("grades", { mode: "new", grades: this.grades }), { width: 180, tone: "secondary" });
  }
}
