import { createMemoryArea, memoryStorage, createWxStorage } from "../platform/storage";
import { createCryptoRandom, primeWxRandom } from "../platform/random";
import { pbkdf2Hex } from "../platform/pbkdf2";
import { hostWx } from "../platform/wx-host";

/**
 * 原来：浏览器自带 localStorage、document、crypto.subtle，缺哪一项就往 globalThis 上补。
 * 现在：往 globalThis.__LEXI_HOST__ 的槽位里填成员。lib 顶部（src/host-prelude.js）已经用 var
 *      把 document / window / location / localStorage / sessionStorage / crypto / navigator 指向这些槽位。
 * 为什么：小程序 appservice 没有这些浏览器全局，裸标识符一直是 undefined，globalThis 上的同名属性又是
 *       不可配置的惰性 getter，替换不掉。只有模块作用域的 var 能改掉 lib 内部（含 src/）看到的名字。
 * 这一文件必须是 entry-game 的第一条 import：domain 在模块加载后立刻可能读存储。
 */

type Slots = {
  document?: Record<string, unknown>;
  window?: Record<string, unknown>;
  location?: Record<string, unknown>;
  localStorage?: Record<string, unknown>;
  sessionStorage?: Record<string, unknown>;
  crypto?: Record<string, unknown>;
  navigator?: Record<string, unknown>;
  /** URLSearchParams / structuredClone / Event：appservice 里没有的浏览器构造函数。 */
  [name: string]: unknown;
};

/**
 * 原来：各模块都写 `(globalThis as { wx?: … }).wx`。
 * 现在：统一走 platform/wx-host 的 hostWx()，读裸标识符 wx。
 * 为什么：appservice 里裸 wx 可用，但 globalThis.wx 是 undefined —— 和 document 一样，
 *        裸标识符解析到的全局对象不是 globalThis，而且这些属性不可配置，桥不过去。
 */

const host = ((globalThis as { __LEXI_HOST__?: Slots }).__LEXI_HOST__ ??= {});
const wxHost = hostWx<{ getStorageSync?: unknown; setStorageSync?: unknown; removeStorageSync?: unknown; getRandomValues?: unknown }>();

/** 把 source 的成员写进槽位；已经存在的成员不覆盖。 */
function mount(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(source)) {
    if (target[key] !== undefined) continue;
    try {
      Object.defineProperty(target, key, { configurable: true, enumerable: true, writable: true, value });
    } catch {
      /* 槽位被宿主冻结时跳过，boot 报告里能看到缺哪一项 */
    }
  }
}

function gaps(reason: string): void {
  const bag = ((globalThis as { __LEXI_HOST_GAPS__?: string[] }).__LEXI_HOST_GAPS__ ??= []);
  if (!bag.includes(reason)) bag.push(reason);
}

/* ---------------------------------------------------------------- 存储 */

const storageWorks = typeof wxHost?.getStorageSync === "function";

if (storageWorks) {
  // 真机和小程序模拟器：存档必须落在 wx 同步存储里，memoryStorage 一退后台就没了。
  mount(host.localStorage ??= {}, createWxStorage(wxHost as never) as unknown as Record<string, unknown>);
} else {
  mount(host.localStorage ??= {}, memoryStorage(createMemoryArea()) as unknown as Record<string, unknown>);
}
mount(host.sessionStorage ??= {}, memoryStorage(createMemoryArea()) as unknown as Record<string, unknown>);

/* ---------------------------------------------------------------- 随机数 */

mount(host.crypto ??= {}, createCryptoRandom() as unknown as Record<string, unknown>);
// wx.getRandomValues 是回调式的。先灌一池，randomUUID 才能同步取。
if (typeof wxHost?.getRandomValues === "function") {
  void primeWxRandom(wxHost as never, 1024).catch(() => gaps("wx.getRandomValues failed; randomUUID pool not primed"));
}

/* ---------------------------------------------------------------- crypto.subtle */

