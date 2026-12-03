/**
 * 原来：页面只画 P0.6 骨架，不加载 lib。
 * 现在：页面和检查脚本都从这里 require domain.cjs.js 与 game.cjs.js。
 * 为什么：场景类在 game 包里，词表在 domain 包里。两边都要进页面用的这条链，不能只在单独的检查里 require。
 */

const domain = require("../../lib/domain.cjs.js");
const game = require("../../lib/game.cjs.js");
const { readAsset } = require("../../platform/read-asset.js");
const packedImages = require("../../packages/art-index.js");
const assetPlan = require("../../packages/asset-plan.js");
const MAX_DECODED = 140;
const DECODE_LIMIT = 4;
// 这三个场景要读 art-json 里的图集文本（章节守护者、期中期末节点）。别的场景只用主包紧凑帧表。
const ATLAS_TEXT_SCENES = new Set(["stages", "battle", "exam-battle"]);

if (typeof globalThis.__LEXI_READ_ASSET__ !== "function") {
  globalThis.__LEXI_READ_ASSET__ = (url) => readAsset(url);
}
globalThis.__LEXI_PACKED_IMAGE__ = (url) => (Object.prototype.hasOwnProperty.call(packedImages, url) ? packedImages[url] : null);
globalThis.__LEXI_WORD_ID__ = (english) => {
  const word = domain.CATALOG_WORDS.find((item) => item.english === english);
  return word ? word.id : "";
};
const wordAudio = require("../../assets/audio/words/index.js");
globalThis.__LEXI_HAS_WORD_AUDIO__ = (id) => Object.prototype.hasOwnProperty.call(wordAudio, id);
const NATIVE_FIELDS = ["name-form", "hero-name", "name-error", "spell-form", "spell-input", "spell-give-up", "spell-replay", "pin-form", "pin-input", "pin-confirm", "pin-answer", "pin-error", "pin-title", "pin-forgot-button", "pin-submit", "profile-import"];
for (const id of NATIVE_FIELDS) game.bindField(id);

function edgeBox(box) {
  if (!box || typeof box.left !== "number" || typeof box.top !== "number" || typeof box.right !== "number" || typeof box.bottom !== "number") return null;
  if (!(box.right > box.left) || !(box.bottom > box.top)) return null;
  return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
}

function box(view) {
  const next = { w: view && view.w > 0 ? view.w : 844, h: view && view.h > 0 ? view.h : 390 };
  if (view && view.dpr > 0) next.dpr = view.dpr;
  const safe = edgeBox(view && view.safe);
  const capsule = edgeBox(view && view.capsule);
  if (safe) next.safe = safe;
  if (capsule) next.capsule = capsule;
  return next;
}

