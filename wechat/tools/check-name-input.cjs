/**
 * 原来：建角色场景一 create() 就 setTimeout(() => input.focus(), 30)。小程序宿主上 focus() 会让页面
 *      把原生输入框拉起来并抢焦点 —— 真机反馈「新建角色一进去，输入法就跳出来了」。
 * 现在：进场景不许弹键盘；名字框是一整块热区，孩子点一下才 focus("hero-name")。
 * 为什么：键盘必须由孩子自己点出来。名字框原来只有 16 高的一条文字，点输入框上下多半点空。
 *
 * 来源：Node 里的页面适配器（wechat/pages/game/port.js）。不是开发者工具，不是真机。
 */
const path = require("path");
const assert = require("assert");
const fs = require("fs");

const root = path.join(__dirname, "..");
const { attach } = require("../pages/game/port.js");

const view = { w: 844, h: 390 };

globalThis.__LEXI_READ_FILE__ = (rel) => {
  const full = path.join(root, rel);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
};

const calls = [];
globalThis.__LEXI_NATIVE_INPUT__ = (id) => calls.push(id);

const canvas = {
  width: view.w,
  height: view.h,
  getBoundingClientRect() {
    return { left: 0, top: 0, width: view.w, height: view.h };
  },
  addEventListener() {},
};

const port = attach(canvas, view);

function press(text) {
  const now = port.paint(null, view);
  const pool = [...now.hits, ...now.texts].filter((item) => String(item.text || "").includes(text));
  const label = pool.sort((a, b) => Number(b.nested) - Number(a.nested) || String(a.text).length - String(b.text).length)[0];
  if (!label) return false;
  return Boolean(port.press(label.x + label.w / 2, label.y + label.h / 2, view));
}

function after(ms, fn) {
  setTimeout(() => {
    try {
      fn();
      console.log("check-name-input: 进建角色不弹键盘，点名字框才弹，且打到 hero-name");
      process.exit(0);
    } catch (err) {
      console.error(err && err.message ? err.message : String(err));
      process.exit(1);
    }
  }, ms);
}

after(400, () => {
  assert.ok(press("新建角色"), "新建角色");
  if (port.runtime.active().key === "grades") {
    assert.ok(press("三年级"), "三年级");
    assert.ok(press("选好了"), "选好了");
  }
  assert.strictEqual(port.runtime.active().key, "create");

  // 原来那句自动 focus 是 30ms 之后的，这里等得比它久。
  after(150, () => {
    assert.deepStrictEqual(calls, [], "进新建角色不许自己弹键盘");

    const plan = port.paint(null, view);
    const text = plan.texts.find((item) => item.text === "学习者");
    assert.ok(text, "名字框里有默认名字");
    const hit = plan.hits.find((item) => item.x <= text.x && item.y <= text.y && item.x + item.w >= text.x && item.y + item.h >= text.y);
    assert.ok(hit, "名字框要有热区，点不中就没法改名字");
    assert.ok(hit.h >= 44, `名字框热区高度 ${hit.h}，不足 44`);
    assert.ok(hit.w >= 200, `名字框热区宽度 ${hit.w}，不足 200`);

    // 点输入框里文字以外的空白（右上角）也要点得中。
    assert.ok(port.press(hit.x + hit.w - 6, hit.y + 6, view), "名字框空白处也要点得中");
    assert.deepStrictEqual(calls, ["hero-name"], "点名字框才弹键盘，而且必须打到 hero-name");

    // 页面侧必须把名字写回 hero-name，而不是拼写题那个 spell-input。
    const page = fs.readFileSync(path.join(root, "pages/game/index.js"), "utf8");
    assert.ok(page.includes('id === "hero-name" ? "name"'), "页面要把 hero-name 认成名字输入");
    assert.ok(page.includes('kind === "pin" || kind === "name"'), "名字输入要写回点中的那个字段");
    assert.ok(page.includes('this.data.nativeKind === "name"'), "名字的「完成」只收键盘，不替孩子提交表单");
  });
});
