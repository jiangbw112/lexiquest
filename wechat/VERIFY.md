# 词境练习家 · 全量移植验收材料

- 分支 / 提交：`cursor/wechat-full-port`。提交号以本文件所在提交为准。
- 环境：Linux 6.12.113+，Node v22.23.4，npm 10.9.9。微信开发者工具未安装。基础库未从运行时读取。模拟器机型未读取。真机未连接。
- 结论：未通过。开发者工具、真机、主包体积、场景重排、词音频、字体加载和 `host-copy` 都没有完成。
- 续修后的结论仍是未通过。页面链、词表、战斗到结算、逻辑像素和磁盘分包口径有新的实测，见文末「续修」。开发者工具和真机仍待授权验证。

下面的旧节都是历史，不是当前状态。首轮「逐项结果」「体积」停在 `1226b89` 之前。`续修（父提交 1226b89 之后）` 停在 `ec88639`。`上一轮（父提交 ec88639，head 0ea60bd）` 停在 `0ea60bd`。`上一轮（父提交 0ea60bd，head 068d837）` 停在 `068d837`。`上一轮（head cc0287e）` 停在 `cc0287e`。`上一轮（父提交 cc0287e，head 7a2456e）` 停在 `7a2456e`。`上一轮（父提交 7a2456e 之后）` 停在 `85414ea`。`上一轮（父提交 85414ea 之后）` 停在 `60fa631`。`上一轮（父提交 60fa631 之后）` 停在 `42ebeaf`。`上一轮（父提交 42ebeaf 之后）` 停在 `861dd0e`。`上一轮（父提交 861dd0e 之后）` 停在 `898fe28`。`上一轮（父提交 898fe28 之后）` 停在 `8dedffb`。当前只看文末「当前（父提交 8dedffb 之后）」。

## 逐项结果（历史，首轮）

| 项 | 结论 | 证据 | 来源 | 复现命令 |
|---|---|---|---|---|
| W0 vitest | 通过 | evidence/w0-vitest.log，复跑 evidence/w11-vitest.log | Node | `npx vitest run` |
| W0 web build | 通过 | evidence/w0-npm-build.log，复跑 evidence/w11-npm-build.log | Node | `npm run build` |
| W1 图集与调试行 | 通过 | evidence/w1-atlas-rerun.log，evidence/w1-debug-line-rerun.log | Node | `node wechat/tools/check-atlas-match.cjs` |
| W1 状态条字宽 | 未验证 | evidence/w1-status-band.json | 浏览器 | `node wechat/tools/check-status-band.cjs` |
| W1 异常回退可见 | 未验证 | 无新截图 | 无 | `?p06fail=node` 需要开发者工具 |
| W2 两个 CJS 产物 | 未完成 | evidence/w2-build.log | Node | `node wechat/tools/build-lib.mjs` |
| W2 词表 863 与断行 | 通过 | evidence/w2-catalog.log | Node | 见日志里的 `wrapCjkText` |
| W3 文本、九宫格、命中、深度 | 通过 | evidence/w3-engine.log | Node | `node wechat/tools/check-engine.cjs` |
| W3 微信画布出帧 | 未验证 | 无 | 无 | 需要开发者工具 |
| W4 缓动与计时器 | 通过 | evidence/w4-anims.log | Node | `node wechat/tools/check-anims.cjs` |
| W5 存储上限 | 通过 | evidence/w5-storage.log | Node | `node wechat/tools/check-storage.cjs` |
| W5 PIN 100000 次 | 通过 | evidence/w5-pin.log | Node | `node wechat/tools/check-pin.cjs` |
| W5 UUID | 通过 | evidence/w5-uuid.log | Node | `node wechat/tools/check-uuid.cjs` |
| W5 字体、朗读、生命周期 | 未完成 | 无调用记录 | 无 | 缺 TTF、缺 mp3、无 wx |
| W6 四档缩放数字 | 通过 | evidence/w6-layout.log | Node | `node wechat/tools/check-layout.cjs` |
| W6 场景重排到 14px | 未完成 | evidence/w6-layout.log | Node | 844×390 上 18px 设计字约为 8.78 |
| W6 输入法 | 未验证 | pages/game/index.wxml | 无 | 原生 input 默认不显示 |
| W7 四个场景进入 | 未完成 | evidence/w7-scene-smoke.log | Node | `node wechat/tools/scene-smoke.cjs` |
| W7 像素差 | 已拍、已比；只能当基线，不能当门槛 | evidence/w7/pixel-diff.json、evidence/w7/pixel-diff-profiles-844x390.png | Chrome（网页）+ 开发者工具截图（小程序） | `npm run build && node wechat/tools/visual-diff.mjs` |
| W8 其余场景 | 未完成 | evidence/w7-scene-smoke.json | Node | 多个场景 `create()` 后节点数为 0 |
| W9 存档往返 | 通过 | evidence/w9-save.log | Node | `node wechat/tools/check-save.cjs` |
| W9 微信文案分支 | 未完成 | src/domain/host-copy.ts 未改 | 无 | 不能改 src |
| W10 磁盘体积 | 失败 | evidence/w10-size.log | 文件系统 | `node wechat/tools/size-report.cjs` 退出码 2 |
| W10 开发者工具包体 | 未验证 | 无 | 无 | 需要本机开发者工具 |
| W11 开发者工具编译 | 未验证 | 无 | 无 | 需要本机开发者工具 |
| W11 真机 | 待本机确认 | wechat/P6.md | 无 | 需要本机批准 |

`check-status-band.cjs` 的数字来自本机 Chrome，不是微信。W1 不作为微信验收通过。

## 体积

| 包 | 字节 | 说明 |
|---|---|---|
| wechat 目录 | 1352870 | 磁盘。不是开发者工具主包。 |
| wechat/lib | 1088806 | domain.cjs.js 251052，game.cjs.js 837754。 |
| public | 33613886 | 现有网页资源。未裁切，未分包。 |
| 合计 | 34967173 | 超过 20MB。退出码 2。 |
| 开发者工具主包 | 未验证 | 不能用磁盘数字代替。 |
| 分包 | 无 | 没有按测量结果拆包。 |

## 未验证项与原因

- 开发者工具、基础库、模拟器窗口、`wx.getWindowInfo`、`wx.getPerformance`、真机输入法和真机存档都没有跑。云端 Node 和合成尺寸不能代替。
- 场景复杂画面只做了 `create()`。战斗、衣柜、地图、结局没有交互证据。
- 词音频为 0。字体仍是 woff2。没有调用 `wx.loadFontFace`。
- `host-copy` 没有微信分支，因为那要改 `src/domain/host-copy.ts`。
- 构建日志有 `EMPTY_IMPORT_META`。`ensureChapterPlan` 在 CJS 里不能再靠 `import.meta.url` 读 JSON。

## 与 web 版的已知差异

- 小程序入口仍画 P0.6 骨架。`lib/game.cjs.js` 没有在页面加载时执行，避免没有画布循环时替换已经核对过的骨架。
- 世界层缩放公式还在。UI 逻辑像素常量是 16 / 44 / 8。场景里的设计字号没有改成逻辑像素。
- 文本宽度在没有画布时用 ASCII 0.55em、汉字 1em。有 `document` 画布时才用 `measureText`。
- `setScrollFactor` 只记录数值。战斗场景没有滚动相机。
- 缺图写入 `game.failures`，不记成加载成功。
- 存档检查用内存 `localStorage`。微信存储上限按文档是单 key 1MB、总计 10MB，本机没有调用 `wx.setStorageSync`。

## 续修（历史，父提交 1226b89 之后，停在 ec88639）

上一节保持原样。下面是那一轮普通追加提交的实测，不是当前状态。全部门未过：开发者工具和真机仍是待授权验证。

### 实做

| 项 | 证据 | 来源 | 复现命令 |
|---|---|---|---|
| 页面入口加载 port，port 再加载 domain 与 game | `pages/game/index.js` 含 `require("./port.js")`。`evidence/w7-page-chain.log` | Node | `node wechat/tools/check-page-chain.cjs` |
| 词表 863，构建无 `import.meta` | `evidence/w2-rebuild.log` 无 `EMPTY_IMPORT_META`。两个产物里 `import.meta` 出现 0 次 | Node | `node wechat/tools/build-lib.mjs` |
| 默认 boot 进入档案页 | 日志 `scene boot active profiles nodes 25 texts 8` | Node | 同上 |
| 学习四档字号、热区、间距 | 844×390、667×375、915×412、1024×768 都是 font 14、hit 44、gap 8 | Node | 同上 |
| 战斗不是 0 节点 | `battle texts 13 hits 6 font 14`。文案含学习者、林缘小径、1 攻击 | Node | 同上 |
| 点击走到结算，并写入胜场 | `results texts 32 font 14 hit 44 gap 8 battles 1/0` | Node | 同上 |
| 微信文案走适配层 | 家长说明含「小程序数据」。`src/domain/host-copy.ts` 未改 | Node | 同上 |
| 世界层仍是 8.78，UI 字号映射是 16 | `evidence/w6-layout-rerun.log`：`world layer design 18 scales to 8.78; UI map is 16` | Node | `node wechat/tools/check-layout.cjs` |
| 可分发磁盘字节 | `evidence/w10-size-rerun.log`：packed 1084640，lib 932706（domain 251052，game 681654） | 文件系统 | `node wechat/tools/size-report.cjs` |
| 桌面基线 | vitest 637 passed / 1 skipped。web boot 3162002 | Node，网页构建 | `npx vitest run`；`npm run build` |
| p05 | `evidence/w11-p05-rerun.log`：checks 452。engine 断言仍是「目录必须在」 | Node | `node wechat/p05-check.cjs` |

### 场景矩阵

`evidence/w8-chain.json`。来源是 Node 通过 `pages/game/port.js`。

| 启动 | 实际场景 | 节点 | 文本 | 说明 |
|---|---|---|---|---|
| boot | profiles | 25 | 8 | 页面默认路由。约 50ms 后进入档案 |
| profiles | profiles | 25 | 8 | 有文案 |
| title | title | 41 | 4 | 有文案 |
| grades | grades | 52 | 10 | 有文案 |
| create（无年级） | grades | 52 | 10 | 游戏自己的重定向 |
| create（G3） | create | 52 | 27 | 起名页 |
| overworld | overworld | 50 | 13 | 有文案 |
| learn | learn | 94 | 25 | 有文案 |
| stages | stages | 66 | 20 | 有文案 |
| battle | battle | 战斗 13 条文本 | 13 | 带关卡数据 |
| battle-results | battle-results | 结算 32 条文本 | 32 | 由点击战斗得到，胜场 1 |
| collection | collection | 11 | 4 | 空册文案 |
| review | review | 11 | 4 | 空复习桌文案 |
| skills | skills | 60 | 17 | 有文案 |
| wardrobe | wardrobe | 51 | 17 | 有文案 |
| ending | ending | 35 | 9 | 有文案 |
| duel | duel | 19 | 6 | 有文案 |
| guide | guide | 10 | 3 | 家长密码说明 |
| exam-battle（无 id） | stages | 66 | 20 | 游戏自己的重定向 |
| exam-battle（exam_g3_s1_mid） | exam-battle | 5 | 4 | 文案是「先打败前面的章节守护者」和「回地图」 |

### 未完成

- 词 mp3：863 条路径 `assets/audio/words/<id>.mp3`，存在 0。清单 `evidence/w10-resource-gap.json`（114360 字节）。没有生成音频。
- 字体：public 里 12 个 woff2。包内字体文件 0。没有转换成 TTF/WOFF，也没有调用 `wx.loadFontFace`。
- 图：public 图片 297。包内图片只有 `assets/atlas/skeleton-atlas.png`（383 字节，P0.6 骨架）。温色图集 PNG 和 webp 不在小程序包里。13 份图集 JSON 在 `wechat/assets/atlas-json/index.js`。
- 没有新增分包页。磁盘可分发树低于 2MB，所以没有为了过 2MB 去拆包。
- `visual-diff` 现在有对照图了（2026-12-04，见文末「web 像素差」）。整屏差 83.5%，差在版式；包里那批图与网页原图逐字节一致。这一项到此为止不再标「未验证」，但也不能当移植门槛。

### 真实 IDE 待验

- 开发者工具编译、上传体积、`wx.getWindowInfo`、`wx.getPerformance`、真机输入法、真机 `wx.setStorageSync`、`wx.loadFontFace` 成功回调、手机截图。
- 上表的 1084640 字节是按 `project.config.json` 的 `packOptions.ignore` 数的磁盘文件。它不是开发者工具主包。public 的 33613886 字节已排除，不能当成已分包。

### 体积（这一轮）

| 包 | 字节 | 说明 |
|---|---|---|
| packed | 1084640 | ignore 之后的 wechat 文件。低于 2MB。IDE 未验证 |
| lib | 932706 | domain.cjs.js 251052，game.cjs.js 681654 |
| public | 33613886 | 排除，未打进小程序 |
| 词 mp3 | 0 | 包内和 public 都是 0 |
| 字体文件 | 0 | 包内。public 仍是 12 个 woff2 |

## 上一轮（父提交 ec88639，head 0ea60bd）

