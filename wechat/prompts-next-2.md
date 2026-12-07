# 词境练习家 · 下一轮交接（P0–P5）

仓库：https://github.com/jiangbw112/lexiquest　分支 `main`
基线 `48cc7c3`（写这份文档时）；**当前 HEAD `c79d76f`**（PR #60 已合入，见「状态更新」）

上两轮的提示词留档是 `wechat/prompts.md`（A/B）和 `wechat/prompts-next.md`（C1–C5）。
**C1–C5 已经做完并合入**，`art-json` 文本包的闸门、`check-page-chain --check` 都已上线，别再照那两份重做。
同目录的 `wechat/prompts-next.md`、`wechat/review-1203.md` 也一并提交了，但它们对应的代码状态早于 `48cc7c3`，
只能当历史参考；以这份为准。

这份文档原来写五件事，顺序 **P0 → P4 → P1 → P2 → P3**。其中 P1、P2 已在 PR #60 做完，P3 只做完第一批；
现在真正待做的是 **P0 → P4 → P5**，外加 P3 的第二批。P0 和 P4 是同一台设备上十分钟的事，
却是唯一能回答「闸门到底修好没有」的两个动作；P5 是新发现的阻断问题，孩子答到拼写题就卡死，优先级仅次于 P0。

---

## 0. 已经确认的地基（省得重新排查）

| 项 | `48cc7c3` 时的值（最新数字见下一小节） |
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

### 状态更新（PR #60 之后，HEAD `c79d76f`）

| 项 | `48cc7c3`（本文档原基线） | 现在 `c79d76f` |
| --- | --- | --- |
| 主包 | 1,771,103 B | 1,810,734 B（余 286,418 B） |
| 可导入合计 | 20,977,423 B（超 5,903 B） | **20,757,190 B（低于 20 MB 线 214,330 B）** |
| `packages/art-json` | 1,464,211 B | 1,204,347 B（考试图集 259,864 B 已搬进主包紧凑表） |
| `check-asset-plan` | 退出 1 | **退出 0**，`text packs checked 5`，已进 `check:wechat` |
| `tsc -p wechat/tsconfig.wechat.json` | 253 error | **251 error**（TS7016 清零，仍未进 CI） |
| 检查链 | 7 条 | 8 条（多了 `check-asset-plan`），全绿、`scene-smoke 18/18` |

对应的完成情况：

- **P1 已完成**：`check-asset-plan` 按 `art-json-index` 核 `*.json.png`，归零并接进 `check:wechat`。不用再做。
- **P2 已完成**：考试图集 95 份压成紧凑表进主包，逐帧比对 613 帧 0 差异。不用再做。
- **P3 第一批已完成**：两个 `.d.ts`，253 → 251；第二批（`TS2503` 153、`TS2339` 32、`TS2554` 26）仍待做。
- **P0、P4 仍未做**：仓库里只有 `1598df6` 一节「验不了」的记录，没有真机证据。
- **P5 是新加的**：本轮复查时发现的阻断问题，见下文。

---

## 全局约束（每条任务默认带上）

- 只改任务点到的地方。P0 不改代码；P3/P5 各自独立，不要顺手重构 `port.js` 的闸门和 `read-asset.js` 的读取顺序。
- 每轮动手前先跑一遍基线：
  ```bash
  npm run check:wechat      # 8 条检查，必须退出 0
  ```
  出现不 0 先报告，不要继续。`check-asset-plan` 已经在这条链里，不用单独跑。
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
P2 已经把余量腾到 214,330 B，但 `art-json` 现在仍有 1,204,347 B，
塞进启动页会让可导入合计从 20,757,190 B 涨到 21,961,537 B，超 20 MB 提示线约 990 KB。
真要走这条路，先做「启动后空闲预下载 + 首屏不依赖图集」，别再往启动包里塞。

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

> **状态：已完成（`3cfb0e0`，HEAD 已含）。** 保留这一节只为说明当时为什么退出 1，不要重新做。
> 现在 `node wechat/tools/check-asset-plan.cjs` 退出 0，输出 `text packs checked 5 via art-json-index`。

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

> **状态：已完成（`0a6b83e`）。** 考试图集已从 `packages/art-json` 移除并进主包紧凑表，
> `importableBytes` 20,757,190，低于 20 MB 线 214,330 B。不要重做；这一节留作做法参考。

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

> **状态：第一批已完成（`485f06e`）。** `TS7016` 已清零，总数 253 → 251，仍未接 CI。
> 下面第 1、2 步不用再做，直接从第二批开始：`TS2503` 153、`TS2339` 32、`TS2554` 26。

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

## P5. 考试拼写题：画布不画题面，输入框也不开（孩子卡死）

