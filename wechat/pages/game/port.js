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
// 解码位图上限。门禁会把 __LEXI_MAX_DECODED__ 调小，用来验证淘汰真的会发生
// （真机上可上传的美术只有几十张，默认上限 140 平时碰不到）。
const MAX_DECODED = (() => {
  const override = globalThis.__LEXI_MAX_DECODED__;
  return typeof override === "number" && override > 0 ? override : 140;
})();
const DECODE_LIMIT = 4;
// 真机上 image.src 指向包内路径时，可能既不 onload 也不 onerror（分包没下载、运行时禁止读包内文件）。
// 队列会一直占着 4 个并发位，位图表永远是空的（真机诊断行 img=0），而且一条红字都没有。
// 对策：超时就判定这条路走不通，改成读文件字节 + data URI 再试一次。
// 一次解码最多等多久。真机上「既不 onload 也不 onerror」就是这么发现的；
// 门禁会把它调到 120ms 以便在几秒内跑完重试窗口。
function decodeTimeout() {
  const override = globalThis.__LEXI_DECODE_TIMEOUT__;
  return typeof override === "number" && override > 0 ? override : 1500;
}
const MAX_DATA_URI = 2000000;
// 原来：一次解码失败就永久判死（decodeFailed）。
// 现在：先当作「文件还没落到设备上」，隔 1.2s 再试，最多 6 次（≈7s）才判死。
// 为什么：preloadRule 下载 1.4MB 的 art-ui 要几秒，armImages 在页面就绪那一刻就跑了，
//       抢在分包落地之前解码 → 路径读不到 → 原本永久没有美术。真机 img=0 就是这个时序。
// 每次用的时候现读，不缓存：门禁要先 require 本模块再调小这两个值，
// 模块顶层求值的话改不动（require 有缓存）。
function retryGap() {
  const override = globalThis.__LEXI_RETRY_GAP__;
  return typeof override === "number" && override > 0 ? override : 1200;
}
function maxTries() {
  const override = globalThis.__LEXI_MAX_TRIES__;
  return typeof override === "number" && override > 0 ? override : 6;
}
// 缺图时最多盖几秒「载入中」。超过就照画文字，图到了自然会补上，不把整页扣住。
const STALL_LIMIT = 4000;
// 微信上传白名单以外的后缀（webp / ttf）不会进包，解它只是占并发位、刷红字。
const SHIPPABLE_IMAGE = /\.(png|jpe?g|gif|svg)$/i;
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
    if (typeof ensure !== "function" || !host) return false;
    // 真机诊断行 ls=u：这台手机上 wx.loadSubpackage 不是函数。
    // 原来只认 loadSubpackage，于是 gateActive() 恒为 false —— 占位页那条唯一还能下载分包的
    // 通道（navigateTo → packages/<name>/pages/hold）整条被关掉，art-json 永远下不来。
    // 现在：能 loadSubpackage，或者能开占位页，都算「有下载能力」。
    return typeof host.loadSubpackage === "function" || typeof host.navigateTo === "function";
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
  const decodeTries = new Map();
  const decodeLastTry = new Map();
  // 曾经在设备上读得到过的地址。用来区分「真解码失败」和「这个分包本来就不给下载」。
  const everReadable = new Set();
  let stallSince = 0;

  function bitmapTable() {
    return globalThis.__LEXI_IMAGE_BITMAPS__ || (globalThis.__LEXI_IMAGE_BITMAPS__ = {});
  }

  function canDecode() {
    return Boolean(decodeCanvas && typeof decodeCanvas.createImage === "function");
  }

  // 原来：只要映射里有这个地址就排进解码队列。
  // 现在：映射到 webp/ttf 的地址直接判死，不占并发位。
  // 为什么：这两种后缀进不了上传包，真机上永远读不到，排队只会把真正的图挤到后面。
  function shippableImage(url) {
    const rel = packedImages[url];
    return Boolean(rel && SHIPPABLE_IMAGE.test(rel));
  }

  // 已知到不了手机的资源的备注：只留在全局里给诊断看，不画红字（和 scene.ts 的备注共用一个袋子）。
  function noteUnshippedLine(line) {
    const bag = globalThis.__LEXI_PACK_NOTE__ || (globalThis.__LEXI_PACK_NOTE__ = []);
    if (!bag.includes(line)) bag.push(line);
  }

  // 真机调试用：第一条图片错误原文。状态带的红字会被前三条挤掉，这个数直接画在调试行上。
  // 原来：谁先报错就留谁。真机上第一个永远是 art-extra 里那张永远读不到的图，
  //       于是 ie 永远指向无关资源。现在：启动包（main / art-ui / art-world / fonts）的错误优先。
  function noteImageError(url, why) {
    const name = String(url).split("/").pop();
    const line = `${why} @ ${name}`.slice(0, 70);
    const rel = packedImages[url] || url;
    const parts = String(rel).split("/");
    const pack = parts[0] === "packages" ? parts[1] : "main";
    const important = pack === "main" || pack === "art-ui" || pack === "art-world" || pack === "fonts";
    if (important) {
      if (!globalThis.__LEXI_IMAGE_ERROR__) globalThis.__LEXI_IMAGE_ERROR__ = line;
    } else if (!globalThis.__LEXI_IMAGE_ERROR_EXTRA__) {
      globalThis.__LEXI_IMAGE_ERROR_EXTRA__ = line;
    }
  }

  // 原来 ie 只写一次、永不清空：图已经画出来了，屏幕上还挂着「文件不在设备上」。
  // 现在：留着这条痕迹（门禁要靠它查「改走 data URI」），但标成已恢复，
  // 真机上一眼能看出这条错误已经不成立了。
  function clearImageError(url) {
    const name = String(url).split("/").pop();
    for (const key of ["__LEXI_IMAGE_ERROR__", "__LEXI_IMAGE_ERROR_EXTRA__"]) {
      const cur = globalThis[key];
      if (typeof cur !== "string" || !cur || !name) continue;
      if (!cur.includes(`@ ${name}`) || cur.includes("(resolved)")) continue;
      globalThis[key] = `${cur} (resolved)`.slice(0, 90);
    }
  }

  function syncDecodeStat() {
    globalThis.__LEXI_DECODE__ = { live: decoding, queued: decodeQueue.length };
  }

  // 包内文件在不在设备上。null = 这个运行环境没有 FileSystemManager（Node 门禁），不做判断。
  function fileReadable(rel) {
    try {
      const host = typeof wx !== "undefined" && wx ? wx : globalThis.wx;
      const fs = host && typeof host.getFileSystemManager === "function" ? host.getFileSystemManager() : null;
      if (!fs) return null;
      const path = `/${rel}`;
      if (typeof fs.accessSync === "function") {
        fs.accessSync(path);
        return true;
      }
      if (typeof fs.statSync === "function") {
        fs.statSync(path);
        return true;
      }
      return null;
    } catch (err) {
      return false;
    }
  }
  // scene.ts 用它判断图集文本「本来就到不了手机」，把红字降级成备注。
  globalThis.__LEXI_FILE_READABLE__ = (rel) => fileReadable(rel);

  // 启动包到底有没有落到设备上。真机这一条决定后面所有分支，所以单独探一次并留在全局里。
  function probeBase() {
    const urls = (assetPlan.base || []).filter(shippableImage);
    const missing = [];
    let ok = 0;
    for (const url of urls) {
      const rel = packedImages[url] || url;
      if (fileReadable(rel)) ok += 1;
      else {
        const parts = String(rel).split("/");
        const pack = parts[0] === "packages" ? parts[1] : "main";
        if (!missing.includes(pack)) missing.push(pack);
      }
    }
    const result = { ok, total: urls.length, missing: missing.slice(0, 3) };
    globalThis.__LEXI_FS__ = result;
    return result;
  }

  // 原来：probeBase 只在 armImages 里跑一次，__LEXI_FS__ 永远是启动那一刻的快照。
  // 真机证据：截图里 fs=0/7 和 img=1/0 dr=1 同时出现 —— 明明已经解出一张图并画上去了，
  // fs 却还报「一张都不在设备上」。这就是快照过期，诊断行会骗人。
  // 现在：隔一阵重探一次，让 fs= 反映当下。
  let lastProbeAt = 0;
  function refreshProbe() {
    const now = Date.now();
    if (now - lastProbeAt < 1500) return;
    lastProbeAt = now;
    probeBase();
  }

  // 判死之后文件又落到设备上了（占位页返回、preloadRule 晚到）就复活。
  // 原来 decodeFailed 永不清空：试满 6 次（约 7 秒）之后这张图就永久没有了，
  // 哪怕分包在第 8 秒落地。真机上 art-ui 有 1.4MB，7 秒内下不完很常见。
  function reviveIfReadable() {
    if (!decodeFailed.size) return;
    for (const url of Array.from(decodeFailed)) {
      if (!shippableImage(url)) continue;
      const rel = packedImages[url] || url;
      if (fileReadable(rel) !== true) continue;
      decodeFailed.delete(url);
      decodeTries.delete(url);
      decodeLastTry.delete(url);
    }
  }

  // 包内文件按字节读出来转 base64。子包下载完之后，这条路不受 createImage 路径解析影响。
  function fileBase64(rel) {
    try {
      const host = typeof wx !== "undefined" && wx ? wx : globalThis.wx;
      const fs = host && typeof host.getFileSystemManager === "function" ? host.getFileSystemManager() : null;
      if (!fs || typeof fs.readFileSync !== "function") return "";
      const out = fs.readFileSync(`/${rel}`, "base64");
      return typeof out === "string" ? out : "";
    } catch (err) {
      return "";
    }
  }

  function imageMime(rel) {
    const ext = String(rel).toLowerCase().split(".").pop();
    if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
    if (ext === "gif") return "image/gif";
    if (ext === "svg") return "image/svg+xml";
    return "image/png";
  }

  function pumpDecode() {
    while (decoding < DECODE_LIMIT && decodeQueue.length) decodeQueue.shift()();
    syncDecodeStat();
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
    if (!shippableImage(url)) {
      decodeFailed.add(url);
      return Promise.resolve(false);
    }
    if (inflight.has(url)) return inflight.get(url);
    const rel = packedImages[url] || url;
    const tries = decodeTries.get(url) || 0;
    if (tries >= maxTries()) {
      // 只在这里判死：前面几条都是「还没到」的重试，不该刷满状态带。
      // 红字只留给「文件确实在设备上、却解不出来」的那种；本来就不给下载的分包进备注。
      decodeFailed.add(url);
      if (everReadable.has(url)) {
        if (!runtime.failures.some((line) => String(line) === `image decode failed: ${url}`)) {
          runtime.failures.push(`image decode failed: ${url}`);
        }
      } else {
        noteUnshippedLine(`image not on device: ${url}`);
      }
      return Promise.resolve(false);
    }
    const last = decodeLastTry.get(url) || 0;
    const now = Date.now();
    if (last && now - last < retryGap()) return Promise.resolve(false);
    // 原来：读不到就永久判死。preload 晚到几百毫秒，整页美术就永久没有了。
    // 现在：文件还没在设备上就只记一次“还没到”，隔一会儿再来，不占解码并发位。
    const present = fileReadable(rel);
    if (present === true) everReadable.add(url);
    if (present === false) {
      decodeTries.set(url, tries + 1);
      decodeLastTry.set(url, now);
      noteImageError(url, "not on device yet");
      return Promise.resolve(false);
    }
    const task = new Promise((resolve) => {
      decodeQueue.push(() => {
        decoding += 1;
        decodeTries.set(url, (decodeTries.get(url) || 0) + 1);
        decodeLastTry.set(url, Date.now());
        syncDecodeStat();
        const image = decodeCanvas.createImage();
        let attempt = 0;
        let settled = false;
        let timer = 0;
        const arm = () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => retry("no load event"), decodeTimeout());
        };
        const done = (ok) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          decoding -= 1;
          inflight.delete(url);
          syncDecodeStat();
          pumpDecode();
          resolve(ok);
        };
        const failed = (why) => {
          const pack = packagesFor([url])[0] || "";
          const ensure = globalThis.__LEXI_ENSURE_PACKS__;
          // 原来：分包还没挂上就解码失败，这个地址再也不试，场景照样开画。
          // 现在：这个分包还没走过占位页时，先打开页面再解一次。
          // 为什么：loadSubpackage 的 success 在有的真机上不会让 createImage 读到分包里的图。
          if (gateActive() && pack && ensure && typeof ensure.reenter === "function" && ensure.via(pack) !== "page" && !pageRetried.has(url)) {
            pageRetried.add(url);
            settled = true;
            if (timer) clearTimeout(timer);
            decoding -= 1;
            inflight.delete(url);
            syncDecodeStat();
            pumpDecode();
            Promise.resolve(ensure.reenter([pack])).then(() => decodeUrl(url, keep).then((ok) => resolve(ok)));
            return;
          }
          noteImageError(url, why);
          // 原来：这里永久判死。现在：只有试满 MAX_TRIES 才判死，否则留给下一帧再来。
          if ((decodeTries.get(url) || 0) >= maxTries()) {
            decodeFailed.add(url);
            // 原来：只要判死就上红字。真机上 art-extra-* 那 20 多张永远读不到的图会刷满状态带。
            // 现在：只在「文件确实在设备上、却解码不出来」时报红字；本来就不给下载的走备注。
            if (everReadable.has(url)) runtime.failures.push(`image decode failed: ${url}`);
            else noteUnshippedLine(`image not on device: ${url}`);
          }
          done(false);
        };
        const retry = (why) => {
          if (settled) return;
          // 原来：onerror 只记一条失败。真机上「路径读不到」和「根本没有回调」是同一个结果：没有位图。
          // 现在：先试读文件字节，用 data URI 再装一次；两条路都不行才判死，并把第一条错误原文留下来。
          if (attempt === 0) {
            attempt = 1;
            const b64 = fileBase64(rel);
            if (b64 && b64.length <= MAX_DATA_URI) {
              noteImageError(url, `${why} -> data uri`);
              image.src = `data:${imageMime(rel)};base64,${b64}`;
              arm();
              return;
            }
          }
          failed(why);
        };
        image.onload = () => {
          if (settled) return;
          images[url] = image;
          evict(keep);
          // 这张图真的解出来了：ie= 里那条「not on device yet」就该撤掉。
          // 原来 ie 只写一次、永不清空，于是屏幕上一直挂着一条已经不成立的旧错误，
          // 真机上看图已经画出来了、ie 还在说文件不在设备上。
          clearImageError(url);
          done(true);
        };
        image.onerror = () => retry(image.errMsg || "onerror");
        arm();
        image.src = `/${rel}`;
      });
      pumpDecode();
    });
    inflight.set(url, task);
    return task;
  }

  function ensureAssets(urls) {
    const list = [];
    for (const url of urls || []) {
      if (url && shippableImage(url) && !list.includes(url)) list.push(url);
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

  // 载入帧搬到模块层（见文件末尾的 loadingFrame）。它不读 attach 里的任何状态，
  // 放外面之后门禁可以直接 require 到同一份代码，不用为了拿一帧去搭一套分包闸门。

  function blocksInput() {
    return Boolean(queuedStart) || (gateActive() && !sceneReady && !stalledTooLong());
  }

  function drawRequests() {
    const bag = globalThis.__LEXI_IMAGE_REQUESTS__;
    const urls = Array.isArray(bag) ? bag.splice(0, bag.length) : [];
    // 先记原始条数再看过滤：页面读到的 req 若是 0，说明这一帧场景根本没画图节点
    // （不是解码失败），那就得去查图集文本/帧名，而不是查解码。
    globalThis.__LEXI_REQ__ = urls.length;
    const list = [];
    for (const url of urls) {
      if (!url || !shippableImage(url) || decodeFailed.has(url) || bitmapTable()[url] || list.includes(url)) continue;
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
    // 缺图时记下第一次“等图”的时刻。等超过 STALL_LIMIT 就不再盖「载入中」，
    // 否则真机上一张读不到的图会把整页扣在载入界面，连文字都看不见。
    stallSince = job.ready ? 0 : stallSince || Date.now();
    const token = key;
    // 不再在这里清 stallSince：还有图没解出来时清了会让「载入中」一直闪。
    job.pending.then(() => {
      if (sceneKey === token) sceneReady = true;
    });
  }

  function stalledTooLong() {
    return Boolean(stallSince) && Date.now() - stallSince > STALL_LIMIT;
  }

  // 台上「create() 已经完整跑完」的场景。半成品返回 null。
  // 原来全用 runtime.active()：create() 抛错、或者 create() 里的跳转被下面排队时，
  // active() 交出来的就是一个 children 为空的半成品，照画不误。
  function liveScene() {
    if (typeof runtime.ready === "function") return runtime.ready();
    return runtime.active();
  }

  // 场景启动失败原来是完全静默的：抛错从 press() 一路冒到页面的触摸回调，
  // 诊断行 e= 只读 __LEXI_PAINT_STATS__，红字只读 asset 失败，所以什么线索都没有。
  function noteFailure(line) {
    const list = runtime.failures;
    if (!list || list.length >= 40 || list.includes(line)) return;
    list.push(line);
  }

  function syncScene() {
    // 只认建完的场景。原来读 active()：台上是个 create() 抛错或跳转被排队留下的半成品时，
    // 这里照样按它的 key 去排图，画的却是一块没有节点的空村子。
    const scene = liveScene();
    const key = scene && scene.key ? scene.key : "";
    if (!key || key === sceneKey) return;
    sceneKey = key;
    stallSince = 0;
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
  // 原来 rawStart 抛错谁都不记：直接路径上它从 press() 冒到页面回调，排队路径上它变成
  // 一个没人接的 promise rejection。两种都是「点了没反应、屏幕停在一块空木框」，
  // 而诊断行 e= 只读 paint 统计，所以看上去像什么都没发生。
  function runStart(key, data) {
    try {
      return rawStart(key, data);
    } catch (err) {
      const text = err && err.message ? err.message : String(err);
      noteFailure(`scene ${key} did not start: ${text}`);
      return liveScene();
    }
  }
  function beginScene(key, data, attempt) {
    const tries = attempt || 0;
    if (!gateActive() || packsReady(scenePacks(key))) {
      packToken += 1;
      queuedStart = null;
      runtime.deferred = false;
      return runStart(key, data);
    }
    const token = ++packToken;
    queuedStart = { key, data };
    // 告诉 runtime：这次 start 被排队了，台上那个只是半成品，不许算 ready。
    runtime.deferred = true;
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
      runtime.deferred = false;
      runStart(key, data);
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
      probeBase();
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
      const scene = liveScene();
      if (scene && typeof scene.update === "function") scene.update(0, delta);
    },
    paint(ctx, next) {
      const frame = box(next || view);
      // 分包晚到之后，先让判死的图复活、把 fs= 刷新成当下，再决定这一帧画什么。
      // 原来这两件事都不做：fs 是启动快照，decodeFailed 永不清空。
      reviveIfReadable();
      refreshProbe();
      // 分包在开始之后才变为可读（占位页返回，或状态带重试）时，这一帧再进场景。
      if (queuedStart && packsReady(scenePacks(queuedStart.key))) {
        const nextScene = queuedStart;
        queuedStart = null;
        packToken += 1;
        runtime.deferred = false;
        runStart(nextScene.key, nextScene.data);
      }
      if (queuedStart) return loadingFrame(ctx, frame);
      syncScene();
      // 台上是个没建完的半成品就绝不画它。
      // 真机证据：点「继续学习」之后 dr=18 req=0 —— 18 次贴图正好是两块九宫格木框/羊皮纸
      // 各 9 片，一个文字、一个按钮都没有。画的就是 layoutVillage 里那个无条件 pushSheet 的
      // 村口木牌，而场景的 children 是空的。盖载入帧并把原因记进红字，下一张截图就能看出
      // 是哪条分支（抛错 / 跳转被排队 / 跳转环路）。
      const live = liveScene();
      if (!live) {
        const half = runtime.active();
        noteFailure(`scene not ready: ${half && half.key ? half.key : "none"}`);
        return loadingFrame(ctx, frame);
      }
      // 缺图时先盖「载入中」，但最多 STALL_LIMIT 毫秒：图一直不来也要把文字画出来，
      // 不然真机上会卡在载入界面，连诊断行都看不见。
      if (canDecode() && !sceneReady && !stalledTooLong()) return loadingFrame(ctx, frame);
      lastMeasure = game.measureFromContext ? game.measureFromContext(ctx) : null;
      const shown = game.paintFrame(live, ctx, frame, lastMeasure || undefined);
      // 原来：场景计划没列出的图，画的时候直接跳过。
      // 现在：这一帧真的要点的打包图，不在位图表里就补一次解码。分包还没好就盖上「载入中」，不留半张村子。
      // 为什么：更高年级的期中、期末和发明家图可能要到开画才知道地址。
      const needed = drawRequests();
      if (needed.length) {
        const scene = liveScene();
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
        stallSince = job.ready ? 0 : stallSince || Date.now();
        const token = sceneKey;
        job.pending.then(() => {
          if (sceneKey === token) sceneReady = true;
        });
        if (!sceneReady && !stalledTooLong()) return loadingFrame(ctx, frame);
      }
      return shown;
    },
    press(x, y, next) {
      if (blocksInput()) return [];
      // 半成品不许接指针：它的热区表是空的或者只建了一半，点了只会走到不存在的节点上。
      const scene = liveScene();
      if (!scene) return [];
      // pressFrame 里的 emitPointer 没有 try/catch。原来按钮回调一抛（scene.start 失败就是
      // 从这里发起的），异常直接冒到页面的触摸回调，这一帧什么都不画，也没有红字。
      try {
        return game.pressFrame(scene, box(next || view), x, y, lastMeasure || undefined);
      } catch (err) {
        const text = err && err.message ? err.message : String(err);
        noteFailure(`press failed on ${scene.key}: ${text}`);
        return [];
      }
    },
    holdHelp(x, y, next) {
      if (blocksInput()) return false;
      const scene = liveScene();
      if (!scene) return false;
      try {
        return game.holdFrame(scene, box(next || view), x, y, lastMeasure || undefined);
      } catch (err) {
        noteFailure(`hold failed on ${scene.key}: ${err && err.message ? err.message : String(err)}`);
        return false;
      }
    },
    releaseHelp(x, y, next) {
      if (blocksInput()) return false;
      const scene = liveScene();
      if (!scene) return false;
      try {
        return game.releaseFrame(scene, box(next || view), x, y, lastMeasure || undefined);
      } catch (err) {
        noteFailure(`release failed on ${scene.key}: ${err && err.message ? err.message : String(err)}`);
        return false;
      }
    },
    cancelHelp() {
      const scene = liveScene();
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

// ───────────────────────── 载入帧（带动画） ─────────────────────────
// 原来：一块 #143d2c 底 + 左上角一行「载入中」，画面是死的。真机等分包的那几秒看不出还在不在动，
//       也看不出是卡住了还是在下载。
// 现在：中间一圈转动的点 + 居中的「载入中」+ 一条来回扫的进度条，全部按时间算，不存状态。
// 为什么只用 fillRect / fillText / measureText：
//   九个门禁里的 ctx 桩能力并不一样（check-page-chain 的桩只有 fillRect 和 fillText，
//   连 measureText、save 都没有）。载入帧多碰一个 API，就多一条真机上没被门禁覆盖的路径。
//   所以圆点用横条拼，不走 arc / beginPath；亮度用颜色插值，不走 globalAlpha。
// 时间源：__LEXI_LOADING_NOW__ 可以把时钟钉死，门禁靠它断言「两帧确实不一样」。

const LOADING_TEXT = "载入中";
const LOADING_BG = "#143d2c";
const LOADING_INK = "#fff6e4";
const LOADING_TRACK = "#1f5a41";
const LOADING_INK_RGB = [255, 246, 228];
const LOADING_DIM_RGB = [44, 110, 82];
const LOADING_DOTS = 8;
const LOADING_RING = 20;
const LOADING_SPIN_MS = 1100;
const LOADING_SWEEP_MS = 1400;
const LOADING_BAR_W = 132;
const LOADING_BAR_H = 4;

function loadingNow() {
  const fixed = globalThis.__LEXI_LOADING_NOW__;
  return typeof fixed === "number" && isFinite(fixed) ? fixed : Date.now();
}

function loadingRgb(a, b, k) {
  const t = k < 0 ? 0 : k > 1 ? 1 : k;
  const ch = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})`;
}

// 用横条拼一个圆点。半径只有几像素，和 arc 看起来一样，但不碰路径 API。
function loadingDot(ctx, cx, cy, r, color) {
  const rows = Math.max(2, Math.round(r * 2));
  const step = (2 * r) / rows;
  ctx.fillStyle = color;
  for (let i = 0; i < rows; i += 1) {
    const dy = ((i + 0.5) / rows) * 2 - 1;
    const half = Math.sqrt(Math.max(0, 1 - dy * dy)) * r;
    // 每条多盖 0.5px，免得相邻两条之间漏出一条背景色的缝。
    ctx.fillRect(cx - half, cy - r + i * step, half * 2, step + 0.5);
  }
}

function loadingTextWidth(ctx, text, px) {
  if (typeof ctx.measureText === "function") {
    try {
      const width = ctx.measureText(text).width;
      if (width > 0) return width;
    } catch (err) {
      // 量不出来就退到估算，不因为一个桩没有 measureText 就把载入帧整个丢掉。
    }
  }
  return String(text).length * px;
}

function loadingFrame(ctx, frame) {
  const w = frame && frame.w > 0 ? frame.w : 844;
  const h = frame && frame.h > 0 ? frame.h : 390;
  const ms = loadingNow();
  const cx = w / 2;
  // 整块内容（环 + 文字 + 进度条）大约 92px 高，垂直居中；窗口很矮时至少离顶 8px。
  const top = Math.max(8, (h - 92) / 2);
  const ringCy = top + LOADING_RING;
  const textY = Math.round(top + LOADING_RING * 2 + 16);
  const barY = Math.round(textY + 32);
  let textX = 24;
  let textYOut = 48;
  if (ctx && ctx.fillRect && ctx.fillText) {
    ctx.fillStyle = LOADING_BG;
    ctx.fillRect(0, 0, w, h);
    // 一圈八个点，亮点沿环走：走完一圈 LOADING_SPIN_MS 毫秒。
    for (let i = 0; i < LOADING_DOTS; i += 1) {
      const angle = (i / LOADING_DOTS) * Math.PI * 2 - Math.PI / 2;
      const wave = 0.5 + 0.5 * Math.cos((ms / LOADING_SPIN_MS - i / LOADING_DOTS) * Math.PI * 2);
      const pulse = wave * wave;
      const r = 2.2 + 2.8 * pulse;
      loadingDot(ctx, cx + Math.cos(angle) * LOADING_RING, ringCy + Math.sin(angle) * LOADING_RING, r, loadingRgb(LOADING_DIM_RGB, LOADING_INK_RGB, pulse));
    }
    ctx.font = "16px sans-serif";
    ctx.textBaseline = "top";
    // 上一帧可能把 textAlign 留成 center，载入帧不跟着走。
    ctx.textAlign = "left";
    textX = Math.round(cx - loadingTextWidth(ctx, LOADING_TEXT, 16) / 2);
    textYOut = textY;
    ctx.fillStyle = LOADING_INK;
    ctx.fillText(LOADING_TEXT, textX, textY);
    // 进度条：没有真实的百分比可报，就让一段亮条来回扫，表示「还在动」。
    const barX = cx - LOADING_BAR_W / 2;
    ctx.fillStyle = LOADING_TRACK;
    ctx.fillRect(barX, barY, LOADING_BAR_W, LOADING_BAR_H);
    const p = (((ms % LOADING_SWEEP_MS) + LOADING_SWEEP_MS) % LOADING_SWEEP_MS) / LOADING_SWEEP_MS;
    const tri = p < 0.5 ? p * 2 : 2 - p * 2;
    const eased = tri * tri * (3 - 2 * tri);
    const segW = LOADING_BAR_W * 0.34;
    ctx.fillStyle = LOADING_INK;
    ctx.fillRect(barX + (LOADING_BAR_W - segW) * eased, barY, segW, LOADING_BAR_H);
  }
  return { hits: [], texts: [{ text: LOADING_TEXT, x: textX, y: textYOut }], minFont: 16, minHit: 0, minGap: null };
}

module.exports = { attach, loadingFrame };
