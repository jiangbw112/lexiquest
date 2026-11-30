/**
 * Scans src/game for Phaser calls and checks the wechat engine implements them.
 * A missing name fails closed. A name may be absent only when the whitelist
 * says why that call is not a mini-program Phaser member.
 */
const fs = require("fs");
const path = require("path");

const repo = path.join(__dirname, "../..");
const gameRoot = path.join(repo, "src/game");
const engineRoot = path.join(__dirname, "../engine");

/**
 * Host and scene-local helpers. They are not Phaser factory or game-object methods.
 * setTimeout / setInterval: window timers in the desktop scenes.
 * setItem: localStorage, implemented by wechat/platform/storage.ts, not a display object.
 * setResult: LearnScene's own choice-button helper, defined next to the caller.
 * setScroll: WardrobeScene method on the scene instance, not GameNode.
 * setAppearance: WarriorSprite method in src/game/art/warrior-sprite.ts.
 * setDirection: top-down class sprite method in src/game/art/class-top.ts.
 * setTimeScale: playback helper in src/game/battle-shot.ts. The clock field is timeScale, not this method.
 */
const whitelist = {
  setTimeout: "window.setTimeout in desktop scenes. Not a Phaser game-object method.",
  setInterval: "window.setInterval in the parent-pin clock. Not a Phaser game-object method.",
  setItem: "localStorage.setItem. The mini program storage shim is wechat/platform/storage.ts.",
  setResult: "LearnScene choice helper defined in that scene file, not this.add.",
  setScroll: "WardrobeScene.setScroll is a scene method, not a Phaser display-object setter.",
  setAppearance: "WarriorSprite.setAppearance is defined in src/game/art/warrior-sprite.ts.",
  setDirection: "Top-down sprite setDirection is defined in src/game/art/class-top.ts.",
  setTimeScale: "battle-shot.ts owns this playback method. Scenes do not call this.time.setTimeScale.",
};

function walk(dir, acc = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, acc);
    else if (name.endsWith(".ts")) acc.push(full);
  }
  return acc;
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function collectUses(source) {
  const text = stripComments(source);
  const found = {
    add: new Set(),
    set: new Set(),
    anims: new Set(),
    time: new Set(),
    tweens: new Set(),
  };
  for (const match of text.matchAll(/\.add\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) found.add.add(match[1]);
  for (const match of text.matchAll(/this\.[A-Za-z_][A-Za-z0-9_]*\.(set[A-Z][A-Za-z0-9_]*)\s*\(/g)) found.set.add(match[1]);
  for (const match of text.matchAll(/\.set([A-Z][A-Za-z0-9_]*)\s*\(/g)) found.set.add(`set${match[1]}`);
  for (const match of text.matchAll(/(?:this|scene|sprite)\.anims\.([A-Za-z_][A-Za-z0-9_]*)/g)) found.anims.add(match[1]);
  for (const match of text.matchAll(/this\.time\.([A-Za-z_][A-Za-z0-9_]*)/g)) found.time.add(match[1]);
  for (const match of text.matchAll(/this\.tweens\.([A-Za-z_][A-Za-z0-9_]*)/g)) found.tweens.add(match[1]);
  return found;
}

function engineMembers() {
  const names = new Set();
  for (const file of walk(engineRoot)) {
    const text = stripComments(fs.readFileSync(file, "utf8"));
    for (const match of text.matchAll(/^\s*(?:export\s+)?(?:public\s+|private\s+|readonly\s+|async\s+|get\s+|set\s+)*([A-Za-z_][A-Za-z0-9_]*)\s*(?:=|\(|:)/gm)) {
      names.add(match[1]);
    }
  }
  return names;
}

const members = engineMembers();
const used = { add: new Set(), set: new Set(), anims: new Set(), time: new Set(), tweens: new Set() };
for (const file of walk(gameRoot)) {
  const row = collectUses(fs.readFileSync(file, "utf8"));
  for (const key of Object.keys(used)) for (const name of row[key]) used[key].add(name);
}

const missing = [];
for (const key of Object.keys(used)) {
  for (const name of [...used[key]].sort()) {
    if (whitelist[name]) continue;
    if (!members.has(name)) missing.push(`${key}.${name}`);
  }
}

console.log(`add ${[...used.add].sort().join(",")}`);
console.log(`set ${[...used.set].sort().join(",")}`);
console.log(`anims ${[...used.anims].sort().join(",")}`);
console.log(`time ${[...used.time].sort().join(",")}`);
console.log(`tweens ${[...used.tweens].sort().join(",")}`);
console.log(`whitelist ${Object.keys(whitelist).sort().join(",")}`);
console.log(`missing: [${missing.join(", ")}]`);
process.exit(missing.length ? 1 : 0);
