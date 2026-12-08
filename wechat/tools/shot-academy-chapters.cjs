/**
 * 原来：选章没有对照 v0.10 母版的画布图。
 * 现在：用 Chrome 按 844×390 逻辑像素画选章的主状态、滚到后三章，以及学过一个词之后的进度。
 * 为什么：九宫格按逻辑像素画。这是 Chrome 画布，不是微信开发者工具，也不是真机。
 */

const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const shots = "/opt/cursor/artifacts";
const gameSrc = fs.readFileSync(path.join(root, "lib", "game.cjs.js"), "utf8");

function main() {
  fs.mkdirSync("/tmp/lexi-academy", { recursive: true });
  fs.writeFileSync(
    "/tmp/lexi-academy/game.js",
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
    const page = await browser.newPage({ viewport: { width: 900, height: 500 } });
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.addScriptTag({ path: "/tmp/lexi-academy/game.js" });
      const boot = await page.evaluate(async () => {
        let game;
        try {
          game = window.__loadGame();
        } catch (error) {
          return String(error && error.stack || error);
        }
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
        window.__shot = { game, canvas, ctx, runtime, loadBitmaps };
        return "ok";
      });
      if (boot !== "ok") throw new Error(boot);
      fs.mkdirSync(shots, { recursive: true });
      const result = await page.evaluate(async () => {
        const { game, canvas, ctx, runtime, loadBitmaps } = window.__shot;
        const view = { w: 844, h: 390 };
        const store = globalThis.__LEXI_HOST__.localStorage;
        store.clear();
        game.bootSave();
        const added = game.createProfile(game.createSave({
          name: "学习者",
          classId: "warrior",
          appearance: {
            skinId: "peach",
            hairStyle: "bob",
            hairColorId: "brown",
            eyeStyle: "bright",
            clothColorId: "fern",
            glasses: false,
            freckles: false,
          },
          now: Date.parse("2026-03-01T00:00:00Z"),
          grades: ["G3", "G4", "G5", "G6", "Y7"],
        }));
        if (!added.ok) return { error: added.reason || "profile" };
        runtime.start("learn");
        const scene = runtime.active();
        function press(label) {
          const plan = game.layoutFrame(scene, view);
          const hit = plan.hits.find((item) => item.text === label);
          if (!hit) return false;
          game.pressFrame(scene, view, hit.x + hit.w / 2, hit.y + hit.h / 2);
          return true;
        }
        if (!press("朋友与家人")) return { error: "missing 朋友与家人" };
        async function grab(name) {
          await loadBitmaps(scene);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, 844, 390);
          const plan = game.paintFrame(scene, ctx, view);
          const chip = plan.hits.find((item) => item.text === "三年级");
          const row = plan.hits.find((item) => item.text === "朋友与家人");
          const sample = (x, y) => {
            const pixel = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
            return [pixel[0], pixel[1], pixel[2]];
          };
          const labels = plan.items.filter((item) => item.text && item.fontPx > 0).map((item) => item.text);
          return {
            name,
            png: canvas.toDataURL("image/png"),
            labels,
            overflow: plan.overflow,
            minFont: plan.minFont,
            minHit: plan.minHit,
            minGap: plan.minGap,
            chip: chip ? sample(chip.x + 16, chip.y + chip.h / 2) : null,
            row: row ? sample(row.x + 24, row.y + row.h / 2) : null,
          };
        }
        const main = await grab("main");
        scene.__academyChapterScroll = 5;
        const scrolled = await grab("scrolled");
        scene.__academyChapterScroll = 0;
        const save = game.getSave();
        save.wordCards = {
          ...save.wordCards,
          friend: { wordId: "friend", collectedAt: Date.parse("2026-03-01T00:00:00Z"), masteryBadge: false },
        };
        scene.draw();
        const progress = await grab("progress");
        return { main, scrolled, progress };
      });
      if (result.error) throw new Error(result.error);
      for (const shot of [result.main, result.scrolled, result.progress]) {
        const file = path.join(shots, `academy-chapter-${shot.name}-844.png`);
        fs.writeFileSync(file, Buffer.from(shot.png.split(",")[1], "base64"));
        console.log(`${shot.name} overflow=${shot.overflow} font=${shot.minFont} hit=${shot.minHit} gap=${shot.minGap} chip=${shot.chip} row=${shot.row}`);
        console.log(`  ${shot.labels.join(" / ")}`);
        console.log(`  ${file}`);
      }
      const chip = result.main.chip;
      if (!chip || Math.abs(chip[0] - 31) > 8 || Math.abs(chip[1] - 111) > 8 || Math.abs(chip[2] - 100) > 8) {
        throw new Error(`selected grade is not solid teal: ${chip}`);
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
