/**
 * 原来：这个脚本只写一份 NOT-CAPTURED.json 就退出 2，理由是「云端没有开发者工具、仓库没有 dist」。
 * 现在：真的把两边拍下来再比。网页侧由本脚本自己起静态服务、用 Chrome 打开 dist、拍画布；
 *       小程序侧读开发者工具导出的 PNG（页面的 wx.canvasToTempFilePath，见 _run/snap.cjs）。
 * 为什么：W7 的「像素差」一项一直挂着「未完成」，实际只缺一次真实比对。有了对照图和数字，
 *       后面改排版时至少能回答「这一屏比上次差了还是好了」。
 *
 * 口径（都写进 pixel-diff.json，别只看一个百分比）：
 *   - 两边都归一到 844×390 再比。网页按 16:10 信箱式适配，直接拍只有 624×390，所以另拍一张
 *     把画布铺满视口的（--fill 那张），几何才和小程序同框；信箱那张也一起存下来当记录。
 *   - 顶部 26px 跳过：调试构建在画布上画了一行红字状态带（分包 / 帧率），生产包没有。
 *   - 逐像素算「三通道差之和 > 60 记为不同」；同时按 16×8 网格算每格平均色距 —— 后者对文字
 *     字形差异不敏感，但对「面板挪了位置 / 图没画出来」很敏感，用来区分「排版不同」和「画错了」。
 *
 * 不是真机，也不是开发者工具自己的截图：小程序侧那张必须由 DevTools 会话提供。
 */

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const repo = path.join(root, "..");
const out = path.join(root, "evidence", "w7");
const dist = path.join(repo, "dist");

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback;
};
const size = arg("size", "844x390");
const [vw, vh] = size.split("x").map((n) => Number(n));
const scene = arg("scene", "profiles");
const skipTop = Number(arg("skip-top", "26"));
const wechatShot = path.resolve(arg("wechat", path.join(out, `wechat-${scene}-${vw}x${vh}.png`)));
const chromePath =
  process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

fs.mkdirSync(out, { recursive: true });

function giveUp(reason, extra = {}) {
  const note = {
    source: "not captured",
    reason,
    wechat: fs.existsSync(wechatShot) ? path.relative(repo, wechatShot) : null,
    web: extra.web ?? null,
  };
  fs.writeFileSync(path.join(out, "NOT-CAPTURED.json"), `${JSON.stringify(note, null, 2)}\n`);
  console.log(`visual-diff: ${reason}`);
  process.exit(2);
}

if (!fs.existsSync(path.join(dist, "index.html"))) {
  giveUp("仓库里没有 dist/，先跑 npm run build");
}
if (!fs.existsSync(wechatShot)) {
  giveUp(
    `小程序侧没有截图：${path.relative(repo, wechatShot)}。需要在开发者工具会话里用 wx.canvasToTempFilePath 导出（_run/snap.cjs），或 --wechat 指一张。`,
  );
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
};

/**
 * 整屏像素差会被「重排」吃掉：小程序是 844×390 的手机版式（左对齐的纸卡），
 * 网页是 1280×800 的居中版式再按 16:10 适配。比例再高也只说明两套版式不同，
 * 不能说明图被改坏了。所以另外量一件事：包里那批图与网页原图是否逐字节一致。
 * 这一项不受版式影响，图被重压、被裁、被换了色，这里立刻不同。
 */
