/**
 * 原来：先选角色没有对照母版的画布图。
 * 现在：用 Chrome 按 844×390 逻辑像素画九个状态，再放大到 1688×780 对照 2x 母版。
 * 为什么：九宫格切线按逻辑像素，不随 2x 画布再放大。这是 Node/Chrome 适配器，不是微信开发者工具，也不是真机。字数是示例，不是产品数据。
 */

const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const shots = "/opt/cursor/artifacts";
const gameSrc = fs.readFileSync(path.join(root, "lib", "game.cjs.js"), "utf8");

function main() {
  fs.mkdirSync("/tmp/lexi-profiles", { recursive: true });
  fs.writeFileSync(
    "/tmp/lexi-profiles/game.js",
    `window.__loadGame=function(){var module={exports:{}},exports=module.exports;\n${gameSrc}\nreturn module.exports;};\n`,
  );
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    if (url === "/" || url === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<!doctype html><body style='margin:0;background:#000'><canvas id='c'></canvas></body>");
      return;
    }
    const file = path.join(root, url.replace(/^\/+/, ""));
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    const type = file.endsWith(".webp") ? "image/webp" : file.endsWith(".jpg") ? "image/jpeg" : file.endsWith(".js") ? "text/javascript" : "image/png";
    res.writeHead(200, { "content-type": type });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
    server.on("error", reject);
  }).then(async (server) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.addScriptTag({ path: "/tmp/lexi-profiles/game.js" });
      const boot = await page.evaluate(async () => {
        let game;
        try {
          game = window.__loadGame();
        } catch (error) {
          return String(error && error.stack || error);
        }
        window.__GAME__ = game;
        function readModule(source) {
          const module = { exports: {} };
          new Function("module", "exports", source)(module, module.exports);
          return module.exports;
        }
        const atlas = readModule(await (await fetch("/assets/atlas-json/index.js")).text());
        const jsonIndex = readModule(await (await fetch("/packages/art-json-index.js")).text());
        const packed = readModule(await (await fetch("/packages/art-index.js")).text());
        const texts = { ...atlas };
        await Promise.all(Object.entries(jsonIndex).map(async ([url, rel]) => {
          const response = await fetch(`/${rel}`);
          texts[url] = response.ok ? await response.text() : null;
        }));
        globalThis.__LEXI_READ_ASSET__ = (url) => (Object.prototype.hasOwnProperty.call(texts, url) ? texts[url] : null);
        globalThis.__LEXI_PACKED_IMAGE__ = (url) => (Object.prototype.hasOwnProperty.call(packed, url) ? packed[url] : null);
        const bitmaps = {};
        globalThis.__LEXI_IMAGE_BITMAPS__ = bitmaps;
        async function loadBitmaps(scene) {
          const urls = new Set();
          const walk = (node) => {
            if (!node || node.visible === false) return;
            if (node.texture && scene.textures) {
              const tex = scene.textures.get(node.texture);
              if (tex && tex.image && !tex.missing) urls.add(tex.image);
            }
            for (const child of node.list || []) walk(child);
          };
          for (const node of scene.children.list) walk(node);
          if (scene.textures && scene.textures.items) {
            for (const item of scene.textures.items.values()) if (item && item.image) urls.add(item.image);
          }
          for (const url of urls) {
            if (bitmaps[url] || !packed[url]) continue;
            const image = new Image();
            image.src = `/${packed[url]}`;
            await image.decode();
            bitmaps[url] = image;
          }
        }
        const canvas = document.getElementById("c");
        canvas.width = 844;
        canvas.height = 390;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const runtime = game.createGame(canvas, { width: 844, height: 390 });
        window.__shot = { game, canvas, ctx, runtime, loadBitmaps, packed };
        return "ok";
      });
      if (boot !== "ok") throw new Error(boot);
      const states = ["empty", "one", "six", "six_scrolled", "six_scrolled_end", "row_pressed", "unreadable_ask", "pin_enter", "armed_again"];
      fs.mkdirSync(shots, { recursive: true });
      for (const state of states) {
        const result = await page.evaluate(async (name) => {
          const { game, canvas, ctx, runtime, loadBitmaps } = window.__shot;
          const store = globalThis.__LEXI_HOST__.localStorage;
          const doc = globalThis.__LEXI_HOST__.document;
          store.clear();
          const fields = ["pin-form", "pin-input", "pin-confirm", "pin-answer", "pin-error", "pin-title", "pin-note", "pin-forgot-button", "pin-submit", "pin-confirm-label", "pin-entry", "pin-forgot", "pin-challenge", "pin-cooldown", "profile-import"];
          for (const id of fields) game.bindField(id);
          const look = { skinId: "peach", hairStyle: "bob", hairColorId: "brown", eyeStyle: "bright", clothColorId: "fern", glasses: false, freckles: false };
          const roster = [
            ["小叶", ["G3"], 42, false],
            ["阿木", ["G3", "G4"], 128, true],
            ["星河", ["G4"], 67, false],
            ["青禾", ["G5"], 210, true],
            ["暖暖", ["G3"], 15, false],
            ["林间", ["G6"], 340, true],
          ];
          function add(index) {
            const [nick, grades] = roster[index];
            const added = game.createProfile(game.createSave({ name: nick, classId: "warrior", appearance: look, now: Date.parse("2026-03-01T00:00:00Z"), grades }));
            if (!added.ok) throw new Error(added.reason || "profile");
            const key = `lexiquest.profile.v1.${added.slotId}`;
            const save = JSON.parse(store.getItem(key));
            const [, , learned, cleared] = roster[index];
            const cards = {};
            for (let n = 0; n < learned; n += 1) cards[`w${n}`] = { seen: 1 };
            save.wordCards = cards;
            save.chapterCleared = cleared;
            store.setItem(key, JSON.stringify(save));
            return added.slotId;
          }
          function pinRecord() {
            const salt = new Uint8Array(16).fill(9);
            const hash = game.pbkdf2Hex("1357", salt, 1);
            const hex = [...salt].map((value) => value.toString(16).padStart(2, "0")).join("");
            store.setItem("lexiquest.parent-pin.v1", JSON.stringify({ version: 1, algo: "PBKDF2-SHA256", iterations: 1, salt: hex, hash }));
          }
          function press(scene, label) {
            const plan = game.layoutFrame(scene, { w: 844, h: 390 });
            const hit = plan.hits.find((item) => item.text === label);
            if (!hit) return false;
            game.pressFrame(scene, { w: 844, h: 390 }, hit.x + hit.w / 2, hit.y + hit.h / 2);
            return true;
          }
          function showPressed(scene) {
            let found = false;
            const visit = (node) => {
              if (found) return;
              const list = node.list || [];
              const label = list.map((child) => child.text || "").join("");
              if (label.includes("选这个")) {
                found = true;
                for (const child of list) {
                  if (child.type !== "nineslice") continue;
                  const frame = String(child.frame || "");
                  child.visible = frame.endsWith("_pressed");
                }
                return;
              }
              for (const child of list) visit(child);
            };
            for (const node of scene.children.list) visit(node);
          }
          const count = name === "empty" ? 0 : name === "one" ? 1 : name === "six" || name === "six_scrolled" || name === "six_scrolled_end" ? 6 : 2;
          const slots = [];
          for (let index = 0; index < count; index += 1) slots.push(add(index));
          if (name === "unreadable_ask" || name === "pin_enter" || name === "armed_again") {
            pinRecord();
            store.setItem(`lexiquest.profile.v1.${slots[1]}`, "{");
          }
          runtime.start("profiles");
          const scene = runtime.active();
          if (name === "six_scrolled") scene.__profilesScroll = 2;
          if (name === "six_scrolled_end") scene.__profilesScroll = 4;
          if (name === "row_pressed") showPressed(scene);
          if (name === "pin_enter" || name === "armed_again") {
            if (!press(scene, "请家长删")) return { error: "missing 请家长删" };
          }
          if (name === "armed_again") {
            doc.getElementById("pin-input").value = "1357";
            if (!press(scene, "确认")) return { error: "missing 确认" };
            for (let attempt = 0; attempt < 30; attempt += 1) {
              const open = game.layoutFrame(scene, { w: 844, h: 390 }).items.some((item) => item.text === "输入家长密码" && item.fontPx > 0);
              if (!open) break;
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            if (!press(scene, "请家长删")) return { error: "missing armed 请家长删" };
          }
          await loadBitmaps(scene);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, 844, 390);
          const plan = game.paintFrame(scene, ctx, { w: 844, h: 390 });
          const big = document.createElement("canvas");
          big.width = 1688;
          big.height = 780;
          const out = big.getContext("2d");
          out.imageSmoothingEnabled = true;
          out.drawImage(canvas, 0, 0, 1688, 780);
          const labels = plan.items.filter((item) => item.text && item.fontPx > 0).map((item) => item.text);
          return { png: big.toDataURL("image/png"), labels: labels.slice(0, 16), overflow: plan.overflow, hits: plan.hits.length };
        }, state);
        if (result.error) throw new Error(`${state}: ${result.error}`);
        const file = path.join(shots, `profiles_${state}_chrome.png`);
        fs.writeFileSync(file, Buffer.from(result.png.split(",")[1], "base64"));
        console.log(`${state} overflow=${result.overflow} hits=${result.hits} ${result.labels.join(" / ")}`);
      }
      console.log("source: Chrome canvas via wechat/lib/game.cjs.js. Not WeChat DevTools, not a phone.");
    } finally {
      await browser.close();
      server.close();
    }
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
