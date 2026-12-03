// 原来：word-audio.js 没有声明，tts.ts 的具名导入报 TS7016。
// 现在：按现有三个导出口补类型，不改 word-audio.js。
// 为什么：缺的是声明文件。运行时的三级解析保持原样。
export function speakWordFile(
  wordId: string,
  hasFile?: boolean,
  index?: Record<string, string>,
): { ok: boolean; reason: string } | Promise<{ ok: boolean; reason: string }>;

export function stopWordAudio(): void;

export function missingWordAudio(): string[];
