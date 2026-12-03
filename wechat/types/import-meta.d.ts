/**
 * 原来：wechat/tsconfig 的 types 是空的，import.meta.env 没有声明。
 * 现在：补 DEV / PROD，以及探测开关 VITE_E2E。vite 在打包时会把 import.meta.env.DEV 换成布尔值。
 * 为什么：TS2339 里有 9 条是 DEV/PROD，另有 1 条是 VITE_E2E。声明不进运行时。
 */
interface ImportMeta {
  readonly env: {
    readonly DEV: boolean;
    readonly PROD: boolean;
    readonly VITE_E2E?: string;
  };
}
