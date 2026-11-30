/**
 * 从 domain catalog 导出词 id，并用 macOS say + afconvert 生成占位 m4a。
 * 输出在仓库外。不写 wechat/assets，不上传，不发明云 fileID。
 * 音色是系统 TTS，占位音，不是真人录音。
 */
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const domain = require(path.join(repo, "wechat/lib/domain.cjs.js"));
const words = domain.CATALOG_WORDS.map((item) => ({ id: String(item.id), english: String(item.english) }));
const evidence = path.join(repo, "wechat/evidence/w14-word-ids.json");
fs.mkdirSync(path.dirname(evidence), { recursive: true });
fs.writeFileSync(evidence, `${JSON.stringify({
  source: "CATALOG_WORDS from wechat/lib/domain.cjs.js. Node. Not WeChat DevTools.",
  count: words.length,
  generatedAt: new Date().toISOString(),
  note: "ids only. This file is not audio.",
  words,
}, null, 2)}\n`);
console.log(`word ids ${words.length} written ${path.relative(repo, evidence)}`);

const args = process.argv.slice(2);
let limit = words.length;
let outDir = path.resolve(repo, "../_word_audio_out");
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--limit") limit = Number(args[i + 1]);
  if (args[i] === "--out") outDir = path.resolve(args[i + 1]);
}
if (!Number.isFinite(limit) || limit < 0) {
  console.log("make-word-audio: --limit must be a number");
  process.exit(1);
}

function tool(name) {
  const found = spawnSync("bash", ["-lc", `command -v ${name}`], { encoding: "utf8" });
  return found.status === 0 ? found.stdout.trim() : "";
}

const say = tool("say");
const afconvert = tool("afconvert");
if (!say || !afconvert) {
  console.log("make-word-audio: say or afconvert is missing on this machine.");
  console.log(`say=${say || "missing"} afconvert=${afconvert || "missing"}`);
  console.log("No m4a was written. Nothing was written under wechat/assets. 占位音，不是真人录音。");
  console.log("阻塞：缺云环境");
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const manifestPath = path.join(outDir, "manifest.json");
let manifest = [];
if (fs.existsSync(manifestPath)) {
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (error) {
    manifest = [];
  }
}
const byId = new Map(manifest.map((row) => [row.id, row]));
const chosen = words.slice(0, limit);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lexi-word-audio-"));
let wrote = 0;
for (const word of chosen) {
  const dest = path.join(outDir, `${word.id}.m4a`);
  const prior = byId.get(word.id);
  if (prior && fs.existsSync(dest)) {
    const bytes = fs.readFileSync(dest);
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    if (sha256 === prior.sha256) continue;
  }
  const aiff = path.join(tmp, `${word.id}.aiff`);
  const spoken = spawnSync(say, ["-v", "Samantha", "-r", "165", "-o", aiff, word.english], { encoding: "utf8" });
  if (spoken.status !== 0) {
    console.log(`say failed ${word.id} ${spoken.stderr || spoken.stdout}`);
    process.exit(1);
  }
  const converted = spawnSync(afconvert, ["-f", "m4af", "-d", "aac", "-b", "32000", aiff, dest], { encoding: "utf8" });
  if (converted.status !== 0) {
    console.log(`afconvert failed ${word.id} ${converted.stderr || converted.stdout}`);
    process.exit(1);
  }
  const bytes = fs.readFileSync(dest);
  const row = {
    id: word.id,
    english: word.english,
    bytes: bytes.length,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    durationMs: null,
    placeholder: true,
    note: "占位音，不是真人录音",
  };
  byId.set(word.id, row);
  wrote += 1;
}
const rows = [...byId.values()];
fs.writeFileSync(manifestPath, `${JSON.stringify(rows, null, 2)}\n`);
console.log(`make-word-audio wrote ${wrote} new files, manifest ${rows.length}, out ${outDir}`);
console.log("占位音，不是真人录音");
const sample = rows.slice(0, 10);
for (const row of sample) {
  const info = spawnSync("afinfo", [path.join(outDir, `${row.id}.m4a`)], { encoding: "utf8" });
  console.log(`afinfo ${row.id} exit ${info.status}`);
  console.log(info.stdout || info.stderr || "");
}
