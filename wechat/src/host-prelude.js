/**
 * 小程序 appservice 的兼容前置。
 *
 * 原来：install-host.ts 在 globalThis 上补 document / localStorage / crypto，浏览器和 Node 里都管用。
 * 现在：这份文件被 vite 当成 banner 拼在 lib 的模块作用域最前面，用 var 声明同名的浏览器全局，
 *      真正被 lib 内部（包括 src/ 里 90 多处 document.getElementById）解析到的是这里的对象。
 * 为什么：微信 appservice 里 globalThis.document / window / location 是惰性 getter，取到 undefined，
 *       而且属性不可配置，替换不掉；裸标识符 document 也一直是 undefined。
 *       函数作用域里的 var 能遮蔽全局，这是不改 src 又能补 DOM 的唯一办法。
 *
 * 这些对象都挂在 globalThis.__LEXI_HOST__ 上，成员由 src/install-host.ts 填。
 * 这里只保证“对象存在、形状可用”，不实现具体行为，避免和 install-host 抢同一份逻辑。
 */
var __lexiHost = globalThis.__LEXI_HOST__ || (globalThis.__LEXI_HOST__ = {});

var document = __lexiHost.document || (__lexiHost.document = {});

var location = __lexiHost.location || (__lexiHost.location = {
  protocol: "https:",
  search: "",
  hash: "",
  href: "https://local/",
  host: "local",
});

var localStorage = __lexiHost.localStorage || (__lexiHost.localStorage = {});
var sessionStorage = __lexiHost.sessionStorage || (__lexiHost.sessionStorage = {});
var crypto = __lexiHost.crypto || (__lexiHost.crypto = {});
var navigator = __lexiHost.navigator || (__lexiHost.navigator = {
  userAgent: "wechat-miniprogram",
  platform: "wechat",
  language: "zh-CN",
  languages: ["zh-CN"],
  onLine: true,
});

var window = __lexiHost.window || (__lexiHost.window = {
  devicePixelRatio: 1,
  innerWidth: 0,
  innerHeight: 0,
  setTimeout: function (fn, ms) {
    return globalThis.setTimeout(fn, ms);
  },
  clearTimeout: function (id) {
    return globalThis.clearTimeout(id);
  },
  setInterval: function (fn, ms) {
    return globalThis.setInterval(fn, ms);
  },
  clearInterval: function (id) {
    return globalThis.clearInterval(id);
  },
  requestAnimationFrame: function (fn) {
    return globalThis.setTimeout(function () {
      fn(Date.now());
    }, 16);
  },
  cancelAnimationFrame: function (id) {
    return globalThis.clearTimeout(id);
  },
  performance: globalThis.performance || { now: function () { return Date.now(); } },
});

window.location = location;
window.document = document;

/**
 * 原来：ReviewScene / battle-shot / dev-mode 直接 `new URLSearchParams(...)`，titles.ts 直接 `structuredClone`，
 *       present.ts 直接 `new Event(...)`。浏览器和 Node 里都有，微信 appservice 里一个都没有（实测 typeof 全是 undefined）。
 * 现在：只往 __LEXI_HOST__ 上挂三个实现，**不新增 var**。install-host 末尾的桥会照 Object.entries 把它们
 *       写进 globalThis，lib 里的裸标识符顺全局链就拿到了。
 * 为什么：复习桌进不去就是 `URLSearchParams is not defined` —— create() 抛错，画面停在村子的旧帧，
 *       场景 key 却是 review，只看 key 会以为已经进了复习桌。
 * 为什么不用 var：本文件顶部的 var 链已经被压缩器并成一条了，再加 var 会让整包启动时报 `e is not a function`。
 *       写在这里是因为这些值必须是「install-host 跑之前就存在」，否则 initialize 顺序又得靠人记。
 */
__lexiHost.URLSearchParams = __lexiHost.URLSearchParams || (function () {
  function decode(text) {
    return decodeURIComponent(String(text).replace(/\+/g, " "));
  }
  function Params(init) {
    this.list = [];
    if (typeof init === "string") {
      var body = init.charAt(0) === "?" ? init.slice(1) : init;
      var pairs = body ? body.split("&") : [];
      for (var index = 0; index < pairs.length; index += 1) {
        var pair = pairs[index];
        if (!pair) continue;
        var at = pair.indexOf("=");
        if (at < 0) this.list.push([decode(pair), ""]);
        else this.list.push([decode(pair.slice(0, at)), decode(pair.slice(at + 1))]);
      }
    } else if (init && typeof init === "object") {
      for (var key in init) {
        if (Object.prototype.hasOwnProperty.call(init, key)) this.list.push([String(key), String(init[key])]);
      }
    }
  }
  Params.prototype.append = function (name, value) {
    this.list.push([String(name), String(value)]);
  };
  Params.prototype.set = function (name, value) {
    var kept = [];
    for (var index = 0; index < this.list.length; index += 1) {
      if (this.list[index][0] !== String(name)) kept.push(this.list[index]);
    }
    kept.push([String(name), String(value)]);
    this.list = kept;
  };
  Params.prototype.get = function (name) {
    for (var index = 0; index < this.list.length; index += 1) {
      if (this.list[index][0] === String(name)) return this.list[index][1];
    }
    return null;
  };
  Params.prototype.getAll = function (name) {
    var out = [];
    for (var index = 0; index < this.list.length; index += 1) {
      if (this.list[index][0] === String(name)) out.push(this.list[index][1]);
    }
    return out;
  };
  Params.prototype.has = function (name) {
    return this.get(name) !== null;
  };
  Params.prototype.delete = function (name) {
    var kept = [];
    for (var index = 0; index < this.list.length; index += 1) {
      if (this.list[index][0] !== String(name)) kept.push(this.list[index]);
    }
    this.list = kept;
  };
  Params.prototype.forEach = function (fn) {
    for (var index = 0; index < this.list.length; index += 1) fn(this.list[index][1], this.list[index][0], this);
  };
  Params.prototype.toString = function () {
    var out = [];
    for (var index = 0; index < this.list.length; index += 1) {
      out.push(encodeURIComponent(this.list[index][0]) + "=" + encodeURIComponent(this.list[index][1]));
    }
    return out.join("&");
  };
  return Params;
})();

__lexiHost.structuredClone = __lexiHost.structuredClone || function clone(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    var list = [];
    for (var index = 0; index < value.length; index += 1) list.push(clone(value[index]));
    return list;
  }
  var out = {};
  for (var key in value) {
    if (Object.prototype.hasOwnProperty.call(value, key)) out[key] = clone(value[key]);
  }
  return out;
};

__lexiHost.Event = __lexiHost.Event || (function () {
  function HostEvent(type, init) {
    this.type = String(type);
    this.bubbles = Boolean(init && init.bubbles);
    this.cancelable = Boolean(init && init.cancelable);
    this.defaultPrevented = false;
    this.target = null;
    this.currentTarget = null;
    this.detail = init && init.detail;
  }
  HostEvent.prototype.preventDefault = function () {
    if (this.cancelable) this.defaultPrevented = true;
  };
  HostEvent.prototype.stopPropagation = function () {};
  HostEvent.prototype.stopImmediatePropagation = function () {};
  return HostEvent;
})();