门禁：未通过。开发者工具、真机、`wx.loadFontFace` 成功回调、词 mp3、以及和原画面重合的重排都没有完成。下面这张表是当前唯一状态。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 用户链 | 新建角色、三年级、原生输入「小林」、学堂听一听、选出「n. 树」、对战里的小战斗、结算、词卡册、复习桌。存档名小林，年级 G3，词卡 tree，胜 1 负 0，复习不再发一张卡 | `evidence/w7-user-chain.log`，`evidence/w7-user-chain.json` | Node 页面适配器的点击和表单。不是 `openPractice`，也不是 `start("battle")` |
| 复习有数据但未到时间 | 册子「已收集 1 个」和 tree。复习桌同时有 tree、「大约 10 分钟后」和「现在没有到复习时间的词」。沙漏按钮只在 `devModeEnabled(location.search)` 时出现，这次没有打开 | 同上 | Node。游戏自己的到期规则 |
| 几何 | 学堂、战斗、结算、词卡册、复习在 844×390、667×375、915×412、1024×768 上 `measured true`，字号至少 14，热区至少 44，间距至少 8，溢出 0 | 同上 | Chrome `measureText`。不是 Node 的汉字宽度估算，不是开发者工具，不是真机 |
| 图集绘制 | 结算画面 57 个 `drawImage`，都带源矩形。其中一个是 `atlas_ui_core.png` 的 sx 680、sy 2、sw 40、sh 40。采样 8×8 有 29 种颜色 | `evidence/w3-browser-canvas.png`，`evidence/w7-user-chain.log` | Chrome 画布重放。不是开发者工具，不是真机 |
| 旋转、翻转、着色 | 这条结算画面的 rotation、flip、tint 都是 0。`paintImage` 会在节点自己带这些值时应用。这次没有这样的节点 | 用户链日志 | Node 计划，Chrome 绘制 |
| 构图 | 未通过。背景和面板仍按世界缩放画在原位，重排后的文字叠在上面。截图看得到星星、面板和文字叠在一起 | 同上截图 | Chrome 画布 |
| 字形缓存 | 未完成。文字仍是 `fillText`，没有按帧缓存成纹理 | `wechat/engine/paint.ts` | 源码 |
| 字体调用 | 12 个已打包 TTF 都调用了 `loadPackedFonts`。这次没有 `wx`，12 次都是失败。原因写明官方 `source` 是 https，或基础库 3.7.9 起的 Data URL。没有编造云地址 | 用户链日志 | Node |
| 字体素材 | 12 个 TTF，998884 字节，在 `packages/fonts`。`project.config.json` 的 `libVersion` 仍是 3.5.5。仓库里没有私有配置里的 3.18.1 | `evidence/w10-size-r2.log` | 文件系统。IDE 能否加载未验证 |
| 词音调用 | 学堂「听一听」调用了 `speakWordFile`。失败原文是 `word audio missing: tree` | 用户链日志 | Node |
| 词音素材 | 包内 mp3 为 0，public 词 mp3 为 0。没有购买，没有生成音频 | `evidence/w10-size-r2.log` | 文件系统 |
| 可导入包 | 主包 1100496。`packages/art-ui` 1986863。`packages/art-world` 384080。`packages/fonts` 999279。合计 4470718。都在 2MB 以内，合计在 20MB 以内 | `evidence/w10-size-r2.log`，`evidence/w10-resource-r2.json` | 磁盘。不是开发者工具上传体积，也不是 git 压缩包 |
| 历史体积 | `ec88639` 的 packed 1084640 是当时还没有这些图和字体的主包磁盘数。它不是现在的可导入包 | 上一节 | 历史 |
| 必需但未入包 | public 图片 297 个、31515282 字节。其中 21 张温色图打进分包。其余 276 张、29145129 字节没有打进包，也没有删 | 同上 | 文件系统 |
| public | 33613886 字节排除在小程序包外 | 同上 | 文件系统 |
| 分包加载 | `app.js` 在有 `wx` 时调用 `wx.loadSubpackage`。这次运行没有 `wx`，没有真的下载 | `wechat/app.js` | 源码。IDE 未验证 |
| 旧页面链 | `check-page-chain.cjs` 仍用练习档和 `start("battle")`，只作回归。它改写 `w8-chain-r2.json`，不覆盖 `w8-chain.json` | `evidence/w7-page-chain-r2.log` | Node。不是这条用户链的证明 |
| 桌面基线 | vitest 637 passed / 1 skipped。web boot 3162002。p05 checks 452 | `evidence/w11-vitest-r2.log`，`evidence/w11-npm-build-r2.log` | Node 网页构建。`src` 未改 |
| 开发者工具和真机 | 未验证 | 无 | 待授权 |
| 衣柜裁剪 | 通过这一项，不代表移植通过。6 行里窗口内 3 行仍在，窗口外像素从 `[245,230,205]` 变成清屏 `[32,32,32]`，窗口内像素保持 `[206,215,192]`。滚轮把 `board.y` 从 168 收到 -32（scroll 200 / maxScroll 288），画面换成下面三行。边界内点击把 `equippedOutfitId` 从 traveler 改成 forest-cape；列表外的指针和被裁掉的点都不改。`clearMask` 之后溢出像素回到 `[245,230,205]`。paint 返回后的绿色填充是 `[0,204,68]`，clip 没有留在后续绘制上 | `evidence/w3-clip.log`，`evidence/w3-wardrobe-before.png`，`evidence/w3-wardrobe-after.png`，`evidence/w3-wardrobe-scrolled.png`，`evidence/w3-wardrobe-full.png` | Chrome 画布，跑的是 `wechat/lib/game.cjs.js`。不是开发者工具，不是真机 |
| 旋转和翻转 | 独立画布：左红右蓝的图，`flipX` 后左边是蓝、右边是红；旋转 90° 后上红下蓝。跨出 mask 的右半边是清屏 `[32,32,32]`，`clearMask` 后变成蓝 `[0,0,255]`。mask 后面的绿色矩形一直是 `[0,204,68]`。容器自身的旋转、翻转，以及旋转后的命中，这次没有采样 | `evidence/w3-clip-transform.png`，`evidence/w3-clip.log` | Chrome 画布。不是开发者工具，不是真机 |
| 裁剪之后仍未完成 | 全场景截图里货架文字仍叠在衣柜面板上。字形仍是 `fillText`。276 张图未入包，mp3 仍是 0，12 个字体在没有 `wx` 时仍失败，`libVersion` 仍是 3.5.5。班级和章节图集这次仍报缺资源 | `evidence/w3-wardrobe-full.png`，上一行的体积和字体 | 同上。开发者工具和真机仍未验证 |

默认存档只有 traveler，列表不溢出。这次把目录里的 forest-cape、star-sash、forest_leaf_cape、acorn_pin、forest_wreath 写进衣柜已经在读的那个存档，用来让第 4 行落到窗口外。这不是新衣服。`board.add` 会把子节点从场景根上拿掉，所以 `check-page-chain` 的根节点数变少，文字数除衣柜外不变。旧的矩阵留在 `evidence/w8-chain-r2-before-clip.json`。衣柜文字从 12 变成 7，是因为行标签改在 mask 里画，不再进货架。p05 仍是 checks 452。`check-engine` 通过。用户链和桌面 vitest 这次没有重跑，`src` 没有改。

## 上一轮（父提交 0ea60bd，head 068d837）

门禁：未通过。这一轮只收了裁剪和衣柜构图。开发者工具、真机、字形缓存、276 张未入包的图、词 mp3、`libVersion` 3.5.5 都还没做完。下面这张表只引用这一轮真的重跑过的日志。`w10-size-r2.log`、`w11-p05-clip.log`、`w3-engine-clip.log`、`w7-user-chain.log`、`w11-vitest-r2.log` 不是这一轮的结果。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 单层矩形裁剪 | 仍通过。窗口外像素 `[32,32,32]`，窗口内 `[206,215,192]`。滚轮把 `board.y` 从 168 收到 -32。窗口内点击把装备从 traveler 改成 forest-cape。被裁掉的点和直接 emit 的窗口外指针都不改装备。`clearMask` 后溢出像素回到 `[245,230,205]`。paint 返回后的绿块是 `[0,204,68]` | `evidence/w3-clip.log`，`evidence/w3-wardrobe-before.png`，`evidence/w3-wardrobe-after.png`，`evidence/w3-wardrobe-scrolled.png` | Chrome 画布，`wechat/lib/game.cjs.js`。不是开发者工具，不是真机 |
| 子图翻转和旋转 | 仍通过。`flipX` 后左蓝右红，旋转 90° 后上红下蓝。跨出 mask 的一半是 `[32,32,32]`，`clearMask` 后变回蓝。后面的绿矩形一直是 `[0,204,68]` | `evidence/w3-clip-transform.png`，`evidence/w3-clip.log` | Chrome。这是子 Image，不是容器 |
| 嵌套 mask | 通过。外层两个 `fillRect` 中间有缝，内层是圆。交点 `[255,204,0]`。圆的外接正方形角、两矩形之间的缝、只在外层第二块里的点都是 `[32,32,32]`。只有交点命中 `nested-blob`。paint 返回后的绿块仍是 `[0,204,68]` | `evidence/w3-clip-nested.png`，`evidence/w3-clip.log` | Chrome。不是开发者工具，不是真机 |
| 容器自身旋转和翻转 | 通过。容器 `flipX` 后子矩形出现在翻转后的位置，颜色 `[255,0,0]`，原来的位置是 `[32,32,32]`，只有翻转后的点命中 `flipped-board`。容器旋转 90° 后子矩形在下方，颜色 `[0,0,255]`，未旋转的位置和转出 mask 的那一截都是 `[32,32,32]`，只有 mask 内的点命中 `turned-board` | `evidence/w3-clip-container.png`，`evidence/w3-clip.log` | Chrome。不是开发者工具，不是真机 |
| 衣柜构图 | 通过这一项，不代表别的场景。标题、说明、已有装备在列表窗口上方，称号和滚动说明在窗口下方，返回在右下角按钮上。这些字盒和按钮盒都不和列表 mask 相交。列表窗口屏幕盒是 x 178.3、y 81.9、w 331.5、h 140.4。第一行槽中心像素仍是 `[206,215,192]` | `evidence/w3-wardrobe-overlap-before.png`，`evidence/w3-wardrobe-overlap-after.png`，`evidence/w3-wardrobe-full.png`，`evidence/w3-clip.log` | Chrome 844×390。修前图是 head 0ea60bd 的完整衣柜。不是开发者工具，不是真机 |
| 其它场景的货架重排 | 未完成。这一轮没有重跑用户链，也没有改非衣柜场景的排布 | 上一节的 `evidence/w3-browser-canvas.png` | 不是这一轮的新跑 |
| 字形缓存 | 未完成。文字仍是 `fillText` | `wechat/engine/paint.ts` | 源码 |
| 可导入包 | 主包 1111008。`packages/art-ui` 1986863。`packages/art-world` 384080。`packages/fonts` 999279。合计 4481230。`game.cjs.js` 是 702589 字节。都在 2MB 以内，合计在 20MB 以内 | `evidence/w10-size-r3.log`，`evidence/w10-resource-r3.json` | 磁盘。不是开发者工具上传体积 |
| 未入包的图和词音 | 276 张、29145129 字节仍未入包。包内 mp3 是 0。public 词 mp3 是 0。这一轮没有重跑「听一听」 | `evidence/w10-size-r3.log` | 文件系统 |
| 字体和基础库 | `project.config.json` 的 `libVersion` 仍是 3.5.5。这一轮没有重跑 `loadPackedFonts`。上一轮的 12 次失败不能当成这一轮的新结果 | `wechat/project.config.json` | 读文件。IDE 未验证 |
| 开发者工具和真机 | 未验证。没有打开微信开发者工具，没有真机，没有测 `wx` canvas 的 clip | 无 | 待授权 |

844×390 上 scale 是 0.4875，列表 mask 是世界坐标 `fillRect(140, 168, 680, 288)`。衣柜字按设计行放在这个窗口外面，字号收到下一行之前，最小 14。返回的字在按钮盒内：按钮 x 573.1、y 342.2、w 87.8、h 27.3，文字 x 581、y 347.4、w 72.1、h 17。`src` 没有改。p05、engine、用户链、vitest、page-chain 这一轮都没有重跑。

## 上一轮（head cc0287e）

门禁：未通过。编码上能做完的几项有了新日志，体积、词音、字体真机加载、图集 JSON、场景截图比对、开发者工具和真机仍然挡住全部门。`w3-clip.log`、`w7-user-chain.log`、`w10-size-r3.log` 保持上一轮的字节。这一轮的新文件是 `w3-clip-r2.log`、`w3-glyph.log`、`w7-user-chain-r3.log`、`w10-size-r4.log`。桌面 vitest 和 web boot 这一轮没有重跑，不能当作微信验收。p05 没有重跑。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 字形纹理 | 通过这一项。第一遍主画布 `fillText` 0 次、`drawImage` 1 次、新建纹理 1 张。第二遍 `fillText` 仍是 0、`drawImage` 1 次、复用 1 次。画面上有墨点 | `evidence/w3-glyph.log` | Chrome 画布，`wechat/lib/game.cjs.js`。不是开发者工具，不是真机 |
| 单层、嵌套、容器裁剪 | 仍通过。窗口外 `[32,32,32]`，窗口内 `[206,215,192]`。滚轮 168 到 -32。窗口内点击把装备改成 forest-cape。嵌套交点 `[255,204,0]`，缝和圆外接角是 `[32,32,32]`。容器翻转后 `[255,0,0]`，旋转后 `[0,0,255]`，转出 mask 的点不命中 | `evidence/w3-clip-r2.log`，`evidence/w3-wardrobe-before-r2.png`，`evidence/w3-wardrobe-after-r2.png`，`evidence/w3-wardrobe-scrolled-r2.png` | Chrome。不是开发者工具，不是真机 |
| 逻辑像素重排 | 通过这一项的几何。学堂、战斗、结算、词卡册、复习在 844×390、667×375、915×412、1024×768 上 `overlap` 0、`overflow` 0、`minGap` 是 8 或 10、`minFont` 不少于 14、热区不少于 44。宽度来自 Chrome `measureText`。占视口 18% 以上的羊皮纸和 62% 以上的底图不挡字，更小的图和衣柜列表 mask 挡字 | `evidence/w7-user-chain-r3.log` | Chrome 量宽，Node 点按钮。不是开发者工具，不是真机 |
| 用户点击链 | 通过这条路径，不代表门禁。新建角色、三年级、名字表单「小林」、学堂听一听、战斗胜利 1 场。词卡册是「已收集 1 个」并且看得到 tree。复习桌先显示 tree 和「大约 10 分钟后」。村子上第一次点「复习桌」没有离开 overworld，第二次进入。`?dev=1` 后沙漏按钮出现，点「沙漏 +10 分钟」「翻看释义」「记得」后 `reviewInstants` 从 1 变成 2 | `evidence/w7-user-chain-r3.log`，`evidence/w7-user-chain-r3.json`，`evidence/w3-browser-canvas-r3.png` | 同上 |
| 其余场景 | 未完成对照。skills、wardrobe、guide、ending、duel、exam-battle、title 能在这条存档上构造，文字盒 `overlap` 0、`overflow` 0。没有和 web 截图比对，没有开发者工具进出记录 | `evidence/w7-user-chain-r3.log` 的 scene 行 | Node 构造。不是开发者工具，不是真机 |
| 可导入包 | 失败。主包 1165988。art-ui 1986863。art-world 384080。fonts 999279。art-extra-01 到 art-extra-16 见 `w10-size-r4.log`，最大的是 art-extra-02 的 1983633。合计 33687659，超过 20971520，也超过 31457280。退出码 2。`game.cjs.js` 是 705876 字节 | `evidence/w10-size-r4.log`，`evidence/w10-resource-r4.json` | 磁盘。不是开发者工具上传体积 |
| 拆包 | 没有删图。累计到 art-extra-08 是 19595367，仍在 20MB 内。art-extra-09 起超过 20MB。累计到 art-extra-14 是 31263160，仍在 30MB 内。art-extra-15 起超过 30MB。班级图 25 张、5667914 字节，章节类图 148 张、17997908 字节，都在 art-extra 里。图集 JSON 旁路文件 158 个、1203952 字节仍只在 public，没有进 `assets/atlas-json`，所以裁剪日志里的 15 条缺资源不能当成已经消失 | `evidence/w10-pack-plan.json`，`evidence/w10-size-r4.log`，`evidence/w3-clip-r2.log` | 文件系统。JSON 这一条没有重跑启动 |
| 词音 | 调用和素材分开。`听一听` 记下 `word audio missing: tree`。状态行是 `atlas load failed: packed · word audio missing: tree`。包内 mp3 0，public 词 mp3 0。没有生成或购买音频 | `evidence/w7-user-chain-r3.log`，`evidence/w10-size-r4.log` | Node 点击。不是微信内置音频 |
| 字体 | 12 个 TTF 仍在 fonts 分包。这一轮 `loadPackedFonts` 又跑了 12 次，全部失败，原因写明没有 `wx.loadFontFace`，官方 source 是 https，或基础库 3.7.9 起的 Data URL。`project.config.json` 的 `libVersion` 已改成 3.7.9。没有编造 https 地址。开发者工具的 private config 仍可能覆盖这个版本，这一轮没有打开工具，所以字体没有真正加载成功 | `evidence/w7-user-chain-r3.log`，`wechat/project.config.json` | Node。不是开发者工具 |
| 开发者工具和真机 | 未验证 | 无 | 待授权 |

已修的编码：嵌套 mask 与容器变换、字形纹理、四个视口上文字不压插图和列表、点击链写到词卡和一次到期复习、276 张图按分包进包、状态带能看见缺词音、基础库配置改到官方 Data URL 的 3.7.9。仍缺的编码：图集 JSON 没有接进资源读取，所以上一节的缺资源启动错误还在；W8 没有截图差。外部素材：词 mp3 0/863，图集 JSON 158 个还在 public。未授权：微信开发者工具、真机、上传体积。`src`、`desktop`、根 `package.json` 没有改。`?p06` 和 P0.6.1 工装没有改字节。

## 上一轮（父提交 cc0287e，head 7a2456e）

