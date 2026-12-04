const { Phaser, TEXT_CACHE_FIELDS, nineSliceParts, hitContains, orderByDepth } = require("../lib/game.cjs.js");
const assert = require("assert");

const required = ["text", "fontFamily", "fontSize", "fontStyle", "color", "stroke", "strokeThickness", "align", "wrapWidth", "lineSpacing", "maxLines", "origin"];
assert.deepStrictEqual([...TEXT_CACHE_FIELDS], required);

const canvas = { width: 844, height: 390, getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }), addEventListener() {} };
const game = new Phaser.Game({ canvas, scene: [class Probe extends Phaser.Scene { constructor() { super("probe"); } }] });
const scene = game.start("probe");
const text = scene.add.text(0, 0, "词", { fontFamily: "sans-serif", fontSize: "16px", fontStyle: "700", color: "#111", stroke: "#fff", strokeThickness: 2, align: "center", wordWrap: { width: 40 }, lineSpacing: 4, maxLines: 2 });
text.setOrigin(0.5, 0.5);
const key = JSON.parse(text.cacheKey());
for (const field of required) assert.ok(Object.prototype.hasOwnProperty.call(key, field), field);

const parts = nineSliceParts(40, 30, { left: 4, right: 6, top: 5, bottom: 7 });
assert.strictEqual(parts.length, 9);
assert.strictEqual(parts[4].dw, 30);
assert.strictEqual(parts[4].dh, 18);

const zone = scene.add.zone(100, 100, 40, 20).setOrigin(0.5, 0.5).setInteractive();
assert.strictEqual(hitContains(zone, 100, 100), true);
assert.strictEqual(hitContains(zone, 100, 120), false);

const low = scene.add.rectangle(0, 0, 4, 4).setDepth(1);
const high = scene.add.rectangle(0, 0, 4, 4).setDepth(2);
const ordered = orderByDepth([high, low]);
assert.strictEqual(ordered[0], low);
assert.strictEqual(ordered[1], high);

// 原来：add.rectangle 的第六个参数被丢掉，整屏压暗全按实心画。这里钉住它。
const veil = scene.add.rectangle(0, 0, 8, 8, 0x123456, 0.4);
assert.strictEqual(veil.fillColor, 0x123456);
assert.strictEqual(veil.fillAlpha, 0.4);
veil.setFillStyle(0x654321, 0.75);
assert.strictEqual(veil.fillColor, 0x654321);
assert.strictEqual(veil.fillAlpha, 0.75);
veil.setFillStyle(0x654321);
assert.strictEqual(veil.fillAlpha, 0.75, "setFillStyle without alpha keeps the old fillAlpha");
assert.strictEqual(scene.add.rectangle(0, 0, 8, 8, 0x123456).fillAlpha, 1);
veil.setFillAlpha(2);
assert.strictEqual(veil.fillAlpha, 1, "fillAlpha is clamped");

// 原来：scene.stop(key) 忽略参数，结算页 this.scene.stop("battle") 关掉的是结算页自己。
let shutdowns = 0;
scene.events.on("shutdown", () => { shutdowns += 1; });
scene.scene.stop("battle");
assert.strictEqual(shutdowns, 0, "stop on another scene's key is a no-op while that scene is not active");
scene.scene.stop();
assert.strictEqual(shutdowns, 1, "stop with no key stops the calling scene");
assert.strictEqual(scene.scene.isActive(), true);
assert.strictEqual(scene.scene.isActive("probe"), true);
assert.strictEqual(scene.scene.isActive("battle"), false);

console.log("check-engine: cache fields, 9 slices, origin hit, stable depth, fill alpha, scene stop key");
console.log("source: Node. Not WeChat.");
process.exit(0);
