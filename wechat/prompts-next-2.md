# 词境练习家 · 下一轮交接（P0–P4）

仓库：https://github.com/jiangbw112/lexiquest　分支 `main`　基线 `48cc7c3`（2026-12-03 已推送）

上两轮的提示词留档是 `wechat/prompts.md`（A/B）和 `wechat/prompts-next.md`（C1–C5）。
**C1–C5 已经做完并合入**，`art-json` 文本包的闸门、`check-page-chain --check` 都已上线，别再照那两份重做。
同目录的 `wechat/prompts-next.md`、`wechat/review-1203.md` 也一并提交了，但它们对应的代码状态早于 `48cc7c3`，
只能当历史参考；以这份为准。

这份文档写接下来的五件事。顺序 **P0 → P4 → P1 → P2 → P3**：P0 和 P4 是同一台设备上十分钟的事，
却是唯一能回答「闸门到底修好没有」的两个动作；P1 归零之后才能把检查接进 CI，否则 CI 从第一天就是红的。

---

## 0. 已经确认的地基（省得重新排查）

| 项 | 当前值 |
| --- | --- |
| HEAD | `48cc7c3` "Gate the atlas text pack and enforce the page-chain evidence check" |
| 主包 | 1,771,103 B / 2,097,152 B，余 326,049 B |
| 可导入合计 | 20,977,423 B / 20,971,520 B（20 MB 服务商代开发提示线），**超 5,903 B** |
| `packages/art-json` | 1,464,211 B；其中 `assets/exam` 图集 95 个文件、259,864 B |
| 七个检查 | `check-engine` `check-catalog` `check-save` `check-uuid` `check-page-chain --check` `size-report --check` `scene-smoke --check` 全绿，`scene-smoke 18/18` |
| `check-asset-plan` | 退出码 **1**：`unmapped 19`（已在 `plan.unmapped` 里逐条列明）、`forest files 9`；真正让 `missing` 不为 0 的是 5 个 forest 文本包，见 P1 |
| `wechat/tsconfig.wechat.json` | `tsc --noEmit` 退出码 2，**253 个 error** |
| 未验证 | 真机 `wx.loadSubpackage`、`art-json` 下载耗时、首次进关卡是否闪「载入中」、`atlas_exam_ui` 是否注册 |

三件容易误判的事，先记住：

1. **开发者工具的自动化会话里没有 `wx.loadSubpackage`**（实测 `typeof wx.loadSubpackage === "undefined"`、`wx.canIUse("loadSubpackage")` 为 false，`wx` 共 750 个键）。
   所以那个会话里闸门走的是「运行环境没有下载能力就别拦场景」的早退分支，`stages` 直接起、不出现「载入中」。
   这是入口条件不成立，不是闸门失效。`VERIFY.md` 的「开发者工具实跑」一节有完整记录。
2. **同一个会话里分包文件 `readdirSync` 列得出来、`readFileSync` 一律 `permission denied`**（`art-extra-10` 实测：目录 17 个文件全部拒绝）。
   上一轮下载过的包（`art-json`、`art-extra-15/16`）可读。因此失败带常驻 `subpackage preload unavailable`、
   `bootprint` 的 attack/hit/defeat 三帧解码失败，都是环境现象，`public/assets` 里三张图都在。
3. **`font ≥ 14`、`hit ≥ 44` 是构造性保证**（`coords.screenFontPx` 把 12/14/16 一律映射成 14，按钮高固定 `UI_HIT = 44`）。
   真正有鉴别力的是 `gap` 和 `overflow`，「14/44 通过」本身不说明排版好。

---

## 全局约束（每条任务默认带上）

- 只改任务点到的地方。P0 不改代码；P1/P2/P3 各自独立，不要顺手重构 `port.js` 的闸门和 `read-asset.js` 的读取顺序。
- 每轮动手前先跑一遍基线：
  ```bash
  npm run check:wechat
  node wechat/tools/check-asset-plan.cjs   # 目前预期退出 1
  ```
  第一条必须退出 0；出现不 0 先报告，不要继续。