门禁：未通过。这一轮把班级和章节 JSON 接进了读取，复习桌一次点击能进入，结算文字不再靠整张羊皮纸豁免来算 overlap 0。全量包仍然超过 20MB 和 30MB。词 mp3 仍是 0。字体在没有 `wx` 时仍失败。没有 web 像素差，没有开发者工具，没有真机。p05、桌面 vitest、web boot 这一轮没有重跑。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 图集 JSON | 通过这一项的启动检查。158 个已有 JSON、1,203,952 字节复制进 `packages/art-json`。主包只留路径表。衣柜启动 `failureCount` 0，`missingAssets` 是空数组。没有编造下载地址 | `evidence/w3-clip-r3.log`，`evidence/w10-json-plan.json` | Chrome 画布读的是这些文件。不是开发者工具 |
| 复习桌第一次点击 | 通过这条路径。离开词卡册后点一次「复习桌」，再走 400ms，场景是 review，画面有 tree 和「大约 10 分钟后」，没有沙漏。返回村子后再点一次，400ms 后再次进入。`?dev=1` 只用于随后的沙漏写回。`reviewInstants` 从 1 到 2，到期 `2026-11-27T15:50:37.273Z` | `evidence/w7-user-chain-r4.log` | Node 点页面按钮。不是开发者工具 |
| 结算重排 | 羊皮纸木框和小图算重叠，纸心和整屏底图不算。说明按设计顺序先放进纸心。纸心放不下的字放到纸外，并铺一层 `#f3e2c2`，不再是绿底上的淡字。四个视口 `overlap` 0、`overflow` 0。纸外的字还在，没有删 | `evidence/w3-results-before.png`，`evidence/w3-results-after.png`，`evidence/w7-user-chain-r4.log` | Chrome 重放。不是开发者工具 |
| 字形 | 四句不同样式。第一遍主画布 `fillText` 0、`drawImage` 4、新建 4、复用 0。第二遍 `fillText` 0、`drawImage` 4、新建仍是 4、复用 4 | `evidence/w3-glyph-r2.log` | Chrome。不是开发者工具 |
| 裁剪 | 仍通过。窗口外不画，窗口内可装备，嵌套和容器变换的像素与上一轮同一组断言。这一轮启动不再报缺资源 | `evidence/w3-clip-r3.log`，`evidence/w3-wardrobe-full-r3.png` | Chrome |
| 其余场景 | 未完成和 web 的像素差。skills、wardrobe、guide、ending、duel、exam-battle、title 各有一张 Chrome 重放，文字盒 `overlap` 0、`overflow` 0。没有对照图 | `evidence/w8-r4-skills.png` 以及同目录其余 `w8-r4-*.png`，`evidence/w7-user-chain-r4.log` | Chrome 重放。不是 web 差，不是开发者工具 |
| 可导入包 | 失败，硬阻塞。主包 1,190,789。art-json 1,204,347。其余分包见 `w10-size-r5.log`。合计 34,916,807。超过 20,971,520，也超过 31,457,280。退出码 2。单包都没有超过 2MB，最大是 art-extra-02 的 1,983,633。`game.cjs.js` 707,357 字节，SHA256 `afbaa7c4bea0d888196ce73f91ca3838e08e23f768ea84254ea6d4534b7ad671` | `evidence/w10-size-r5.log`，`evidence/w10-resource-r5.json` | 磁盘，按 packOptions.ignore。不是上传体积 |
| 分界 | 没有删原画。累计到 art-extra-08 是 19,620,168，仍小于 20,971,520。art-extra-09 起超过 20MB。累计到 art-extra-14 是 31,287,961，仍小于 31,457,280。art-extra-15 起超过 30MB。art-json 在这两条分界之后 | `evidence/w10-size-r5.log` | 同上 |
| 词音 | 仍是外部素材。调用记下 `word audio missing: tree`。状态行同时有图集失败和这句缺音频。包内 mp3 0，public 词 mp3 0 | `evidence/w7-user-chain-r4.log`，`evidence/w10-size-r5.log` | Node。没有生成音频 |
| 字体 | `libVersion` 仍是 3.7.9。12 次加载全部失败，原因仍是没有 `wx.loadFontFace`。没有写成加载成功 | `evidence/w7-user-chain-r4.log` | Node |
| 开发者工具和真机 | 未验证 | 无 | 待授权 |

已修的编码：图集 JSON 读取、复习桌一次点击进入、纸心与木框分开计的重叠、纸外说明的底色、四句字形复用。仍缺的编码：结算纸外仍有说明，没有收成一张纸内的版面；W8 没有 web 像素差。外部素材：词 mp3 0/863。未授权：开发者工具、真机、上传体积。包体超限是硬阻塞，原画和 JSON 都还在包里。`src`、`desktop`、根 `package.json` 没有改。`?p06` 和 P0.6.1 工装没有改字节。

## 上一轮（父提交 7a2456e 之后）

门禁：未通过。这一轮把结算和 W8 的说明收进纸面，同一局「一共 7 题 / 答对 3 题」的前后图不再是两场战斗。全量包仍然超过 20MB 和 30MB。词 mp3 仍是 0。字体在没有 `wx` 时仍失败。没有现成网页构建，所以没有 web 像素差。没有开发者工具，没有真机。p05、桌面 vitest、web boot 这一轮没有重跑。JSON 读取仍是测试里的文件钩子，不是 `wx.readFileSync` 已通过。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 结算同一帧 | 通过这一项的纸内排版。冻结的是同一份结算：一共 7 题，答对 3 题，还有 5 个新词。前图把说明铺在纸外的奶油条上。后图这些句子都在羊皮纸里，非嵌套文字 `onPaper` 为 0 条在外。844×390、667×375、915×412、1024×768 都是 `minFont` 14、热区 44、`minGap` 8、`overflow` 0、`overlap` 0。文案没有删。纸面下半和奖励卡共用这一张羊皮纸，有的句子落在奖励卡上沿 | `evidence/w3-results-r5-view.json`，`evidence/w3-results-r5-before.png`，`evidence/w3-results-r5-after.png`，`evidence/w7-user-chain-r5.log` | Chrome `measureText` 重放。不是开发者工具，不是两场战斗的像素差 |
| 指南和标题 | 指南的「给家长」和整段说明在羊皮纸里，返回仍是按钮。标题页没有原装羊皮纸，句子放在一张有内边距的 `#fff4dc` 纸上，不再是贴着字形的奶油条 | `evidence/w8-r5-guide.png`，`evidence/w8-r5-title.png` | Chrome 重放 |
| 技能、结局、衣柜、对战 | 说明在各自的羊皮纸里。`off paper` 0，`overlap` 0，`overflow` 0。衣柜标题和「已有装备」不压列表 mask | `evidence/w8-r5-skills.png`，`evidence/w8-r5-ending.png`，`evidence/w8-r5-wardrobe.png`，`evidence/w8-r5-duel.png`，`evidence/w3-clip-r6.log` | Chrome |
| 考试战斗 | `start("exam-battle")` 没有考卷时进入的是关卡地图。侧栏纸心只有约 114 像素宽，装不下状态句，所以这些句子改放到左侧一张有内边距的纸上，不再是绿底奶油条。`overlap` 0，`overflow` 0 | `evidence/w8-r5-exam-battle.png`，`evidence/w7-user-chain-r5.log` | Chrome 重放。不是一场真正开打的考试 |
| web 像素差 | 未完成。仓库里没有现成的 `dist/` 网页构建。这一轮没有改 `src`、`desktop` 或根脚本，也没有新打网页包。上面的图是微信画布适配器的 Chrome 重放，不是网页对照，也不是开发者工具截图 | 无对照图 | 未做差 |
| 图集 JSON | 仍能读到。衣柜启动 `failureCount` 0，`missingAssets` 为空。这是 Chrome 里的文件钩子，不是微信文件 API | `evidence/w3-clip-r6.log` | Chrome |
| 复习桌第一次点击 | 仍是一次点击加 400ms 进入。离开词卡册后第一次进入 review，画面有 tree 和「大约 10 分钟后」。返回后再点一次仍进入。`?dev=1` 只用于随后的沙漏。`reviewInstants` 从 1 到 2，到期 `2026-11-27T16:40:03.434Z` | `evidence/w7-user-chain-r5.log` | Node 点页面按钮 |
| 字形 | 四句仍复用。第一遍主画布 `fillText` 0、`drawImage` 4、新建 4、复用 0。第二遍 `fillText` 0、`drawImage` 4、新建仍是 4、复用 4 | `evidence/w3-glyph-r3.log` | Chrome |
| 裁剪 | 仍通过。窗口外像素 `[32,32,32]`，窗口内 `[206,215,192]`。窗口内点按把装备从 traveler 改成 forest-cape。嵌套和容器变换的像素断言仍在。日志是这一轮新写的 `w3-clip-r6.log`，没有覆盖 `w3-clip-r3.log` | `evidence/w3-clip-r6.log` | Chrome |
| 可导入包 | 失败，硬阻塞。主包 1,192,539。art-json 1,204,347。合计 34,918,557。超过 20,971,520，也超过 31,457,280。退出码 2。`game.cjs.js` 709,107 字节，SHA256 `e10e890e8bd830e1132c7033a9a11dd9c7745c4b7ca851b3ce7c3d378eb999dd`。没有删原画或 JSON | `evidence/w10-size-r6.log`，`evidence/w10-resource-r6.json` | 磁盘，按 packOptions.ignore。不是上传体积 |
| 分界 | 累计到 art-extra-08 是 19,621,918，仍小于 20,971,520。art-extra-09 起超过 20MB。累计到 art-extra-14 是 31,289,711，仍小于 31,457,280。art-extra-15 起超过 30MB | `evidence/w10-size-r6.log` | 同上 |
| 词音 | 仍是外部素材。调用记下 `word audio missing: tree`。状态行同时有图集失败和这句缺音频。包内 mp3 0，public 词 mp3 0。没有生成或购买 | `evidence/w7-user-chain-r5.log`，`evidence/w10-size-r6.log` | Node |
| 字体 | `libVersion` 仍是 3.7.9。12 次加载全部失败，原因仍是没有 `wx.loadFontFace`。没有写成加载成功 | `evidence/w7-user-chain-r5.log` | Node |
| 开发者工具和真机 | 未验证 | 无 | 待授权 |

已修的编码：结算说明和 W8 场景的纸外奶油条改到纸内；同一结算帧的前后重放；字形复用和裁剪在新包上又跑过。仍缺的编码：没有 web 像素差。地图状态句放在另开的纸上，不是塞进那条 114 像素宽的侧栏。外部素材：词 mp3 0/863。未授权：开发者工具、真机、上传体积。包体超限是硬阻塞，原画和 JSON 都还在包里。`src`、`desktop`、根 `package.json` 没有改。`?p06` 和 P0.6.1 工装没有改字节。

## 上一轮（父提交 85414ea 之后）

门禁：未通过。这一轮把结算后两行从奖励卡和经验条上挪走，技能说明不再压列表行，对战说明不再被内层小纸盖住，考试左侧改成一列垫纸。全量包仍然超过 20MB 和 30MB。词 mp3 仍是 0。字体在没有 `wx` 时仍失败。仓库没有现成 `dist/`，没有 web 像素差。没有开发者工具，没有真机。p05、桌面 vitest、web boot 这一轮没有重跑。JSON 读取仍是测试里的文件钩子，不是 `wx.readFileSync` 已通过。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 结算同一帧 | 通过这一项的避让。冻结的仍是同一份结算：一共 7 题，答对 3 题，还有 5 个新词。前图里「已经穿上啦…」「新技能卡 坚守 ★1 ★2」压在奖励卡上沿并贴着经验条。后图这些句子在左侧一张有内边距的 `#fff4dc` 垫纸上，羊皮纸里的奖励卡和经验条没有字压上去。文案没有删。844×390、667×375、915×412、1024×768 都是 `minFont` 14、热区 44、`minGap` 8、`overflow` 0、`overlap` 0、`off paper` 0 | `evidence/w3-results-r5-view.json`，`evidence/w3-results-r6-before.png`，`evidence/w3-results-r6-after.png`，`evidence/w7-user-chain-r6.log` | Chrome `measureText` 重放。不是开发者工具，不是两场战斗 |
| 穿过经验条的试验 | 正式页面不穿过经验条。试验选项 `trial=cross-bar` 只挡住列表行、放行经验条，测得 overlap：844 是 5，667 是 6，915 是 3，1024 是 0。这几条都是 `on progress_frame`，`list_row` 是 0。正式排版四个视口 overlap 都是 0。本包日志里没有「915/1024 变成 9 和 6」 | `evidence/w3-results-r6-bar-trial.log` | Chrome。不是微信通过 |
| 技能 | 技能名和描述在纸内按列排，不再压列表行边。`off paper` 0，`overlap` 0，`overflow` 0。最后一条「盾击 ★2」和它的说明、「战吼」因为这一行排得下而写在同一行，位置在垫纸底部，不在列表行上 | `evidence/w8-r6-skills.png`，`evidence/w7-user-chain-r6.log` | Chrome 重放 |
| 对战 | 内层小纸是空的。规则和「请把电脑交给 小朋友甲 第 1/4 题」在它下面的外层纸里。`overlap` 0，`overflow` 0 | `evidence/w8-r6-duel.png` | Chrome 重放 |
| 考试地图 | `start("exam-battle")` 没有考卷时进入关卡地图。左侧是一列有内边距的垫纸，不再是右列问号。未解锁词的「?」回到词卡上。`overlap` 0，`overflow` 0 | `evidence/w8-r6-exam-battle.png`，`evidence/w7-user-chain-r6.log` | Chrome 重放。不是一场真正开打的考试 |
| 指南、结局、衣柜、标题 | 没有回退。指南的「给家长」和说明仍在羊皮纸里。结局和衣柜说明仍在纸里。标题页仍是 `#fff4dc` 垫纸。指南标题仍靠近纸的上沿，`overlap` 仍是 0，这一轮没有改它 | `evidence/w8-r6-guide.png`，`evidence/w8-r6-ending.png`，`evidence/w8-r6-wardrobe.png`，`evidence/w8-r6-title.png` | Chrome 重放 |
| web 像素差 | 未完成。仓库里没有现成的 `dist/`。这一轮没有改 `src`、`desktop` 或根脚本，也没有新打网页包。上面的图是微信画布适配器的 Chrome 重放，不能代替网页像素差 | 无对照图 | 未做差 |
| 图集 JSON | 衣柜启动 `failureCount` 0，`missingAssets` 为空。这是 Chrome 里的文件钩子，不是 `wx.readFileSync` 已通过 | `evidence/w3-clip-r7.log` | Chrome |
| 复习桌第一次点击 | 仍是一次点击加 400ms 进入。再点一次仍进入。`reviewInstants` 从 1 到 2，到期 `2026-11-27T17:15:00.967Z` | `evidence/w7-user-chain-r6.log` | Node 点页面按钮 |
| 字形 | 四句仍复用。第一遍主画布 `fillText` 0、`drawImage` 4、新建 4、复用 0。第二遍 `fillText` 0、`drawImage` 4、新建仍是 4、复用 4。日志是 `w3-glyph-r4.log`，没有覆盖 `w3-glyph-r3.log` | `evidence/w3-glyph-r4.log` | Chrome |
| 裁剪 | 仍通过。窗口外像素 `[32,32,32]`，窗口内 `[206,215,192]`。窗口内点按把装备从 traveler 改成 forest-cape。日志是 `w3-clip-r7.log`，没有覆盖 `w3-clip-r6.log` | `evidence/w3-clip-r7.log` | Chrome |
| 可导入包 | 失败，硬阻塞。主包 1,198,705。art-json 1,204,347。合计 34,924,723。超过 20,971,520，也超过 31,457,280。退出码 2。唯一的 FAIL 行是合计超限，单个分包没有另外的 FAIL。`game.cjs.js` 715,273 字节，SHA256 `c13eac1199d3a65c04786497d9f962400381cbc020877e778dd094125186b4e7`。没有删原画或 JSON，没有购买云存储，没有下载地址 | `evidence/w10-size-r7.log`，`evidence/w10-resource-r7.json` | 磁盘，按 packOptions.ignore。不是上传体积 |
| 分界 | 累计到 art-extra-08 是 19,628,084，仍小于 20,971,520。art-extra-09 起超过 20MB。累计到 art-extra-14 是 31,295,877，仍小于 31,457,280。art-extra-15 起累计 33,279,405，超过 30MB | `evidence/w10-size-r7.log` | 同上 |
| 词音 | 仍是外部素材。调用记下 `word audio missing: tree`。包内 mp3 0，public 词 mp3 0。没有生成或购买 | `evidence/w7-user-chain-r6.log`，`evidence/w10-size-r7.log` | Node |
| 字体 | `libVersion` 仍是 3.7.9。12 次加载全部失败，原因仍是没有 `wx.loadFontFace`。没有写成加载成功 | `evidence/w7-user-chain-r6.log` | Node |
| 开发者工具和真机 | 未验证 | 无 | 待授权 |

