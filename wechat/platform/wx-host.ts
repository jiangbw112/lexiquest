/**
 * 原来：各模块写 `(globalThis as { wx?: … }).wx`。
 * 现在：统一从这里取。
 * 为什么：appservice 里裸标识符 wx 可用，globalThis.wx 却是 undefined —— 裸标识符解析到的
 *        全局对象不是 globalThis（document / window 也是同一个现象）。全局属性又不可配置，
 *        桥不过去，只能读裸的。
 * Node 检查里没有 wx，`typeof wx === "undefined"` 会走空分支，和以前一致。
 */

declare const wx: unknown;

export function hostWx<T>(): T | undefined {
  return typeof wx === "undefined" ? undefined : (wx as T);
}

export function hasWx(): boolean {
  return typeof wx !== "undefined";
}
