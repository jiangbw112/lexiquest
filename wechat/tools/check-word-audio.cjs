/**
 * 清单 key 必须是 CATALOG_WORDS.id 的子集。本地路径逐条查文件。cloud:// 不发明、不假装已上传。
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.join(__dirname, "..");
const cloudEnv = require(path.join(root, "cloud-env.js"));
const appSource = fs.readFileSync(path.join(root, "app.js"), "utf8");
if (cloudEnv.envId !== "") {
  console.log("cloud-env.js envId is not empty; this round has no cloud environment");
  process.exit(1);
}
if (!appSource.includes("cloudEnv.envId") || appSource.includes("wx.cloud.init({ env: \"")) {
  console.log("app.js must init wx.cloud only when cloud-env.js has an envId");
  process.exit(1);
}
const domain = require(path.join(root, "lib/domain.cjs.js"));
const index = require(path.join(root, "assets/audio/words/index.js"));
const ids = new Set(domain.CATALOG_WORDS.map((item) => item.id));
const keys = Object.keys(index);
let bad = 0;
for (const key of keys) {
  if (!ids.has(key)) {
    console.log(`unknown id ${key}`);
    bad += 1;
    continue;
  }
  const value = index[key];
  if (typeof value !== "string" || !value) {
    console.log(`empty ref ${key}`);
    bad += 1;
    continue;
  }
  if (value.startsWith("cloud://")) continue;
  const rel = value.replace(/^\/+/, "");
  const candidates = [path.join(root, rel), path.join(root, "..", rel)];
  if (!candidates.some((file) => fs.existsSync(file))) {
    console.log(`local file missing ${key} ${value}`);
    bad += 1;
  }
}
console.log(`word audio coverage ${keys.length}/${domain.CATALOG_WORDS.length}`);
console.log("manifest: wechat/assets/audio/words/index.js");
console.log("source: Node. Not WeChat DevTools, not a phone. No fileID was invented.");
if (bad) {
  console.log(`check-word-audio: ${bad} problem(s)`);
  process.exit(1);
}
const resolver = spawnSync(process.execPath, [path.join(__dirname, "check-tts-resolver.cjs")], {
  cwd: path.join(root, ".."),
  encoding: "utf8",
});
process.stdout.write(resolver.stdout || "");
process.stderr.write(resolver.stderr || "");
if (resolver.status !== 0) process.exit(resolver.status || 1);
console.log("check-word-audio: manifest keys and resolver branches ok");