已修的编码：结算奖励句避开奖励卡和经验条；技能说明避开列表行；对战说明避开内层小纸；考试左侧改成一列垫纸，问号回到词卡；同一结算帧的前后重放；穿过经验条的试验日志；字形复用和裁剪在新包上又跑过。仍缺的编码：没有 web 像素差，因为没有现成网页构建，这一轮也不能改 `src`。外部素材：词 mp3 0/863。未授权：开发者工具、真机、上传体积。包体超限是硬阻塞，原画和 JSON 都还在包里。`src`、`desktop`、根 `package.json` 没有改。`?p06` 和 P0.6.1 工装没有改字节。

## 上一轮（父提交 60fa631 之后）

门禁：未通过。这一轮只改了两处构图。技能末行不再把「盾击 ★2」、说明和「战吼」写在一起：名字和星在一行，说明在下一行。指南「给家长」离开左上角的叶子和纸的上沿，正文仍在同一张羊皮纸里。全量包仍然超过 20MB 和 30MB。词 mp3 仍是 0。字体在没有 `wx` 时仍失败。仓库没有现成 `dist/`，没有 web 像素差。没有开发者工具，没有真机。p05、桌面 vitest、web boot 这一轮没有重跑。JSON 读取仍是测试里的文件钩子，不是 `wx.readFileSync` 已通过。这些图是 Chrome 画布重放，不是微信通过。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 技能末行 | 同一条用户链里的技能页。前图底部是「盾击 ★2 撞上去，并挡住下一次一些伤害。 战吼」。后图改成「盾击 ★2」下一行才是它的说明，「战吼」下一行才是「大喊一声，打出更重的一击。」坚守、旋风斩也是名字和说明成对。字在垫纸上，不压列表行边。`overlap` 0 只是附加记录，构图以这两张图为准 | `evidence/w8-r7-skills-before.png`，`evidence/w8-r7-skills.png`，`evidence/w7-user-chain-r7.log` | Chrome 重放。同一条用户链，不是两场不同的技能页 |
| 指南标题 | 同一张未解锁的给家长纸。前图「给」压在叶子上，标题贴着上沿。后图叶子单独留在左上角，「给家长」在叶子下面，正文从标题下面接着排，句子没有删。`overlap` 0 只是附加记录 | `evidence/w8-r7-guide-before.png`，`evidence/w8-r7-guide.png` | Chrome 重放 |
| 结算、对战、考试 | 没有回退。冻结结算仍是一共 7 题、答对 3 题、还有 5 个新词，四个视口 `overlap` 0。对战说明仍在内层小纸下面。考试左侧仍是一列垫纸，问号仍在词卡上 | `evidence/w3-results-r7-after.png`，`evidence/w8-r7-duel.png`，`evidence/w8-r7-exam-battle.png`，`evidence/w7-user-chain-r7.log` | Chrome 重放 |
| web 像素差 | 未完成。仓库里没有现成的 `dist/`。这一轮没有改 `src`、`desktop` 或根脚本。上面的图不能代替网页像素差 | 无对照图 | 未做差 |
| 图集 JSON | 衣柜启动 `failureCount` 0，`missingAssets` 为空。这是 Chrome 里的文件钩子，不是 `wx.readFileSync` 已通过 | `evidence/w3-clip-r8.log` | Chrome |
| 复习桌第一次点击 | 仍是一次点击加 400ms 进入。再点一次仍进入。`reviewInstants` 从 1 到 2，到期 `2026-11-27T17:33:22.461Z` | `evidence/w7-user-chain-r7.log` | Node 点页面按钮 |
| 字形 | 四句仍复用。第一遍主画布 `fillText` 0、`drawImage` 4、新建 4、复用 0。第二遍新建仍是 4、复用 4。日志是 `w3-glyph-r5.log`，没有覆盖 `w3-glyph-r4.log` | `evidence/w3-glyph-r5.log` | Chrome |
| 裁剪 | 仍通过。窗口外像素 `[32,32,32]`，窗口内 `[206,215,192]`。窗口内点按把装备从 traveler 改成 forest-cape。日志是 `w3-clip-r8.log`，没有覆盖 `w3-clip-r7.log` | `evidence/w3-clip-r8.log` | Chrome |
| 可导入包 | 失败，硬阻塞。主包 1,201,547。art-json 1,204,347。合计 34,927,565。超过 20,971,520，也超过 31,457,280。退出码 2。唯一的 FAIL 行是合计超限。`game.cjs.js` 718,115 字节，SHA256 `4a90981685c84ce12976b51951d36d476bfea481b3fc1d7b8e2625243ac5a629`。没有删原画或 JSON | `evidence/w10-size-r8.log`，`evidence/w10-resource-r8.json` | 磁盘，按 packOptions.ignore。不是上传体积 |
| 分界 | 累计到 art-extra-08 是 19,630,926，仍小于 20,971,520。art-extra-09 起超过 20MB。累计到 art-extra-14 是 31,298,719，仍小于 31,457,280。art-extra-15 起累计 33,282,247，超过 30MB | `evidence/w10-size-r8.log` | 同上 |
| 词音 | 仍是外部素材。调用记下 `word audio missing: tree`。包内 mp3 0，public 词 mp3 0。没有生成或购买 | `evidence/w7-user-chain-r7.log`，`evidence/w10-size-r8.log` | Node |
| 字体 | `libVersion` 仍是 3.7.9。12 次加载全部失败，原因仍是没有 `wx.loadFontFace`。没有写成加载成功 | `evidence/w7-user-chain-r7.log` | Node |
| 开发者工具和真机 | 未验证 | 无 | 待授权 |

已修的编码：技能名字和说明按卡成对分行；指南标题离开叶子和上沿。仍缺的编码：没有 web 像素差。外部素材：词 mp3 0/863。未授权：开发者工具、真机、上传体积。包体超限是硬阻塞，原画和 JSON 都还在包里。`src`、`desktop`、根 `package.json` 没有改。`?p06` 和 P0.6.1 工装没有改字节。

## 上一轮（父提交 42ebeaf 之后）

门禁：未通过。可导入磁盘包这一轮进了 20,971,520 和 31,457,280。词 mp3 仍是 0/863。字体在没有 `wx.loadFontFace` 时仍失败。开发者工具、真机、上传体积没有做。W8 与网页的像素对照做了，六场有差，考试一场没有进入。p05 和桌面 vitest 这一轮没有重跑。这些网页图是 Chrome 打开 `dist/`，适配器图是 Chrome 重放微信布局，都不是开发者工具，也不是真机。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 压缩前 | 父提交 `42ebeaf` 的磁盘数，不是这一轮把压缩包拆开重测。主包 1,201,547。art-json 1,204,347。合计 34,927,565。超过两个上限。退出码 2 | `evidence/w10-size-r8.log` | 磁盘，按 packOptions.ignore |
| 压缩后 | 主包 1,201,756。art-ui 1,480,656。art-world 375,151。fonts 999,279。art-extra-01 到 16 依次是 586,757、724,247、965,367、1,044,681、986,602、976,499、951,145、907,135、1,031,599、967,891、1,088,457、1,027,441、1,136,895、928,953、1,264,443、416,011。art-json 1,204,347。合计 20,265,312。低于 20,971,520（余 706,208），也低于 31,457,280（余 11,191,968）。每个分包都低于 2,097,152，最大的是 art-ui。退出码 0。这是磁盘数，不是开发者工具上传体积 | `evidence/w10-size-r9.log`，`evidence/w10-resource-r9.json` | 磁盘，按 packOptions.ignore |
| 原画 | 没有从 `public/` 删文件。268 张被压缩的原画仍在，字节和压缩前的包内副本一致。清单里 `publicOriginalsStillMatchRecordedHash` 为真。public 图仍是 297 个、31,515,282 字节。包内图仍是 298 个、16,853,203 字节。art-ui 和 art-world 只在无损 WebP 更小且像素一致时替换，否则留 PNG。art-extra 用 WebP quality 35、method 4。对应关系在清单里 | `evidence/w10-compress-r9.json` | 文件哈希 |
| 词音 | 仍是缺口。词表 863。包内 mp3 0，public 词 mp3 0。这一轮没有再点听一听，也没有生成或购买 mp3。调用点仍写 `word audio missing` | `wechat/platform/tts.ts`，`evidence/w10-size-r9.log`，`wechat/lib/domain.cjs.js` 的 `CATALOG_WORDS` | 文件计数。不是新的点击日志 |
| 字体 | `libVersion` 仍是 3.7.9。这一轮 12 次加载，成功 0，失败 12。原因写明没有 `wx.loadFontFace`，正式来源是 https 或基础库 3.7.9 的 Data URL。没有写成加载成功 | `evidence/w3-font-r9.log`，`wechat/project.config.json` | Node。不是开发者工具 |
| 开发者工具和真机 | 未验证。没有开 Mac，没有上传 | 无 | 未授权 |
| 裁剪 | 压缩后又通过。窗口外 `[32,32,32]`，窗口内 `[206,215,192]`。装备从 traveler 改成 forest-cape。历史 `w3-clip-r8` 图没有覆盖。新日志是 r9 | `evidence/w3-clip-r9.log` | Chrome 画布。不是微信 |
| 网页构建 | `npm run build` 退出码 0。boot total 3,162,002，预算 4,194,304。`dist/` 已生成，没有提交，没有发布 | `/tmp/lexi-web-build.log` | Node。不是合入 |
| web 像素差 | 有差，不是通过。视口 1280×800：title 任一通道不同 99.80%，差大于 16 的 98.82%。skills 61.13% / 40.97%。wardrobe 51.60% / 40.35%。duel 41.72% / 34.76%。guide 88.80% / 86.07%。ending 57.11% / 53.00%。视口 844×390：title 78.93% / 78.00%。skills 65.14% / 39.28%。wardrobe 48.47% / 37.69%。duel 46.21% / 36.97%。guide 73.42% / 70.68%。ending 52.25% / 46.70%。1280 的技能页：网页是房间背景和分行的技能卡，适配器是绿底上一张纸、名字和说明成对往下排、卸下和换职业在纸外。1280 的给家长：网页标题在纸外，右侧还有设密码卡；适配器标题在叶子下面，纸上只有说明，没有密码卡 | `evidence/w8-r9-web-diff.json`，`evidence/w8-r9-shots.json` | Chrome 对 Chrome。不是开发者工具 |
| exam-battle | 未完成。两边 `dataset` 都停在 stages。网页画面是「当前没有可用题目，请返回学堂学习或稍后再试」，不是考试战。没有把这张图算成考试对照通过 | `evidence/w8-r9-web-1280x800-stages-no-questions.png`，`evidence/w8-r9-web-844x390-stages-no-questions.png` | Chrome |

已进限的是磁盘包，不是上传体积。网页对照已记录差值；考试一场未进入，因为新角色没有题目，不是再改一处布局。仍缺的编码：这一轮没有新的编码缺口。外部素材：词 mp3 0/863。未授权：开发者工具、真机、IDE 上传。复习一次点击、字形缓存、JSON 钩子这一轮没有重跑，不把上一轮日志写成新的通过。`game.cjs.js` 仍是 718,115 字节，SHA256 `4a90981685c84ce12976b51951d36d476bfea481b3fc1d7b8e2625243ac5a629`。`src`、`desktop`、根 `package.json` 没有改。`?p06` 和 P0.6.1 工装没有改字节。

## 上一轮（父提交 861dd0e 之后）

门禁：未通过。Bowen 于 2026-11-26 10:29（Asia/Shanghai）定过：微信端不必和网页像素一致，这一轮没有为了相似度改构图，技能页没有改成网页的房间背景。补的是三处功能。图和日志是 Chrome 适配器重放 `paintFrame`，不是开发者工具，也不是真机，不算微信验收通过。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 标题 | 画面上是「词境练习家」，旧木牌 `logo_title`（上面写着「词境冒险」）不再显示。背景是已打包的 `bg_home`，左下有职业侧视角色。1280 和 844 都看得到名字和草地、树、路 | `evidence/w8-r10-title-1280x800.png`，`evidence/w8-r10-title-844x390.png`，`evidence/w8-r10-present.log` | Chrome 画布。不是微信 |
| 给家长 | 小屏数字键，不是网页右侧那张设密码卡。点 2、5、8、0，再输一次同样四位，确定后写入已有家长密码逻辑。`localStorage` 键 `lexiquest.parent-pin.v1` 有 172 字节。画面切到学习进度、修改年级和每日目标。再进一次，只输入 2580 也能解开 | `evidence/w8-r10-guide-setup-1280x800.png`，`evidence/w8-r10-guide-setup-844x390.png`，`evidence/w8-r10-guide-filled-1280x800.png`，`evidence/w8-r10-guide-unlocked-1280x800.png`，`evidence/w8-r10-guide-verify-1280x800.png` | Chrome 点按。不是微信 |
| 衣柜 | 镜子里有战士侧视角色，站在已打包的拱和台上。装备卡是旅行短衣，标着穿着。没有重做网页那间房间 | `evidence/w8-r10-wardrobe-1280x800.png`，`evidence/w8-r10-wardrobe-844x390.png` | Chrome 画布。不是微信 |
| 考试 | 进入路径没有改。新建存档停在 stages，画面是森林冒险地图和「已学 0/16」，没有「当前没有可用题目」。没有用桩数据切进考试，也不算通过 | `evidence/w8-r10-stages-1280x800.png`，`evidence/w8-r10-present.log` | Chrome |
| 包体 | 父提交磁盘合计 20,265,312。这一轮主包 1,207,310，其余分包字节与 r9 相同。合计 20,270,866。低于 20,971,520（余 700,654），也低于 31,457,280（余 11,186,414）。每个分包仍低于 2,097,152。退出码 0。这是磁盘数，不是上传体积。没有重压图，没有删 `public/` 原画。public 图仍是 297 个、31,515,282 字节 | `evidence/w10-size-r10.log`，`evidence/w10-resource-r10.json` | 磁盘，按 packOptions.ignore |
| 压缩脚本 | `compress-packed.py` 里 quality 35 更小则返回 webp 的那一行已从失败分支里移出。没有重跑。r8、r9 的压缩证据没有覆盖 | `wechat/tools/compress-packed.py` | 静态修改。没有执行 |
| 词音 | 仍是 0/863。包内 mp3 0，public 词 mp3 0。没有生成或购买。调用点仍写 `word audio missing` | `evidence/w10-size-r10.log`，`wechat/platform/tts.ts` | 文件计数 |
| 字体和真机 | `libVersion` 仍是 3.7.9。这一轮没有重跑字体加载，不把 r9 的失败写成新的成功。没有开 Mac，没有开发者工具，没有上传 | `wechat/project.config.json` | 未授权 |