- 证据文件（`wechat/evidence/*.json`）只由工具写，不要手改。改了代码就重跑对应工具，让差异出现在 diff 里。
- 不把 `AppID`、密钥、商户号写进任何文件或提交信息。
- 提交信息写清「为什么」，中文注释保留原风格：先写「原来…」「现在…」「为什么…」三行再改代码。

---

## P0. 真机验证 `art-json` 闸门（不改代码，只产证据）

**背景**：`48cc7c3` 让 `port.js` 在进页面时 `ensure(["art-json"])`，`stages`/`battle`/`exam-battle` 在文本包未就绪时先画「载入中」，包到了再 `runtime.start`。
这条路径在 Node 里用可控分包跑通过，在开发者工具里也用「只登记不 resolve 的 ensure」跑通过，
但**真机上 `wx.loadSubpackage` 是否存在、下载要多久、这一帧会不会被用户看见，全部没验**。

**要做的**：用真机（iOS 与 Android 各一台最好）跑一遍，只记录，不改代码。

1. 预置存档：期中挑战节点要「本章之前的关卡已通关 + 该场考试有词」才会画。
   最省事的做法是在控制台用 `wechat/lib/game.cjs.js` 的两个导出直接写存档：
   `markChaptersCleared(["pep_g3_01","pep_g3_02"])` 和 `markExamWordsLearned("exam_g3_s1_mid")`，然后 `reLaunch` 到 `pages/game/index`。
   不要为了看地图去改 `StageMapScene.drawExamNode` 的守卫，那是本轮要验的东西。
2. 记录这四项，缺一项这条就没验完：
   - `typeof wx.loadSubpackage` 与 `wx.canIUse("loadSubpackage")` 的真机返回值；
   - 从点「对战」到关卡地图出现的时间（录屏逐帧看，或临时在 `ensure` 的 `then` 里打时间戳，测完删掉）；
   - 首次进关卡有没有可见的「载入中」闪帧，闪多久；
   - 关卡地图上有没有「期中挑战 / 期末挑战」按钮，守护者头像是否画出来。
3. 进一次期中挑战，确认题面（如「n. 名字」三选一）能出，不是空题池。
4. 顺手看失败带：`runtime.failures` 里应该没有 `atlas text pack` 开头的行。

**验收证据**（贴进 `VERIFY.md` 新的一节，标题写日期与机型）：
- 两台设备的 `loadSubpackage` 返回值、首帧耗时、是否有闪帧；
- 两张关卡地图截图（看得见「期中挑战」）；
- 一张期中挑战题面截图；
- 失败带截图或 `failures` 的文本。

**如果真机上也没有 `wx.loadSubpackage`**：不要直接把 `art-json` 加进 `BOOT_PACKS`。
那会在启动页多下 1,464,211 B，可导入合计会从 20,977,423 B 涨到约 22.4 MB，直接顶破 20 MB 提示线。
先做 P2 的考试图集 compact，把余量腾出来再讨论。

---

## P4. 开发者工具「正常模式」确认有没有 `loadSubpackage`

**背景**：P0 之前记录的那次运行是**自动化会话**（`cli auto`）。自动化会话里 `wx` 是被裁剪过的（750 个键，没有 `loadSubpackage`），
而正常手动打开的开发者工具是否也有这个 API，没人确认过。这一点决定了「在开发者工具里调试关卡地图」是否可信。

**要做的**：

1. 手动打开开发者工具（不要 `cli auto`），打开本项目，进入 `pages/game/index`。
2. 在控制台执行 `typeof wx.loadSubpackage` 和 `wx.canIUse("loadSubpackage")`，截图。
3. 同时在 AppData 面板确认 `__LEXI_SUBPACKAGE__` 是否为空数组。为空说明启动预下载真的跑过；不空说明这个模式也没有下载能力。
4. 进「对战」看关卡地图有没有「期中挑战」。

