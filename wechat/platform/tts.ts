/**
 * 原来：src 固定写成 /assets/audio/words/<id>.mp3。
 * 现在：把 CATALOG 词音清单交给 word-audio.js 做三级解析。
 * 1. 本地路径直接播。
 * 2. cloud:// fileID 下载后缓存到 USER_DATA_PATH。
 * 3. 都没有则返回 word audio missing: <id>。
 * 为什么：主包和分包都放不下整表录音。清单为空时不能编造 fileID。
 */

import * as wordAudioNs from "../assets/audio/words/index.js";
import { missingWordAudio as gaps, speakWordFile as play, stopWordAudio as stop } from "./word-audio.js";

export interface AudioResult {
  ok: boolean;
  reason: string;
}

function bundledIndex(): Record<string, string> {
  const ns = wordAudioNs as { default?: Record<string, string> };
  const value = ns.default && typeof ns.default === "object" ? ns.default : (wordAudioNs as unknown as Record<string, string>);
  const copy: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    if (key === "default" || key === "__esModule") continue;
    const item = value[key];
    if (typeof item === "string") copy[key] = item;
  }
  return copy;
}

export function speakWordFile(wordId: string, hasFile?: boolean, index: Record<string, string> = bundledIndex()): AudioResult | Promise<AudioResult> {
  return play(wordId, hasFile, index);
}

export function stopWordAudio(): void {
  stop();
}

export function missingWordAudio(): readonly string[] {
  return gaps();
}