`game.cjs.js` 现在是 723,669 字节，SHA256 `af80ac70853d0c952f9787aa8934a85a09c69ad2844419b55f27fe7508c9fc5e`。复习一次点击、字形缓存、裁剪这一轮没有重跑，不把旧日志写成新的通过。`src`、`desktop`、根 `package.json`、CI、main、PR #51、PR #52、森林章节没有改。没有建 PR，没有合入，没有打 tag，没有发布。

## 上一轮（父提交 898fe28 之后）

门禁：未通过。这一轮是横屏重排，不是在 `898fe28` 的顶栏和左右栏上打补丁。先提交三页规范，再把同一套排版铺到其余场景。图是 Chrome 适配器重放 `paintFrame`，视口写在文件名里。不是开发者工具，不是真机，不算微信验收通过。r8、r9、r10 的图和体积日志没有覆盖。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 标题 | 844 和 1280 场景铺满，边缘不是黑边。主标题是「词境练习家」，下面是 LexiQuest 和口号。继续冒险、新的冒险、换角色是底部一组按钮，没有 Enter、N。角色在左侧，不压按钮。对照被否决的 r10 | `evidence/w8-r10-title-844x390.png`，`evidence/w8-r11-title-844x390.png`，`evidence/w8-r11-title-1280x800.png`，`evidence/w8-r11-phone.log` | Chrome 画布。不是微信 |
| 给家长 | 说明按句排开。设密码、再输一次、1–9、0、退格、再输、确定都在画面里，再输没有截断。返回在左上安全区。2580 再输 2580，写入 172 字节后解开。解锁页写「数据保存在当前设备」，没有「这台电脑」。密码逻辑没有改成文案桩 | `evidence/w8-r10-guide-setup-844x390.png`，`evidence/w8-r11-guide-setup-844x390.png`，`evidence/w8-r11-guide-filled-844x390.png`，`evidence/w8-r11-guide-unlocked-844x390.png`，以及同名 1280 图，`evidence/w8-r11-phone.log` | Chrome 点按。不是微信 |
| 衣柜 | 标题和说明分成几行。旅行短衣卡在，标着穿着。镜子里有角色。返回没有 Esc，不压在拱上 | `evidence/w8-r10-wardrobe-844x390.png`，`evidence/w8-r11-wardrobe-844x390.png`，`evidence/w8-r11-wardrobe-1280x800.png` | Chrome 画布。不是微信 |
| 其余页 | 同一套 cover、安全区和底部按钮铺到技能、结局、关卡、复习、词卡、同机练习、村子、学堂、选角色、选年级。844 画面没有 Enter、Esc、这台电脑。技能仍是名字和说明成对，没有改成网页房间。学堂未选章时「确认」是禁用控件，画在说明里，不是一颗可点的按钮。选年级未选中时「选好了，去起名字」同样是说明里的一行 | `evidence/w8-r12-skills-844x390.png`，`evidence/w8-r12-ending-844x390.png`，`evidence/w8-r12-stages-844x390.png`，`evidence/w8-r12-review-844x390.png`，`evidence/w8-r12-collection-844x390.png`，`evidence/w8-r12-duel-844x390.png`，`evidence/w8-r12-overworld-844x390.png`，`evidence/w8-r12-learn-844x390.png`，`evidence/w8-r12-profiles-844x390.png`，`evidence/w8-r12-grades-844x390.png`，`evidence/w8-r12-rollout.log` | Chrome 画布。不是微信 |
| 战斗 | `runtime.start("battle")` 没有进入场景。`battle-results` 读 `won` 抛错。`create` 和 `exam-battle` 也没有进入。没有用桩数据做一张战斗图，不算通过 | `evidence/w8-r12-rollout.log` | Chrome。不是微信 |
| 包体 | 父提交合计 20,270,866。这一轮主包 1,220,903。分包字节与 r10 相同。合计 20,284,459。低于 20,971,520（余 687,061），也低于 31,457,280（余 11,172,821）。每个分包低于 2,097,152。退出码 0。这是磁盘数，不是上传体积。没有重压图，没有删 `public/` 原画。public 图仍是 297 个、31,515,282 字节。包内 mp3 0，public 词 mp3 0 | `evidence/w10-size-r12.log`，`evidence/w10-resource-r12.json` | 磁盘，按 packOptions.ignore |

`game.cjs.js` 现在是 737,262 字节，SHA256 `2ba80c473671fab43c26b257120d0a44318f01ec2409286a38444f773e06fad6`。复习一次点击、字形缓存、裁剪、字体加载、p05、网页构建这一轮没有重跑，不把旧日志写成新的通过。`src`、`desktop`、根 `package.json`、CI、main、PR #51、PR #52、森林章节没有改。`?p06` 和 P0.6.1 工装没有改字节。没有建 PR，没有合入，没有打 tag，没有发布。

## 当前（父提交 8dedffb 之后）

门禁：未通过。这一轮只改 `wechat/`，接的是 11:08 的横屏规范：视口逻辑像素，场景 cover，不把 1280×800 的桌面界面缩进手机。图是 Chrome 适配器重放 `paintFrame`，不是开发者工具，不是真机，不算微信验收通过。r8 到 r12 的图和体积日志没有覆盖。r11 的历史截图仍是父提交上的那一套。

| 项 | 当前 | 证据 | 来源 |
|---|---|---|---|
| 村子按钮 | 底部只剩名字：学堂、对战、词卡册、复习桌、技能、衣柜、同机练习、给家长、换角色。没有「学堂 1」这一类数字 | `evidence/w8-r12-overworld-844x390.png`，`evidence/w8-r13-overworld-844x390.png` | Chrome 画布。不是微信 |
| 技能 | 「词卡、等级和进度都不会变。每个职业的卡组分开存。」单独一块，在卸下和换职业上面，不再接在旋风斩下面 | `evidence/w8-r12-skills-844x390.png`，`evidence/w8-r13-skills-844x390.png` | Chrome 画布。不是微信 |
| 学堂确认 | 未选章时「确认」是一颗禁用的按钮，76×44。点森林冒险那一章后变成可点，点下去进入学词（tree / 树，听一听、选意思、键盘拼写） | `evidence/w8-r12-learn-844x390.png`，`evidence/w8-r13-learn-844x390.png`，`evidence/w8-r13-learn-ready-844x390.png`，`evidence/w8-r13-learn-study-844x390.png` | Chrome 点按。不是微信 |
| 选年级 | 未选年级时「选好了，去起名字」是禁用按钮。点三年级后可点，点下去进入起名字 | `evidence/w8-r12-grades-844x390.png`，`evidence/w8-r13-grades-844x390.png`，`evidence/w8-r13-grades-ready-844x390.png`，`evidence/w8-r13-create-844x390.png` | Chrome 点按。不是微信 |
| 上一章 | 按钮在底部，不在说明纸里。第 1 章时禁用。点下一章到第 2 章，再点上一章回到第 1 章 | `evidence/w8-r12-stages-844x390.png`，`evidence/w8-r13-stages-844x390.png`，`evidence/w8-r13-stages-next-844x390.png`，`evidence/w8-r13-stages-prev-844x390.png` | Chrome 点按。不是微信 |
| 给家长 | 说明在左，设密码和数字键在右。再输是 52×44，没有截断。这一轮又跑了原有密码路径：2580 再输 2580，写入 172 字节，解开后是「数据保存在当前设备」 | `evidence/w8-r11-guide-setup-844x390.png`，`evidence/w8-r13-guide-setup-844x390.png`，`evidence/w8-r11-phone.log` | Chrome 点按。不是微信 |
| 战斗 | 从村子点对战，再点小战斗进入。按钮是攻击、格挡、治疗，没有「1 攻击」。答对题后敌人血量到 0，结算打开 | `evidence/w8-r13-battle-844x390.png`，`evidence/w8-r13-closeout.log` | Chrome 点按。不是微信 |
| 结算 | 标题是「胜利！」。继续可点，点回去回到关卡。没有再因读取 `won` 进不去 | `evidence/w8-r13-battle-results-844x390.png` | Chrome 点按。不是微信 |
| 起名字 | 标题点新的冒险，选三年级，点选好了。六张职业卡和重选年级都在画面里，没有「按 1 到 6」 | `evidence/w8-r13-create-844x390.png` | Chrome 点按。不是微信 |
| 期中挑战 | 先把 pep_g3_01、pep_g3_02 标成已通过，再用 learnWord 在 2026-01-15 记下 56 张词卡，然后在地图上点期中挑战。开场是「三年级上 · 期中挑战」。点开以后是期中守护者和攻击。再点攻击出现题目和选项，没有失败文案 | `evidence/w8-r13-stages-exam-844x390.png`，`evidence/w8-r13-exam-intro-844x390.png`，`evidence/w8-r13-exam-battle-844x390.png`，`evidence/w8-r13-exam-question-844x390.png` | Chrome 点按。不是微信 |
| 包体 | 父提交合计 20,284,459。这一轮主包 1,248,672。art-json 1,464,211（补了 95 份考试图集 JSON，没有重压图）。其余分包字节与 r12 相同。合计 20,572,092。低于 20,971,520（余 399,428），也低于 31,457,280（余 10,885,188）。每个分包低于 2,097,152。退出码 0。这是磁盘数，不是上传体积。public 图仍是 297 个、31,515,282 字节。包内 mp3 0，public 词 mp3 0 | `evidence/w10-size-r13.log`，`evidence/w10-resource-r13.json` | 磁盘，按 packOptions.ignore |

`game.cjs.js` 现在是 742,950 字节，SHA256 `d1643ee2ce97335b6e875bf26f44138a5a327dd8d25613d100a0b5c34d7414a9`。复习一次点击、字形缓存、裁剪、字体加载、p05、网页构建这一轮没有重跑，不把旧日志写成新的通过。`src`、`desktop`、根 `package.json`、CI、main、PR #51、PR #52、森林章节没有改。`?p06` 和 P0.6.1 工装没有改字节。没有建 PR，没有合入，没有打 tag，没有发布。词音仍是 0/863，没有生成或购买。


## W1–W4 施工记录（2026-11-30）

起点 `c1b16643460cf7bf073132a69c78e0363930b2d3`。工作分支 `wechat/w1-merge-main`。`origin/main` 是 `83810053889552c9eed08f3119b358ab9a19fa41`。本机是 Linux，没有微信开发者工具，没有 say / afconvert，没有云环境。证据来源是 Node，或 Chrome 适配器重放 paintFrame。不是开发者工具，不是模拟器，不是真机。

| 项 | 状态 | 证据 | 说明 |
|---|---|---|---|
| W1 合并与 lib | 完成 | `evidence/w14-w1-gates.log` | 一个合并提交。CATALOG_WORDS 1694。p05 checks 453 → 453，因为 p05 不检查词表长度。 |
| W2 开发者工具 | 未验证（工具侧） | 无 | 本机没有 `/Applications/wechatwebdevtools.app`。没有登录，没有截图，没有 verify 提交。 |
| W3 词音 | 未完成 | `evidence/w14-w3-word-audio.log`，`evidence/w14-w3-make-audio.log` | 阻塞：缺云环境。清单是空的，覆盖 0/1694。解析器三条分支在 Node 假 wx 上各走了一次。没有生成 m4a，没有发明 fileID。 |
| W4 分包和图片 | 未验证（工具侧） | `evidence/w14-w4-asset-plan.log`，`evidence/w14-w4-subpackage.log` | 启动包是 art-ui、art-world、fonts。启动解码 16。Node 证明了分包并发 3、失败重试一次、载入中和淘汰。开发者工具截图、首帧毫秒、场景往返没有跑。 |
| 死资源 | 完成 | `evidence/w14-w4-unmapped.json` | 删了 3 个未映射且路径含 forest 的文件，406822 字节。另外 8 个 forest 文件仍被角色外观加载，留着。其余 110 条 unmapped 只列清单。 |

本轮无真机证据，P0.6 门禁结论不变。

## 装备图标和学叶（ce250152 之后）

本机是 Linux，没有微信开发者工具，没有真机，不能调用 `wx.loadSubpackage`，也不能按微信设备的方式 `loadFontFace` 读 TTF。下面凡是写「未验证」的，都没有当成通过。Node 场景图和 Chrome `measureText` 只说明仓库里的布局数字，不是开发者工具截图，不是真机截图。

本轮无真机证据，P0.6 门禁结论不变。

| 项 | 状态 | 说明 |
|---|---|---|
| B1 衣柜图标 | 仓库内完成 | 正式图集在 `public/assets/warm/atlas/atlas_equip_icons.png` 和同名 `.json`。`BootScene` 和 `load.ts` 的 ATLASES 表没有这个 key。`WardrobeScene.preload` 用 `this.load.atlas` 加载。帧在时画 `equip_{id}`，帧不在时仍用整/背/饰/头/装。Node 里装上 `__LEXI_READ_ASSET__` 后，衣柜出现 `equip_traveler` 和 `equip_forest-cape`，没有单字占位。点第二行后 `equippedOutfitId` 从 traveler 到 forest-cape，再点第一行回到 traveler。这是 Node 内存档，不是微信存档。844×390 的 Chrome 测量是 font 14、hit 44、gap 8、overflow 0。 |
| B2 学堂学叶 | 仓库内完成，学词卡片没有打开 | `study_leaf_card` 合进 `atlas_ui_core`，矩形 `{x:842,y:2,w:176,h:176}`，叶子像素与正式单图一致。九宫格切线是 0，整张贴上，不改 3px 笔画。`layoutLearn` 在学词态且 `frameRect` 有宽时把这帧画在 Aa 羊皮纸上，Aa 字幕 `layer` 是 `over`。帧不在就只留羊皮纸。裸 `start("learn")` 停在选章页，没有进入学词态，所以没有看到 Aa 卡片上的叶子。 |
| B3 失败结算 | 仓库内四个视口的门禁数字达到 | Chrome `measureText`，词是 apple/book/cat/classroom/dog，答对 1。844：font 14，hit 48，gap 8，overflow 0。667：font 14，hit 46.15，gap 8，overflow 0。915：font 14，hit 50.71，gap 8.45，overflow 0。1024：font 14，hit 94.52，gap 9.71，overflow 0。不是开发者工具，不是真机。 |
| B4 回顾结局 | 未验证（缺真机） | 代码把「回顾结局」放在设计框 492,16,92×48，「换角色」放在 592,16,140×48，两框间距 8。Node 内存档把一章标成已通过后，村子场景里能找到这两个字。没有 `wx.reLaunch`，没有微信存档，没有点进结局。 |
| B5 设备字体 | 未验证（缺真机） | `wechat/platform/font.ts` 把 TTF 读成 Data URL 交给 `wx.loadFontFace`。这台机器不能按微信设备那样读 TTF。没有把字体写成已加载。 |
| B6 考试守护者 | 未验证（工具侧） | `wechat/platform/subpackages.js` 在 `wx.loadSubpackage` 不是函数时记「loadSubpackage missing」，不改布局。这里没有这个函数。没有声称守护者出现在设备上。 |
| B7 体积 | 磁盘数字，上传体积未验证 | 加图前主包 1,725,867 字节，余量 371,285。加图后主包 1,746,584 字节，余量 350,568，大于 100KB。art-ui 从 1,178,338 到 1,433,844。可导入合计从 20,416,817 到 20,693,040，低于 20,971,520 提示线 278,480。unmapped 前后都是 19。`check-asset-plan.cjs` 的 unmapped 断言通过后，仍因 ce250152 上就有的 5 个 forest `.json.png` 退出码 1。没有为省字节去缩字体。 |

