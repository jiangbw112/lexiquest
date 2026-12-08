/**
 * 原来：文本缓存只记测量宽高，每一帧仍对主画布 fillText。
 * 现在：同一组 12 个字段第一次画到离屏 canvas，之后主画布只 drawImage。单张边长不超过 2048，满了按 LRU 丢掉最旧的一张。
 * 为什么：逐帧 fillText 不是字形纹理。没有离屏 canvas 的运行时记一次 fallback，不把那一帧说成缓存命中。
 */

export const GLYPH_EDGE = 2048;
export const GLYPH_LIMIT = 256;

// 和 platform/wx-host.ts 一样用裸标识符读 wx。
// 为什么不用 globalThis.wx：appservice 里裸 wx 可用，globalThis.wx 却是 undefined，
// 裸标识符解析到的全局对象不是 globalThis。Node 检查里没有 wx，走空分支，行为不变。
declare const wx: unknown;

export interface GlyphSpec {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontStyle: string;
  color: string;
  stroke: string;
  strokeThickness: number;
  align: string;
  wrapWidth: number;
  lineSpacing: number;
  maxLines: number;
  origin: string;
  lines: string[];
}

export interface GlyphTexture {
  canvas: unknown;
  w: number;
  h: number;
  key: string;
}

const textures = new Map<string, GlyphTexture>();
const stats = { created: 0, reused: 0, fallback: 0, scaled: 0 };

export function glyphStats(): { created: number; reused: number; fallback: number; scaled: number; size: number } {
  return { ...stats, size: textures.size };
}

export function resetGlyphCache(): void {
  textures.clear();
  stats.created = 0;
  stats.reused = 0;
  stats.fallback = 0;
  stats.scaled = 0;
}

export function noteGlyphFallback(): void {
  stats.fallback += 1;
}

export function glyphKey(spec: GlyphSpec): string {
  return JSON.stringify({
    text: spec.text,
    fontFamily: spec.fontFamily,
    fontSize: spec.fontSize,
    fontStyle: spec.fontStyle,
    color: spec.color,
    stroke: spec.stroke,
    strokeThickness: spec.strokeThickness,
    align: spec.align,
    wrapWidth: spec.wrapWidth,
    lineSpacing: spec.lineSpacing,
    maxLines: spec.maxLines,
    origin: spec.origin,
  });
}

function fontOf(spec: GlyphSpec): string {
  const family = spec.fontFamily || "sans-serif";
  const size = spec.fontSize > 0 ? spec.fontSize : 16;
  return spec.fontStyle ? `${spec.fontStyle} ${size}px ${family}` : `${size}px ${family}`;
}

function makeCanvas(width: number, height: number): { getContext?: (kind: string) => GlyphDraw | null; width?: number; height?: number } | null {
  // 原来：只要 globalThis.OffscreenCanvas 是函数就直接 new。
  // 现在：真机上一律不用离屏 canvas，返回 null，让 paintGlyph 走 ctx.fillText。
  // 为什么：真机 appservice 里 globalThis.OffscreenCanvas 确实是个构造函数，getContext("2d") 也返回对象，
  //       所以旧代码以为纹理可用；但主画布的 drawImage 不接受 OffscreenCanvas 参数，
  //       实机直接不支持（微信开放社区 2026 年仍有多例「drawImage 报错，不支持该类型的参数」）。
  //       后果不是抛错，是静默画不出来：场景里的字全没了，只剩顶部那行直接 fillText 的失败提示。
  //       这就是「进村庄只有绿底和左上一个框」——框是状态带，字走的是离屏纹理那条路。
  //       这里不依赖能否探测到「drawImage 会不会失败」，因为失败是静默的，探测不到。
  if (typeof wx !== "undefined") return null;
  const offscreen = (globalThis as { OffscreenCanvas?: new (w: number, h: number) => { getContext?: (kind: string) => GlyphDraw | null; width: number; height: number } }).OffscreenCanvas;
  if (typeof offscreen === "function") return new offscreen(width, height);
  // 原来：读 (globalThis as …).document。现在：读裸 document（host-prelude 指向 __LEXI_HOST__ 槽位）。
  // 为什么：appservice 的 globalThis.document 是没有 createElement / createElement('canvas') 返 null 的假对象。
  if (typeof document === "undefined") return null;
  const doc = document as unknown as { createElement?: (tag: string) => { getContext?: (kind: string) => GlyphDraw | null; width: number; height: number } };
  const canvas = doc.createElement?.("canvas");
  if (!canvas) return null;
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

interface GlyphDraw {
  font: string;
  fillStyle: string;
  strokeStyle?: string;
  lineWidth?: number;
  textBaseline: string;
  textAlign: string;
  measureText: (value: string) => { width: number };
  fillText: (value: string, x: number, y: number) => void;
  strokeText?: (value: string, x: number, y: number) => void;
}

export function glyphTexture(spec: GlyphSpec): GlyphTexture | null {
  const key = glyphKey(spec);
  const cached = textures.get(key);
  if (cached) {
    textures.delete(key);
    textures.set(key, cached);
    stats.reused += 1;
    return cached;
  }
  const lines = spec.lines.length ? spec.lines : spec.text ? [spec.text] : [];
  if (!lines.length) return null;
  const font = fontOf(spec);
  const probe = makeCanvas(4, 4);
  const probeCtx = probe?.getContext?.("2d");
  if (!probe || !probeCtx) return null;
  probeCtx.font = font;
  const gap = spec.lineSpacing > 0 ? spec.lineSpacing : 0;
  const size = spec.fontSize > 0 ? spec.fontSize : 16;
  let width = 1;
  for (const line of lines) width = Math.max(width, probeCtx.measureText(line).width || size);
  let height = lines.length * size + Math.max(0, lines.length - 1) * gap;
  width = Math.max(1, Math.ceil(width));
  height = Math.max(1, Math.ceil(height));
  let scale = 1;
  if (width > GLYPH_EDGE || height > GLYPH_EDGE) {
    scale = Math.min(GLYPH_EDGE / width, GLYPH_EDGE / height);
    stats.scaled += 1;
  }
  const canvas = makeCanvas(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
  const ctx = canvas?.getContext?.("2d");
  if (!canvas || !ctx) return null;
  ctx.font = font;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillStyle = spec.color || "#17352a";
  if (scale !== 1 && (ctx as GlyphDraw & { scale?: (x: number, y: number) => void }).scale) {
    (ctx as GlyphDraw & { scale: (x: number, y: number) => void }).scale(scale, scale);
  }
  lines.forEach((line, index) => {
    const y = index * (size + gap);
    if (spec.strokeThickness > 0 && ctx.strokeText) {
      ctx.strokeStyle = spec.stroke || "#ffffff";
      ctx.lineWidth = spec.strokeThickness;
      ctx.strokeText(line, 0, y);
    }
    ctx.fillText(line, 0, y);
  });
  const texture = { canvas, w: Math.max(1, Math.floor(width * scale)), h: Math.max(1, Math.floor(height * scale)), key };
  if (textures.size >= GLYPH_LIMIT) {
    const oldest = textures.keys().next().value;
    if (oldest) textures.delete(oldest);
  }
  textures.set(key, texture);
  stats.created += 1;
  return texture;
}
