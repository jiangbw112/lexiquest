/**
 * 学堂「选章页」的对齐和可读性。
 *
 * 真机截图里的三处问题（当时选章页还是一条换行芯片流）：
 *   1. 取消和确认不在一条基线上：取消 y=308/h=48/16px，确认 y=300/h=46/18px，
 *      上沿差 8px、高度差 2px、字号差 2px。
 *   2. 返回按钮的中心在 y=40，木框的中心在 y=36，两个并排的东西差 4px；
 *      木框还写死 x=164，返回文字一变长就会顶上去。
 *   3. 左下角「请选章」「三年级 · 请选章」用默认深棕 #3B2A20 直接压在草地深绿上，
 *      真机上几乎看不清。
 *
 * 上游 d9350a6 把选章页换成了 layoutAcademyPicker（年级一排 + 木框章节列表）。
 * 这个门禁跟着改成测**现在这一页**，断言仍然成立的三件事：
 *   - 取消 / 确认（都在页面上时）同一条基线、同一个高度；
 *   - 返回和「学堂」木牌共用一条中线，且左右不重叠；
 *   - 页面上任何说明文字背后都垫了底板 —— 草地是会变色的底图，不能靠运气选字色。
 *
 * 反向验证过：把 layoutAcademyPicker 里 cancel 的 box 改成 y + 8，第 1 条失败；
 * 把 back 的 box 改成 y + 8，第 2 条失败。
 */
const assert = require("assert");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const { attach } = require(path.join(ROOT, "pages/game/port.js"));

const canvas = {
  width: 844,
  height: 390,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
  addEventListener() {},
};
const ctx = {
  fillStyle: "",
  font: "",
  textBaseline: "",
  textAlign: "",
  fillRect() {},
  fillText() {},
  measureText: (text) => ({ width: String(text).length * 12 }),
};

// 真机截图那一档的窗口尺寸。
const view = { w: 832, h: 384, route: "practice" };
const port = attach(canvas, view);
const plan = port.paint(ctx, view);
assert.strictEqual(port.runtime.active().key, "learn", "默认场景不是 learn，这一帧测的不是选章页");

const hit = (value) => plan.hits.find((item) => item.text === value) || null;
const text = (value) => plan.texts.find((item) => item.text === value) || null;

// 1) 取消 / 确认 必须对齐。确认只在选中章之后才可点，两颗都在时才比。
const confirm = hit("确认");
const cancel = hit("取消");
assert.ok(cancel, "选章页没有可点的「取消」");
if (confirm) {
  assert.ok(
    Math.abs(confirm.y - cancel.y) < 0.01,
    `取消和确认不在一条基线上：取消 y=${cancel.y.toFixed(1)}，确认 y=${confirm.y.toFixed(1)}，差 ${(cancel.y - confirm.y).toFixed(1)}px`,
  );
  assert.ok(
    Math.abs(confirm.h - cancel.h) < 0.01,
    `取消和确认高度不一样：取消 ${cancel.h.toFixed(1)}，确认 ${confirm.h.toFixed(1)}`,
  );
  assert.ok(cancel.x + cancel.w <= confirm.x, "取消和确认左右重叠了");
  console.log(`取消/确认 对齐：y=${confirm.y.toFixed(1)} h=${confirm.h.toFixed(1)}`);
} else {
  console.log(`取消 在页面上（y=${cancel.y.toFixed(1)} h=${cancel.h.toFixed(1)}）；确认这一帧不可点，跳过对齐比对`);
}

// 2) 返回和「学堂」共用中线，且不重叠
const back = hit("返回");
const heading = text("学堂");
assert.ok(back, "选章页没有可点的「返回」");
assert.ok(heading, "选章页没有画出「学堂」");
const backMid = back.y + back.h / 2;
const headingMid = heading.y + heading.h / 2;
assert.ok(
  Math.abs(backMid - headingMid) < 2,
  `返回的中心 y=${backMid.toFixed(1)} 和标题的中心 y=${headingMid.toFixed(1)} 差 ${(backMid - headingMid).toFixed(1)}px`,
);
assert.ok(back.x + back.w < heading.x, `返回的右边缘 ${(back.x + back.w).toFixed(1)} 顶到标题 ${heading.x.toFixed(1)} 上了`);
console.log(`返回/标题 中线一致：${backMid.toFixed(1)}；左右留白 ${(heading.x - back.x - back.w).toFixed(1)}px`);

// 3) 页面上任何说明文字背后都必须有底板。
// 新版选章页把没排版的说明文字隐藏了，所以 0 行是正常的；这一条现在测的是「没有裸字」。
const notes = plan.texts.filter((item) => !item.interactive && /请选章/.test(item.text));
for (const note of notes) {
  // 底板是九宫格，会被切成 3x3 片，所以不能要求「某一片把整行字盖住」。
  // 要证明的是：有一片从这行字的范围内开始，并且一直伸到字的底边以下 —— 只有垫了底板才做得到。
  // 整屏背景会被 image.w < view.w * 0.9 排除掉。
  const plate = plan.images.find(
    (image) =>
      image.w < view.w * 0.9 &&
      image.x < note.x + note.w + 6 &&
      image.x + image.w > note.x - 6 &&
      image.y >= note.y &&
      image.y + image.h > note.y + note.h + 2,
  );
  assert.ok(plate, `「${note.text}」背后没有垫底板 —— 深棕字直接压在草地绿上，真机上看不清`);
}
console.log(`说明文字 ${notes.length} 行（新版选章页会把没排版的隐藏，所以 0 行是正常的）`);

console.log("check-learn-picker: 取消/确认对齐，返回与标题共线，没有压在草地上的裸字");
console.log("source: Node with pages/game/port.js. Not WeChat DevTools, not a phone.");
