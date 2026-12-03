# 远端复核：`main` @ `f6c49e4`（2026-12-03）

**读这份文档的前提**：描述对象是 GitHub 上 `jiangbw112/lexiquest` 的 `main` 分支，HEAD 为 `f6c49e4`。
文中所有行号、`#L` 锚点、体积数字都指这个提交；不依赖任何未提交文件，干净 clone 就能复现。

分两半：第 1–7 节是远端代码现在的事实和三个问题，第 8 节是三条可直接交给 coding agent 的提示词。

---

## 1. 远端基线

`main` 最近三个提交：

```
f6c49e4  2026-12-02T09:47:15Z  Add a --check mode to the size and scene-smoke reports
14ef822  2026-12-02T09:44:29Z  Refresh the r4 size ledger to the art-pack numbers
1333ad0  2026-12-02T08:54:14Z  Merge pull request #57 from jiangbw112/cursor/equip-icons-study-leaf-8f20
```

仓库自带的体积账（[evidence/w10-resource-r4.json](https://github.com/jiangbw112/lexiquest/blob/main/wechat/evidence/w10-resource-r4.json)）：

| 项 | 值 | 位置 |
| --- | --- | --- |
| 主包 | 1,746,584 B | 2 MiB 的 83.3%，余 350,568 B |
| `packages/art-ui` | 1,433,844 B | 2 MiB 内 |
| 可导入合计 | 20,693,040 B | 距 20 MiB 提示线余 **278,480 B** |
| `requiredButNotPacked` | 9 张 / 492,732 B | 不进包 |

20 MiB 是「服务商代开发」的提示线，个人主体的硬线是 30 MB（[VERIFY.md](https://github.com/jiangbw112/lexiquest/blob/main/wechat/VERIFY.md) 里有这句原文）。这两个数不要混。

---

## 2. 干净 clone 上跑一遍，应该看到这些

```bash
git clone https://github.com/jiangbw112/lexiquest && cd lexiquest
npx tsc --noEmit
node wechat/tools/build-lib.mjs && git diff --exit-code -- wechat/lib
node wechat/tools/check-engine.cjs
node wechat/tools/check-catalog.cjs
node wechat/tools/check-save.cjs
node wechat/tools/check-uuid.cjs
node wechat/tools/check-page-chain.cjs
node wechat/tools/size-report.cjs --check
node wechat/tools/scene-smoke.cjs --check
```

| 命令 | 期望 |
| --- | --- |
| `tsc --noEmit`（根配置） | 0 错 |
| `build-lib` + `git diff --exit-code` | `domain.cjs.js 396.37 kB`、`game.cjs.js 979.13 kB`，diff 为空 |
| 五个 check | 全部 exit 0 |
| `size-report --check` | `check OK evidence/w10-resource-r4.json matches this tree` |
| `scene-smoke --check` | `check OK evidence/w7-scene-smoke.json matches this tree`、`scene-smoke 18/18` |

`--check` 这两个模式是 `f6c49e4` 才加的；**不带参数会覆写 `evidence/*.json`**。

`check-page-chain` 会打印 18 行逐场景矩阵（`n` 节点 / `t` 文本 / `f` 最小字号），其中两行值得记住：

```
wardrobe 13n/11t/f14
exam-battle:exam_g3_s1_mid 1n/1t/f18
```

第一行和仓库里存的证据不一致（见 §4），第二行容易被读成「场景是空的」（见 §6）。

---

## 3. 问题一：`check-page-chain.cjs` 仍然无条件写盘

`--check` 只加在了 `size-report` 和 `scene-smoke` 上。第三个写证据的脚本没有：
[check-page-chain.cjs#L143](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/check-page-chain.cjs#L143)

```js
const out = path.join(__dirname, "../evidence/w8-chain-r2.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ source: "…", matrix }, null, 2));
```

在干净 clone 上跑一次，`git status` 就多一个改动。两个后果：

1. 这条链上没法做「只问不写」的验证，只能靠人记得 `git checkout --`。
2. 任何把它串进 CI 的检查脚本（例如 `build-lib && git diff --exit-code` 那种形状）都会红在
   evidence 上，而不是红在代码上——红得没有意义。

---

## 4. 问题二：`w8-chain-r2.json` 的数字比代码旧

仓库里存的是 `wardrobe texts 13`，当前代码算出来是 `11`。差异只有这一行：

```diff
 "key": "wardrobe",
 "active": "wardrobe",
 "nodes": 13,
-"texts": 13,
+"texts": 11,
 "font": 14
```

**不是回归，也不是掉字。** `e339ee0` 给衣柜布局的返回值加了 `skipMasks: true`
（[phone-v02.ts#L673](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts#L673)，
`layoutWardrobe` 在 L490），被遮罩的占位词卡不再进 layout 输出，两个文本节点因此不再计入。
`nodes` 仍是 13、`font` 仍是 14、每行 `ok` 仍是 `true`、`scene-smoke` 仍是 18/18。

同类先例在 [VERIFY.md](https://github.com/jiangbw112/lexiquest/blob/main/wechat/VERIFY.md) 里已有：
上一轮「衣柜文字从 12 变成 7」也是因为行标签改到 mask 里画。这次是同一个机制的第二次发生。

---

## 5. 问题三：考试入口不出现，原因钉在一行

地图上没有期中/期末节点，不是被 `examNodeStatus` 判成 `hidden`，是纹理不存在、整条绘制直接返回：
[StageMapScene.ts#L232](https://github.com/jiangbw112/lexiquest/blob/main/src/game/scenes/StageMapScene.ts#L232)

```ts
private drawExamNode(...) {
  if (!this.textures.exists("atlas_exam_ui")) return;   // ← 命中这里
```

用包内同一个 reader（`wechat/platform/read-asset.js`）实测：

```
atlas_exam_ui                      false
atlas_ui_core                      true
assets/exam/ui/atlas_exam_ui.json  ->  null      # 文本读不到
```

图集文本只从 `__LEXI_READ_ASSET__` 来，而它的三个来源都不收 `assets/exam/**/*.json`：
`wechat/tools/pack-json.mjs` 的 `wanted` 只匹配 classes / chapter，
`pack-atlas-compact.mjs` 只收 `warm/atlas` 和 `atlases`。

所以 `textures.add` 不执行 → 纹理不存在 → 地图入口不画。**像素其实在包里**：
`wechat/packages/art-index.js` 已把 `assets/exam/ui/atlas_exam_ui.png` 映射到
`packages/art-extra-14/…webp`，缺的只有文本。

代价（修之前先记账）：`assets/exam` 下 95 份 JSON 共 259,864 B；加进包后
可导入合计 20,693,040 → 20,952,904，**距 20 MiB 只剩 18,616 B**。
`art-json` 分包 1,204,347 + 259,864 = 1,464,211，低于 1.9 MB 单包线，不会分裂，`app.json` 不用手改。

考试场景里 `asset text missing` 共 8 条，构成是：`ui/atlas_exam_ui` +
midterm boss 的 `idle/attack/hit/defeat`（4 条）+ shared 的 `glow` / `badge_EBC873` /
`fx_phasechange`（3 条）。在地图场景里只有 1 条（只排了 ui 图集）。

---

## 6. 验证考试时一定会踩的两个坑

### 6.1 不要用 `scene.root` 判断场景是不是空的

这套引擎的子节点挂在 **`scene.children`** 上，没有 `scene.root`。遍历 `scene.root` 会得到空树，
从而得出「考试进去是白屏」这种错误结论。正确做法是拿 `port.paint()` 的输出看 `texts` / `hits` / `images`。

不播种存档时，直接 `port.start("exam-battle", {examId:"exam_g3_s1_mid"})` 的真实输出是：

```
children 1   images 18   hits 1
texts ["先打败前面的章节守护者。"]   font 18   overflow 0
```

场景起得来的，画了 18 张图，只是停在解锁守卫上。

### 6.2 必须先播种存档，且要两步

守卫链从 [ExamBattleScene.ts#L174](https://github.com/jiangbw112/lexiquest/blob/main/src/game/scenes/ExamBattleScene.ts#L174) 的 `if (!this.holdLock())` 开始：
`holdLock` → `alignDisk` → `examRewardBlocked` → `examUnlocked` → 题目池非空。少任何一步都会停在中途，
而几种「停住」的表现都是一行提示，很容易被误判成「打包没修好」。

`exam_g3_s1_mid` 要求 `pep_g3_01` 与 `pep_g3_02` 两章全清
（`src/domain/content/elementary-pack.json`），并且题目池要从已学词卡里取。两个 helper 都在
[entry-game.ts#L126](https://github.com/jiangbw112/lexiquest/blob/main/wechat/src/entry-game.ts#L126)，
并且从 `wechat/lib/game.cjs.js` 导出，`port.js` 加载的是同一份模块，所以直接调用就生效：

```js
const game = require("./wechat/lib/game.cjs.js");
const { attach } = require("./wechat/pages/game/port.js");

const port = attach(canvas, { w: 844, h: 390, route: "practice" });
game.markChaptersCleared(["pep_g3_01", "pep_g3_02"]);      // 第一步
game.markExamWordsLearned("exam_g3_s1_mid");               // 第二步
port.start("exam-battle", { examId: "exam_g3_s1_mid" });
port.paint(ctx, view);
```

三步的实测输出，可以用来判断自己卡在哪：

| 播种程度 | 画出来的文本 |
| --- | --- |
| 都不播种 | `先打败前面的章节守护者。` |
| 只 `markChaptersCleared` | `当前没有可用题目，请返回学堂学习或稍后再试` |
| 两个都调 | `三年级上 · 期中挑战` + 一段引导说明 |

第三种状态是正确入口，此时 `children 2 / texts 2 / images 19`。注意**此时 boss 与考试 UI 仍缺帧**
（§5 的 8 条缺失），所以画面比最终形态空——这不代表场景没起来。

---

## 7. 远端可见的已知未修项

| 项 | 现状 | 证据 |
| --- | --- | --- |
| `check-asset-plan.cjs` | exit 1（`unmapped` 计数），所以没进任何 CI 链 | VERIFY.md 有记录 |
| `wechat/tsconfig.wechat.json` | 253 条历史错误；只有根 `tsconfig.json` 是 0 错 | 跑 `npx tsc -p wechat/tsconfig.wechat.json` |
| `wechat/prompts.md` | 两处描述过期（§8 D3） | 见 D3 |
| 考试 JSON 打包 | 未做 | §5 |

---

## 8. 待修提示词

### D1. 给 `check-page-chain.cjs` 加 `--check`

```
目标：让第三个写证据的脚本也支持「只比对不落盘」，这样任何把五个 check 串起来的 CI 链
      不会红在 evidence 上。

仓库：https://github.com/jiangbw112/lexiquest（main，基线 f6c49e4）

现状：
- wechat/tools/size-report.cjs 和 scene-smoke.cjs 已支持 --check
  （size-report.cjs#L98 解析参数、L143 落退出码；scene-smoke.cjs#L86），
  共用 wechat/tools/evidence-diff.cjs 的 report(label, expected, actual)。
- wechat/tools/check-page-chain.cjs 没有，第 143-145 行无条件
  fs.writeFileSync 覆写 evidence/w8-chain-r2.json。

要做的：
1) 把第 143-145 行拆成「先算对象、再决定写还是比」：
   const evidence = { source: "Node page port.js. Not WeChat DevTools or a phone.", matrix };
   const check = process.argv.includes("--check");
   if (check) { 读 evidence/w8-chain-r2.json；用 require("./evidence-diff.cjs").report 比对；
                不一致把 stale 置 true；读不到文件也算 stale，不要抛栈 }
   else { 照旧写 }
2) 退出码：一致 0，证据过期 1。脚本自身断言失败仍是 1（现在靠 assert 抛错 / catch exit(1)），不要动这层。
3) 顶部注释照 size-report.cjs 的写法补三种用法。
4) 注意主体在 setTimeout(..., 50) 的回调里，比对和写盘都要留在这个回调内，别提到外层，
   否则矩阵还没算完就开始比了。

验收：
- node wechat/tools/check-page-chain.cjs --check -> exit 0，打印 check OK evidence/w8-chain-r2.json，
  且 git status 干净。
- 连跑两次 --check，两次都 exit 0、工作区仍干净。
- 手改 evidence 里 wardrobe 的 texts 为 99，再跑 --check -> exit 1，打出
  evidence/w8-chain-r2.json 的 matrix[N].texts: 99 -> 11 这种路径（之后按 D2 刷新或还原）。
- 不带参数时行为不变，仍然写文件。

位置：
[check-page-chain.cjs#L143](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/check-page-chain.cjs#L143) ·
[evidence-diff.cjs#L48](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/evidence-diff.cjs#L48) ·
[size-report.cjs#L98](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/size-report.cjs#L98) ·
[scene-smoke.cjs#L86](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/scene-smoke.cjs#L86)
```

### D2. 刷新 `w8-chain-r2.json`，并在账里写明原因

```
目标：让证据与代码一致，同时把「13 -> 11 不是回归」写进账里，省掉下一个人去查衣柜是不是掉字。

仓库：https://github.com/jiangbw112/lexiquest（main，基线 f6c49e4）

现状：evidence/w8-chain-r2.json 记 wardrobe texts 13，当前代码算出来 11。
原因：e339ee0 给 layoutWardrobe 的返回值加了 skipMasks: true
（wechat/engine/phone-v02.ts#L673，layoutWardrobe 在 L490），
被遮罩的占位词卡不再进 layout 输出。nodes 仍 13、font 仍 14、ok 仍 true、scene-smoke 仍 18/18。
VERIFY.md 里已有同类先例（上一轮衣柜文字 12 -> 7，也是遮罩）。

要做的：
1) 先合并 D1，否则刷新完会被下一次运行覆盖，看不清 diff 是谁的。
2) node wechat/tools/check-page-chain.cjs  刷新。
3) 确认 diff 只有 wardrobe 的 texts 一行：
   git diff -- wechat/evidence/w8-chain-r2.json | grep -E '^[-+]'
   出现别的场景就停下来查清楚，不要顺手提交。
4) 在 wechat/VERIFY.md 末尾补一段：日期、基线提交、数字变化原因（skipMasks）、其余 15 个场景未变。

验收：
- git diff 只有 texts 13 -> 11。
- node wechat/tools/check-page-chain.cjs --check -> exit 0。
- node wechat/tools/scene-smoke.cjs --check -> 18/18 且 check OK。
- 提交说明写清 skipMasks，不要只写「刷新证据」。
```

### D3. 改掉 `prompts.md` 里两处过期描述

```
目标：这份文档是给下一个 agent 看的，里面写着「本地未提交」「仓库里还没有」，
      会让它去找不存在的 diff。

仓库：https://github.com/jiangbw112/lexiquest（main，基线 f6c49e4）

现状（两处，都在 wechat/prompts.md，行号为 f6c49e4）：
1) L10：「wechat/engine/phone-v02.ts（2465 → 3118 行）和 wechat/engine/paint.ts 本地有大量未提交改动，
   GitHub 上是旧形状，所以这两个文件只给链接不给行号」。
   实际：这些改动已在 f7f89ed 提交；main 上 phone-v02.ts 是 3184 行、paint.ts 是 2562 行，
   行号锚点可用，不必回避。
2) L109：说 pack-atlas-compact.mjs「本地新增未提交，仓库 tools/ 目录里还没有」。
   实际：git ls-files 能查到，早已 tracked。

要做的：
1) L10 换成当前事实（3184 / 2562，已提交），去掉「本地有大量未提交改动」「GitHub 上是旧形状」，
   并说明这两个文件现在可以给行号。
2) L109 删掉「本地新增未提交，仓库 tools/ 目录里还没有」，保留链接。
3) 顺手核对同文档里所有 blob/main 链接的 #L 行号，行数变过的要改。

验收：
- grep -n "未提交" wechat/prompts.md 不再出现会被读成「当前状态」的句子。
- grep -n "目录里还没有" wechat/prompts.md 无结果。
- 逐条点开链接，#L 行号都在文件长度内。

位置：
[prompts.md#L10](https://github.com/jiangbw112/lexiquest/blob/main/wechat/prompts.md#L10) ·
[prompts.md#L109](https://github.com/jiangbw112/lexiquest/blob/main/wechat/prompts.md#L109)
```

---

## 9. 改完之后跑这一串

```bash
npx tsc --noEmit
node wechat/tools/build-lib.mjs && git diff --exit-code -- wechat/lib
node wechat/tools/check-engine.cjs
node wechat/tools/check-catalog.cjs
node wechat/tools/check-save.cjs
node wechat/tools/check-uuid.cjs
node wechat/tools/check-page-chain.cjs --check
node wechat/tools/size-report.cjs --check
node wechat/tools/scene-smoke.cjs --check
npx vitest run --testTimeout=30000
```

期望：tsc 0 错；lib 无 diff；五个 check exit 0；三个 `--check` 都打印 `check OK`；scene-smoke 18/18；
vitest 660 passed + 1 failed（`desktop/protocol-path.test.ts` 的 `/var` vs `/private/var`，
是 macOS 的路径规范化问题，与小程序代码无关；同样这条在 Linux 上是否复现未验证过）。

---

## 10. 不在本轮

- 不动 `assets/exam/` 的打包：那会改体积账，必须单独一个提交，且要先确认 18,616 B 的余量可接受。
- 不改任何布局几何。这一轮没有代码改动，几何数字沿用 VERIFY 里已记的那几行。
- 不发版、不改版本号、不打 tag。
