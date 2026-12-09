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
const loadingScreen = require("./loading-screen.js");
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
  // 原来：图集文本只从 art-json 读，但没人下载它；图片分包是 syncScene 里顺手 ensure，不等完成就开画。
  // 现在：有 wx.loadSubpackage 时，场景要的分包（含 art-json）先下载完，必要时打开占位页再返回，然后才 start、才解码、才画。
  // 为什么：readAsset 是同步的，createImage 失败会被记成永久失败。分包没挂上就画，村子只剩绿底和木框。
  let queuedStart = null;
  let packToken = 0;

  function wxHost() {
    if (typeof wx !== "undefined" && wx) return wx;
    return globalThis.wx || null;
  }

  function gateActive() {
    const ensure = globalThis.__LEXI_ENSURE_PACKS__;
    const host = wxHost();
    // Node 和没有 loadSubpackage 的自动化会话保持原样：没有下载能力，就别拦场景。
    return typeof ensure === "function" && Boolean(host && typeof host.loadSubpackage === "function");
  }

  // 原来：进页面就 ensure(["art-json"])，只挡住 port.start 的三个文本场景，图片分包不等。
  // 现在：有下载能力时先把文本包排进队列。真正开画前由 beginScene 等这个场景要的全部分包。
  if (gateActive()) globalThis.__LEXI_ENSURE_PACKS__(["art-json"]);
  // 原来：press 不传量宽函数，命中框按估算宽度重排，和画出来的位置对不上（学堂章节卡点不中）。
  // 现在：paint 时留一份 ctx 量宽，press / hold / release 复用同一份。
  let lastMeasure = null;
  const inflight = new Map();
  const decodeQueue = [];
  const decodeFailed = new Set();
  const pageRetried = new Set();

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
          const pack = packagesFor([url])[0] || "";
          const ensure = globalThis.__LEXI_ENSURE_PACKS__;
          // 原来：分包还没挂上就解码失败，这个地址再也不试，场景照样开画。
          // 现在：这个分包还没走过占位页时，先打开页面再解一次。
          // 为什么：loadSubpackage 的 success 在有的真机上不会让 createImage 读到分包里的图。
          if (gateActive() && pack && ensure && typeof ensure.reenter === "function" && ensure.via(pack) !== "page" && !pageRetried.has(url)) {
            pageRetried.add(url);
            decoding -= 1;
            inflight.delete(url);
            pumpDecode();
            Promise.resolve(ensure.reenter([pack])).then(() => decodeUrl(url, keep).then((ok) => resolve(ok)));
            return;
          }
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

  function scenePacks(key) {
    const urls = assetPlan.byScene && assetPlan.byScene[key] ? assetPlan.byScene[key] : [];
    const names = packagesFor(urls);
    if (ATLAS_TEXT_SCENES.has(key) && !names.includes("art-json")) names.push("art-json");
    return names;
  }

  function packsReady(names) {
    if (!gateActive()) return true;
    const ensure = globalThis.__LEXI_ENSURE_PACKS__;
    if (typeof ensure.done !== "function") return false;
    return names.every((name) => ensure.done(name));
  }

  function awaitPacks(names) {
    const ensure = globalThis.__LEXI_ENSURE_PACKS__;
    if (typeof ensure !== "function") return Promise.resolve([]);
    const missing = typeof ensure.done === "function" ? names.filter((name) => !ensure.done(name)) : names.slice();
    if (!missing.length) return Promise.resolve([]);
    const run = typeof ensure.expose === "function" ? ensure.expose(missing) : ensure(missing);
    return Promise.resolve(run);
  }

  // 原来：整屏 #143d2c，左上 (24, 48) 用 16px sans-serif 写「载入中」。
  // 现在：暖色羊皮纸径向渐变、中央木牌、主包里的「载入中」字形，三片叶子 3 秒正弦、上下各 5 逻辑像素。
  // 为什么：进场景前等分包时这一帧就是等待画面。深绿底和后面的羊皮纸接不上，左上角那行字也不再留。
  function loadingFrame(ctx, frame) {
    if (ctx && typeof ctx.fillRect === "function") loadingScreen.paint(ctx, frame, { canvas: decodeCanvas });
    return { hits: [], texts: [loadingScreen.textMark(frame)], minFont: 34, minHit: 0, minGap: null };
  }

  function blocksInput() {
    return Boolean(queuedStart) || (gateActive() && !sceneReady);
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

  function acceptDecode(key, urls) {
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
  }

  function syncScene() {
    const scene = runtime.active();
    const key = scene && scene.key ? scene.key : "";
    if (!key || key === sceneKey) return;
    sceneKey = key;
    const urls = assetPlan.byScene && assetPlan.byScene[key] ? assetPlan.byScene[key] : [];
    if (gateActive() && !packsReady(scenePacks(key))) {
      sceneReady = false;
      const token = key;
      awaitPacks(scenePacks(key)).then(() => {
        if (sceneKey !== token) return;
        acceptDecode(key, urls);
      });
      return;
    }
    if (!gateActive()) {
      const ensure = globalThis.__LEXI_ENSURE_PACKS__;
      if (typeof ensure === "function") ensure(packagesFor(urls));
    }
    acceptDecode(key, urls);
  }

  const rawStart = runtime.start.bind(runtime);
  function beginScene(key, data, attempt) {
    const tries = attempt || 0;
    if (!gateActive() || packsReady(scenePacks(key))) {
      packToken += 1;
      queuedStart = null;
      return rawStart(key, data);
    }
    const token = ++packToken;
    queuedStart = { key, data };
    sceneReady = false;
    awaitPacks(scenePacks(key)).then(() => {
      if (token !== packToken) return;
      const ensure = globalThis.__LEXI_ENSURE_PACKS__;
      const blocked = typeof ensure.done === "function" && !packsReady(scenePacks(key));
      if (blocked && tries < 2) {
        setTimeout(() => {
          if (token !== packToken || !queuedStart || queuedStart.key !== key) return;
          beginScene(key, data, tries + 1);
        }, 350);
        return;
      }
      if (blocked || !queuedStart || queuedStart.key !== key) return;
      queuedStart = null;
      rawStart(key, data);
    });
    return runtime.active();
  }
  runtime.start = beginScene;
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
      const urls = assetPlan.base || [];
      if (!gateActive()) return ensureAssets(urls).count;
      const readyUrls = urls.filter((url) => packsReady(packagesFor([url])));
      const later = urls.filter((url) => readyUrls.indexOf(url) < 0);
      if (later.length) {
        const ensure = globalThis.__LEXI_ENSURE_PACKS__;
        if (typeof ensure === "function") ensure(packagesFor(later));
      }
      return ensureAssets(readyUrls).count;
    },
    ensureAssets(urls) {
      return ensureAssets(urls);
    },
    start(key, data) {
      return runtime.start(key, data);
    },
    step(delta) {
      const scene = runtime.active();
      if (scene && typeof scene.update === "function") scene.update(0, delta);
    },
    paint(ctx, next) {
      const frame = box(next || view);
      // 分包在开始之后才变为可读（占位页返回，或状态带重试）时，这一帧再进场景。
      if (queuedStart && packsReady(scenePacks(queuedStart.key))) {
        const nextScene = queuedStart;
        queuedStart = null;
        packToken += 1;
        rawStart(nextScene.key, nextScene.data);
      }
      if (queuedStart) return loadingFrame(ctx, frame);
      syncScene();
      if (canDecode() && !sceneReady) return loadingFrame(ctx, frame);
      lastMeasure = game.measureFromContext ? game.measureFromContext(ctx) : null;
      const shown = game.paintFrame(runtime.active(), ctx, frame, lastMeasure || undefined);
      // 原来：场景计划没列出的图，画的时候直接跳过。
      // 现在：这一帧真的要点的打包图，不在位图表里就补一次解码。分包还没好就盖上「载入中」，不留半张村子。
      // 为什么：更高年级的期中、期末和发明家图可能要到开画才知道地址。
      const needed = drawRequests();
      if (needed.length) {
        const scene = runtime.active();
        const key = scene && scene.key ? scene.key : sceneKey;
        const planned = assetPlan.byScene && assetPlan.byScene[key] ? assetPlan.byScene[key] : [];
        const packs = packagesFor(needed);
        if (gateActive() && !packsReady(packs)) {
          sceneReady = false;
          const token = sceneKey;
          awaitPacks(packs).then(() => {
            if (sceneKey !== token) return;
            acceptDecode(key, planned.concat(needed));
          });
          return loadingFrame(ctx, frame);
        }
        const job = ensureAssets(planned.concat(needed));
        sceneReady = job.ready;
        const token = sceneKey;
        job.pending.then(() => {
          if (sceneKey === token) sceneReady = true;
        });
        if (!sceneReady) return loadingFrame(ctx, frame);
      }
      return shown;
    },
    press(x, y, next) {
      if (blocksInput()) return [];
      return game.pressFrame(runtime.active(), box(next || view), x, y, lastMeasure || undefined);
    },
    holdHelp(x, y, next) {
      if (blocksInput()) return false;
      return game.holdFrame(runtime.active(), box(next || view), x, y, lastMeasure || undefined);
    },
    releaseHelp(x, y, next) {
      if (blocksInput()) return false;
      return game.releaseFrame(runtime.active(), box(next || view), x, y, lastMeasure || undefined);
    },
    cancelHelp() {
      const scene = runtime.active();
      if (scene) scene.spellHelpPressed = false;
    },
    wordScroll(phase, x, y, dy) {
      const scene = runtime.active();
      if (!scene) return false;
      if (scene.key === "profiles") return scrollProfiles(scene, phase, x, y, dy);
      if (scene.key === "learn") return scrollAcademy(scene, phase, x, y, dy);
      if (scene.key !== "battle-results" && !scene.__failShare) return false;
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

function scrollAcademy(scene, phase, x, y, dy) {
  const max = scene.__academyChapterScrollMax || 0;
  const clip = scene.__academyChapterClip;
  const pitch = scene.__academyChapterPitch || 56;
  const inside = Boolean(clip && max > 0 && x >= clip.x && x < clip.x + clip.w && y >= clip.y && y < clip.y + clip.h);
  if (phase === "start") {
    scene.__academyChapterDrag = inside;
    scene.__academyChapterMoved = false;
    return false;
  }
  if (phase === "move") {
    if (!scene.__academyChapterDrag) return false;
    const prev = scene.__academyChapterScroll || 0;
    const next = Math.max(0, Math.min(max, Math.round((prev * pitch - dy) / pitch)));
    if (next === prev) return scene.__academyChapterMoved === true;
    scene.__academyChapterScroll = next;
    scene.__academyChapterMoved = true;
    return true;
  }
  const moved = scene.__academyChapterMoved === true;
  scene.__academyChapterDrag = false;
  scene.__academyChapterMoved = false;
  return moved;
}

function scrollProfiles(scene, phase, x, y, dy) {
  const max = scene.__profilesScrollMax || 0;
  const clip = scene.__profilesClip;
  const pitch = scene.__profilesRowPitch || 64;
  const inside = Boolean(clip && max > 0 && x >= clip.x && x < clip.x + clip.w && y >= clip.y && y < clip.y + clip.h);
  if (phase === "start") {
    scene.__profilesDrag = inside;
    scene.__profilesMoved = false;
    return false;
  }
  if (phase === "move") {
    if (!scene.__profilesDrag) return false;
    const prev = scene.__profilesScroll || 0;
    const next = Math.max(0, Math.min(max, Math.round((prev * pitch - dy) / pitch)));
    if (next === prev) return scene.__profilesMoved === true;
    scene.__profilesScroll = next;
    scene.__profilesMoved = true;
    return true;
  }
  const moved = scene.__profilesMoved === true;
  scene.__profilesDrag = false;
  scene.__profilesMoved = false;
  return moved;
}

module.exports = { attach };
