/**
 * Build-time catalog gate.
 * Runtime no longer throws when the word count changes. This script does.
 * `ids` is stored so a mismatch can print the id diff. The count and sha256
 * are the values port.js and this check compare.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { CATALOG_WORDS } = require("../lib/domain.cjs.js");

const expectPath = path.join(__dirname, "../pages/game/catalog-expect.json");

function fingerprint(words) {
  const ids = words.map((word) => String(word && word.id));
  const sorted = [...ids].sort();
  const sha256 = crypto.createHash("sha256").update(sorted.join("\n")).digest("hex");
  return { count: ids.length, sha256, ids: sorted };
}

function head(list) {
  return list.slice(0, 10).join(", ");
}

const live = fingerprint(CATALOG_WORDS);
console.log(`CATALOG_WORDS.length ${live.count}`);

if (process.argv.includes("--update")) {
  const payload = {
    count: live.count,
    sha256: live.sha256,
    generatedAt: new Date().toISOString(),
    ids: live.ids,
  };
  fs.writeFileSync(expectPath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`sha256 ${live.sha256}`);
  console.log(`updated ${path.relative(process.cwd(), expectPath)}`);
  process.exit(0);
}

if (!fs.existsSync(expectPath)) {
  console.log(`missing ${expectPath}`);
  process.exit(1);
}

const expected = JSON.parse(fs.readFileSync(expectPath, "utf8"));
const expectedIds = Array.isArray(expected.ids) ? expected.ids.map(String) : [];
const liveSet = new Set(live.ids);
const expectSet = new Set(expectedIds);
const added = [...liveSet].filter((id) => !expectSet.has(id)).sort();
const removed = [...expectSet].filter((id) => !liveSet.has(id)).sort();
const countOk = expected.count === live.count;
const shaOk = expected.sha256 === live.sha256;
const idsOk = expectedIds.length > 0 && added.length === 0 && removed.length === 0;
console.log(`expect count ${expected.count}`);
console.log(`live sha256 ${live.sha256}`);
console.log(`expect sha256 ${expected.sha256}`);
if (countOk && shaOk && idsOk) {
  console.log("catalog expect matches");
  process.exit(0);
}
console.log(`count live ${live.count} expect ${expected.count}`);
console.log(`added ${added.length}${added.length ? `: ${head(added)}` : ""}`);
console.log(`missing ${removed.length}${removed.length ? `: ${head(removed)}` : ""}`);
process.exit(1);
