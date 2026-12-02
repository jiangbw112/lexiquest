import { hostWx } from "./wx-host";
/**
 * 原来：任务文写 wx.loadFont，并且说 woff2 不能用。
 * 现在：官方接口是 wx.loadFontFace。12 个已打进 fonts 分包的 TTF 读成 Data URL。project.config.json 的 libVersion 写成 3.7.9，因为官方写明 Data URL 从基础库 3.7.9 起。
 * 为什么：没有 wx 就不能假装加载成功，也不编造 https 地址。开发者工具里的 project.private.config.json 仍可能把基础库改回更低版本，那一档不在这次运行里。
 * 文档：https://developers.weixin.qq.com/miniprogram/dev/api/ui/font/wx.loadFontFace.html
 */

export interface FontLoadResult {
  ok: boolean;
  family: string;
  reason: string;
}

export interface PackedFace {
  family: string;
  file: string;
  weight: string;
}

export const PACKED_FACES: readonly PackedFace[] = [
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Regular-core.ttf", weight: "400" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Bold-core.ttf", weight: "700" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Regular-g3.ttf", weight: "400" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Bold-g3.ttf", weight: "700" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Regular-g4.ttf", weight: "400" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Bold-g4.ttf", weight: "700" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Regular-g5.ttf", weight: "400" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Bold-g5.ttf", weight: "700" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Regular-g6.ttf", weight: "400" },
  { family: "Noto Sans SC", file: "packages/fonts/NotoSansSC-Bold-g6.ttf", weight: "700" },
  { family: "Nunito", file: "packages/fonts/Nunito-latin.ttf", weight: "400" },
  { family: "ZCOOL KuaiLe", file: "packages/fonts/ZCOOLKuaiLe-ui.ttf", weight: "400" },
];

const calls: FontLoadResult[] = [];

export function fontCalls(): readonly FontLoadResult[] {
  return calls;
}

export function loadFace(family: string, source: string, extra: { weight?: string; global?: boolean; scopes?: string[] } = {}): Promise<FontLoadResult> {
  const wx = hostWx<{ loadFontFace?: (options: { family: string; source: string; global?: boolean; scopes?: string[]; desc?: { weight?: string }; success?: () => void; fail?: (err: { errMsg?: string }) => void }) => void }>();
  if (!wx?.loadFontFace) {
    const result = { ok: false, family, reason: "wx.loadFontFace is not available in this runtime. Official source is an https URL, or a Data URL from base library 3.7.9. No cloud URL was created." };
    calls.push(result);
    return Promise.resolve(result);
  }
  if (!source.startsWith("url(") && !source.startsWith("data:") && !source.startsWith("https://")) {
    const result = { ok: false, family, reason: "font source is not an https or data URL" };
    calls.push(result);
    return Promise.resolve(result);
  }
  return new Promise((resolve) => {
    wx.loadFontFace?.({
      family,
      global: extra.global ?? true,
      scopes: extra.scopes ?? ["webview", "native"],
      desc: extra.weight ? { weight: extra.weight } : undefined,
      source: source.startsWith("url(") || source.startsWith("data:") ? source : `url("${source}")`,
      success: () => {
        const result = { ok: true, family, reason: "" };
        calls.push(result);
        resolve(result);
      },
      fail: (err) => {
        const result = { ok: false, family, reason: err?.errMsg || "loadFontFace failed" };
        calls.push(result);
        resolve(result);
      },
    });
  });
}

async function dataUrlFor(file: string): Promise<string | null> {
  const wx = hostWx<{ getFileSystemManager?: () => { readFile: (options: { filePath: string; encoding: string; success?: (res: { data: string }) => void; fail?: () => void }) => void } }>();
  const reader = wx?.getFileSystemManager;
  if (!reader) return null;
  return new Promise((resolve) => {
    reader().readFile({
      filePath: file,
      encoding: "base64",
      success: (res) => resolve(`url("data:font/ttf;base64,${res.data}")`),
      fail: () => resolve(null),
    });
  });
}

export async function loadPackedFonts(): Promise<FontLoadResult[]> {
  const results: FontLoadResult[] = [];
  // 原来：12 个字体逐个尝试，每个都写一条 "wx.getFileSystemManager is absent"。
  // 现在：第一份读不出来就停，只写一条汇总。
  // 为什么：小程序代码包只放行媒体后缀，.ttf 用 readFileSync 一律 permission denied（真机同样如此），
  //        逐个报 12 条会把状态带刷满，而且结论是同一条。缺字体时退回系统字体，正文仍然可读。
  for (const face of PACKED_FACES) {
    const source = await dataUrlFor(face.file);
    if (!source) {
      const result: FontLoadResult = {
        ok: false,
        family: "webfonts",
        reason: `${PACKED_FACES.length} packed faces skipped: package .ttf cannot be read in this runtime; using system font`,
      };
      calls.push(result);
      results.push(result);
      break;
    }
    results.push(await loadFace(face.family, source, { weight: face.weight, global: true, scopes: ["webview", "native"] }));
  }
  return results;
}
