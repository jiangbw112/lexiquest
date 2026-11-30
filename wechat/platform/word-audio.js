/**
 * 三级词音解析。tts.ts 是调用方。
 * 1. 清单里的本地路径直接交给 InnerAudioContext。
 * 2. cloud:// fileID 用 wx.cloud.downloadFile，再复制到 USER_DATA_PATH，命中缓存不再下载。
 * 3. 清单没有这条，返回 word audio missing: <id>。
 */

const missing = [];
let current = null;
const savedCloud = new Map();

function wxHost() {
  return typeof wx === "undefined" ? null : wx;
}

function playSrc(src) {
  if (current) current.stop();
  current = null;
  const host = wxHost();
  if (!host || typeof host.createInnerAudioContext !== "function") {
    return { ok: false, reason: "wx.createInnerAudioContext is not available" };
  }
  const audio = host.createInnerAudioContext();
  audio.src = src;
  audio.stop();
  audio.play();
  current = audio;
  return { ok: true, reason: "" };
}

function rememberMissing(wordId) {
  const reason = `word audio missing: ${wordId}`;
  missing.push(reason);
  return { ok: false, reason };
}

function playCloud(wordId, fileID) {
  const saved = savedCloud.get(fileID);
  if (saved) return Promise.resolve(playSrc(saved));
  const host = wxHost();
  if (!host || !host.cloud || typeof host.cloud.downloadFile !== "function" || typeof host.createInnerAudioContext !== "function") {
    return Promise.resolve({ ok: false, reason: "wx.cloud.downloadFile is not available" });
  }
  return new Promise((resolve) => {
    host.cloud.downloadFile({
      fileID,
      success(res) {
        const temp = res && res.tempFilePath ? res.tempFilePath : "";
        if (!temp) {
          resolve(rememberMissing(wordId));
          return;
        }
        const root = host.env && host.env.USER_DATA_PATH ? host.env.USER_DATA_PATH : "";
        const dest = root ? `${root}/lexi-word-audio/${wordId}.m4a` : "";
        const finish = (src) => {
          savedCloud.set(fileID, src);
          resolve(playSrc(src));
        };
        const fs = typeof host.getFileSystemManager === "function" ? host.getFileSystemManager() : null;
        if (dest && fs && typeof fs.copyFile === "function") {
          fs.copyFile({
            srcPath: temp,
            destPath: dest,
            success() {
              finish(dest);
            },
            fail() {
              finish(temp);
            },
          });
          return;
        }
        finish(temp);
      },
      fail() {
        resolve(rememberMissing(wordId));
      },
    });
  });
}

function speakWordFile(wordId, _hasFile, index) {
  if (current) current.stop();
  current = null;
  const table = index || {};
  const ref = Object.prototype.hasOwnProperty.call(table, wordId) ? table[wordId] : "";
  if (!ref) return rememberMissing(wordId);
  if (String(ref).startsWith("cloud://")) return playCloud(wordId, ref);
  return playSrc(ref);
}

function stopWordAudio() {
  if (current) current.stop();
  current = null;
}

function missingWordAudio() {
  return missing;
}

module.exports = { speakWordFile, stopWordAudio, missingWordAudio };