`pack-art.mjs` 没有按原样执行。它会把已经压成 webp 的包重新写成暖色大图，并丢掉非暖色的 art-index 项。新图集按现有暖色图集的方式进了 art-ui，帧表进主包。整份 public JSON 的紧凑表是 624KB，放进主包会超过 2,097,152，所以 `pack-atlas-compact.mjs` 只收 `warm/atlas` 和 `atlases`，和 `pack-main-json.mjs` 同一范围。班级、章节、考试 JSON 仍在 art-json 分包。Pillow 和 ffmpeg 的无损 webp 都不能逐像素还原这两张图，art-ui 里放的是 PNG 原字节。`required-but-not-packed` 从 2 张 400,146 字节变成 9 张 492,732 字节，多出来的是正式单帧和 `study_leaf_card.png`，它们不进 art-index，所以 unmapped 没有增加。

命令：`npx tsc --noEmit` 退出码 0。`npx vitest run src/domain/wardrobe-list.test.ts` 8 通过。`node wechat/tools/build-lib.mjs` 成功。`node wechat/tools/check-engine.cjs` 成功。`node wechat/tools/scene-smoke.cjs` 18/18。没有改 `desktop/`，没有跑桌面测试，没有改版本号，没有打 tag，没有发布。

另一台机器（macOS，微信开发者工具）2026-12-02 复核：`node wechat/tools/size-report.cjs` 重跑 `w10-resource-r4.json`，主包 1,746,584、art-ui 1,433,844、可导入合计 20,693,040，和 `w10-size-b7-after.json` 一致；r4 之前停在加图前的 1,725,655 / 20,416,605，这次一并对齐，只改数字，不改结构。同一轮在开发者工具里看到衣柜两行的小图标和学堂「Aa」卡上的双叶，两屏仍是 14/44（46）/8/0，所以 B1、B2 从「未验证」变为「开发者工具通过」；B3 仍进不去（考试入口打不开），B5、B6 仍缺真机。这是开发者工具，不是真机。

## C1–C5（f6c49e4 之后）

本轮无真机证据，P0.6 门禁结论不变。

起点 `f6c49e4a543749b915ded5f5d99e80b6ceda12cf`。分支 `cursor/wechat-native-c1-c5-c188`，在这个提交上普通追加，没有 amend，没有 rebase，没有 force-push。版本号仍是 1.0.8。没有打 tag，没有 Release，没有提审，没有合入 main，没有跑 `cli preview` / `cli upload`。没有改 `desktop/`。没有重做衣柜图标、学堂叶枝和上一轮体积账。`--check` 仍是 Bowen 已提交的那一套。

这台机器是 Linux，没有微信开发者工具，没有真机，没有 `wx` 存档。下面凡是写「未验证」的，都没有当成通过。Node 读文件和 `npm run check:wechat` 不是开发者工具，也不是真机。

### C1. CI 闸门

根 `package.json` 在原有 scripts 之后加了 `check:wechat`。命令串是：`build-lib`、`git diff --exit-code -- wechat/lib`、`check-engine`、`check-catalog`、`check-save`、`check-uuid`、`check-page-chain`、`size-report.cjs --check`、`scene-smoke.cjs --check`。`.github/workflows/check.yml` 只在 `npx vitest run` 后面加了 `npm run check:wechat`。`check-asset-plan.cjs` 没有进这条链。

在这台 Linux、Node 22、Vite 8.3.6 上，未改源码时 `build-lib` 产物与已提交的 `wechat/lib` 逐字节相同（`domain.cjs.js` 与 `game.cjs.js` 的 sha256 不变），所以没有改成「把 sha256 写进 evidence 再比对」。

本地演示：

| 情形 | 结果 |
|---|---|
| 把 `evidence/w10-resource-r4.json` 的 `mainBytes` 加 1，不刷新 | `size-report.cjs --check` 退出码 1。日志：`check FAILED evidence/w10-resource-r4.json`，路径 `mainBytes: 1746585 -> 1746584`。随后已还原该文件。 |
| 把 `wechat/engine/coords.ts` 的 `UI_GAP` 改成 9，跑 `build-lib`，不提交 lib | `git diff --exit-code -- wechat/lib` 退出码 1，差异在 `wechat/lib/game.cjs.js`。随后已还原源码并重建 lib，diff 退出码 0。 |
| C1 提交之后、C2 改包之前，工作区干净 | `npm run check:wechat` 退出码 0。`scene-smoke` 18/18，两份 `--check` 都打印 `check OK`。 |

GitHub Actions 整份 `check` job（eslint、vitest、`check:wechat`、`npm run build`）要等开出的 PR Checks。上面三行是本机命令，不是 Actions 日志。

`check-page-chain.cjs` 每次成功都会覆写 `wechat/evidence/w8-chain-r2.json`。这次跑出来衣柜 `texts` 是 11，仓库里仍是 13。脚本退出码仍是 0，CI 串不会因此变红。本轮没有刷新这份旧证据。

### C2. 考试图集文本

独立核对后，原因链成立，按最小改动做了：

1. `StageMapScene.drawExamNode` 第一行在 `atlas_exam_ui` 不存在时直接返回。
2. `exam-art.ts` 的 `queueExamUi` 加载 `/assets/exam/ui/atlas_exam_ui.png` 和同目录 json。
3. `wechat/engine/scene.ts` 的 `Loader.start` 只从 `__LEXI_READ_ASSET__` 取文本，没有文本就记 `asset text missing`，不 `textures.add`。
4. `compact.js`、`assets/atlas-json/index.js`、`packages/art-json-index.js` 原先都不含 `assets/exam/`。
5. 像素已在 `packages/art-index.js`：`assets/exam/ui/atlas_exam_ui.png` → `packages/art-extra-14/assets__exam__ui__atlas_exam_ui.webp`。

`pack-json.mjs` 的 wanted 增加了 `key.startsWith("assets/exam/")`，然后重跑了 `node wechat/tools/pack-json.mjs`。`app.json` 仍只有一个 `packages/art-json`，没有分裂出 `art-json-02`。`subpackage-names.js` 没有变化。

体积账（`size-report.cjs` 刷新 `evidence/w10-resource-r4.json`，和代码在同一提交）：

| 项 | 刷新前 | 刷新后 |
|---|---|---|
| 考试 JSON | 不在包内 | 95 份，259,864 字节（ui 3,544 / midterm 64,226 / final 192,094） |
| art-json | 1,204,347 | 1,464,211（正好加上 259,864）。JSON 正文合计 1,463,816，hold 页仍是 395 字节 |
| 主包 | 1,746,584 / 2,097,152，余 350,568 | 1,769,045 / 2,097,152，余 328,107 |
| 可导入 | 20,693,040 / 20,971,520，余 278,480 | 20,975,365 |

主包多出来的 22,461 字节是 `packages/art-json-index.js`（23,876 → 46,337）。预估把可导入写成 20,952,904、距 20,971,520 还剩 18,616，没有算这张路径表。实陆是 20,975,365，比预估高 22,461，并超过 20,971,520 提示线 3,845。`size-report.cjs` 因此打印 `OVER_20MB_WARN`，个人主体 30MB 线仍通过，退出码 0。没有删考试图，也没有在这个提交里改成紧凑帧表。

`packed images` 从 461 / 17,939,343 变成 556 / 18,199,207，多出的 95 个、259,864 字节是后缀为 `.json.png` 的考试文本，不是新像素。`art-index` 仍是 302。`required-but-not-packed` 仍是 9 张、492,732 字节。

Node 证据（设了 `__LEXI_READ_FILE__` 再调 `read-asset.js`，不是开发者工具）：`assets/exam/ui/atlas_exam_ui.json` 读到 3,544 字节、12 帧，含 `map_node_exam_midterm_locked/ready/cleared` 和 `map_node_exam_final_locked/ready/cleared`。三年级期中 idle 的 json 也能读到。`check-page-chain` 里的 `exam-battle` 仍是 Node，而且没有装这个读文件函数，所以那一行 `nodes 1 texts 1` 不能当成入口或守护者已经画出来。

`check-asset-plan.cjs`：unmapped 前后都是 19。仍是原来那 5 个 forest `.json.png` 导致退出码 1。没有为了接这条链去改那 5 个文件。

开发者工具验收（地图上的「期中挑战」、考试中间的守护者立绘和 HP 条、该屏 14/48/10/0）：未验证（工具侧）。

### C3. 失败结算页

`layoutResultsLoss` 里「再试一次」「回地图」的 `place` 字号从 18 改成 14。`screenFontPx` 把 18 画成 16、把 14 画成 14。按钮文案本来就是前缀匹配：`includes("再试一次")` 和 `/^回地图/`。`prepareExamFailShare` 里再试一次的 `pointerup` 用 `host.examId` 重新 `start("exam-battle")`。这是读代码，没有点过。

几何、羊皮纸内的标题和答对数、两个按钮是否压边、点「再试一次」是否同一场、点「回地图」是否离开、截图：未验证（工具侧）。没有把 Node 或 Chrome 的 `measureText` 写成开发者工具或真机结果。

### C4. 通关后的回顾结局

`layoutVillage` 里「回顾结局」已是设计框 `s.box(492, 16, 92, 48)`，「换角色」是 `s.box(592, 16, 140, 48)`，两框相隔 8。`对战` 是 `s.box(372, 28, 112, 104)`，右缘 484，与回顾结局相隔 8。没有改这段布局。

没有 `wx.getStorageSync`，没有备份，没有写入通关态，没有 `wx.reLaunch`，没有从标题走「继续学习」，没有点回顾结局，没有还原存档。未验证（缺真机）。

### C5. 字体

`wechat/platform/font.ts` 的 `PACKED_FACES` 仍是 12 个 face。没有能读这些 TTF 的微信运行时，没有 ok/fail 计数，也没有在两种字体下重跑村口八屏、入口三屏和考试页。

系统字：未验证（缺真机）。没有新的 14/44/8/0 或 14/48/10/0。
分包 TTF：未验证（缺真机）。没有新的 14/44/8/0 或 14/48/10/0。

### 整轮命令

在 C3 的 lib 已提交、工作区除 `check-page-chain` 临时改写的 `w8-chain-r2.json`（已还原）之外干净时：

| 命令 | 退出码 |
|---|---|
| `npx tsc --noEmit` | 0 |
| `npm run check:wechat`（含 `build-lib`、`git diff --exit-code -- wechat/lib`、五个 check、两个 `--check`） | 0。`check OK evidence/w10-resource-r4.json`。`check OK evidence/w7-scene-smoke.json`。`scene-smoke 18/18` |
| `npx vitest run --testTimeout=30000` | 先因本机没有 fonttools，`subset-copy.test.ts` 与 `answer-reveal-words.test.ts` 失败。装上 CI 同款 `fonttools` 和 `brotli` 后重跑，退出码 0：90 个文件通过，661 passed，1 skipped。`desktop/protocol-path.test.ts` 在这台 Linux 上没有失败，没有为它改代码。 |

上传体积、开发者工具截图和真机字体仍是未验证。本轮无真机证据，P0.6 门禁结论不变。

## 页面链矩阵（2026-12-03，基线 f6c49e4a543749b915ded5f5d99e80b6ceda12cf）

`evidence/w8-chain-r2.json` 的衣柜 `texts` 从 13 改成 11。不是回归，也不是掉字。`e339ee0` 给 `layoutWardrobe` 的返回值加了 `skipMasks: true`（`wechat/engine/phone-v02.ts` 第 673 行）。被遮罩的占位词卡不再进 layout 输出，所以这一行 `paint` 数到的 texts 少了 2。nodes 仍是 13，font 仍是 14。矩阵一共 18 行，只有这一行变了，其余 17 行没有变化。上一轮衣柜文字从 12 变成 7，也是因为行标签改到 mask 里画。这次用 `node wechat/tools/check-page-chain.cjs` 刷新。来源是 Node 页面 `port.js`，不是微信开发者工具，也不是真机。

## 图集文本包与页面链闸门（2026-12-03 下午）

### 1. `check:wechat` 里的页面链改成 `--check`

原来这条链跑的是 `check-page-chain.cjs` 的写模式：证据过期会被静默刷新，退出码仍是 0，等于没有闸门。根 `package.json` 的 `check:wechat` 改成 `check-page-chain.cjs --check`。

演示（Node）：把 `evidence/w8-chain-r2.json` 的 `matrix[0].texts` 改成 99 后，

- `node wechat/tools/check-page-chain.cjs` → 退出码 0，并把文件写回 29。CI 以前走的就是这一条。
- `node wechat/tools/check-page-chain.cjs --check` → 退出码 1，日志 `check FAILED evidence/w8-chain-r2.json: 1 difference`。

### 2. `art-json` 分包从来没被下载过

`assets/exam`、`assets/classes`、`assets/chapter` 的图集 JSON 都在 `packages/art-json` 里，而：

- `BOOT_PACKS` 只有 `art-ui`、`art-world`、`fonts`；`app.json` 的 `preloadRule` 同样是这三个。
- `packages/asset-plan.js` 里没有 `art-json`。
- `port.js` 的 `syncScene` 调 `ensurePacks(packagesFor(urls))`，分包名只从**图片**路径推，永远是 `art-extra-NN`。
- `platform/read-asset.js` 的 `readPackedFile` 是同步 `readFileSync`，不会等分包下载。

所以文本读不到时 `textures.add` 不执行，`StageMapScene.drawExamNode` 第一行直接 return。`pack-json.mjs` 把字节装进了包，但真机上没有任何路径把它下载下来。

修法：

- `platform/subpackages.js` 给 ensure 函数挂 `done(name)`，可以同步问「这个分包下载好了吗」。
- `pages/game/port.js` 进页面就 `ensure(["art-json"])`；`stages`、`battle`、`exam-battle` 在文本包未就绪时先画「载入中」，包到了再 `runtime.start`。Node 和没有 `loadSubpackage` 的自动化会话保持原行为，不拦场景。
- 没有加进 `BOOT_PACKS`：那会在启动页多下 1.46MB，而这几个图集只有进游戏后才用得上。

证据（Node 模拟真机：`loadSubpackage` 120ms 后成功，成功前 `readFileSync` 抛错）：

| 走法 | 第一帧 | 包到之后 |
|---|---|---|
| `port.start("stages")` | `载入中` | `stages`，`textures.exists("atlas_exam_ui")` 为 true，exam 相关 failures 0 |
| 直接 `runtime.start("stages")`（旧行为） | 地图 12 行文本 | `atlas_exam_ui` 仍为 false，failures 1 |

这两条都是 Node，不是开发者工具，也不是真机。真机上的下载耗时、首次进入是否看到「载入中」、考试入口是否真的出现，仍未验证。

### 3. 体积

主包 1,769,045 → 1,771,103（+2,058，`port.js` 与 `subpackages.js`），可导入 20,975,365 → 20,977,423，仍高于 20,971,520 提示线 5,903，个人主体 30MB 线通过。`wechat/lib` 没有变化，这两个文件不进 bundle。

### 4. 整轮命令

`npm run check:wechat` 退出码 0：`check OK evidence/w8-chain-r2.json`、`check OK evidence/w10-resource-r4.json`、`check OK evidence/w7-scene-smoke.json`、`scene-smoke 18/18`。刷新 `w10-resource-r4.json` 只改 `mainBytes` 与 `importableBytes` 两个数。

## 开发者工具实跑（2026-12-03 15:05–15:17）

环境：微信开发者工具 2.02.2611301，基础库 3.18.2，项目 `wechat/`，AppID `wx63db876009dfe905`，`envVersion=develop`，模拟器 844×390、dpr 3，自动化 `ws://127.0.0.1:9420`。

### 1. 这个会话里没有 `wx.loadSubpackage`

页面里 `typeof wx.loadSubpackage` 是 `undefined`，`wx.canIUse("loadSubpackage")` 是 `false`（`wx` 共 750 个键，没有这个 API）。所以 `port.js` 的闸门走的是「运行环境没有下载能力就别拦场景」那条早退分支：`stages` 直接起，不出现「载入中」。这不是闸门失效，是这条会话里闸门的入口条件不成立。真机上有没有这个 API，开发者工具这条通道回答不了。