const cryptoSlot = host.crypto as Record<string, unknown>;
if (!cryptoSlot.subtle) {
  mount(cryptoSlot, {
    subtle: {
      async importKey(_format: string, keyData: BufferSource) {
        const bytes = keyData instanceof ArrayBuffer ? new Uint8Array(keyData) : new Uint8Array(keyData.buffer, keyData.byteOffset, keyData.byteLength);
        return { raw: bytes.slice() };
      },
      async deriveBits(algorithm: { salt: Uint8Array; iterations: number }, key: { raw: Uint8Array }) {
        const pin = new TextDecoder().decode(key.raw);
        const hex = pbkdf2Hex(pin, algorithm.salt, algorithm.iterations);
        const out = new Uint8Array(hex.length / 2);
        for (let index = 0; index < out.length; index += 1) out[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
        return out.buffer;
      },
    },
  });
}

/* ---------------------------------------------------------------- 元素类 */

class HostElement {
  id = "";
  value = "";
  textContent = "";
  className = "";
  placeholder = "";
  disabled = false;
  files: unknown[] | null = null;
  offsetHeight = 0;
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  private classes = new Set<string>();
  classList = {
    add: (name: string) => {
      this.classes.add(name);
    },
    remove: (name: string) => {
      this.classes.delete(name);
    },
    contains: (name: string) => this.classes.has(name),
  };
  focus(): void {
    const focusHost = (globalThis as { __LEXI_NATIVE_INPUT__?: (id: string) => void }).__LEXI_NATIVE_INPUT__;
    focusHost?.(this.id);
  }
  click(): void {
    this.focus();
  }
  append(...parts: unknown[]): void {
    this.textContent += parts.map((part) => (typeof part === "string" ? part : "")).join("");
  }
  replaceChildren(): void {
    this.textContent = "";
  }
  addEventListener(): void {
    return undefined;
  }
  removeEventListener(): void {
    return undefined;
  }
}

export function derivePinHex(pin: string, salt: Uint8Array, iterations: number): string {
  return pbkdf2Hex(pin, salt, iterations);
}

/* ---------------------------------------------------------------- document */

type Field = { id: string; value: string; dispatch?: (type: string) => void };

function buildDocument(): Record<string, unknown> {
  const nodes = new Map<string, Field>();
  class FieldNode {
    id = "";
    value = "";
    textContent = "";
    className = "";
    placeholder = "";
    dataset: Record<string, string> = {};
    private classes = new Set<string>();
    classList = {
      add: (name: string) => {
        this.classes.add(name);
      },
      remove: (name: string) => {
        this.classes.delete(name);
      },
      toggle: (name: string, force?: boolean) => {
        const next = force ?? !this.classes.has(name);
        if (next) this.classes.add(name);
        else this.classes.delete(name);
        return next;
      },
      contains: (name: string) => this.classes.has(name),
    };
    private listeners = new Map<string, Set<(event: { type: string; preventDefault: () => void; stopPropagation: () => void; target: FieldNode }) => void>>();
    addEventListener(type: string, fn: (event: { type: string; preventDefault: () => void; stopPropagation: () => void; target: FieldNode }) => void): void {
      const set = this.listeners.get(type) ?? new Set();
      set.add(fn);
      this.listeners.set(type, set);
    }
    removeEventListener(type: string, fn: (event: { type: string; preventDefault: () => void; stopPropagation: () => void; target: FieldNode }) => void): void {
      this.listeners.get(type)?.delete(fn);
    }
    dispatch(type: string): void {
      const event = { type, preventDefault: () => undefined, stopPropagation: () => undefined, target: this };
      for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
    }
    focus(): void {
      const focusHost = (globalThis as { __LEXI_NATIVE_INPUT__?: (id: string) => void }).__LEXI_NATIVE_INPUT__;
      focusHost?.(this.id);
    }
    append(...parts: unknown[]): void {
      this.textContent += parts.map((part) => (typeof part === "string" ? part : "")).join("");
    }
    replaceChildren(): void {
      this.textContent = "";
    }
  }
  // 原来：document 里的字段节点和全局 HTMLInputElement 是两个类，`input instanceof HTMLInputElement`
  // 恒为 false，CreateScene 因此不写默认名字、提交时读到 null，建角色永远失败。
  // 现在：把同一个类挂成全局 HTMLInputElement。
  (globalThis as { HTMLInputElement?: unknown }).HTMLInputElement = FieldNode;
  const listeners = new Map<string, Set<(event: { type: string }) => void>>();
  const built: Record<string, unknown> = {
    documentElement: { dataset: {} },
    hidden: false,
    visibilityState: "visible",
    activeElement: null,
    body: { appendChild: () => undefined, removeChild: () => undefined, style: {} },
    getElementById(id: string) {
      return nodes.get(id) ?? null;
    },
    // 原来：只有 createElement 无参版本。现在忽略标签名，统一给一个字段节点。
    // 为什么：src 里给 input / div 都走这里，行为差异在 port 层的原生 input 上，不在这里。
    createElement() {
      return new FieldNode();
    },
    createElementNS() {
      return new FieldNode();
    },
    addEventListener(type: string, fn: (event: { type: string }) => void) {
      const set = listeners.get(type) ?? new Set();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener(type: string, fn: (event: { type: string }) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event: { type: string }) {
      for (const fn of [...(listeners.get(event.type) ?? [])]) fn(event);
      return true;
    },
    adopt(id: string, node: FieldNode) {
      node.id = id;
      nodes.set(id, node as unknown as Field);
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
  // 原来：BootScene 直接读 document.fonts.load(...) 等字体就绪。
  // 现在：给一个立刻 resolve 的 fonts 对象。字体由 platform/font 走 wx.loadFontFace 加载。
  // 为什么：没有这一项时 create() 第一行就抛 "reading 'fonts'"，整页停在骨架。
  built.fonts = {
    ready: Promise.resolve(),
    load: () => Promise.resolve([]),
    check: () => true,
    add: () => undefined,
    forEach: () => undefined,
  };
  return built;
}

const documentSlot = (host.document ??= {});
mount(documentSlot, buildDocument());

// 原来：只在 documentElement.dataset 缺失时补。现在：dataset 必须存在，游戏读它判断是否调试模式。
if (!documentSlot.documentElement) mount(documentSlot, { documentElement: { dataset: {} } });

const hostGlobal = globalThis as {
  HTMLInputElement?: unknown;
  HTMLFormElement?: unknown;
  HTMLButtonElement?: unknown;
  HTMLTextAreaElement?: unknown;
  Element?: unknown;
};
if (typeof hostGlobal.HTMLFormElement === "undefined") hostGlobal.HTMLFormElement = class HostForm extends HostElement {};
if (typeof hostGlobal.HTMLButtonElement === "undefined") hostGlobal.HTMLButtonElement = class HostButton extends HostElement {};
if (typeof hostGlobal.HTMLTextAreaElement === "undefined") hostGlobal.HTMLTextAreaElement = class HostArea extends HostElement {};
if (typeof hostGlobal.Element === "undefined") hostGlobal.Element = HostElement;

/* ---------------------------------------------------------------- window / location */

mount(host.window ??= {}, {
  document: documentSlot,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  dispatchEvent: () => true,
  // 原来：用 window.matchMedia 判断"减少动效"。现在：小程序没有这个能力，一律不算减少动效。
  matchMedia: () => ({ matches: false, media: "", addEventListener: () => undefined, removeEventListener: () => undefined }),
  // 原来：桌面/网页用 speechSynthesis 朗读。现在：没有这个对象，platform/speech 会记一条 missingSpeech。
  speechSynthesis: undefined,
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  alert: () => undefined,
});

mount(host.location ??= {}, {
  protocol: "https:",
  search: "",
  hash: "",
  href: "https://local/",
  host: "local",
  reload: () => undefined,
});

/* ---------------------------------------------------------------- 表单字段 */

export function bindField(id: string): Field {
  const doc = host.document as { getElementById?: (id: string) => Field | null; adopt?: (id: string, node: Field) => void; createElement?: () => Field };
  const existing = doc.getElementById?.(id);
  if (existing) return existing;
  const node = doc.createElement ? doc.createElement() : { id, value: "" };
  node.id = id;
  try {
    doc.adopt?.(id, node);
  } catch {
    /* 宿主 document 不支持 adopt 时字段仍可用，只是不登记 */
  }
  return node;
}

/* ---------------------------------------------------------------- 缺的浏览器构造函数 */

/**
 * URLSearchParams / structuredClone / Event 由 wechat/src/host-prelude.js 挂在 __LEXI_HOST__ 上。
 * 为什么不写在这里：这三个名字必须是 install-host 跑之前就存在的槽位值，写在这里要依赖调用顺序；
 * 而写进 prelude 的 var 链又会被压缩器并成一条，整包启动时报 `e is not a function`。
 * prelude 只做赋值、不新增 var，桥照旧在下面把 __LEXI_HOST__ 的成员搬到 globalThis。
 */

/* ---------------------------------------------------------------- 桥到 globalThis */

/**
 * 原来：槽位只影响 lib 里被 prelude 用 var 遮蔽的裸标识符。
 * 现在：模块末尾再看一眼 globalThis，凡是还能写的，把同一个对象也挂过去。
 * 为什么：src/ 里还有 `globalThis.crypto.randomUUID()`（建角色的存档 id）这种直读 globalThis 的写法。
 *        实测 appservice 上 globalThis.crypto 根本不存在（没有属性描述符），能补；document / window /
 *        location / navigator 是不可配置的惰性 getter，写入抛错，只能走裸标识符那条路。
 */
const bridged: Record<string, boolean> = {};
for (const [name, value] of Object.entries(host as Record<string, unknown>)) {
  if (value === undefined) continue;
  try {
    Object.defineProperty(globalThis, name, { configurable: true, enumerable: false, writable: true, value });
    bridged[name] = true;
  } catch {
    bridged[name] = false;
  }
}
(globalThis as { __LEXI_HOST_BRIDGE__?: Record<string, boolean> }).__LEXI_HOST_BRIDGE__ = bridged;
if (bridged.crypto !== true) gaps("globalThis.crypto is not writable; globalThis.crypto.* call sites will fail");

export function hostDocument(): Record<string, unknown> {
  return host.document as Record<string, unknown>;
}

export function hostReportGaps(): string[] {
  return (globalThis as { __LEXI_HOST_GAPS__?: string[] }).__LEXI_HOST_GAPS__ ?? [];
}
