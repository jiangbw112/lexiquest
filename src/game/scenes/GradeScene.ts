import Phaser from "phaser";
import { gradeBands, GRADE_REQUIRED_NOTICE, canConfirmGrades, normalizeGrades, toggleGradeChoice } from "../../domain/catalog";
import { defaultOpenGradeIds } from "../../domain/content/registry";
import { uiLabel } from "../../domain/ui-label";
import { needsGradeChoice, setSelectedGrades } from "../../domain/progress";
import type { GradeBand } from "../../domain/types";
import { cjkWrap, gradeChipRow } from "../layout";
import { probeEnter, probeNote } from "../probe";
import { getSave, mutate } from "../session";
import { FONT, listenKeys } from "../ui";
import { warmButton, warmChip, warmPanel } from "../warm/kit";
import { warmBackground, warmInBackground } from "../warm/load";
import { CREAM, ERR_TEXT, FONT_TITLE, INK, MUTED } from "../warm/theme";

export type GradeLaunchMode = "new" | "migrate" | "ask-parent";

/** First step for a new save, and the gate for a save that is already missing a grade. */
export class GradeScene extends Phaser.Scene {
  private mode: GradeLaunchMode = "new";
  private grades: GradeBand[] = [];

  constructor() {
    super("grades");
  }

  init(data: { mode?: GradeLaunchMode; grades?: readonly string[] } = {}): void {
    this.mode = data.mode === "migrate" || data.mode === "ask-parent" ? data.mode : "new";
    const picked = Array.isArray(data.grades) ? data.grades : defaultOpenGradeIds();
    this.grades = normalizeGrades(picked);
  }

  create(): void {
    const gated = this.mode === "migrate" || this.mode === "ask-parent";
    if (gated && !getSave()) {
      this.scene.start("profiles");
      return;
    }
    if (gated && getSave() && !needsGradeChoice(getSave()!)) {
      this.scene.start("overworld");
      return;
    }
    probeEnter("grades");
    probeNote(`grade:mode:${this.mode}`);
    probeNote(`grades:${this.grades.join(",") || "none"}`);
    listenKeys(this, (event) => {
      if (this.mode === "ask-parent") {
        if (event.code === "Escape") this.scene.start(getSave() ? "title" : "profiles");
        if (event.code === "Enter") this.scene.start("guide");
        return;
      }
      const bands = gradeBands();
      const index = bands.findIndex((grade) => event.code === `Digit${grade.id.replace(/\D/g, "")}`);
      if (index >= 0) this.toggle(bands[index]!.id);
      if (event.code === "Enter") this.confirm();
      if (event.code === "Escape" && this.mode === "new") this.scene.start(getSave() ? "title" : "profiles");
    });
    this.draw();
    warmInBackground(this, ["atlas_village"], ["bg_village", "bg_room"]);
  }

  private toggle(grade: GradeBand): void {
    this.grades = toggleGradeChoice(this.grades, grade);
    probeNote(`grades:${this.grades.join(",") || "none"}`);
    this.draw();
  }

  private confirm(): void {
    if (!canConfirmGrades(this.grades)) {
      probeNote("grade:blocked");
      return;
    }
    const picked = [...this.grades];
    probeNote(`grade:picked:${picked.join(",")}`);
    if (this.mode === "migrate") {
      mutate((save) => setSelectedGrades(save, picked));
      this.scene.start("overworld");
      return;
    }
    this.scene.start("create", { grades: picked });
  }

  private draw(): void {
    this.children.removeAll(true);
    warmBackground(this, "bg_home");
    this.add.rectangle(640, 400, 1280, 800, Number.parseInt(CREAM.slice(1), 16), 0.24);
    this.add.image(640, 71, "logo_title").setDisplaySize(310, 118);
    warmPanel(this, 640, 420, 980, 560);
    if (this.mode === "ask-parent") {
      this.add.text(180, 220, "请家长选年级", { fontFamily: FONT, fontSize: "40px", color: INK });
      this.add.text(180, 300, "年级已经在家长页清空了。请家长打开家长页，输入密码后再选。这一页不能改年级。", {
        fontFamily: FONT,
        fontSize: "20px",
        color: INK,
        wordWrap: cjkWrap(900),
      });
      warmButton(this, 360, 480, "去给家长", () => this.scene.start("guide"), { width: 220 });
      warmButton(this, 640, 480, uiLabel("返回"), () => this.scene.start(getSave() ? "title" : "profiles"), { width: 160, tone: "secondary" });
      return;
    }
    const migrating = this.mode === "migrate";
    this.add.text(180, 180, migrating ? uiLabel("这台存档还没选年级") : uiLabel("先选年级"), {
      fontFamily: FONT_TITLE,
      fontSize: "40px",
      color: INK,
    });
    this.add.text(180, 248, migrating
      ? "以前的存档没有年级。先选一个或几个年级，再进村子。学堂和对战在选完之前打不开。"
      : "新的冒险从选年级开始。年级可以多选。选好以后再起名字。", {
      fontFamily: FONT,
      fontSize: "20px",
      color: INK,
      wordWrap: cjkWrap(900),
    });
    const bands = gradeBands();
    const chips = gradeChipRow(bands.length, { left: 180, right: 1100, width: 160, gap: 16 });
    bands.forEach((grade, index) => {
      const chip = chips[index];
      if (!chip) return;
      const on = this.grades.includes(grade.id);
      warmChip(this, chip.x, 360, grade.label, on, () => this.toggle(grade.id), { width: chip.width });
    });
    const keys = bands.map((grade) => grade.id.replace(/\D/g, "")).filter((key) => key.length > 0);
    this.add.text(180, 420, keys.length > 0 ? `键盘 ${keys.join("、")} 切换年级。Enter 确认。` : "Enter 确认。", {
      fontFamily: FONT,
      fontSize: "18px",
      color: MUTED,
    });
    const ready = canConfirmGrades(this.grades);
    const chosen = this.grades.map((id) => bands.find((grade) => grade.id === id)?.label).join("、");
    this.add.text(180, 470, ready ? `已选 ${chosen}。` : GRADE_REQUIRED_NOTICE, {
      fontFamily: FONT,
      fontSize: "20px",
      color: ready ? INK : ERR_TEXT,
      wordWrap: cjkWrap(900),
    });
    warmButton(this, 360, 560, uiLabel(migrating ? "选好了，继续" : "选好了，去起名字"), () => this.confirm(), {
      width: 280,
      disabled: !ready,
    });
    if (!migrating) {
      warmButton(this, 700, 560, uiLabel("返回"), () => this.scene.start(getSave() ? "title" : "profiles"), { width: 160, tone: "secondary" });
    }
  }
}