**背景**：期中/期末挑战的题池里有拼写题（`kind: "spelling"`，题面形如 `用键盘拼出「v. 帮助」。`）。
网页/桌面靠 DOM 表单 `spell-form` 输入并回车提交；小程序没有 DOM，这条路径在 `exam-battle` 里从来没接上。

**实测（开发者工具 2.02.2611301 / 基础库 3.18.2 / 自动化会话，`c79d76f`）**

推到拼写题（这一场是第 3 题）后，画面只剩考场背景、守护者和右上角「期中挑战」角标：

| 项 | 值 |
| --- | --- |
| `scene.state.phase` / `question.kind` | `question` / `spelling` |
| 场景里确实存在的题面 | `用键盘拼出「v. 帮助」。` |
| `_shown.texts` | `["期中挑战"]`（只有角标） |
| `_shown.hits` | `[]` |
| `_shown.images` | 16（背景＋守护者） |
| `showNativeInput` | `false` |
| 点画面任意位置 | 无变化，仍然 0 热区 |

同一存档在 `3a70e36`（紧凑表之前）现象完全一样，所以与 P2 无关，是 pre-existing。

**两处根因，缺一不可**

1. **画布层不认拼写题。** `wechat/engine/phone-v02.ts` 的 `layoutExam()`（2661 行起）用文本关键字找题面：
   只匹配「意思」「？」「怎么说」「?」四个词（2707 行）。
   拼写题面 `用键盘拼出「…」。` 一个都不含 → `prompt` 是 undefined，
   而题面面板、选项、血条都写在 `if (prompt)` 里面，整块跳过；紧接着 caption 循环（2731 行）
   把超过 22 字的提示 `在画面上的输入框里用键盘拼写，然后 Enter。` 也 `hide()` 掉。
   剩下的就只有角标和守护者，热区自然为 0。
2. **输入层没接。** `wechat/pages/game/index.js` 的 `syncSpellField()`（462–472 行）只在
   `scene.key === "learn" && scene.phase === "spell"`（465 行）时开原生输入，`exam-battle` 恒为 false；
   `wechat/pages/game/index.wxml` 第 23 行的 `<input>` 只有 `bindinput`/`bindblur`，没有 `bindconfirm`；
   而 `src/game/scenes/ExamBattleScene.ts` 的 `submitSpelling()`（424 行）只挂在 `#spell-form` 的 `submit` 上，
   页面从不派发这个事件。
   注意这个 `<input>` 是**隐形**的（`index.wxss`：`left:-240px; opacity:0`），它只负责拉起键盘，
   孩子看到的字母必须由画布画出来。

**要做的**（四步，每步都能单独验）

1. **布局分支**：在 `layoutExam()` 里按场景状态判断，不要再往那个关键字列表里加词。
   读 `(ctx.scene as { state?: { question?: { kind?: string; prompt?: string; answer?: string } } }).state?.question`，
   `kind === "spelling"` 时单独一支（**这一支要自己声明 `const captions: PhoneCaption[] = []`**，
   下面那个 `captions` 是 2726 行才声明的，别提前用；返回对象里把 `bars`、`captions`、`chrome` 都带上）：
   - 用 `chrome.push({ frame: "panel_parchment", box: s.box(56, 228, 732, 126) })` 开题面；
   - 题面用 `captions.push({ text: q.prompt, ... })` 直接写（绕开 unit 匹配，18px）；
   - 第二行写操作提示，小程序侧文案改成「拼好后点键盘上的「完成」」，不要照抄「然后 Enter」；
   - 第三行画槽位：按 `q.answer.length` 画 `_`，把已输入字母填进去。
     已输入内容从 bundle 作用域里的 `document.getElementById("spell-input")` 读
     （`engine/present.ts` 的 `pinNode` 就是这个写法；**不要**在页面里读 `document`，页面里那个是只有 `location` 的假对象）；
   - 血条、守护者、角色头像沿用现有那几行，别只画题面就 return。
2. **开输入框**：`syncSpellField()` 的 `spell` 判定加一条
   `scene.key === "exam-battle" && scene.state?.phase === "question" && scene.state?.question?.kind === "spelling"`。
   换题时只抢一次焦点：用 `question.wordId` 记一个 `_spellKey`，同一个 `wordId` 不重复 `setData({ spellFocus: true })`，
   否则 `draw()` 每帧都会跟键盘抢焦点。
3. **提交**：`index.wxml` 的 input 加 `confirm-type="done" bindconfirm="onSpellConfirm"`，页面加：
   ```js
   onSpellConfirm() {
     if (!this._port) return;
     const field = this._port.field ? this._port.field("spell-input") : null;
     const form = this._port.field ? this._port.field("spell-form") : null;
     if (field) field.value = this.data.spellValue || "";
     if (form && typeof form.dispatch === "function") form.dispatch("submit");
     this.draw();
   },
   ```
   `spell-form` 已在 `wechat/pages/game/port.js` 第 27 行的 `NATIVE_FIELDS` 里，`dispatch` 在
   `wechat/src/install-host.ts`（181 行）有实现，`ExamBattleScene` 的监听会走到 `submitSpelling()`。
   这是 `engine/present.ts` 里 `submitForm()`（50–58 行）用过的同一条路，学习场景的「确认」就是这么提交的。