function attach(canvas, view) {
  const catalogExpect = require("./catalog-expect.js");
  const catalog = domain.CATALOG_WORDS.length;
  const catalogDrift = catalog === catalogExpect.count ? "" : `catalog drift: ${catalog} != ${catalogExpect.count}`;
  const early = [];
  if (catalogDrift) early.push(catalogDrift);
  globalThis.__LEXI_SPEECH_GAP__ = (reason) => early.push(reason);
  const runtime = game.createGame(canvas, box(view));
  globalThis.__LEXI_SPEECH_GAP__ = (reason) => runtime.failures.push(reason);
  // 宿主缺口（document 槽位被冻结、wx.getRandomValues 失败等）直接进失败行，不再只躺在全局变量里。
  for (const gap of game.hostReportGaps ? game.hostReportGaps() : []) runtime.failures.push(`host: ${gap}`);
  for (const reason of early) runtime.failures.push(reason);
  const fonts = game.bootFonts();
  fonts.then((rows) => {
    for (const row of rows) if (!row.ok) runtime.failures.push(`font: ${row.family}: ${row.reason}`);
  });
  let practice = null;
  let route = "boot";
  let decodeCanvas = null;
  let decodeNotice = false;
  let decoding = 0;
  let sceneKey = "";
  let sceneReady = true;
  // 原来：图集文本（assets/exam、assets/classes、assets/chapter）只从 art-json 分包读，
  //       但没有任何代码下载这个分包，真机上读不到 → 图集帧不注册 → 考试入口和守护者不画。
  // 现在：进游戏页先 ensure(["art-json"])；文本包没到位时先画「载入中」，场景等包到了再 start。
  // 为什么：readAsset 是同步的，场景一 start 就定了缺不缺文本，之后再下载也补不回纹理。
  let atlasReady = true;
  let queuedStart = null;

  function ensureAtlasText() {
    const ensure = globalThis.__LEXI_ENSURE_PACKS__;
    const host = typeof wx === "undefined" ? null : wx;
    // Node 和没有 loadSubpackage 的自动化会话保持原样：没有下载能力，就别拦场景。
    if (typeof ensure !== "function" || !host || typeof host.loadSubpackage !== "function") return;
    if (typeof ensure.done === "function" && ensure.done("art-json")) return;
    atlasReady = false;
    Promise.resolve(ensure(["art-json"])).then((rows) => {
      for (const row of rows || []) if (!row.ok) runtime.failures.push(`atlas text pack: ${row.reason || row.name}`);
      atlasReady = true;
      const next = queuedStart;
      queuedStart = null;
      if (next) runtime.start(next.key, next.data);
    });
  }
  ensureAtlasText();
  // 原来：press 不传量宽函数，命中框按估算宽度重排，和画出来的位置对不上（学堂章节卡点不中）。
  // 现在：paint 时留一份 ctx 量宽，press / hold / release 复用同一份。
  let lastMeasure = null;
  const inflight = new Map();
  const decodeQueue = [];
  const decodeFailed = new Set();

  function bitmapTable() {
    return globalThis.__LEXI_IMAGE_BITMAPS__ || (globalThis.__LEXI_IMAGE_BITMAPS__ = {});
  }

  function canDecode() {
    return Boolean(decodeCanvas && typeof decodeCanvas.createImage === "function");
  }

  function pumpDecode() {
    while (decoding < DECODE_LIMIT && decodeQueue.length) decodeQueue.shift()();
  }

  function evict(keep) {
    const images = bitmapTable();
    const keys = Object.keys(images);
    if (keys.length <= MAX_DECODED) return;
    for (const url of keys) {
      if (Object.keys(images).length <= MAX_DECODED) break;
      if (keep.has(url)) continue;
      const image = images[url];
      if (image) image.src = "";
      delete images[url];
    }
  }

  function decodeUrl(url, keep) {
    const images = bitmapTable();
    if (images[url]) return Promise.resolve(true);
    if (decodeFailed.has(url)) return Promise.resolve(false);
    if (inflight.has(url)) return inflight.get(url);
    const task = new Promise((resolve) => {
      decodeQueue.push(() => {
        decoding += 1;
        const image = decodeCanvas.createImage();
        const finish = (ok) => {
          decoding -= 1;
          inflight.delete(url);
          pumpDecode();
          resolve(ok);
        };
        image.onload = () => {
          images[url] = image;
          evict(keep);
          finish(true);
        };
        image.onerror = () => {
          decodeFailed.add(url);
          runtime.failures.push(`image decode failed: ${url}`);
          finish(false);
        };
        image.src = `/${packedImages[url] || url}`;
      });
      pumpDecode();
    });
    inflight.set(url, task);
    return task;
  }

  function ensureAssets(urls) {
    const list = [];
    for (const url of urls || []) {
      if (url && packedImages[url] && !list.includes(url)) list.push(url);
    }
    if (!canDecode()) {
      if (!decodeNotice) {
        decodeNotice = true;
        runtime.failures.push("canvas.createImage is not available; packed images were not decoded in this runtime");
      }
      return { ready: true, count: list.length, pending: Promise.resolve([]) };
    }
    const keep = new Set(list);
    const pending = list.map((url) => decodeUrl(url, keep));
    const ready = list.every((url) => bitmapTable()[url]);
    return { ready, count: list.length, pending: Promise.all(pending).then(() => evict(keep)) };
  }

  function packagesFor(urls) {
    const names = [];
    for (const url of urls || []) {
      const packed = packedImages[url];
      if (!packed) continue;
      const parts = String(packed).split("/");
      const name = parts[0] === "packages" ? parts[1] : "";
      if (name && !names.includes(name)) names.push(name);
    }
    return names;
  }

  function drawRequests() {
    const bag = globalThis.__LEXI_IMAGE_REQUESTS__;
    const urls = Array.isArray(bag) ? bag.splice(0, bag.length) : [];
    const list = [];
    for (const url of urls) {
      if (!url || !packedImages[url] || decodeFailed.has(url) || bitmapTable()[url] || list.includes(url)) continue;
      list.push(url);
    }
    return list;
  }

  function syncScene() {
    const scene = runtime.active();
    const key = scene && scene.key ? scene.key : "";
    if (!key || key === sceneKey) return;
    sceneKey = key;
    const urls = assetPlan.byScene && assetPlan.byScene[key] ? assetPlan.byScene[key] : [];
    if (!canDecode()) {
      sceneReady = true;
      return;
    }
    const job = ensureAssets(urls);
    sceneReady = job.ready;
    const token = key;
    job.pending.then(() => {
      if (sceneKey === token) sceneReady = true;
    });
    const ensure = globalThis.__LEXI_ENSURE_PACKS__;
    if (typeof ensure === "function") ensure(packagesFor(urls));
  }
  if (view && view.route === "practice") {
    practice = game.openPractice(view.now);
    route = "learn";
    runtime.start("learn");
  } else {
    runtime.start("boot");
  }
  return {
    catalog,
    route,
    practice,
    runtime,
    copy: game.shellCopy(false).pinNote,
    screenFontPx: game.screenFontPx,
    save: () => game.getSave(),
    fonts,
    field(id) {
      return game.bindField(id);
    },
    packedImages: () => packedImages,
    armImages(canvas) {
      decodeCanvas = canvas;
      if (!canvas || typeof canvas.createImage !== "function") {
        if (!decodeNotice) {
          decodeNotice = true;
          runtime.failures.push("canvas.createImage is not available; packed images were not decoded in this runtime");
        }
        return 0;
      }
      return ensureAssets(assetPlan.base || []).count;
    },
    ensureAssets(urls) {
      return ensureAssets(urls);
    },
    start(key, data) {
      if (!atlasReady && ATLAS_TEXT_SCENES.has(key)) {
        queuedStart = { key, data };
        return runtime.active();
      }
      return runtime.start(key, data);
    },
    step(delta) {
      const scene = runtime.active();
      if (scene && typeof scene.update === "function") scene.update(0, delta);
    },
    paint(ctx, next) {
      syncScene();
      const frame = box(next || view);
      if (queuedStart || (canDecode() && !sceneReady)) {
        if (ctx && ctx.fillRect && ctx.fillText) {
          ctx.fillStyle = "#143d2c";
          ctx.fillRect(0, 0, frame.w, frame.h);
          ctx.fillStyle = "#fff6e4";
          ctx.font = "16px sans-serif";
          ctx.textBaseline = "top";
          ctx.fillText("载入中", 24, 48);
        }
        return { hits: [], texts: [{ text: "载入中", x: 24, y: 48 }], minFont: 16, minHit: 0, minGap: null };
      }
      lastMeasure = game.measureFromContext ? game.measureFromContext(ctx) : null;
      const shown = game.paintFrame(runtime.active(), ctx, frame, lastMeasure || undefined);
      // 原来：场景计划没列出的图，画的时候直接跳过。
      // 现在：这一帧真的要点的打包图，不在位图表里就补一次解码。
      // 为什么：更高年级的期中、期末和发明家图可能要到开画才知道地址。
      const needed = drawRequests();
      if (needed.length) {
        const scene = runtime.active();
        const key = scene && scene.key ? scene.key : sceneKey;
        const planned = assetPlan.byScene && assetPlan.byScene[key] ? assetPlan.byScene[key] : [];
        const job = ensureAssets(planned.concat(needed));
        sceneReady = job.ready;
        const token = sceneKey;
        job.pending.then(() => {
          if (sceneKey === token) sceneReady = true;
        });
      }
      return shown;
    },
    press(x, y, next) {
      return game.pressFrame(runtime.active(), box(next || view), x, y, lastMeasure || undefined);
    },
    holdHelp(x, y, next) {
      return game.holdFrame(runtime.active(), box(next || view), x, y, lastMeasure || undefined);
    },
    releaseHelp(x, y, next) {
      return game.releaseFrame(runtime.active(), box(next || view), x, y, lastMeasure || undefined);
    },
    cancelHelp() {
      const scene = runtime.active();
      if (scene) scene.spellHelpPressed = false;
    },
    wordScroll(phase, x, y, dy) {
      const scene = runtime.active();
      if (!scene || (scene.key !== "battle-results" && !scene.__failShare)) return false;
      const columns = [
        ["__resultsWordDrag", "__resultsWordMoved", "__resultsWordScroll", "__resultsWordMax", "__resultsWordClip"],
        ["__resultsRewardDrag", "__resultsRewardMoved", "__resultsRewardScroll", "__resultsRewardMax", "__resultsRewardClip"],
      ];
      const inside = (clip, max) => Boolean(clip && max > 0 && x >= clip.x && x < clip.x + clip.w && y >= clip.y && y < clip.y + clip.h);
      if (phase === "start") {
        for (const [drag, moved, , maxKey, clipKey] of columns) {
          scene[drag] = inside(scene[clipKey], scene[maxKey] || 0);
          scene[moved] = false;
        }
        return false;
      }
      if (phase === "move") {
        let movedAny = false;
        for (const [drag, moved, scrollKey, maxKey] of columns) {
          if (!scene[drag]) continue;
          const max = scene[maxKey] || 0;
          const prev = scene[scrollKey] || 0;
          const next = Math.max(0, Math.min(max, prev - dy));
          if (next === prev) {
            if (scene[moved] === true) movedAny = true;
            continue;
          }
          scene[scrollKey] = next;
          scene[moved] = true;
          movedAny = true;
        }
        return movedAny;
      }
      let moved = false;
      for (const [drag, movedKey] of columns) {
        if (scene[movedKey] === true) moved = true;
        scene[drag] = false;
        scene[movedKey] = false;
      }
      return moved;
    },
    stop() {
      const scene = runtime.active();
      if (scene && typeof scene.shutdown === "function") scene.shutdown();
    },
  };
}

module.exports = { attach };
