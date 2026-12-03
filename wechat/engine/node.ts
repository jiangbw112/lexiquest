/**
 * 原来：场景用 Phaser.GameObjects 的链式 setOrigin / setScale / setDepth。
 * 现在：这些字段记在节点上，绘制时按 depth 再按插入顺序。
 * 为什么：不能把 Phaser 打进小程序。setScrollFactor 只记录，不改坐标，因为战斗场景没有滚动相机。
 */

export type NodeKind = "text" | "image" | "rectangle" | "container" | "graphics" | "zone" | "nineslice" | "sprite";

export class GameNode {
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  scaleX = 1;
  scaleY = 1;
  originX = 0;
  originY = 0;
  alpha = 1;
  visible = true;
  rotation = 0;
  flipX = false;
  depth = 0;
  tint = 0xffffff;
  scrollFactorX = 1;
  scrollFactorY = 1;
  name = "";
  /** True after setDisplaySize. Placeholder sprites stay false and keep width 1 until paint. */
  displaySized = false;
  order = 0;
  scene: unknown;
  parent: GameNode | null = null;
  inputEnabled = false;
  hitRect: { x: number; y: number; width: number; height: number } | null = null;
  data = new Map<string, unknown>();
  input = { cursor: "" };
  private listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  constructor(readonly type: NodeKind, scene: unknown, x = 0, y = 0) {
    this.scene = scene;
    this.x = x;
    this.y = y;
  }

  get scale(): number {
    return this.scaleX;
  }

  set scale(value: number) {
    this.scaleX = value;
    this.scaleY = value;
  }

  setPosition(x: number, y = this.y): this {
    this.x = x;
    this.y = y;
    return this;
  }

  setX(x: number): this {
    this.x = x;
    return this;
  }

  setY(y: number): this {
    this.y = y;
    return this;
  }

  on(event: string, fn: (...args: unknown[]) => void): this {
    const set = this.listeners.get(event) ?? new Set();
    set.add(fn);
    this.listeners.set(event, set);
    return this;
  }

  off(event: string, fn?: (...args: unknown[]) => void): this {
    const set = this.listeners.get(event);
    if (!set) return this;
    if (!fn) set.clear();
    else set.delete(fn);
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return false;
    for (const fn of [...set]) fn(...args);
    return true;
  }

  setOrigin(x: number, y = x): this {
    this.originX = x;
    this.originY = y;
    return this;
  }

  setScale(x: number, y = x): this {
    this.scaleX = x;
    this.scaleY = y;
    return this;
  }

  setAlpha(alpha: number): this {
    this.alpha = alpha;
    return this;
  }

  setVisible(visible: boolean): this {
    this.visible = visible;
    return this;
  }

  setRotation(rotation: number): this {
    this.rotation = rotation;
    return this;
  }

  setFlipX(flip: boolean): this {
    this.flipX = flip;
    return this;
  }

  setDepth(depth: number): this {
    this.depth = depth;
    return this;
  }

  /**
   * 原来：Phaser setScrollFactor 让物体跟相机。
   * 现在：只记下数值，绘制不加相机位移。
   * 为什么：全仓只有 BattleScene 一处，而且没有滚动相机。这是任务允许的空操作，其它功能不能照这个做。
   */
  setScrollFactor(x: number, y = x): this {
    this.scrollFactorX = x;
    this.scrollFactorY = y;
    return this;
  }

  setName(name: string): this {
    this.name = name;
    return this;
  }

  setTint(tint: number): this {
    this.tint = tint >>> 0;
    return this;
  }

  clearTint(): this {
    this.tint = 0xffffff;
    return this;
  }

  // 原来：setInteractive 只收一个矩形，Phaser 的第二个参数是命中函数。
  // 现在：把命中函数接进签名，仍然用矩形做命中。
  // 为什么：调用处传的是 Geom.Rectangle.Contains。这个宿主的命中已经由矩形完成，函数本身不用再跑一遍。
  setInteractive(rect?: { x: number; y: number; width: number; height: number }, _contains?: (hit: unknown, x: number, y: number) => boolean): this {
    this.inputEnabled = true;
    this.hitRect = rect ?? { x: 0, y: 0, width: this.width, height: this.height };
    return this;
  }

  disableInteractive(): this {
    this.inputEnabled = false;
    return this;
  }

  setData(key: string, value: unknown): this {
    this.data.set(key, value);
    return this;
  }

  getData(key: string): unknown {
    return this.data.get(key);
  }

  setDisplaySize(width: number, height: number): this {
    this.displaySized = true;
    this.width = width;
    this.height = height;
    return this;
  }

  setSize(width: number, height: number): this {
    return this.setDisplaySize(width, height);
  }

  // 原来：destroy 不接参数。Phaser 的 destroy(true) 表示从场景里摘掉。
  // 现在：收下这个布尔值，行为仍是从父列表里摘掉并关掉点击。
  // 为什么：建角色和考试都在调用 destroy(true)。多出来的参数不改变摘除方式。
  destroy(_fromScene?: boolean): void {
    this.visible = false;
    this.inputEnabled = false;
    const list = (this.parent as { list?: GameNode[] } | null)?.list;
    if (!list) return;
    const index = list.indexOf(this);
    if (index >= 0) list.splice(index, 1);
  }

  getBounds(): { x: number; y: number; width: number; height: number } {
    const box = displayBox(this);
    return { x: box.x, y: box.y, width: box.w, height: box.h };
  }
}

export function displayBox(node: GameNode): { x: number; y: number; w: number; h: number } {
  const w = node.width * node.scaleX;
  const h = node.height * node.scaleY;
  return {
    x: node.x - node.originX * w,
    y: node.y - node.originY * h,
    w,
    h,
  };
}

export function orderByDepth(nodes: GameNode[]): GameNode[] {
  return [...nodes].sort((a, b) => a.depth - b.depth || a.order - b.order);
}