4. **提交后重画**：`submitSpelling()` → `choose()` → `drawFight()` 只改场景图，不通知页面；
   所以 `onSpellConfirm` 末尾必须 `this.draw()`（`onSpellInput` 已经这么做了）。
   画完 `syncSpellField()` 会看到 phase 不再是 question，自动收起键盘。

**验收**：
- 开发者工具走到拼写题：`_shown.texts` 里出现 `用键盘拼出`，`showNativeInput` 为 true，
  画布上有槽位；`onSpellInput` 送一个字母后槽位跟着变；
  触发 `onSpellConfirm` 后 `state.phase` 离开 `question`，`examProgress[id].phaseRun.pending` 变 null，
  画面出下一题或结算。
- 选择题不受影响：同一场考试前两道选择题的 `texts` / `hits` 与 `c79d76f` 逐条一致（改之前先存一份）。
- `npm run check:wechat` 退出 0，`scene-smoke 18/18`。
- 真机补一条：键盘弹出不把画面顶飞（`adjust-position=false` 已设），「完成」能提交。

**禁止**：
- 不要把 `syncSpellField` 改成「所有场景都开输入」——复习桌、选意思会多出一块挡住画面的隐形焦点区。
- 不要为了小程序去改 `src/game/scenes/ExamBattleScene.ts` 的 DOM 逻辑，网页端还在用；
  小程序侧走 `port.field(...).dispatch("submit")`。
- 不要用「把拼写题从题池里去掉」绕过去。`examCardPool` 的出题比例是有意的，去掉会让成绩虚高。

**可选（不做也算完成）**：`scene-smoke` 现在没有拼写题这一行。要加的话，不能只 `start("exam-battle")`——
它需要「章节已通、该场有词、`phaseRun.pending.kind === "spelling"`」的存档才会进到拼写题，
比现有 18 行都重。可行的做法是先按 P0 里的两个 helper 造存档，`start` 之后调
`layoutFrame(scene, {x:0,y:0,w:844,h:390})`（这个函数 `lib/game.cjs.js` 有导出），断言 `texts` 里同时有
`用键盘拼出` 和槽位；跑通再用写模式刷新 `evidence/w7-scene-smoke.json` 并 `--check`。
如果成本超过半小时，就别加，手工验一次即可。

---

## 交付时要带回的东西

1. `VERIFY.md` 新增两到三节：真机结果（P0）、正常模式结论（P4）、拼写题修复前后的画面对比（P5）；tsc 第二批如果做了也补一节。
2. 真机截图：关卡地图（含「期中挑战」）、期中挑战题面、失败带。
3. P5 的前后对照：修之前「只有角标和守护者、0 热区」一张，修之后「题面＋槽位＋键盘」一张；
   外加前两道选择题的 `texts` / `hits` 快照，证明没被改坏。
4. `npm run check:wechat` 的完整输出（末尾 `check OK` 若干行 + `scene-smoke 18/18`）。
5. 每条任务的提交信息分开，不要把 P5 和 P3 混成一个 commit。

---

## 补记（2026-12-04，`337a1a0` / `36453f9` / `738122e` / `1962373`）

上表里「tsc 251 error、未接 CI」已经过期，`scene-smoke 18/18` 也是。

| 项 | 现在 |
| --- | --- |
| `tsc -p wechat/tsconfig.wechat.json` | **0 error**（33 → 0），且已进 `check:wechat`，位置在 `build-lib` 之后、`check-engine` 之前 |
| `tsc -p tsconfig.json`（网页/tests） | 0 error |
| `scene-smoke` | **22/22**：新增 `exam-battle/spelling`、`/results`、`/intermission`、`/notice` 四行 |
| `npm run check:wechat` | 退出 0（多了一条 10 秒左右的 tsc） |

- **P3 收尾**：`TS2550` 那 9 条是 `String.replaceAll`，需要 Chrome 85 / iOS 13.4。改成 `split().join()`，不抬 `lib` —— 抬 `lib` 只是让编译器闭嘴，旧 WebView 上照样抛。
  其余 24 条是 `strict` 下的 `undefined`、隐式 `any`、facade 缺成员；`wechat/types/phaser-wechat.d.ts` 补了 `Scene.scene` 与 `Container.setAlpha` 两个具名成员，没有扩大 `any`。
