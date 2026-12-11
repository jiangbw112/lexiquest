/**
 * Ordinary mini-program page. Not a web-view, not a Phaser game, not a wx mock.
 *
 * 原来：src/main.ts 用 Phaser.WEBGL 挂到 #game，1280×800，Scale.FIT，键盘和鼠标开、触摸关。
 * 现在：本页只有 type="2d" canvas，按窗口逻辑像素 letterbox。P0.5 补横屏、单指触摸、前后台、重排和可见失败。
 * 为什么：这一阶段只修补骨架。场景迁移、mini-engine、存档都不在这里。
 *
 * 需要复核：node 缺失和 context 缺失分成两条路径。验收记录里 cover-view 和普通 view 在原生画布还在时都看不见。
 * 现在两条都把 canvas 从树上摘掉，再用普通 view 写原因和页面路径。没有新的模拟器截图，可见性仍未验证。
 * 图集和音频失败仍画在 canvas 上。
 */

const {
  DESIGN_W,
  DESIGN_H,
  canvasPixels,
  reconcileSafeArea,
  safeAreaInCanvas,
  layoutView,
  createPointerState,
  reducePointer,
  shouldReleasePointer,
  paintedFrameNames,
  atlasFailure,
  audioFailure,
  joinFailureLine,
  showsDebugLine,
  safeAreaDebugNote,
  formatDebugLine,
  statusBoxes,
  CANVAS_NODE_MISSING,
  CANVAS_CONTEXT_MISSING,
} = require("./layout.js");
// 原来：require("../../assets/atlas/skeleton-atlas.json")。小程序 require 不解析 .json，
// DevTools 报 "module 'assets/atlas/skeleton-atlas.json.js' is not defined"，页面加载即失败。
// 现在：改 require 同内容的 .js 模块。
const atlas = require("../../assets/atlas/skeleton-atlas.js");
const { firstSubpackageLine, pointInStatusBand, retrySubpackageOnce } = require("./subpackage-band.js");

const ATLAS_SRC = "/assets/atlas/skeleton-atlas.png";
const AUDIO_SRC = "/assets/audio/tap.wav";
const PAGE_PATH = "/pages/game/index";

function frameOf(name) {
  const item = atlas.frames[name];
  return item ? item.frame : null;
}