连带现象：分包文件在文件系统里 `readdirSync` 列得出来，`readFileSync` 一律 `permission denied`（`art-extra-10` 实测：目录 17 个文件，逐个读全部拒绝）。上一轮会话下载过的包（`art-json`、`art-extra-15`、`art-extra-16`）文件可读。因此：

- 顶部失败带常驻 `subpackage preload unavailable: wx.loadSubpackage is missing`。
- `assets/chapter/bosses/bootprint/boss_bootprint_w_{attack,hit,defeat}@2x.png` 解码失败，落在 `failures` 里。`public/assets` 里三张图都在，`packages/art-extra-10` 里也有对应 webp，只是这个包没被下载。是环境现象，不是资产缺口。

### 2. 闸门的真实路径另用可控分包跑通

开发者工具里没有下载能力，就把 ensure 换成可控版本再走一遍 UI：页面 `__LEXI_ENSURE_PACKS__` 换成「只登记不 resolve」的函数、`done()` 恒 false，进页面后 `ensure(["art-json"])` 挂起。

| 步骤 | 结果 |
|---|---|
| 选角色 → 标题 → 村子（未进关卡） | 正常，`held` 3 条待下载 |
| 点「对战」 | `_shown.texts` 只有 `["载入中"]`，`hits` 为空，画面是 `#143d2c` 底 + 「载入中」 |
| 放行（resolve 全部）后 300ms | `stages`，地图 12 行文本齐全，含「期中挑战」按钮，`atlas_exam_ui` true |

截图：`_run/shots/dt11-hold-loading.png`（载入中）、`dt12-hold-stages.png`（放行后的关卡地图）。这是小程序运行时里的实跑，不是 Node 模拟。

### 3. 走了一遍主链

冷启动 5s：2 条 `info`，0 条 `warn/error`，0 个 exception。

选角色 → 标题 → 村子 → 学堂（学一学/听一听/选意思/拼一拼）→ 词卡册（13 张卡）→ 技能卡（盾击 ★3、战吼 ★1）→ 衣柜 → 复习桌 → 同机练习 → 对战（关卡地图，第 2/62 章）→ 期中挑战（介绍页 → 第 1 题「n. 名字」三选一 → 第 2 题「can」）→ 再战（学习者 vs 爪爪灵，攻击/格挡/治疗）。

过程中写入了存档：今日目标从 0/4 变成 2/4。截图在 `_run/shots/dt2`–`dt15`。

### 4. 仍然没验证的

- 真机上 `wx.loadSubpackage` 是否存在、`art-json` 实际下载耗时、首次进关卡是否真的闪一帧「载入中」。
- 真机上 `atlas_exam_ui` 是否真的注册成功（开发者工具里文本一直可读，看不出差异）。
- 开发者工具正常模式（非自动化会话）有没有 `loadSubpackage`。本轮只跑了自动化会话，没法回答。

## 真机闸门与开发者工具正常模式（2026-12-03，基线 3a70e36cdee55379ad79ff8fc5acc9ae5bc9646c）

本轮无真机证据，P0.6 门禁结论不变。

### P0. 真机验证 `art-json` 闸门：未验证

没有改代码。四项都没有记录，所以这条没有验完：

- `typeof wx.loadSubpackage` 与 `wx.canIUse("loadSubpackage")` 的真机返回值
- 从点「对战」到关卡地图出现的时间
- 首次进关卡有没有可见的「载入中」闪帧
- 关卡地图上有没有「期中挑战 / 期末挑战」，守护者头像有没有画出来

也没有期中挑战题面，没有失败带。

原因：这台云环境没有 iOS 或 Android 真机，也不能手动打开微信开发者工具。没有跑 `cli auto`、`cli preview`、`cli upload`。没有把 `art-json` 加进 `BOOT_PACKS`，没有改 `StageMapScene.drawExamNode` 的守卫，也没有在 `ensure` 的 `then` 里留时间戳。

### P4. 开发者工具正常模式：未验证

没有手动打开开发者工具，所以没有控制台两行、AppData 里 `__LEXI_SUBPACKAGE__`、关卡地图这三张截图，也不能写「正常模式有没有 `loadSubpackage`」的结论。

原因与 P0 相同：这台云环境不能手动打开开发者工具。没有用自动化会话代替正常模式，因为上一轮已经记过自动化会话里没有这个 API，那不能回答正常模式。

## 考试图集紧凑表（P2，2026-12-03）

期中挑战题面截图与压缩前一致：未验证。P0 没有真机，这台环境也不能打开开发者工具，没有压前压后的题面截图可以比。

`scene-smoke --check` 压前压后都是 `18/18`，退出码 0。这条脚本本身不打印 images。它 `start("exam-battle")` 后画出来的那一帧是 nodes 0、images 0，压前压后一样。

另外用页面同一条 `port.paint` 量了播种后的 `exam_g3_s1_mid`（`markChaptersCleared(["pep_g3_01","pep_g3_02"])` 和 `markExamWordsLearned("exam_g3_s1_mid")`，再读文本）。压前压后都是：

| 画面 | images | 文本 |
|---|---|---|
| 介绍页 | 22 | 「三年级上 · 期中挑战」和准备说明 |
| 介绍页关掉之后 | 25 | 「期中挑战」 |

22 和 25 落在文档写的 22–25 里。介绍页和战斗页的图片盒子（x/y/w/h）与压前逐条相同。来源是 Node，不是开发者工具，也不是真机。

体积（`size-report` 写模式，再 `--check` 退出码 0）：

| 项 | 压前 | 压后 |
|---|---|---|
| mainBytes | 1,771,103 | 1,810,734（+39,631） |
| packages/art-json | 1,464,211 | 1,204,347（−259,864） |
| importableBytes | 20,977,423 | 20,757,190 |

20,757,190 低于 20,971,520。主包涨幅 39,631 小于 art-json 减少的 259,864。`w10-resource-r4.json` 只动了这三个数。`w10-json-plan.json` 是 `pack-json` 自己的复制清单，考试 95 份离开这个分包后由工具改成 158 份、1,203,952 字节。控制台里的 `packed images` 从 556 / 18,199,207 变成 461 / 17,939,343，少的正好是 95 个、259,864 字节的 `.json.png`，这三项不在 r4 账本里。`art-extra-*` 的字节没有变。

## `wechat/tsconfig.wechat.json` 第一批（P3，2026-12-03）

只清 TS7016。加了 `wechat/assets/audio/words/index.d.ts` 和 `wechat/platform/word-audio.d.ts`。没有改运行时，没有动 `wechat/lib`，没有把 `tsc` 接进 `check:wechat`。

`npx tsc -p wechat/tsconfig.wechat.json --noEmit` 清之前退出码 2，253 条。分类是 `grep "error TS"` 再按错误码计数：

| 错误码 | 条数 |
|---|---|
| TS2503 | 153 |
| TS2339 | 32 |
| TS2554 | 26 |
| TS2345 | 11 |
| TS2353 | 9 |
| TS2550 | 9 |
| TS2322 | 4 |
| TS7006 | 3 |
| TS7016 | 2 |
| TS2531 | 2 |
| TS18046 | 1 |
| TS18048 | 1 |

两条 TS7016 都在 `wechat/platform/tts.ts`：`../assets/audio/words/index.js` 和 `./word-audio.js`。

清完之后退出码仍是 2，总数 251。TS7016 为 0，上表其余错误码的条数没有变。

## 真机闸门与开发者工具正常模式（2026-12-03，基线 a525aaaac844b9ebd674bdf2af0d7db72471c279）

本轮无真机证据，P0.6 门禁结论不变。

### P0. 真机验证 `art-json` 闸门：未验证

没有改代码。四项都没有记录，所以这条没有验完：

- `typeof wx.loadSubpackage` 与 `wx.canIUse("loadSubpackage")` 的真机返回值
- 从点「对战」到关卡地图出现的时间
- 首次进关卡有没有可见的「载入中」闪帧
- 关卡地图上有没有「期中挑战 / 期末挑战」，守护者头像有没有画出来

也没有期中挑战题面，没有失败带。

原因：本云环境没有真机，也不能手动打开开发者工具。没有跑 `cli auto`、`cli preview`、`cli upload`。没有把 `art-json` 加进 `BOOT_PACKS`，没有改 `StageMapScene.drawExamNode` 的守卫，也没有在 `ensure` 的 `then` 里留时间戳。

### P4. 开发者工具正常模式：未验证

没有手动打开开发者工具，所以没有控制台两行、AppData 里 `__LEXI_SUBPACKAGE__`、关卡地图这三张截图，也不能写「正常模式有没有 `loadSubpackage`」的结论。

原因与 P0 相同：本云环境不能手动打开开发者工具。没有用自动化会话代替正常模式。上一轮已经记过自动化会话里没有这个 API，那不能回答正常模式。

## 考试拼写题（P5，2026-12-03）

本轮无真机证据，P0.6 门禁结论不变。

开发者工具走到拼写题：未验证。真机键盘弹出、以及键盘上的「完成」提交：未验证。原因：本云环境没有真机，也不能手动打开开发者工具。没有跑 `cli auto`。

Node 对照（`pages/game/port.js` 的 `paint`，844×390，不是开发者工具，也不是真机）：

改前先存了同一场前两道选择题。时钟固定在 `Date.now = () => 1733220000000`，再 `markChaptersCleared(["pep_g3_01","pep_g3_02"])` 和 `markExamWordsLearned("exam_g3_s1_mid")`。改后用同一时钟重跑，`texts` / `hits` 逐条相同（文字、x、y、w、h、fontPx）：

| 题 | texts | hits |
|---|---|---|
| 第 1 题 | 期中挑战；「adj. 快的」用英语怎么说？；第1题 | fast；father；grandfather |
| 第 2 题 | 期中挑战；have 是什么意思？；第2题 | n. 长颈鹿；v. 有；n. 狗 |

拼写题用存档里的 `phaseRun.pending = { wordId: "help", kind: "spelling" }` 进到第 1 题。改前 `texts` 只有「期中挑战」，`hits` 为 0。改后：

| 步骤 | texts | hits | phase |
|---|---|---|---|
| 空输入 | 期中挑战；用键盘拼出「v. 帮助」。；拼好后点键盘上的「完成」；`_ _ _ _`；第1题 | 无 | question / spelling |
| `spell-input` 写成 `he` 再画 | 槽位变成 `h e _ _` | 无 | question / spelling |
| `spell-form` 派发 submit（答案 help） | 期中挑战 | 攻击 | choose，`phaseRun.pending` 为 null |
| 再点攻击 | 期中挑战；good 是什么意思？；第2题 | adj. 好的；n. 朋友；n. 哥哥；弟弟 | question / meaning |

四步都做了：`layoutExam` 按 `kind === "spelling"` 单独画题面、完成键提示和槽位，并带上血条、守护者和头像；`syncSpellField` 只多开考试拼写这一条，用 `wordId` 记 `_spellKey`；`index.wxml` 加了 `confirm-type="done"` 和 `bindconfirm="onSpellConfirm"`；`onSpellConfirm` 派发 submit 之后调用 `this.draw()`。没有改 `ExamBattleScene.ts`，没有把拼写题移出题池。`scene-smoke` 没有加拼写行。

## `wechat/tsconfig.wechat.json` 第二批（P3，2026-12-03）

只清 TS2503、TS2339、TS2554。没有把 `tsc` 接进 `check:wechat`。

清之前是第一批留下的结果：`npx tsc -p wechat/tsconfig.wechat.json --noEmit` 退出码 2，总数 251。分类：

| 错误码 | 条数 |
|---|---|
| TS2503 | 153 |
| TS2339 | 32 |
| TS2554 | 26 |
| TS2345 | 11 |
| TS2353 | 9 |
| TS2550 | 9 |
| TS2322 | 4 |
| TS7006 | 3 |
| TS2531 | 2 |
| TS18046 | 1 |
| TS18048 | 1 |

清之后同一条命令退出码仍是 2，总数 33。目标三个错误码都是 0。分类：

| 错误码 | 条数 |
|---|---|
| TS2345 | 10 |
| TS2550 | 9 |
| TS2532 | 7 |
| TS7006 | 3 |
| TS2322 | 3 |
| TS18048 | 1 |
| TS2503 | 0 |
| TS2339 | 0 |
| TS2554 | 0 |

做法：

- TS2503 全是「找不到命名空间 Phaser」。`wechat/types/phaser-wechat.d.ts` 用 `export = Phaser` 补上命名空间。`tsconfig` 的 `paths` 只在类型检查时改指这份声明，并打开 `allowSyntheticDefaultImports`。打包别名仍是 `wechat/engine/phaser-shim.ts`，`game.cjs.js` 里的 Phaser 对象没有被这份声明改写。
- TS2339：`wechat/types/import-meta.d.ts` 补 `import.meta.env` 的 DEV、PROD、VITE_E2E。`PhoneFill` 补可选 `node`，`PadScene` 补可选 `scene`，画布类型补可选 `getBoundingClientRect`。`GameText` 增加 `displayWidth`（返回已经量好的 `width`）。场景管理器的类型补上 `launch` / `pause` / `isActive` / `isPaused`，并在实现里加上 `isPaused: () => false`。这个宿主同时只有一个场景，没有暂停栈。
- TS2554：`add.rectangle` 的类型多收一个可选 alpha，实现本来就不读第 6 个参数。`add.container` 的类型补上已经实现的子节点参数。`scene.stop` 的类型允许多余的 key。`destroy` 和 `setInteractive` 的类型收下 Phaser 多传的参数，函数体仍按原来的矩形命中和摘除方式做。`make.graphics` 的类型多收一个 `addToScene`，实现本来就不把这支画笔放进场景列表。

运行时因此多出来的只有两处：`isPaused` 恒为 false，以及 `displayWidth` 读 `width`。其余是类型。`wechat/lib/game.cjs.js` 只因这两处重打。没有改 `port.js` 的闸门，也没有改 `read-asset.js` 的读取顺序。

TS2532 的 7 条是 Phaser.Scene 能检查之后才露出来的（角色花环、顶饰、战斗容器）。TS2353 的 9 条和 TS2531 的 2 条不再报，是因为场景上的 `add` 在这份宽松声明里是 `any`，`useHandCursor` 和可能为空的画布不再被这条检查拦住。这两类不在本批要清的三个错误码里，没有另改运行时去消它们。

## 体积账（2026-12-03，工具重写）

`node wechat/tools/size-report.cjs` 覆盖写了 `wechat/evidence/w10-resource-r4.json`。只动了两个数，没有手改：

| 项 | 基线 a525aaaa | 现在 |
|---|---|---|
| mainBytes | 1,810,734 | 1,814,607（+3,873） |
| importableBytes | 20,757,190 | 20,761,063（+3,873） |
| packages/art-json | 1,204,347 | 1,204,347 |

20,761,063 仍低于 20,971,520，余 210,457。涨的是主包里的 `lib/game.cjs.js`（拼写题布局和 `isPaused` / `displayWidth`）、考试页的 `index.js` / `index.wxml`，以及 `tsconfig.wechat.json`。`art-json` 没进 `BOOT_PACKS`。

## web 像素差（2026-12-04，`visual-diff.mjs` 重写）

原来这一项卡在「仓库没有 `dist/`」，脚本只写 `NOT-CAPTURED.json` 退 2。现在 `npm run build` 能出 dist（36 MB，boot 3,403,657 B，低于 4 MB 预算），对照就真跑了：