**验收**：三张截图（控制台两行、AppData 一项、关卡地图），一句话结论写进 `VERIFY.md`。
如果正常模式有 `loadSubpackage` 而自动化会话没有，就在 `VERIFY.md` 里明确写「关卡地图只能在正常模式调试，自动化会话不可信」，
这句话会救下后面每一个跑自动化的人。

---

## P1. 把 `check-asset-plan` 归零并接进 `check:wechat`

**背景**：这里同时存在三张表，先分清再动手。

| 表 | 文件 | 管什么 |
| --- | --- | --- |
| 图片 | `packages/art-index.js` | 图片 url → `packages/art-extra-NN/*.webp\|png` |
| 图集文本 | `packages/art-json-index.js` | 文本 url → `packages/art-json/*.json.png` |
| 场景计划 | `packages/asset-plan.js` | `base` + `byScene` + `unmapped`（显式豁免清单） |

工具现在的做法是：遍历 `packages/` 下所有路径含 forest 的文件，逐个问「有没有被 art-index 收录、且被场景计划追踪」。
`*.json.png` 是 pack 之后的**图集文本**，按设计不进 `art-index`（它归 `art-json-index` 管），
于是被判成 `forest file not in the traced plan`。

实测：`packages` 下 9 个 forest 文件＝4 个 `.webp`（在 `art-extra-09/14/16`，都已被 `art-index` 收录）＋5 个 `art-json` 的 `.json.png`：

```
assets__chapter__forest__v0.1__atlas__char_cos_acornPin_e@2x.json.png
assets__chapter__forest__v0.1__atlas__char_cos_forestLeafCape_e@2x.json.png
assets__chapter__forest__v0.1__atlas__char_cos_forestWreath_e@2x.json.png
assets__chapter__forest__v0.1__atlas__ui_title_forest@2x.json.png
assets__chapter__forest__v0.1__manifest.json.png
```

这 5 条就是 `missing` 从 0 变 5、退出码变 1 的全部原因。
`unmapped 19` **不是**失败原因：那 19 条已经在 `asset-plan.js` 的 `unmapped` 里逐条列明
（canopy 四个动作、`classes/v1.0/top` 十个、`cls_wreath@1x`、`village.png`、`warm` 三张，正好 19），`assert.deepStrictEqual` 是过的。

**要做的**：

1. 让森林扫描按表核对，别一把梭：
   - 路径以 `.json.png` 结尾 → 去 `packages/art-json-index.js` 查这个 url，查到就算已追踪；
   - 其它文件 → 保持现有 `art-index` + `union` 逻辑。
2. 改完再跑。如果 `missing` 仍不为 0，那才是真的漏图，再逐条决定补进 `byScene` 还是写进 `unmapped`，并在 `asset-plan.js` 里留一行为什么。
3. 归零后把 `node wechat/tools/check-asset-plan.cjs` 加进根 `package.json` 的 `check:wechat`，位置放在 `check-uuid.cjs` 之后。
4. 顺手补一句输出：现在只打 `forest file not in the traced plan`，不说是哪张表没对上，排查时得多读一遍源码。

**验收**：
- `node wechat/tools/check-asset-plan.cjs` 退出 0，`unmapped 19` 仍是 19（这是既有的显式豁免清单，不该为了变绿而删）；
- 输出里能看出文本包是按 `art-json-index` 核对的（措辞自定，比如 `text packs checked 5`）；
- `npm run check:wechat` 退出 0，且新检查在链里；
- `git diff --exit-code -- wechat/lib` 仍通过。

**禁止**：
- 不要为了变绿去删 `packages/art-json` 里的文件——那会动到真机下载体积和 `size-report` 证据；
- 不要把 `.json.png` 塞进 `art-index`——图片表混进文本包会污染 `packedImages` 和解码路径，`__LEXI_PACKED_IMAGE__` 会去读一个 JPEG 编码的 JSON。

