/**
 * 三条解析分支各走一次。wx 是本文件里的假对象，不是微信开发者工具。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { missingWordAudio, speakWordFile, stopWordAudio } = require("../platform/word-audio.js");

const ttsSource = fs.readFileSync(path.join(__dirname, "../platform/tts.ts"), "utf8");
assert.ok(!ttsSource.includes("/assets/audio/words/${"), "tts.ts still hardcodes a word mp3 path");
assert.ok(ttsSource.includes("word-audio.js"), "tts.ts must call the resolver");

const played = [];
const downloads = [];
const copies = [];
globalThis.wx = {
  createInnerAudioContext() {
    const audio = {
      src: "",
      stop() {},
      play() {
        played.push(this.src);
      },
    };
    return audio;
  },
  env: { USER_DATA_PATH: "/tmp/lexi-user" },
  cloud: {
    downloadFile({ fileID, success }) {
      downloads.push(fileID);
      success({ tempFilePath: `/tmp/temp-${fileID.slice("cloud://".length)}` });
    },
  },
  getFileSystemManager() {
    return {
      copyFile({ destPath, success }) {
        copies.push(destPath);
        success();
      },
    };
  },
};

const before = missingWordAudio().length;
const missing = speakWordFile("missing-word", false, {});
assert.strictEqual(missing.ok, false);
assert.strictEqual(missing.reason, "word audio missing: missing-word");
assert.ok(missingWordAudio().includes("word audio missing: missing-word"));

stopWordAudio();
const local = speakWordFile("apple", true, { apple: "/assets/audio/words/apple.m4a" });
assert.strictEqual(local.ok, true);
assert.strictEqual(played.at(-1), "/assets/audio/words/apple.m4a");

stopWordAudio();
speakWordFile("book", true, { book: "cloud://env.book" }).then((cloud) => {
  assert.strictEqual(cloud.ok, true);
  assert.deepStrictEqual(downloads, ["cloud://env.book"]);
  assert.deepStrictEqual(copies, ["/tmp/lexi-user/lexi-word-audio/book.m4a"]);
  assert.strictEqual(played.at(-1), "/tmp/lexi-user/lexi-word-audio/book.m4a");
  assert.strictEqual(missingWordAudio().length, before + 1);
  console.log("tts resolver: local, cloud, missing each hit once");
  console.log("source: Node fake wx. Not WeChat DevTools, not a phone.");
}).catch((error) => {
  console.log(error && error.stack ? error.stack : error);
  process.exit(1);
});