- **顺手修掉一个静默 bug**：`paint.ts` 里 `markBox(host.outer, 0)` 参数写反了（`markBox(grid, box, value)`），循环一步都不跑，等于没清 host 外框；是 `WorldRect` 不是 `Occupancy` 才被 tsc 抓出来。改完 `w8-chain` / `w7-smoke` 的数字没动，说明它一直是空转。
- **仓库自己的测试**：`npm test` 里 4 条超时（`answer-reveal-words`、`distractor-fill`、`near-synonym-scan` ×2）是这台机器 90 个 worker 抢 CPU 造成的，`bd0726b` 上同样复现，单跑加长 timeout 全过。
  `desktop/protocol-path` 是 macOS 的 `/var` → `/private/var` 符号链接，已在 `1962373` 改成两边都过 `realpathSync`。
- **考试画面为什么进 smoke**：`layoutExam` 现在是按文案认浮层的（`examOverlayKind`），改一句文案就可能静默失效；这四行把「槽位 12 个 48px 且在 232–330」「两个按钮 168×46 贴底 296」「最后一行不压按钮」都钉住了。验证过闸真的会响：把槽位改成 41px，`spelling` 那行立刻红（21/22）。
- **仍未做**：P0 真机闸门、P4 正常模式 `loadSubpackage`；这两条只能是真机。

## 补记之二（2026-12-04，像素差与 learn 拼写）

- **W7「web 像素差」不再是未验证**：`npm run build` 能出 dist（36 MB，boot 3,403,657 B / 预算 4 MB），`wechat/tools/visual-diff.mjs` 从「写一份 NOT-CAPTURED 退 2」改成真拍真比。
  网页侧自己起静态服务、用 Chrome 打开 dist；小程序侧读开发者工具导出的 PNG。两边归一到 844×390，跳顶部 26px 的调试状态带。
  先选角色（空存档）这一屏：**83.5% 像素不同**（256,561 / 307,216），连跑两次同数；16×8 网格平均色距 158、80/128 格超 90。
  **这个数不能当门槛**：网页 16:10 信箱适配（844 视口里画布 624×390，左右各 110 深绿边），小程序是左对齐纸卡的手机版式，背景按 2.16 与 1.6 分别 cover，裁切不同。它只能当回归基线。
- **附带量到一件更有用的事**：包里同名图与网页原图**逐字节一致 88 张、0 张不同**（217 张在包里没有同名文件，多数已打进图集，例如 bosses 的单帧）。所以「图没被重压/裁坏」是实锤，版式不同是另一回事。
- **learn「拼一拼」实跑完了**：`profiles → title → overworld → 学堂 → 选意思`，答对后词换成 `share`（要会拼），`拼一拼` 进 `learn/spell`：五格 48px well，空值点完成不推进，填 `s m i` 字母居中，拼对后 `本关 14/29 → 15/29`、`今日 1/5 → 2/5`、自动下一词 `smile`。证据 `wechat/evidence/w7/learn-spell-run.json` + 两张 844×390 图。
- 仍只有真机能做：P0 真机闸门、P4 正常模式 `loadSubpackage`（本会话 `wx.loadSubpackage` 是 undefined，顶部红字就是它）。

## 补记之三（2026-12-07，1.0.9 同步）

`git pull` 到 `5cb631c`（tag `v1.0.9`）。这一版上游只动了域与文案，小程序版式不需要跟。

- **初中毕业拆线**：`grad_primary` 与 `grad_junior` 互不当闸；`graduationBossReady` 现在只算小学灯塔（`primaryGraduationReady`）。称号目录多了「扬帆 / 初中毕业生」，但 `isLiveTitleSource` 对 `boss:grad_junior:firstClear` 返回 false，称号页仍是 9 个节点。上游这批明确不接毕业战斗，小程序也不接。
- **发明家口径变了**：从「任意一个学期期末」改成「当前还开着的年级里的期末」。`hasClearedAnyFinal(save)` 现在读 `openContentPacks(save)`，所以要传整份存档；`CreateScene` 里的 `getSave()` 本来就是整份，页面不用改。
- **新存档默认五个年级** `G3,G4,G5,G6,Y7`；`Y7` 是七年级的年级 id（不是 `G7`，写错会把两个包都关掉，等于谁都不开）。家长确认过、一个年级没留的存档仍是空集，这时发明家也锁着。
- **闸门补了一条**：`wechat/tools/check-save.cjs` 现在钉住七种局面的发明家口径，外加一次「写盘再读回」。它在 `check:wechat` 链上，所以以后上游再改这条规则，小程序包会先红。证据 `evidence/w13-unlock-parity.log`；篡改验证过（改期望 → 退 1）。
- 体积：主包 1,821,362（+3,504），可导入 20,767,818，距 20,971,520 还有 203,702；`w10-resource-r4.json` 上游已重算，`--check` 全对得上。