---

## P2. 体积：把考试图集改成紧凑表，腾出 20 MB 线的余量

**背景**：`importableBytes` 20,977,423 B，比 20 MB 提示线（20,971,520 B）高 5,903 B。
下一次动主包或任一分包都会把它推得更高。最省事的一块是考试图集：`packages/art-json` 里 `assets/exam` 共 95 个文件、259,864 B，
每个文件是一份带完整 `meta`、`spriteSourceSize`、`sourceSize` 的 TexturePacker JSON，真正用到的只有 `frame{x,y,w,h}`。

**要做的**：

1. 按 `wechat/tools/pack-atlas-compact.mjs` 已有的做法（班级和章节图集已经这么干过），把 `assets/exam` 的 95 个 JSON
   压成 `{frames:{name:[x,y,w,h]}, size:[w,h]}` 的紧凑表，落在主包或现有的 `assets/atlas-json/compact.js`。
2. 读侧复用 `platform/read-asset.js` 的 `expandCompact`，不要再写一份解析。
3. 压完必须验证帧数不变：压前压后各跑一次 `scene-smoke`，`exam-battle` 的 images 数量应当一致（当前是 22–25）。
4. 重跑 `node wechat/tools/size-report.cjs`（写模式）刷新 `evidence/w10-resource-r4.json`，再跑 `--check` 确认不漂。

**验收**：
- `importableBytes` 降到 20,971,520 以下，且 `mainBytes` 不涨超过压缩前的 art-json 减少量；
- `scene-smoke --check` 通过，`18/18`；
- 期中挑战题面截图与压缩前一致（用 P0 的截图对比）；
- `w10-resource-r4.json` 的 diff 只有 `mainBytes` / `importableBytes` / `packages/art-json` 三个数在动。

**预期收益**：259,864 B 压到 60–80 KB 量级，省 180 KB 左右，余量从 −5,903 B 变成 +170 KB 上下。
不要去动 `art-extra-*` 的分包切分，那会连带 `subpackages.js`、`app.json`、`asset-plan.js` 三处一起改，风险不成比例。

---

## P3. `wechat/tsconfig.wechat.json` 的 253 个错误分两批收敛

**背景**：`npx tsc -p wechat/tsconfig.wechat.json --noEmit` 退出码 2、253 个 error，且没接进任何检查。
现在没人知道新写的 TS 有没有把错误从 253 变成 254。

**要做的**（只做第一批，别一次全修）：

1. 先按错误码分类计数，把结果写进 `wechat/VERIFY.md` 一小节（`grep "error TS" /tmp/tsc.log | sed -E 's/.*(TS[0-9]+).*/\1/' | sort | uniq -c`）。
2. 第一批只修 `TS7016`（缺声明文件，`../assets/audio/words/index.js`、`./word-audio.js` 这类）。
   做法是加 `.d.ts` 声明，不改运行时代码，不动 `wechat/lib`。
3. 修完重跑，记录新的总数；**不要**在这一轮把检查接进 `check:wechat`，等总数降到 10 以下再接。

**验收**：
- `npx tsc -p wechat/tsconfig.wechat.json --noEmit` 的 error 数明显下降，数字与分类表一起写进 `VERIFY.md`；
- `npm run check:wechat` 仍退出 0；
- 提交信息里写清「只清 TS7016，未接 CI」。

---

## 交付时要带回的东西

1. `VERIFY.md` 新增两到三节：真机结果（P0）、正常模式结论（P4）、tsc 分类表（P3）。
2. 真机截图：关卡地图（含「期中挑战」）、期中挑战题面、失败带。
3. P1/P2 完成后，`npm run check:wechat` 的完整输出（末尾三行 `check OK` + `scene-smoke 18/18`）。
4. 每条任务的提交信息分开，不要把 P1/P2/P3 混成一个 commit。