| 项 | 数 |
| --- | --- |
| 场景 | 先选角色（两边都是空存档：`还没有角色。`） |
| 尺寸 | 844×390，跳过顶部 26px（调试构建那条红字状态带） |
| 逐像素不同 | 256,561 / 307,216 = **83.5%**（三通道差之和 > 60 记为不同） |
| 16×8 网格平均色距 | 158；80/128 格超过 90 |
| 包内图与网页原图 | 同名 **88 张逐字节一致，0 张不同**，217 张在包里找不到同名文件（多半已打进图集，例如 bosses 的单帧） |

**83.5% 不能当门槛，原因是版式本来就是两套：**

- 网页是 1280×800 设计稿，按 16:10 信箱式适配，844×390 视口里画布只有 **624×390**（左右各留 110 的深绿边）；脚本另拍一张把画布 `!important` 拉满视口，几何才同框，信箱那张也留在 `web-profiles-844x390-boxed.png`。
- 小程序是 844×390 的手机版式：`先选角色` 起一张左对齐的羊皮纸卡（56..1011），两个按钮贴左下；网页是把标题、空态、两个按钮居中排在草地上。
- 背景图按不同比例 cover（2.16 对 1.6），裁切位置不同，于是整屏几乎每个像素都在差。真正能说明「图没被改坏」的是上表最后一行：同名图逐字节一致。

两次连跑数字相同（83.5%，256,561），所以它是个可用的**回归基线**：以后改这一屏，跑一次就知道动了多少，再打开三联图 `pixel-diff-profiles-844x390.png` 看红点落在哪。

复现要两步，因为小程序侧只能由开发者工具出图：

1. 开发者工具里 `node _run/snap.cjs` 那条路（`wx.canvasToTempFilePath` → base64 → 落盘），存成 `wechat/evidence/w7/wechat-profiles-844x390.png`；
2. `npm run build && node wechat/tools/visual-diff.mjs`（`--scene`、`--size`、`--wechat` 可换）。

缺任一侧的图时脚本仍退 2 并写 `NOT-CAPTURED.json`，所以没有开发者工具的机器上不会假通过。

### 同一轮：learn「拼一拼」实跑

`evidence/w7/learn-spell-run.json` 记了整条路径（profiles → title → overworld → 学堂 → 选意思 → 答对 → 拼一拼）。要点：

- `learn` 的拼写阶段和考试共用 `spellSlotLetters`：`share` 五格、`smile` 五格，都是 48px 的 well。
- 空值点「完成」不推进，停在本阶段；填 `s` `m` `i` 后字母居中落在前三格；拼对 `share` 后 `本关 14/29 → 15/29`、`今日 1/5 → 2/5`，自动进下一词 `smile`。
- 图：`evidence/w7/learn-spell-empty-844x390.png`、`evidence/w7/learn-spell-partial-844x390.png`。开发者工具，不是真机。

## 1.0.9 同步（2026-12-07，基线 5cb631c）

`git pull` 到 `5cb631c`（tag `v1.0.9`，五个提交）。这一轮没有改小程序版式：上游把「初中毕业」从小灯塔那一关里拆出来，又改了发明家的解锁口径，两条都在域里，场景文件是同一份，所以画面不需要跟。做的是在小程序**自己的包**上把新口径钉住。

### 1. 上游改了什么

- 初中毕业单独成线：`grad_primary`（小学灯塔）和 `grad_junior` 互不当闸，以前那段「所有带毕业块的包 `every()`」已经换成 `primaryGraduationReady`。毕业入口要八下、九上、九下三份还没写的词表齐了才亮，这一版不亮（`juniorGraduationEntryOpen()` 恒 false）。
- 称号目录多了「扬帆 / 初中毕业生」（`p_076` / `s_045`）。`isLiveTitleSource("boss:grad_junior:firstClear")` 返回 false，所以称号页仍是 **9** 个节点，不是 10 个。
- 发明家的门从「任意一个学期期末」改成「当前还开着的年级里的期末」。关掉七年级后，七年级的两场期末不再算；期中一直不算；只把章节打完也不算。已经存下的 `unlockedClassIds` 本身不构成可选（C-12 case 4 原有约定没变）。
- 新存档默认勾 `["G3","G4","G5","G6","Y7"]`；家长确认过、一个年级都没留的存档仍是空集。
- 内容包多了可选的 `role: "curriculum-l2-505"` 桥接包：不进默认词池，也不进毕业闸。这一版没有这个包，所以现有年级列表不变。

### 2. 在小程序自己的包上核对

`evidence/w13-unlock-parity.log`，`node wechat/tools/check-save.cjs`。脚本读的是 `wechat/lib/domain.cjs.js`，不是 `src/` 源码：

| 局面 | 发明家 |
| --- | --- |
| 默认五个年级 + 七年级期末 | 选得 |
| 关掉七年级 + 七年级期末 | 选不得 |
| 关掉七年级 + 三年级期末 | 选得 |
| 只开七年级 + 三年级期末 | 选不得 |
| 关掉七年级 + 七年级期中 | 选不得 |
| 只有 `unlockedClassIds: ["inventor"]`、没有期末记录 | 选不得 |
| 写盘再读回（关掉七年级 + 七年级期末） | 选不得；`selectedGrades` 仍是 `G3..G6` |

最后一行是这次特意加的：存档迁移会用 `gradeScope` 重算 `selectedGrades`，scope 一丢，门就退回「所有期末都算」，网页的 vitest 看不出来。

`check-save.cjs` 本来就在 `check:wechat` 链上，所以这七条进了门禁。闸真的会响：把第二行期望改成「选得」，脚本退 1；改回来复跑退 0。

### 3. 体积与其余门禁

| 项 | 数值 |
| --- | --- |
| 主包 | 1,817,858 → **1,821,362**（+3,504，新域代码） |
| 可导入合计 | 20,764,314 → **20,767,818** |
| 距 20,971,520 | 203,702 字节；30MB 个人主体线通过 |
| `tsc -p wechat/tsconfig.wechat.json` | 0 error |
| `scene-smoke` | 22/22（`title 9`、`create 50`、`grades 15` 都没动） |
| `git diff --exit-code -- wechat/lib` | 干净：macOS 上重建的 `domain.cjs.js` / `game.cjs.js` 与提交的逐字节一致 |

`evidence/w10-resource-r4.json` 上游已重算，`size-report --check` 对得上；`check-page-chain --check`、`scene-smoke --check` 也都对得上，说明这一版没有让任何一页的节点数漂移。

### 4. 没做的

- 初中毕业入口、扬帆楼船、四段战斗、称号发放：上游这批明确「不接」，小程序也不接。没有挂占位节点，也没有借考试背景。
- 像素差仍只有「先选角色」一屏；首页、选年级、战斗、结算、收藏没拍。
- P0 真机闸门、P4 正常模式 `loadSubpackage` 仍是未验证，这两条只能上真机。
- `npm test` 在这台机器上仍有 4 条超时（`answer-reveal-words`、`distractor-fill`、`near-synonym-scan` ×2），单跑加长 timeout 全过；与 1.0.9 无关，是并行 worker 抢 CPU。

## 真机：预览包会丢 webp 与 ttf（2026-12-07）

先说结论：**这台机器上 `cli preview` 打出来的包，一个 `.webp`、一个 `.ttf` 都没有。** 所以现在扫码上真机，会看到缺图缺字的界面；P0 那条「守护者头像有没有画出来」在这种包上一定失败，而且原因不在我们。

### 1. 现象

同一份 `wechat/`（磁盘 20,767,818 字节），`cli preview --info-output` 报的总量是 **4,879,029**，差出来的约 15.9MB 基本就是 webp 加 ttf：

| 类型 | 文件数 | 字节 | 预览包里 |
| --- | --- | --- | --- |
| `.webp` | 235 | 14,864,508 | 全部不在 |
| `.ttf` | 12 | 999,596 | 全部不在 |
| `.png` | 226 | 3,074,835 | 全部在 |

分包一级更直观：

| 分包 | 磁盘 | 预览报 |
| --- | --- | --- |
| `packages/art-extra-03` | 964,972（6 张 webp） | **188**（就是 4 个空页面文件） |
| `packages/art-ui` | png 715,155 + webp 718,294 | 715,343（只有 png） |
| `packages/fonts` | 999,596（12 个 ttf） | **188** |
| `packages/art-json` | png 1,203,952（JSON 改名成 .png） | 1,204,140 |

`packages/art-index.js` 的 302 条映射里有 **235 条指向 `.webp`**，也就是说手机上会少 235 张图，外加全部字体。

### 2. 不是这个仓库的配置

另建一个 30 行的最小工程（一个 page + 一个分包，分包里只放 1 个 png、2 个 webp、1 个 ttf，`packOptions.ignore` 为空），`cli preview` 报 `pkg` = **321,165**，正好等于那张 png 加页面文件；webp 与 ttf 同样不见。所以是这条预览/上传管线按扩展名过滤，不是我们的 `ignore`/`include`，也不是「哪张图没被引用」。

试过但无效（每次都跑了 `--info-output` 核对）：

- `setting.ignoreUploadUnusedFiles: false`：无变化。
- `setting.ignoreDevUnusedFiles: false`：主包 +21,233 字节，分包无变化。
- 两个开关一起写进 `project.private.config.json`：无变化，倒是那个 261 字节的文件被塞进了主包。
- `packOptions.include` 写后缀 `.webp/.png/.ttf`：主包涨到 **35,725KB**，直接被拒（`main package source size 35725KB exceed max limit 2048KB`）——说明 include 只会把文件塞主包，不回分包。
- `packOptions.include` 只写 `.webp/.ttf`、或 `folder: "packages"`：无变化。
- 在最小工程里 `include: folder "pkg"`：`pkg` 仍是 321,165。

### 3. 对真机的意思

- **画面验收不要用这种包**：会缺 235/302 张图和全部字体。
- **API 结论也别从这里取**：一个连图都没带的包，`loadSubpackage` 的耗时、闪帧都没有意义。
- 自检办法：每次预览都加 `--info-output`，看 `packages.art-extra-*` 是否还是 188、`fonts` 是否还是 188。是，就说明包不完整，先修工具链再扫码。
- 原始数字：`evidence/w13-preview-package.json`。

### 4. 还没试的

- 开发者工具界面里「详情 → 本地设置 → 预览/上传时过滤无依赖文件」那个勾（CLI 只能改配置文件，点不到 UI）。
- 换一个开发者工具版本，看是否仍然这样。
- 「真机调试」是不是走同一条过滤（同一个上传管线，估计一样）。

## 进场景前等分包（2026-12-07）

先说结论：有 `wx.loadSubpackage` 时，村子、启动、标题和别的场景先等自己要的分包可读，再 `start`、再解码、再画。`loadSubpackage` 的 success 之后文件仍读不到，就打开该分包的占位页再返回游戏页。分包没好时画面只有「载入中」，不画半张村子。

**这一轮不是 P0.6 通过。** 没有真机，也没有微信开发者工具。下面的检查都在 Node 里。

### 1. 截图上的那句红字

`subpackage art-extra-15 not preloaded: mini programs download a pack only by opening a page inside it` 在 `282bb482` 的源码和 `wechat/lib` 两个包里都搜不到。这句现在只在占位页打不开时写进失败行。状态带点这一行会再走一次 `expose`。

### 2. 原先为什么是绿底加木框

- `app.json` 的 `preloadRule["pages/game/index"].packages` 仍是 `art-ui`、`art-world`、`fonts`。`BOOT_PACKS` 同样这三个。没有把 `art-extra-*` 加进启动预载。
- `asset-plan` 的 `base[0]` 是 `assets/atlases/actors.png`，打包成 `packages/art-extra-15/assets__atlases__actors.webp`。overworld 还要 `art-extra-01`、`02`、`04`、`09`，外加已经预载的 `art-ui`、`art-world`。村子背景 `bg_village_2x.webp` 和 `atlas_village.webp` 在 `art-ui` 里，是 webp。
- 原先 `syncScene` 只是 `ensure(packagesFor(urls))`，不等完成就 `start`。`armImages` 立刻解码 base；解码失败记进 `decodeFailed`，场景照样变成可画。页面底色是 `app.json` 的 `#143d2c`，木框是界面框，图没挂上。
- `ensure.done` 写在 `return` 后面，调用方拿不到。

### 3. 现在怎么等

- `ensure(names)` 只调 `loadSubpackage`（并发 3）。有 `getFileSystemManager().accessSync` 时，抽查该包一条真实文件（图集索引或 `art-json` 索引的第一条；字体包抽 `NotoSansSC-Regular-core.ttf`）。读得到才 `done("load")`。读不到不记红字，留给占位页。没有 `accessSync` 时仍信任 success，避免没有文件系统的检查被卡住。
- `ensure.expose(names)`：还不可读就 `navigateTo` `/packages/<name>/pages/hold/index`，一次一个。占位页 `onReady` 在栈深不是 1 时 `navigateBack`，`onUnload` 叫醒等待方。返回后记 `done("page")`。样例文件仍不在（预览包丢掉 webp）也记成已进入，避免来回跳页。`navigateTo` 失败才写入上面那句红字，并且 `done` 保持 false。
- `ensure.reenter(names)`：`createImage` 失败、且这个包还没走过占位页时，再打开一次。每个地址只试一次。
- `port.js` 把 `runtime.start` 包了一层。有 `loadSubpackage` 时，场景分包没好就停在「载入中」，点击无效。好了再 `start`，这一场景的图解码完再画。`stages`、`battle`、`exam-battle` 额外等 `art-json`，因为图集文本是同步读的。没有 `loadSubpackage` 的 Node 和自动化会话不拦场景。
- `app.js` 启动仍只 `ensure(BOOT_PACKS)`，不在 `onLaunch` 里 `navigateTo`。
- 占位页：自定义导航、横屏、底色 `#143d2c`、空 view。打开时不转方向，也不再显示「资源分包，不是游戏页。」

### 4. 这一轮的检查

| 项 | 结果 |
| --- | --- |
| `check-scene-packs.cjs` | 启动和 overworld 在 `art-extra-15` 的占位页返回前只画「载入中」；打开了 `art-extra-15`、`02`、`04`、`01`。没有存档时 overworld 会转到 profiles，这是原有行为。 |
| `check-subpackage-band.cjs` | 去重、并发 3、状态带重试一次；探针失败不刷红字，`expose` 打开 hold；没有 `navigateTo` 时写入那句红字且 `done` 为 false。 |
| `check-asset-plan.cjs` | base 17，并集 283；懒加载 `armImages` 17。 |
| `check-page-chain.cjs --check` | `evidence/w8-chain-r2.json` 对得上。 |
| `tsc -p wechat/tsconfig.wechat.json` | 0 error |
| `scene-smoke --check` | 22/22，`evidence/w7-scene-smoke.json` 对得上。 |
| `git diff --exit-code -- wechat/lib` | 干净。 |
| `npm run check:wechat` | 通过。 |
| `npm test` | 91 个文件，669 通过，1 跳过。这台机器原先没有 `fontTools`，装上 `fonttools` 和 `brotli` 之后复跑。 |

主包 1,821,362 → **1,832,094**。可导入合计 20,767,818 → **20,780,990**。距 2,097,152 还有 265,058；距 20,971,520 还有 190,530。30MB 个人主体线通过。IDE 上传体积未验证。数字以 `evidence/w10-resource-r4.json` 为准。

### 5. 还没验证，也不能拿预览包当证据

- 上一节说的 `cli preview` 会丢掉全部 `.webp` 和 `.ttf`。这一轮**没有**改那条管线。预览包里的村子背景、村子图集、角色图集都是 webp，扫码仍然缺图。预览包不能当画面证据，也不能当 `loadSubpackage` 时序证据。
- 占位页返回后如果样例文件仍不在，这一轮会停止跳页，缺图变成已有的 `image decode failed` 红字。那是预览包丢文件，不是「分包还没好」。
- 真机上 `loadSubpackage` 的 success 会不会让 `accessSync` / `createImage` 读到分包文件，这里没有设备，不能下结论。P0.6 仍未通过。
