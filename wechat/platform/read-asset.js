/**
 * 原来：__LEXI_READ_ASSET__ 只查主包里的 warm JSON，班级和章节文本因此缺失。
 * 现在：先查主包紧凑帧表 compact.js，再查 index.js 全文，再按 art-json-index 读分包里的原文件。微信用 FileSystemManager.readFileSync，Node 证据用 __LEXI_READ_FILE__。
 * 为什么：主包不能 require 分包。读的是已经复制进来的 JSON，不是新的 https 或 cloud 地址。没有 wx、也没有宿主读文件时，仍返回 null。
 */

const atlasText = require("../assets/atlas-json/index.js");
const compact = require("../assets/atlas-json/compact.js");
const packedJson = require("../packages/art-json-index.js");

function expandCompact(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (typeof entry.text === "string") return entry.text;
  if (!entry.frames || typeof entry.frames !== "object") return null;
  const frames = {};
  for (const [name, rect] of Object.entries(entry.frames)) {
    if (!Array.isArray(rect) || rect.length < 4) continue;
    const x = rect[0] | 0;
    const y = rect[1] | 0;
    const w = rect[2] | 0;
    const h = rect[3] | 0;
    if (w <= 0 || h <= 0) continue;
    // 原来：四元组还原成整帧，spriteSourceSize 和 sourceSize 都等于裁块。
    // 现在：八元组再带回裁切偏移和源画布宽高。不够八个数时，结果与原来逐字段相同。
    // 为什么：考试各层共用一张 768 源画布和同一个脚点。只留裁块的话，斗篷和身体会分开站。
    const placed = rect.length >= 8;
    const trimX = placed ? rect[4] | 0 : 0;
    const trimY = placed ? rect[5] | 0 : 0;
    const sourceW = placed ? rect[6] | 0 : w;
    const sourceH = placed ? rect[7] | 0 : h;
    frames[name] = {
      frame: { x, y, w, h },
      rotated: false,
      trimmed: trimX !== 0 || trimY !== 0 || sourceW !== w || sourceH !== h,
      spriteSourceSize: { x: trimX, y: trimY, w, h },
      sourceSize: { w: sourceW, h: sourceH },
    };
  }
  const size = Array.isArray(entry.size) ? entry.size : [0, 0];
  return JSON.stringify({ frames, meta: { size: { w: size[0] | 0, h: size[1] | 0 } } });
}

function readPackedFile(rel) {
  const host = typeof wx === "undefined" ? null : wx;
  // 原来：直接把相对路径交给 readFileSync。现在：补成以 / 开头的包内绝对路径。
  // 为什么：相对路径在 appservice 里按当前工作目录解析，分包文件读不到，图集文本会全部记 missing。
  const filePath = rel && rel.charAt(0) === "/" ? rel : `/${rel}`;
  if (host && typeof host.getFileSystemManager === "function") {
    try {
      const text = host.getFileSystemManager().readFileSync(filePath, "utf8");
      return typeof text === "string" ? text : null;
    } catch (error) {
      return null;
    }
  }
  const read = globalThis.__LEXI_READ_FILE__;
  if (typeof read === "function") {
    const text = read(rel);
    return typeof text === "string" ? text : null;
  }
  return null;
}

function readAsset(url) {
  if (url && Object.prototype.hasOwnProperty.call(compact, url)) {
    const expanded = expandCompact(compact[url]);
    if (expanded) return expanded;
  }
  if (url && Object.prototype.hasOwnProperty.call(atlasText, url)) return atlasText[url];
  const rel = url && packedJson[url];
  if (!rel) return null;
  return readPackedFile(rel);
}

module.exports = { readAsset, packedJson, expandCompact };
