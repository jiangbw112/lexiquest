import Phaser from "phaser";
import {
  CHAPTER_BOSS_DISPLAY_HEIGHT,
  CHAPTER_BOSS_FPS,
  CHAPTER_BOSS_POSES,
  chapterBossAsset,
  chapterBossTextureKey,
  type ChapterBossPose,
} from "../../domain/chapter-bosses";
import type { BossAnim } from "./boss-pack";

export function queueChapterBoss(scene: Phaser.Scene, bossId: string): void {
  for (const pose of CHAPTER_BOSS_POSES) {
    const key = chapterBossTextureKey(bossId, pose);
    if (scene.textures.exists(key)) continue;
    const asset = chapterBossAsset(bossId, pose);
    scene.load.atlas(key, asset.imageUrl, asset.dataUrl);
  }
}

function poseFrames(scene: Phaser.Scene, bossId: string, pose: ChapterBossPose): string[] {
  const key = chapterBossTextureKey(bossId, pose);
  if (!scene.textures.exists(key)) return [];
  return scene.textures.get(key).getFrameNames().filter((name: string) => name !== "__BASE").sort();
}

function ensurePose(scene: Phaser.Scene, bossId: string, pose: ChapterBossPose): void {
  const key = chapterBossTextureKey(bossId, pose);
  if (scene.anims.exists(key) || !scene.textures.exists(key)) return;
  const names = poseFrames(scene, bossId, pose);
  if (names.length === 0) return;
  scene.anims.create({
    key,
    frames: names.map((frame) => ({ key, frame })),
    frameRate: CHAPTER_BOSS_FPS,
    repeat: pose === "idle" ? -1 : 0,
  });
}

/** Feet stay on the battle mark. Origin and scale come from the current frame, not a fixed atlas size. */
function plant(sprite: Phaser.GameObjects.Sprite): void {
  const metrics = frameMetrics(sprite);
  if (!metrics) return;
  const { sourceW, sourceH, pivotX, pivotY, width, height, x, y } = metrics;
  sprite.setOrigin((pivotX * sourceW - x) / width, (pivotY * sourceH - y) / height);
  if (sourceH > 0) sprite.setScale(CHAPTER_BOSS_DISPLAY_HEIGHT / sourceH);
}

/**
 * 同一个帧的两套读法。
 * Phaser 给的是 Frame 对象；小程序的替身把 frame 存成帧名，另外提供 frameMetrics()。
 * 只读 Frame 的话，替身上 realWidth / customPivot 全是 undefined，原点算成 NaN，
 * 真机上整只 boss 画不出来（战斗界面只剩底图和血条）。
 */
function frameMetrics(sprite: Phaser.GameObjects.Sprite): {
  sourceW: number;
  sourceH: number;
  pivotX: number;
  pivotY: number;
  width: number;
  height: number;
  x: number;
  y: number;
} | null {
  const frame = sprite.frame as unknown;
  if (frame && typeof frame === "object") {
    const phaser = frame as {
      realWidth?: number;
      realHeight?: number;
      width?: number;
      height?: number;
      x?: number;
      y?: number;
      customPivot?: boolean;
      pivotX?: number;
      pivotY?: number;
    };
    const sourceW = phaser.realWidth || phaser.width || 0;
    const sourceH = phaser.realHeight || phaser.height || 0;
    if (sourceW > 0 && sourceH > 0) {
      return {
        sourceW,
        sourceH,
        pivotX: phaser.customPivot && typeof phaser.pivotX === "number" ? phaser.pivotX : 0.5,
        pivotY: phaser.customPivot && typeof phaser.pivotY === "number" ? phaser.pivotY : 1,
        width: phaser.width || 1,
        height: phaser.height || 1,
        x: phaser.x ?? 0,
        y: phaser.y ?? 0,
      };
    }
  }
  const shim = (sprite as unknown as {
    frameMetrics?: () => {
      sourceW: number;
      sourceH: number;
      pivotX: number;
      pivotY: number;
      width: number;
      height: number;
      x: number;
      y: number;
    } | null;
  }).frameMetrics;
  if (typeof shim !== "function") return null;
  const metrics = shim.call(sprite);
  if (!metrics || !(metrics.sourceW > 0) || !(metrics.sourceH > 0)) return null;
  return metrics;
}

/** Milliseconds of the one-shot clips. Idle does not extend the lock. */
export function chapterBossReactionMs(scene: Phaser.Scene, bossId: string, poses: readonly BossAnim[]): number {
  let ms = 0;
  for (const pose of poses) {
    if (pose === "idle") continue;
    const count = poseFrames(scene, bossId, pose).length;
    if (count === 0) continue;
    ms += (count / CHAPTER_BOSS_FPS) * 1000;
  }
  return ms;
}

export class ChapterBossSprite {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly bossId: string;

  constructor(scene: Phaser.Scene, x: number, y: number, bossId: string) {
    this.bossId = bossId;
    for (const pose of CHAPTER_BOSS_POSES) ensurePose(scene, bossId, pose);
    const idle = chapterBossTextureKey(bossId, "idle");
    this.sprite = scene.add.sprite(x, y, idle).on(Phaser.Animations.Events.ANIMATION_UPDATE, () => plant(this.sprite));
    plant(this.sprite);
    this.play("idle");
  }

  play(anim: BossAnim, onComplete?: () => void): void {
    const key = chapterBossTextureKey(this.bossId, anim);
    if (!this.sprite.scene.anims.exists(key)) return;
    this.sprite.off(Phaser.Animations.Events.ANIMATION_COMPLETE);
    this.sprite.play(key);
    plant(this.sprite);
    if (onComplete) this.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, onComplete);
  }

  playSequence(anims: readonly BossAnim[]): void {
    const [head, ...rest] = anims;
    if (!head) return;
    if (rest.length === 0) {
      this.play(head);
      return;
    }
    this.play(head, () => this.playSequence(rest));
  }
}
