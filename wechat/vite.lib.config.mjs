import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { aliasPlatform } from "./tools/alias-platform.mjs";
import { rewriteImportMeta } from "./tools/rewrite-import-meta.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * 原来：install-host 只在 globalThis 上补浏览器全局。
 * 现在：把 src/host-prelude.js 当成 banner 拼到 CJS 顶部，用 var 遮蔽 document/window/localStorage/crypto。
 * 为什么：小程序 appservice 的裸标识符 document 永远是 undefined，globalThis 上的同名属性又不可配置；
 *        只有模块作用域里的 var 能改掉 lib 内部（含 src/）看到的那个名字。
 */
function hostPrelude() {
  const file = path.join(root, "wechat/src/host-prelude.js");
  const banner = fs.readFileSync(file, "utf8");
  return {
    name: "wechat-host-prelude",
    enforce: "post",
    renderChunk(code) {
      return { code: `${banner}\n${code}`, map: null };
    },
  };
}

/**
 * 原来：根 vite 配置打网页包。
 * 现在：只从 wechat 配置打两份 CJS，不改根 package.json。
 * 为什么：catalog.ts 的 import.meta.glob 和 chapter-plan 的 import.meta.url 要由 Vite 处理，tsc 单独编不过，也不能改那两个源文件。
 */
const which = process.env.WECHAT_ENTRY === "game" ? "game" : "domain";
const entry = which === "game"
  ? { "game.cjs": path.join(root, "wechat/src/entry-game.ts") }
  : { "domain.cjs": path.join(root, "wechat/src/entry-domain.ts") };

export default defineConfig({
  publicDir: false,
  resolve: {
    alias: {
      phaser: path.join(root, "wechat/engine/phaser-shim.ts"),
    },
  },
  plugins: [hostPrelude(), rewriteImportMeta(), aliasPlatform(root)],
  build: {
    lib: {
      entry,
      formats: ["cjs"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    outDir: path.join(root, "wechat/lib"),
    emptyOutDir: which === "domain",
    copyPublicDir: false,
    sourcemap: false,
    // 原来：任务写 minify esbuild。现在：仓库没有单独安装 esbuild，Vite 8 默认用 oxc。
    // 为什么：不能新增依赖。web 的 npm run build 同样不经过独立的 esbuild 包。
    // 另外：WECHAT_MINIFY=false 时保留可读堆栈，只用于小程序运行时排错，产物不提交。
    // 关键：host-prelude 用 var 遮蔽浏览器全局，压缩器一旦把这些名字改成 e / t，遮蔽就失效，
    //       页面在 appservice 里立刻白屏（document 变回 undefined）。所以这些名字必须 reserve。
    //       performance / TextEncoder / TextDecoder 同理：真机上没有这三个全局，名字被改掉就等于没补，
    //       BootScene 会在 start("profiles") 之前抛 ReferenceError，永远进不了「先选角色」。
    minify: false,
    target: "es2019",
    assetsInlineLimit: 100_000_000,
    rolldownOptions: {
      output: {
        entryFileNames: "[name].js",
        minify: process.env.WECHAT_MINIFY === "false"
          ? false
          : {
              compress: process.env.WECHAT_COMPRESS !== "false",
              mangle: process.env.WECHAT_MANGLE === "false"
                ? false
                : {
                    reserved: ["document", "window", "location", "navigator", "localStorage", "sessionStorage", "crypto", "performance", "TextEncoder", "TextDecoder", "wx"],
                  },
              codegen: true,
            },
      },
    },
  },
});