function artIdentity() {
  const publicRoot = path.join(repo, "public", "assets");
  const packs = path.join(root, "packages");
  const index = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(webp|png|jpg|jpeg)$/i.test(entry.name)) {
        // 包里的名字是把目录拍平后拼的：backgrounds__bg_village_2x.webp。
        // 所以按最后一段认，别按整个文件名认（那样一张都对不上）。
        const base = entry.name.includes("__") ? entry.name.split("__").pop() : entry.name;
        const list = index.get(base) || [];
        list.push(full);
        index.set(base, list);
      }
    }
  };
  if (fs.existsSync(packs)) walk(packs);
  const totals = { same: 0, differ: 0, missing: 0 };
  const differ = [];
  const walkPublic = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkPublic(full);
        continue;
      }
      if (!/\.(webp|png|jpg|jpeg)$/i.test(entry.name)) continue;
      const copies = index.get(entry.name) || [];
      if (!copies.length) {
        totals.missing += 1;
        continue;
      }
      const hash = (file) => crypto.createHash("md5").update(fs.readFileSync(file)).digest("hex");
      const want = hash(full);
      if (copies.some((copy) => hash(copy) === want)) totals.same += 1;
      else {
        totals.differ += 1;
        if (differ.length < 8) differ.push(path.relative(repo, full));
      }
    }
  };
  const publicAssets = path.join(publicRoot);
  if (fs.existsSync(publicAssets)) walkPublic(publicAssets);
  return { ...totals, differSample: differ };
}

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.join(dist, url === "/" ? "index.html" : url.replace(/^\/+/, ""));
    if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function main() {
  const { chromium } = require("playwright");
  const server = await serve();
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: chromePath, args: ["--no-sandbox"] });
  const shots = {};
  try {
    const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error).slice(0, 200)));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });
    await page.waitForTimeout(3500);
    const canvasBox = await page.evaluate(() => {
      const canvas = document.querySelector("canvas");
      if (!canvas) return null;
      const box = canvas.getBoundingClientRect();
      return [Math.round(box.width), Math.round(box.height)];
    });
    if (!canvasBox) giveUp("网页画布没出现，dist 打不开");

    // 1. 原样（16:10 信箱）。
    const boxed = path.join(out, `web-${scene}-${vw}x${vh}-boxed.png`);
    await page.screenshot({ path: boxed });
    shots.boxed = boxed;

    // 2. 铺满视口，和小程序画布同框；剩下的差才是排版和字形。
    await page.addStyleTag({
      content:
        "html,body{margin:0;overflow:hidden}canvas{position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important}",
    });
    await page.waitForTimeout(600);
    const filled = path.join(out, `web-${scene}-${vw}x${vh}.png`);
    await page.screenshot({ path: filled });
    shots.filled = filled;

    const wechatUrl = `data:image/png;base64,${fs.readFileSync(wechatShot).toString("base64")}`;
    const webUrl = `data:image/png;base64,${fs.readFileSync(filled).toString("base64")}`;

    const measured = await page.evaluate(
      async ({ wechatUrl, webUrl, w, h, skipTop }) => {
        const load = (url) =>
          new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("image decode failed"));
            image.src = url;
          });
        const [left, right] = await Promise.all([load(wechatUrl), load(webUrl)]);
        const draw = (image) => {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(image, 0, 0, w, h);
          return ctx.getImageData(0, 0, w, h);
        };
        const a = draw(left);
        const b = draw(right);
        const total = (h - skipTop) * w;
        let differing = 0;
        const cols = 16;
        const rows = 8;
        const cells = [];
        for (let row = 0; row < rows; row += 1) {
          const rowList = [];
          for (let col = 0; col < cols; col += 1) {
            const x0 = Math.floor((col * w) / cols);
            const x1 = Math.floor(((col + 1) * w) / cols);
            const y0 = Math.max(skipTop, Math.floor((row * h) / rows));
            const y1 = Math.floor(((row + 1) * h) / rows);
            let ar = 0;
            let ag = 0;
            let ab = 0;
            let br = 0;
            let bg = 0;
            let bb = 0;
            let n = 0;
            for (let y = y0; y < y1; y += 1) {
              for (let x = x0; x < x1; x += 1) {
                const i = (y * w + x) * 4;
                ar += a.data[i];
                ag += a.data[i + 1];
                ab += a.data[i + 2];
                br += b.data[i];
                bg += b.data[i + 1];
                bb += b.data[i + 2];
                n += 1;
              }
            }
            rowList.push([ar, ag, ab, br, bg, bb, n].map((v, index) => (index === 6 ? v : Math.round(v / n))));
          }
          cells.push(rowList);
        }
        const mask = new Uint8ClampedArray(a.data.length);
        for (let y = skipTop; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const i = (y * w + x) * 4;
            const d =
              Math.abs(a.data[i] - b.data[i]) +
              Math.abs(a.data[i + 1] - b.data[i + 1]) +
              Math.abs(a.data[i + 2] - b.data[i + 2]);
            if (d > 60) {
              differing += 1;
              mask[i] = 255;
              mask[i + 1] = 40;
              mask[i + 2] = 40;
              mask[i + 3] = 255;
            }
          }
        }
        // 三联图：小程序 | 网页 | 差异（红点叠在微信那张上，便于看位置）。
        const sheet = document.createElement("canvas");
        sheet.width = w * 3;
        sheet.height = h;
        const sctx = sheet.getContext("2d");
        sctx.drawImage(left, 0, 0, w, h);
        sctx.drawImage(right, w, 0, w, h);
        const overlay = new ImageData(new Uint8ClampedArray(a.data), w, h);
        for (let i = 0; i < mask.length; i += 4) {
          if (mask[i] === 255) {
            overlay.data[i] = 255;
            overlay.data[i + 1] = 40;
            overlay.data[i + 2] = 40;
          }
        }
        const masked = document.createElement("canvas");
        masked.width = w;
        masked.height = h;
        masked.getContext("2d").putImageData(overlay, 0, 0);
        sctx.drawImage(masked, w * 2, 0, w, h);
        const dist = (cell) =>
          Math.abs(cell[0] - cell[3]) + Math.abs(cell[1] - cell[4]) + Math.abs(cell[2] - cell[5]);
        const flat = cells.flat().map(dist);
        return {
          differing,
          total,
          ratio: differing / total,
          cells: cells.map((row) => row.map(dist)),
          cellMax: Math.max(...flat),
          cellMean: Math.round(flat.reduce((sum, n) => sum + n, 0) / flat.length),
          cellOver: flat.filter((d) => d > 90).length,
          sheet: sheet.toDataURL("image/png").slice("data:image/png;base64,".length),
        };
      },
      { wechatUrl, webUrl, w: vw, h: vh, skipTop },
    );

    const sheet = path.join(out, `pixel-diff-${scene}-${vw}x${vh}.png`);
    fs.writeFileSync(sheet, Buffer.from(measured.sheet, "base64"));

    const report = {
      source: "screenshot",
      scene,
      size: `${vw}x${vh}`,
      skippedTop: skipTop,
      skipReason: "调试构建在画布顶部画了状态带（分包 / 帧率），生产包没有这一行",
      web: path.relative(repo, shots.filled),
      webBoxed: path.relative(repo, shots.boxed),
      webCanvasBox: canvasBox,
      wechat: path.relative(repo, wechatShot),
      sheet: path.relative(repo, sheet),
      differing: measured.differing,
      total: measured.total,
      ratio: Number(measured.ratio.toFixed(4)),
      cellGrid: "16x8",
      cellMean: measured.cellMean,
      cellMax: measured.cellMax,
      cellsOver90: measured.cellOver,
      cells: measured.cells,
      art: artIdentity(),
      note: "网页按 16:10 信箱适配，小程序铺满 844×390；这张表把网页画布拉满视口后才比，所以剩下的差是排版与字形，不是画布形状。",
      webErrors: errors,
    };
    fs.writeFileSync(path.join(out, "pixel-diff.json"), `${JSON.stringify(report, null, 2)}\n`);
    if (fs.existsSync(path.join(out, "NOT-CAPTURED.json"))) fs.unlinkSync(path.join(out, "NOT-CAPTURED.json"));
    console.log(
      `visual-diff: ${scene} ${vw}x${vh} differing ${(measured.ratio * 100).toFixed(1)}% (${measured.differing}/${measured.total}) cellMean ${measured.cellMean} cellMax ${measured.cellMax} over90 ${measured.cellOver}/128`,
    );
    console.log(`sheet ${path.relative(repo, sheet)}`);
    console.log(`web canvas box ${canvasBox.join("x")} (viewport ${vw}x${vh})`);
    const art = report.art;
    console.log(`art bytes same ${art.same} differ ${art.differ} not-in-package ${art.missing}`);
    if (errors.length) console.log(`web errors ${errors.join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((error) => {
  console.error("visual-diff failed:", error && error.message ? error.message : error);
  process.exit(1);
});