Page({
  data: {
    showCanvas: true,
    showNativeInput: false,
    spellValue: "",
    spellFocus: false,
    nativeKind: "",
    canvasNodeMissing: false,
    canvasNodeMissingText: "",
    canvasContextMissing: false,
    canvasContextMissingText: "",
  },

  onLoad(options) {
    const page = this;
    globalThis.__LEXI_NATIVE_INPUT__ = (id) => {
      if (!page._alive || !page._port || !page._port.field) return;
      page._nativeTarget = id;
      const field = page._port.field(id);
      const value = field && typeof field.value === "string" ? field.value : "";
      const kind = String(id || "").indexOf("pin-") === 0 ? "pin" : (id === "hero-name" ? "name" : "spell");
      page.setData({ showNativeInput: true, spellFocus: true, spellValue: value, nativeKind: kind });
    };
    this._devFail = "";
    this.captureDevFail(options);
    this._alive = true;
    this._hidden = false;
    this._pointer = createPointerState();
    this._pointSource = "";
    this._failures = { atlas: "", audio: "" };
    // 状态带翻页：完整的失败列表和当前页（三条一页）。
    this._failureAll = [];
    this._failurePage = 0;
    this._canvasRect = { left: 0, top: 0, known: false };
    this._background = { hadAudio: false, playing: false, replay: false, pressTarget: null };
    this._playedOnce = false;
    this._queryGen = 0;
    this._layout = null;
    this._dpr = 1;
    this._viewW = 0;
    this._viewH = 0;
    this._safeDecision = null;
    this._safeUsed = null;
    this._capsuleUsed = null;
    this._windowWidth = 0;
    this._windowHeight = 0;
    this._backingW = 0;
    this._backingH = 0;
    this._audio = null;
    this._onAudioError = null;
    this._onWindowResize = null;
    this._helpHold = false;
    this._wasSpell = false;
    this._spellKey = "";
  },

  onReady() {
    // 原来：app.json 和页面 json 都没有 pageOrientation，竖屏 390×844 时 scale 约为 0.305。layout 也只在 onReady 算一次。
    // 现在：两处 json 都是 landscape。onReady 订阅 wx.onWindowResize，每次重新 getWindowInfo，重算 dpr、backing、layout 并重绘。
    // 为什么：竖屏上下会各剩约 300px 空背景。旋转、分屏、折叠屏会改变窗口逻辑像素，热区否则还停在旧坐标。
    this._onWindowResize = () => {
      if (!this._alive) return;
      this._pointer = createPointerState();
      this.measureAndLayout();
    };
    if (typeof wx.onWindowResize === "function") wx.onWindowResize(this._onWindowResize);
    this.measureAndLayout();
  },

  // 原来：game/audio.ts 监听 document.visibilitychange，hidden 时 pauseAll，回来 resumeAll。P0 只在 onUnload 里 destroy 音频。
  // 现在：onHide 暂停并 stop，记下中断且 replay 固定为 false；onShow 只重新量布局并重绘，不调用 play。
  //       onUnload 卸掉 onWindowResize、音频 onError，再 destroy。本页没有 setTimeout/setInterval。
  //       图片 onload 用 _alive 和图片身份挡住卸载后的回调。
  // 为什么：小程序切后台没有 visibilitychange。回来自动重播会在没有新手势时出声。监听不卸会在页面销毁后继续改状态。
  onHide() {
    const playing = !!(this._audio && this._audio.paused === false);
    this._background = {
      hadAudio: !!this._audio,
      playing,
      replay: false,
      pressTarget: this._pointer ? this._pointer.target : null,
    };
    this._hidden = true;
    this.stopAudio();
    this._pointer = createPointerState();
    this.draw();
  },

  onShow() {
    this._hidden = false;
    this.noteSubpackage();
    // _background.replay 保持 false。回来只重绘，不因为记录过“曾经在播”而 play。
    if (!this._alive || !this._canvas) return;
    this.measureAndLayout();
  },

  noteSubpackage() {
    this._subLine = firstSubpackageLine();
  },

  retryStatusBand(point) {
    if (!point || !this._subLine) return false;
    if (!pointInStatusBand(this.gameView(), this._safeUsed, point.x, point.y)) return false;
    if (!this._subRetry) this._subRetry = { used: false };
    return retrySubpackageOnce(this._subRetry);
  },

  onUnload() {
    this._alive = false;
    if (this._portLoop) clearTimeout(this._portLoop);
    this._portLoop = null;
    this._helpHold = false;
    this._wasSpell = false;
    this._spellKey = "";
    if (this._port) this._port.stop();
    this._port = null;
    if (this._onWindowResize && typeof wx.offWindowResize === "function") {
      wx.offWindowResize(this._onWindowResize);
    }
    this._onWindowResize = null;
    this.destroyAudio();
    this._pointer = createPointerState();
    this._pendingImage = null;
    this._image = null;
    this._ctx = null;
    this._canvas = null;
    this._layout = null;
  },

  measureAndLayout() {
    if (!this._alive) return;
    this._queryGen += 1;
    const gen = this._queryGen;
    // 原来：fields 只取 node 和 size，触摸默认画布在 (0,0)。P0 只用 wx.createSelectorQuery。
    // 现在：同时取 rect。rect.left/top 不是 0 时，视口坐标先减去它们再做命中。优先用页面自己的 createSelectorQuery。
    // 为什么：rect 才是画布在窗口里的原点。有的基础库上不带页面实例的查询选不到本页节点，会把正常画布误报成缺失。
    const query = typeof this.createSelectorQuery === "function"
      ? this.createSelectorQuery()
      : wx.createSelectorQuery();
    // 原来：node 和 context 共用 canvasMissing，cover-view 盖在仍存在的原生画布上。
    // 现在：p06fail=node 只在 envVersion 恰好为 develop 时查询一个不存在的 id，让选择器真正返回空。
    //       p06fail=context 让 getContext 抛错。两条 setData 不共用。
    // 为什么：验收里只 setData 时画面没有红字。空字符串和 trial 不当成 develop。cli preview 的 envVersion 本机未核实。
    const selector = this._devFail === "node" ? "#p06-absent-canvas" : "#game-canvas";
    query
      .select(selector)
      .fields({ node: true, size: true, rect: true })
      .exec((res) => {
        if (!this._alive || gen !== this._queryGen) return;
        const found = res && res[0];
        if (!found || !found.node) {
          this._canvas = null;
          this._ctx = null;
          this._layout = null;
          this.showNodeMissing();
          return;
        }
        let info = null;
        try {
          info = wx.getWindowInfo();
        } catch (err) {
          info = null;
        }
        if (!info) {
          info = {
            windowWidth: found.width > 0 ? found.width : 0,
            windowHeight: found.height > 0 ? found.height : 0,
            pixelRatio: 1,
          };
        }
        const rect = {
          left: typeof found.left === "number" ? found.left : 0,
          top: typeof found.top === "number" ? found.top : 0,
          known: typeof found.left === "number" && typeof found.top === "number",
        };
        const viewW = found.width > 0 ? found.width : info.windowWidth;
        const viewH = found.height > 0 ? found.height : info.windowHeight;
        const pixels = canvasPixels(viewW, viewH, info.pixelRatio);
        const canvas = found.node;
        const nodeChanged = this._canvas !== canvas;
        if (nodeChanged || !this._ctx) {
          if (nodeChanged) {
            this._image = null;
            this._atlasLoading = false;
          }
          this._ctx = null;
          try {
            if (this._devFail === "context") {
              const throwingGetContext = function () {
                throw new Error("p06fail=context");
              };
              this._ctx = throwingGetContext("2d");
            } else {
              this._ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
            }
          } catch (err) {
            this._ctx = null;
          }
        }
        this._canvas = canvas;
        this._canvasRect = rect;
        if (!this._ctx) {
          this._layout = null;
          this.showContextMissing();
          return;
        }
        this.clearCanvasFallback();
        // 原来：Phaser 自己把画布像素设成 CSS 尺寸乘 pixelRatio。
        // 现在：每次量到新的窗口后，把 type="2d" 节点的 width/height 设成同样的实际像素，再用 dpr 把坐标折回逻辑像素。
        // 为什么：只改样式宽高不会提高清晰度。旋转后不重设 backing store，画面会拉伸。点按仍按逻辑像素计算。
        canvas.width = pixels.width;
        canvas.height = pixels.height;
        this._viewW = viewW;
        this._viewH = viewH;
        this._dpr = pixels.dpr;
        this._backingW = pixels.width;
        this._backingH = pixels.height;
        this._windowWidth = info.windowWidth;
        this._windowHeight = info.windowHeight;
        const decision = reconcileSafeArea(info, viewW, viewH);
        const safe = safeAreaInCanvas(decision.safeArea, rect);
        this._safeDecision = decision;
        this._safeUsed = safe;
        this._capsuleUsed = this.capsuleInCanvas(rect);
        this._layout = layoutView(viewW, viewH, safe);
        if (!this._image && !this._atlasLoading) this.loadAtlas(canvas);
        // 原来：量完窗口只画骨架。
        // 现在：没有 p06fail 时，用 port.js 加载 domain 与 game，并画当前场景。
        // 为什么：移植入口和检查脚本走同一个 port.js。
        this.ensurePort(canvas);
        this.draw();
      });
  },

  captureDevFail(query) {
    const raw = query && query.p06fail;
    if (raw !== "node" && raw !== "context") {
      this._devFail = "";
      return;
    }
    if (this.readEnvVersion() !== "develop") {
      this._devFail = "";
      return;
    }
    this._devFail = raw;
  },

  missingText(reason) {
    return `${reason}: ${PAGE_PATH}`;
  },

  showNodeMissing() {
    if (!this._alive) return;
    const text = this.missingText(CANVAS_NODE_MISSING);
    if (this.data.canvasNodeMissing && this.data.canvasNodeMissingText === text && !this.data.showCanvas) return;
    this.setData({
      showCanvas: false,
      canvasNodeMissing: true,
      canvasNodeMissingText: text,
      canvasContextMissing: false,
      canvasContextMissingText: "",
    });
  },

  showContextMissing() {
    if (!this._alive) return;
    const text = this.missingText(CANVAS_CONTEXT_MISSING);
    if (this.data.canvasContextMissing && this.data.canvasContextMissingText === text && !this.data.showCanvas) return;
    this.setData({
      showCanvas: false,
      canvasNodeMissing: false,
      canvasNodeMissingText: "",
      canvasContextMissing: true,
      canvasContextMissingText: text,
    });
  },

  clearCanvasFallback() {
    if (!this._alive) return;
    if (this.data.showCanvas && !this.data.canvasNodeMissing && !this.data.canvasContextMissing) return;
    this.setData({
      showCanvas: true,
      canvasNodeMissing: false,
      canvasNodeMissingText: "",
      canvasContextMissing: false,
      canvasContextMissingText: "",
    });
  },

  loadAtlas(canvas) {
    // 原来：BootScene 和 warm/load.ts 用 this.load.atlas 读 png+json。
    // 现在：canvas.createImage 读包内 png，帧矩形来自同目录的 json。失败时在画布上写一行红字。
    // 为什么：P0 要有一张真实图集，但不引入 Phaser 的 Loader。静默 return 在真机上就是白屏。
    this._atlasLoading = true;
    let image = null;
    try {
      image = canvas.createImage();
    } catch (err) {
      this._atlasLoading = false;
      this._image = null;
      this._failures.atlas = atlasFailure(ATLAS_SRC);
      this.draw();
      return;
    }
    if (!image) {
      this._atlasLoading = false;
      this._image = null;
      this._failures.atlas = atlasFailure(ATLAS_SRC);
      this.draw();
      return;
    }
    this._pendingImage = image;
    image.onload = () => {
      if (!this._alive || this._pendingImage !== image) return;
      this._atlasLoading = false;
      this._image = image;
      this._failures.atlas = "";
      this.draw();
    };
    image.onerror = () => {
      if (!this._alive || this._pendingImage !== image) return;
      this._atlasLoading = false;
      this._image = null;
      this._failures.atlas = atlasFailure(ATLAS_SRC);
      this.draw();
    };
    image.src = ATLAS_SRC;
  },

  // 原来：game/audio.ts 在 WebAudio 里用 Oscillator 合成短音，并用 pointerdown/keydown 解锁。
  // 现在：左热区抬起后才用 InnerAudioContext 播放包内 wav。按下只改画面，不 play。没有合成器，也没有键盘解锁。
  // 为什么：小程序没有这个页面可依赖的 WebAudio Oscillator 路径。按下就播会把“按下高亮、抬起触发”验成开关。
  ensureAudio() {
    if (this._audio) return this._audio;
    let audio = null;
    try {
      audio = wx.createInnerAudioContext();
    } catch (err) {
      this._failures.audio = audioFailure(err && (err.errMsg || err.message));
      this.draw();
      return null;
    }
    audio.src = AUDIO_SRC;
    this._onAudioError = (err) => {
      if (!this._alive) return;
      const msg = err && (err.errMsg || err.message) ? (err.errMsg || err.message) : "unknown";
      this._failures.audio = audioFailure(msg);
      this.draw();
    };
    audio.onError(this._onAudioError);
    this._audio = audio;
    return audio;
  },

  stopAudio() {
    if (!this._audio || !this._playedOnce) return;
    this.tryCall(() => this._audio.pause());
    this.tryCall(() => this._audio.stop());
  },

  destroyAudio() {
    const audio = this._audio;
    if (!audio) return;
    this.stopAudio();
    if (this._onAudioError && typeof audio.offError === "function") {
      this.tryCall(() => audio.offError(this._onAudioError));
    }
    this.tryCall(() => audio.destroy());
    this._audio = null;
    this._onAudioError = null;
  },

  tryCall(fn) {
    try {
      fn();
    } catch (err) {
      return err;
    }
    return null;
  },

  onTouchStart(event) {
    this.onPointer("start", event);
  },

  onTouchMove(event) {
    this.onPointer("move", event);
  },

  onTouchEnd(event) {
    this.onPointer("end", event);
    this.releaseIfScreenClear(event);
  },

  onTouchCancel(event) {
    this.onPointer("cancel", event);
    this.releaseIfScreenClear(event);
  },

  // 原来：end/cancel 只把 changedTouches 交给 reducePointer。touches 缺失和空数组没有区分。
  // 现在：liveTouches 用 Array.isArray。空数组传 []，字段缺失传 null。
  //       页面兜底只在 end/cancel 之后、且 touches 是长度为 0 的数组、指针仍按下时清空并重绘一次。
  // 为什么：缺失不是“屏上没手指”。把它当成空数组会把还按着的另一指一起取消。
  //       缺失时保持 reducePointer 的旧结果，下一次 start 若带上明确的 liveTouches 再自愈。
  portPoint(type, event) {
    const touch = event && ((type === "end" || type === "cancel")
      ? event.changedTouches && event.changedTouches[0]
      : event.touches && event.touches[0]);
    if (!touch) return null;
    const left = this._canvasRect && this._canvasRect.left ? this._canvasRect.left : 0;
    const top = this._canvasRect && this._canvasRect.top ? this._canvasRect.top : 0;
    const x = typeof touch.x === "number" ? touch.x : touch.clientX - left;
    const y = typeof touch.y === "number" ? touch.y : touch.clientY - top;
    return { x, y };
  },

  onSpellInput(event) {
    const value = event && event.detail && typeof event.detail.value === "string" ? event.detail.value : "";
    // 原来：只有 pin 走 _nativeTarget，别的都写进 spell-input。建角色的名字因此打不进 hero-name。
    // 现在：pin 和 name 都按点中的那个字段写，spell 仍然固定是 spell-input。
    // 为什么：syncSpellField 不经过这个回调就会抢焦点，spell 的目标不能靠 _nativeTarget 记。
    const kind = this.data.nativeKind;
    const id = kind === "pin" || kind === "name" ? (this._nativeTarget || (kind === "pin" ? "pin-input" : "hero-name")) : "spell-input";
    const field = this._port && this._port.field ? this._port.field(id) : null;
    if (field) field.value = value;
    if (value !== this.data.spellValue) this.setData({ spellValue: value });
    this.draw();
  },

  onSpellBlur() {
    if (this.data.spellFocus) this.setData({ spellFocus: false });
  },

  // 原来：隐形输入只有 bindinput / bindblur，考试拼写题没有办法把回车交回 #spell-form。
  // 现在：键盘「完成」走 onSpellConfirm，把当前值写入 spell-input，再派发 spell-form 的 submit，最后重画。
  // 为什么：ExamBattleScene 的 submitSpelling 只听这个 submit。场景自己不会通知页面，不重画的话槽位和下一步都停在旧画面。
  onSpellConfirm() {
    if (!this._port) return;
    if (this.data.nativeKind === "pin") {
      this.draw();
      return;
    }
    // 名字的「完成」只收键盘：名字要孩子自己点「出发」才提交，不能替他把角色建了。
    if (this.data.nativeKind === "name") {
      this._nativeTarget = "";
      this.setData({ spellFocus: false, showNativeInput: false, nativeKind: "" });
      this.draw();
      return;
    }
    const field = this._port.field ? this._port.field("spell-input") : null;
    const form = this._port.field ? this._port.field("spell-form") : null;
    // 取字段里的值：bindinput 先写字段再 setData，字段永远不比 data 旧。
    const typed = field && typeof field.value === "string" ? field.value : "";
    const value = typed || this.data.spellValue || "";
    // 原来：空着点「完成」也派发 submit。考试拼写题会把这一题判错、扣血、跳到下一题。
    // 现在：没有字母就直接忽略，键盘和焦点都留在原地。
    // 为什么：空白不是答案，孩子只是先按了完成看提示。
    if (!value.trim()) return;
    if (field) field.value = value;
    if (form && typeof form.dispatch === "function") form.dispatch("submit");
    this.draw();
  },

  syncSpellField() {
    if (!this._port || !this._port.runtime || typeof this._port.runtime.active !== "function") return;
    const scene = this._port.runtime.active();
    const learnSpell = !!(scene && scene.key === "learn" && scene.phase === "spell");
    const question = scene && scene.state && scene.state.question;
    // 原来：只有学堂 phase === "spell" 才打开原生输入，考试拼写题恒为 false。
    // 现在：多一条 exam-battle + phase question + kind spelling。用 wordId 记 _spellKey，同一题不重复抢焦点。
    // 为什么：draw() 每帧都会进这里。每次都 setData({ spellFocus: true }) 会跟键盘抢焦点。别的场景仍然不开输入。
    const examSpell = !!(scene && scene.key === "exam-battle" && scene.state && scene.state.phase === "question" && question && question.kind === "spelling");
    const spell = learnSpell || examSpell;
    const form = this._port.field ? this._port.field("pin-form") : null;
    const pinOpen = !!(scene && scene.key === "profiles" && form && form.classList && form.classList.contains("open"));
    // 建角色的名字框：只有孩子点了才开键盘，表单在就留着，表单关了就收。
    // 原来：这里只认 spell 和 pin。名字输入框一开，下一帧就被 showNativeInput: false 摘掉，键盘跟着闪。
    const nameForm = this._port.field ? this._port.field("name-form") : null;
    const nameOpen = !!(scene && scene.key === "create" && nameForm && nameForm.classList && nameForm.classList.contains("open"));
    if (nameOpen && this.data.nativeKind === "name" && this._nativeTarget) {
      const nameField = this._port.field(this._nativeTarget);
      const nameValue = nameField && typeof nameField.value === "string" ? nameField.value : "";
      if (this.data.showNativeInput === true && this.data.spellValue === nameValue) return;
      this.setData({ showNativeInput: true, spellValue: nameValue, nativeKind: "name" });
      return;
    }
    if (!nameOpen && this.data.nativeKind === "name") this._nativeTarget = "";
    if (pinOpen && this.data.nativeKind === "pin" && this._nativeTarget) {
      const pinField = this._port.field(this._nativeTarget);
      const pinValue = pinField && typeof pinField.value === "string" ? pinField.value : "";
      if (this.data.showNativeInput === true && this.data.spellValue === pinValue) return;
      this.setData({ showNativeInput: true, spellValue: pinValue, nativeKind: "pin" });
      return;
    }
    if (!pinOpen && this.data.nativeKind === "pin") this._nativeTarget = "";
    const field = this._port.field ? this._port.field("spell-input") : null;
    const value = field && typeof field.value === "string" ? field.value : "";
    const nextKey = examSpell ? String(question.wordId || "") : (learnSpell ? "learn" : "");
    if (spell && nextKey !== this._spellKey) {
      this._spellKey = nextKey;
      this.setData({ spellFocus: true });
    } else if (!spell && this._spellKey) {
      this._spellKey = "";
    }
    this._wasSpell = spell;
    if (this.data.showNativeInput === spell && this.data.spellValue === value && this.data.nativeKind !== "pin") return;
    this.setData({ showNativeInput: spell, spellValue: value, nativeKind: spell ? "spell" : "" });
  },

  onPointer(type, event) {
    if (!this._alive) return;
    if (this._port) {
      const point = this.portPoint(type, event);
      this.noteSubpackage();
      // 原来：状态带只画前三条，其余只能看到一个 (+37)。
      // 现在：点状态带翻页，三条一页，把被挡住的行读出来；这一下不再交给场景。
      // 为什么：真机红字是唯一能拿到的证据，看不到的那几十行往往就是真正的原因。
      if (point && !this._subLine && pointInStatusBand(this.gameView(), this._safeUsed, point.x, point.y) && this._failureAll && this._failureAll.length > 3) {
        if (type === "end") {
          const pages = Math.ceil(this._failureAll.length / 3);
          this._failurePage = (this._failurePage + 1) % pages;
          this.draw();
        }
        return;
      }
      if (point && this._subLine && pointInStatusBand(this.gameView(), this._safeUsed, point.x, point.y)) {
        if (type === "end") this.retryStatusBand(point);
        this.noteSubpackage();
        this.draw();
        return;
      }
      if (type === "start" && point && this._port.holdHelp) {
        this._helpHold = Boolean(this._port.holdHelp(point.x, point.y, this.gameView()));
      } else if ((type === "cancel" || (type === "end" && !point)) && this._helpHold) {
        if (this._port.cancelHelp) this._port.cancelHelp();
        this._helpHold = false;
      } else if (type === "end" && this._helpHold && point) {
        if (this._port.releaseHelp) this._port.releaseHelp(point.x, point.y, this.gameView());
        this._helpHold = false;
        this.draw();
        this.syncSpellField();
        return;
      }
      const touch = point;
      if (touch && this._port.wordScroll) {
        const x = touch.x;
        const y = touch.y;
        if (type === "start") {
          this._resultsLast = { x, y };
          this._port.wordScroll("start", x, y, 0);
        } else if (type === "move" && this._resultsLast) {
          const dy = y - this._resultsLast.y;
          this._resultsLast = { x, y };
          this._port.wordScroll("move", x, y, dy);
        } else if (type === "end") {
          const scrolled = this._port.wordScroll("end", x, y, 0);
          this._resultsLast = null;
          if (!scrolled && !this._helpHold) this._port.press(x, y, this.gameView());
        } else if (type === "cancel") {
          this._port.wordScroll("end", x, y, 0);
          this._resultsLast = null;
        }
      } else if (type === "end" && point && !this._helpHold) {
        this._port.press(point.x, point.y, this.gameView());
      }
      this.draw();
      this.syncSpellField();
      return;
    }
    const before = this._pointer ? this._pointer.target : null;
    const result = reducePointer(this._pointer || createPointerState(), {
      type,
      changedTouches: event && event.changedTouches ? event.changedTouches : [],
      liveTouches: event && Array.isArray(event.touches) ? event.touches : null,
      rect: this._canvasRect,
      layout: this._layout,
    });
    this._pointer = result.state;
    if (result.pointSource) this._pointSource = result.pointSource;
    if (result.action) {
      this.applyAction(result.action);
      return;
    }
    if (before !== result.state.target) this.draw();
  },

  releaseIfScreenClear(event) {
    if (!this._alive) return;
    const touches = event && Array.isArray(event.touches) ? event.touches : null;
    if (!shouldReleasePointer(this._pointer, touches)) return;
    this._pointer = createPointerState();
    this.draw();
  },

  applyAction(action) {
    if (!this._alive || this._hidden) return;
    if (action === "play") {
      const audio = this.ensureAudio();
      if (!audio) return;
      this._failures.audio = "";
      if (this._playedOnce) this.tryCall(() => audio.stop());
      this._playedOnce = true;
      const played = this.tryCall(() => audio.play());
      if (played) {
        const msg = played.errMsg || played.message || "play failed";
        this._failures.audio = audioFailure(msg);
      }
      this.draw();
      return;
    }
    if (action === "reset") {
      this.stopAudio();
      this.draw();
    }
  },

  // 原来：页面不 require lib，骨架就是全部画面。
  // 现在：ensurePort 在画布就绪后加载 ./port.js。失败时把原因放进状态带，并继续画骨架。
  // 为什么：port.js 同时被页面和 node wechat/tools/check-page-chain.cjs 使用。
  ensurePort(canvas) {
    if (this._devFail || this._port || this._portError) return;
    try {
      const port = require("./port.js");
      this._port = port.attach(canvas, { w: this._viewW, h: this._viewH, route: "boot" });
      this.armImages(canvas);
      this.armPortLoop();
    } catch (err) {
      this._portError = String(err && err.stack ? err.stack : err && err.message ? err.message : err);
      this._failures.atlas = this._portError;
    }
  },

  // 原来：图集 JSON 进了包，PNG 没有解码入口。
  // 现在：对已打包的原图调用 canvas.createImage。没有这个接口就记一条可见失败。
  // 为什么：drawImage 需要位图。Node 里没有 createImage，不能把缺解码写成已经画出原画。
  armImages(canvas) {
    if (!this._port || typeof this._port.armImages !== "function") return;
    this._port.armImages(canvas);
  },

  armPortLoop() {
    if (this._portLoop) return;
    const tick = () => {
      if (!this._alive || !this._port) return;
      this._port.step(16);
      this.draw();
      this._portLoop = setTimeout(tick, 16);
    };
    this._portLoop = setTimeout(tick, 16);
  },

  gameView() {
    const view = { w: this._viewW, h: this._viewH };
    // 角色层要在自己的矩阵里乘回画布像素比，这里把 dpr 一起带下去。
    if (this._dpr > 0) view.dpr = this._dpr;
    const safe = this._safeUsed;
    const capsule = this._capsuleUsed;
    if (safe && safe.right > safe.left && safe.bottom > safe.top) view.safe = safe;
    if (capsule && capsule.right > capsule.left && capsule.bottom > capsule.top) view.capsule = capsule;
    return view;
  },

  capsuleInCanvas(rect) {
    let button = null;
    try {
      button = wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect();
    } catch (err) {
      button = null;
    }
    if (!button || typeof button.left !== "number" || typeof button.top !== "number" || typeof button.right !== "number" || typeof button.bottom !== "number") return null;
    if (!(button.right > button.left) || !(button.bottom > button.top)) return null;
    const left = rect && typeof rect.left === "number" ? rect.left : 0;
    const top = rect && typeof rect.top === "number" ? rect.top : 0;
    return {
      left: button.left - left,
      top: button.top - top,
      right: button.right - left,
      bottom: button.bottom - top,
    };
  },

  readEnvVersion() {
    try {
      const account = wx.getAccountInfoSync();
      const env = account && account.miniProgram && account.miniProgram.envVersion;
      return typeof env === "string" ? env : "";
    } catch (err) {
      return "";
    }
  },

  // 取三条横带（大约在面板、列表、按钮的高度），数一数有多少像素不是页面底色 #143d2c。
  // 这是唯一能证明「美术到底有没有落进画布」的直接证据；代价是每 30 帧三次 1 像素高的读回。
  sampleInk(ctx) {
    this._inkTick = (this._inkTick || 0) + 1;
    if (this._inkTick % 30 !== 1 && this._inkLast) return this._inkLast;
    if (typeof ctx.getImageData !== "function") return "no-read";
    try {
      const w = Math.max(1, Math.round(this._backingW || this._viewW));
      const h = Math.max(1, Math.round(this._backingH || this._viewH));
      const width = Math.min(w, 1024);
      let total = 0;
      let ink = 0;
      for (const ratio of [0.3, 0.55, 0.8]) {
        const y = Math.min(h - 1, Math.max(0, Math.round(h * ratio)));
        const data = ctx.getImageData(0, y, width, 1).data;
        for (let at = 0; at < data.length; at += 4) {
          total += 1;
          if (Math.abs(data[at] - 0x14) > 10 || Math.abs(data[at + 1] - 0x3d) > 10 || Math.abs(data[at + 2] - 0x2c) > 10) ink += 1;
        }
      }
      this._inkLast = `${ink}/${total}`;
      return this._inkLast;
    } catch (err) {
      this._inkLast = "read-fail";
      return this._inkLast;
    }
  },

  draw() {
    if (!this._alive || !this._ctx || !(this._viewW > 0) || !(this._viewH > 0)) return;
    const ctx = this._ctx;
    const dpr = this._dpr > 0 ? this._dpr : 1;
    const layout = this._layout;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this._viewW, this._viewH);
    ctx.fillStyle = "#143d2c";
    ctx.fillRect(0, 0, this._viewW, this._viewH);
    if (this._port) {
      this.noteSubpackage();
      // draw 每帧清零「本帧画了几张图」，failed / error 保持累计，抛错只记第一条。
      const frameStats = globalThis.__LEXI_PAINT_STATS__;
      if (frameStats) frameStats.drawn = 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const shown = this._port.paint(ctx, this.gameView());
      // 每 30 帧量一次「画面里到底有没有非背景像素」。drawImage 在安卓上可能被静默忽略，
      // 只有回到像素才能区分「没发绘制命令」和「发了但没落到画布上」。
      this._inkNote = this.sampleInk(ctx);
      // 记下这一帧的热区，自动化验证和后面的触摸回归都用它，不用猜坐标。
      this._shown = shown || this._shown;
      const failures = this._port.runtime && this._port.runtime.failures;
      if (failures && failures.length) {
        const audio = failures.find((item) => String(item).includes("word audio"));
        // 原来：只 paint 第一条非音频失败，后面的全被挡住。
        // 现在：非音频失败整张表留在 _failureAll，状态带每次画三条，点状态带翻页；字体失败只在没别的失败时才占位。
        // 为什么：诊断缺图时真正的 `image decode failed: …` 常排在后面，只看前三条等于看不见它。
        const others = failures.filter((item) => !String(item).includes("word audio"));
        const real = others.filter((item) => !String(item).startsWith("font:"));
        const list = (real.length ? real : others).map((item) => String(item));
        if (audio) this._failures.audio = String(audio);
        this._failureAll = list;
        const per = 3;
        const pages = Math.max(1, Math.ceil(list.length / per));
        if (!(this._failurePage >= 0 && this._failurePage < pages)) this._failurePage = 0;
        const shown = list.slice(this._failurePage * per, this._failurePage * per + per);
        const rest = list.length - (this._failurePage * per + shown.length);
        let text = shown.join("\n");
        if (pages > 1) text += `\n(${this._failurePage + 1}/${pages}) 点状态带翻页`;
        else if (rest > 0) text += `\n(+${rest})`;
        this._failures.atlas = text;
      }
      this.paintStatus(ctx, dpr);
      this.syncSpellField();
      return;
    }
    if (this._viewH > this._viewW) this.paintPortraitHint(ctx, dpr, layout);
    if (layout) {
      ctx.fillStyle = "#fff6e4";
      ctx.fillRect(layout.offsetX, layout.offsetY, DESIGN_W * layout.scale, DESIGN_H * layout.scale);
      ctx.setTransform(dpr * layout.scale, 0, 0, dpr * layout.scale, dpr * layout.offsetX, dpr * layout.offsetY);
      ctx.fillStyle = "#17352a";
      ctx.textBaseline = "top";
      ctx.font = `${layout.title.size}px sans-serif`;
      ctx.fillText("词境练习家", layout.title.x, layout.title.y);
      const names = paintedFrameNames(this._pointer && this._pointer.target);
      this.paintHit(ctx, layout.hits.play, names.play, names.play === "btn_down" ? "#8c3a28" : "#c4533a", false);
      this.paintHit(ctx, layout.hits.reset, names.reset, "#1f7a4d", this._pointer && this._pointer.target === "reset");
    }
    this.paintStatus(ctx, dpr);
  },

  // 原来：竖屏误入时只把 1280×800 缩成中间一条，没有任何提示（P0.6 要求有提示）。
  // 现在：在上下留白里居中画一句 16px 提示，不改版面、不删内容。留白不足 40px 时退到顶部 24。
  // 为什么：这台机器没有真机，横屏是否生效未验证；至少误入竖屏时不能只有一条细画面。
  paintPortraitHint(ctx, dpr, layout) {
    const band = layout ? layout.offsetY : this._viewH * 0.1;
    const y = band > 40 ? band / 2 - 10 : 24;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = "top";
    ctx.font = "16px sans-serif";
    ctx.fillStyle = "#fff6e4";
    const text = "请转到横屏。";
    const width = ctx.measureText(text).width;
    ctx.fillText(text, (this._viewW - width) / 2, y);
  },

  paintHit(ctx, rect, frameName, fallback, dim) {
    const frame = frameOf(frameName);
    if (this._image && frame) {
      ctx.drawImage(this._image, frame.x, frame.y, frame.w, frame.h, rect.x, rect.y, rect.w, rect.h);
    } else {
      ctx.fillStyle = fallback;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
    if (dim) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
  },

  // 原来：canvas、图集、音频失败都是静默 return，正式版和开发版都没有画面上的原因。
  // 现在：图集和音频失败合成画布上的一行红字。调试行只在 envVersion 不是 release 时再画一行。
  //       读不到 envVersion 时不当成 release，调试行仍画。失败行用窗口逻辑像素，不乘设计 scale。
  // 为什么：真机白屏时控制台不一定看得到。正式版不把窗口尺寸和安全区画出来，但失败原因要留下。
  //       canvas node / context 缺失不走这里。需要复核，它不是 canvas 绘制。
  //       失败行和调试行从 safe.left+12、safe.top+8 起画，骨架标题在这条带下面。
  paintStatus(ctx, dpr) {
    // 页面切换期间不画状态带：红字和调试行也是画在游戏页画布上的，会跟着整屏一起滑进来。
    const ensure = globalThis.__LEXI_ENSURE_PACKS__;
    if (ensure && typeof ensure.quiet === "function" && ensure.quiet()) return;
    const failure = this._subLine || joinFailureLine(this._failures && this._failures.atlas, this._failures && this._failures.audio);
    const debug = showsDebugLine(this.readEnvVersion());
    if (!failure && !debug) return;
    const safe = this._safeUsed || { left: 0, top: 0, right: 0, bottom: 0 };
    const band = statusBoxes(safe);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = "top";
    let y = band.failure.y;
    if (failure) {
      ctx.fillStyle = "#ff5c5c";
      ctx.font = `${band.failure.font}px sans-serif`;
      // 失败行可能有多条（见 draw()）。每条占一行，供诊断时直接读出真正被挡住的那条。
      const lines = String(failure).split("\n").filter((line) => line.length > 0);
      for (let index = 0; index < lines.length; index += 1) {
        ctx.fillText(lines[index], band.failure.x, y);
        y += band.failure.h;
      }
    }
    if (!debug) return;
    const names = paintedFrameNames(this._pointer && this._pointer.target);
    const layout = this._layout;
    const line = formatDebugLine({
      windowWidth: this._windowWidth,
      windowHeight: this._windowHeight,
      dpr: this._dpr,
      backingWidth: this._backingW,
      backingHeight: this._backingH,
      scale: layout ? layout.scale : NaN,
      offsetX: layout ? layout.offsetX : NaN,
      offsetY: layout ? layout.offsetY : NaN,
      safeLeft: safe.left,
      safeTop: safe.top,
      safeRight: safe.right,
      safeBottom: safe.bottom,
      frames: `play=${names.play} reset=${names.reset}`,
      safeNote: safeAreaDebugNote(this._safeDecision),
      rectLeft: this._canvasRect && this._canvasRect.known ? this._canvasRect.left : NaN,
      rectTop: this._canvasRect && this._canvasRect.known ? this._canvasRect.top : NaN,
      pointSource: this._pointSource,
    });
    ctx.fillStyle = "#d7ecff";
    ctx.font = `${band.debug.font}px sans-serif`;
    ctx.fillText(line, band.debug.x, y);
    // 真机美术的诊断行。放在调试行下面，因为 fillText 在真机上是通的（红字状态带已经证明）。
    // img=已解码位图/本帧要的图数，d=解码中/排队数，dr=本帧画成功的图数，in=非底色像素，
    // f=drawImage 抛错数，tex=场景里注册的图集数，fs=启动包文件已在设备上的张数，req=本帧原始请求数。
    // 为什么要 tex 和 req：img=0 有两种完全不同的原因 —— 图集文本没读进来（tex=0，没有帧名可查），
    // 或者帧名有但位图解码失败（tex>0 且 req>0）。只看 img 一个数是分不开的。
    const bitmaps = globalThis.__LEXI_IMAGE_BITMAPS__ || {};
    const requests = globalThis.__LEXI_IMAGE_REQUESTS__ || [];
    const stats = globalThis.__LEXI_PAINT_STATS__ || null;
    const decode = globalThis.__LEXI_DECODE__ || null;
    const fsProbe = globalThis.__LEXI_FS__ || null;
    const tex = typeof globalThis.__LEXI_TEX__ === "number" ? globalThis.__LEXI_TEX__ : "-";
    const req = typeof globalThis.__LEXI_REQ__ === "number" ? globalThis.__LEXI_REQ__ : "-";
    const loadSub = typeof wx !== "undefined" && wx ? typeof wx.loadSubpackage : "no-wx";
    const paintErr = stats && stats.error ? String(stats.error).slice(0, 28) : "-";
    const imgErr = globalThis.__LEXI_IMAGE_ERROR__ || globalThis.__LEXI_IMAGE_ERROR_EXTRA__ || "";
    const art = `img=${Object.keys(bitmaps).length}/${requests.length} d=${decode ? decode.live : "-"}/${decode ? decode.queued : "-"} dr=${stats ? stats.drawn : "-"} in=${this._inkNote || "-"} f=${stats ? stats.failed : "-"} tex=${tex} fs=${fsProbe ? `${fsProbe.ok}/${fsProbe.total}` : "-"} req=${req} ls=${loadSub === "function" ? "f" : loadSub === "undefined" ? "u" : String(loadSub)} e=${paintErr}`;
    ctx.fillStyle = "#9fd9b8";
    ctx.font = `${band.debug.font}px sans-serif`;
    ctx.fillText(art, band.debug.x, y + band.debug.h);
    // 第三条只放图片错误原文，避免和上面挤在一行被画布右边缘裁掉。
    if (imgErr) {
      ctx.fillStyle = "#ffd58a";
      ctx.fillText(`ie=${imgErr}${fsProbe && fsProbe.missing && fsProbe.missing.length ? ` miss=${fsProbe.missing.join(",")}` : ""}`, band.debug.x, y + band.debug.h * 2);
    }
    // 第四条：分包下载走的是哪条通道。
    // ch= 这台设备上有哪些通道（L loadSubpackage / P preloadSubpackage / A require.async / N 占位页），
    // pc= 每个包最后走了哪条通道、几次。载入画面能不能一直留在屏幕上，取决于这里出不出现 page。
    const ensurePacks = globalThis.__LEXI_ENSURE_PACKS__;
    if (ensurePacks && typeof ensurePacks.channels === "function") {
      const ch = ensurePacks.channels();
      const vc = typeof ensurePacks.viaCount === "function" ? ensurePacks.viaCount() : {};
      const marks = `${ch.load ? "L" : "-"}${ch.preload ? "P" : "-"}${ch.async ? "A" : "-"}${ch.page ? "N" : "-"}`;
      const counts = Object.keys(vc).map((key) => `${key}:${vc[key]}`).join(",") || "-";
      ctx.fillStyle = "#bfe6ff";
      ctx.fillText(`ch=${marks} pc=${counts}`, band.debug.x, y + band.debug.h * 3);
    }
  },
});
