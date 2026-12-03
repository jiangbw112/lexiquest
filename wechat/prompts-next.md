# 词境练习家 · 下一轮交接（C1–C5）

仓库：https://github.com/jiangbw112/lexiquest（分支 `main`，基线 `f6c49e4`，2026-12-02 已推送）

上一轮的 A/B 提示词留档在 [prompts.md](prompts.md)。**B1、B2、B7 已经做完**（衣柜图标、学堂学叶、体积账），
别再照 B 节重做。这份文档只写接下来要做的五件事，每条都是一段可以直接交给 coding agent 的提示词。

顺序是 C1 → C2 → C3 → C4 → C5。**C2 不做完，C3 是空转**：失败结算页只能靠考试进去，
而考试入口现在在地图上根本不存在（原因见 C2，不是环境限制）。

---

## 0. 已经确认的地基（省得重新排查）

| 项 | 当前值 |
| --- | --- |
| 主包 | 1,746,584 B / 2,097,152 B，余 350,568 B |
| 可导入合计 | 20,693,040 B / 20,971,520 B（20 MB 提示线），余 278,480 B |
| 八屏 + 入口三屏 | `14/44/8/0`；学堂 `14/46/8/0`；对战地图与考试 `14/48/10/0` |
| 五个 check | `check-engine` `check-catalog` `check-save` `check-uuid` `check-page-chain` 全绿 |
| 证据闸门 | `size-report.cjs --check`、`scene-smoke.cjs --check`（`f6c49e4` 新增，只比对不落盘） |
| 全量测试 | 660 passed / 1 failed（`desktop/protocol-path.test.ts` 的 `/var` vs `/private/var`，与本项目无关） |
| 未覆盖 | 考试页与失败结算（进不去）、真机字体、真机 subpackage |

一个容易误判的点：`font ≥ 14`、`hit ≥ 44` 是**构造性保证**（`coords.screenFontPx` 把 12/14/16 一律映射成 14，
按钮高固定 `UI_HIT = 44`），真正有鉴别力的是 `gap` 和 `overflow`。所以「14/44 通过」本身不说明排版好。

---

## C0. 全局约束（每条任务都默认带上）

```
仓库：https://github.com/jiangbw112/lexiquest（分支 main，基线 f6c49e4）
本机自动化：/Users/bowenjiang/WorkBuddy/2026-11-10-14-27-41/_run（不在 repo 内，DevTools 需先开 9420 端口）

硬约束：
1. 不改 desktop/，不跑 desktop 的测试。
2. src/ 是桌面版真源。改 src 必须同时跑 npx vitest run 对应文件，且不能改桌面行为。
3. 版面判据只有四条：font ≥ 14、hit ≥ 44、gap ≥ 8、overflow = 0。
   量法：node _run/audit.cjs（村口八屏）、node _run/audit2.cjs（入口三屏）、node _run/audit3.cjs exam（考试）。
   minGap 的算式是 paint.ts 的 neighborGap，不要自己另算一套。
4. 任何改动之后的最小回归：
   npx tsc --noEmit
   node wechat/tools/build-lib.mjs
   node wechat/tools/check-engine.cjs
   node wechat/tools/size-report.cjs --check
   node wechat/tools/scene-smoke.cjs --check      # 期望 18/18 且证据一致
5. 本地验证一律用 --check。不带参数的 size-report / scene-smoke 会覆写 evidence/*.json，
   跑一次工作区就脏一次。
6. 图集不要在 BootScene 里排队；按需场景的 preload 里加。
7. 手机版布局全在 wechat/engine/phone-v02.ts 的 composeV2 分派里，一个场景一个 layoutXxx。
```

---

## C1. 把小程序闸门接进 CI（现在就能做）

```
目标：让「产物没重建」「体积账没刷新」这两种漂移在 PR 上直接红，而不是靠人记得跑。

现状：
- .github/workflows/check.yml 只跑 eslint、npx vitest run、npm run build，完全不碰 wechat/。
- wechat 侧现在有 5 个 check 脚本，加上 f6c49e4 新增的两个 --check 模式，全靠手动。
- scene-smoke 读的是仓库里的 wechat/lib/game.cjs.js。源码改了但没重建 lib 时，
  它拿旧产物也能跑出一致结果，--check 照样绿 —— 这是最隐蔽的一种漂移。

要做的：
1) 根 package.json 加一个脚本（顺序不要改，build-lib 必须在最前）：
   "check:wechat": "node wechat/tools/build-lib.mjs && git diff --exit-code -- wechat/lib && node wechat/tools/check-engine.cjs && node wechat/tools/check-catalog.cjs && node wechat/tools/check-save.cjs && node wechat/tools/check-uuid.cjs && node wechat/tools/check-page-chain.cjs && node wechat/tools/size-report.cjs --check && node wechat/tools/scene-smoke.cjs --check"
2) check.yml 在 `- run: npx vitest run` 之后加：
   - run: npm run check:wechat
3) check-asset-plan.cjs 暂时不要进这条链：它在 ce250152 上就因为 5 个 forest `.json.png` 退出 1
   （VERIFY 里有记录）。要么先把那 5 个文件补齐或加白名单，再单独加一步，别让它把整条链拖红。
4) 如果 build-lib 在 CI 上不是逐字节稳定（esbuild 版本或平台差异），不要直接删掉
   `git diff --exit-code`：改成把 lib 的 sha256 写进 evidence 再比对，守卫的意义要保住。

验收：
- 故意改一个 evidence 数字、不刷新 → CI 红，并报出具体路径（evidence-diff 会打 `mainBytes 1 -> 2` 这种）。
- 故意改 wechat/engine 一行、不重建 lib → CI 红在 `git diff --exit-code -- wechat/lib`。
- 未改动的 PR → CI 绿，总时长增加可接受（三个 Node 脚本 + 一次 esbuild，量级几十秒）。
```

涉及位置：
[check.yml](https://github.com/jiangbw112/lexiquest/blob/main/.github/workflows/check.yml#L1) ·
[package.json scripts](https://github.com/jiangbw112/lexiquest/blob/main/package.json#L11) ·
[evidence-diff.cjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/evidence-diff.cjs#L1) ·
[size-report.cjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/size-report.cjs#L1) ·
[scene-smoke.cjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/scene-smoke.cjs#L86)

---

## C2. 考试入口为什么不存在（最高优先，解锁 C3）

```
目标：让地图上的「期中挑战」真的出现，并让考试 boss 的画有帧可查。

这不是「DevTools 没有 wx.loadSubpackage」那么简单。真实原因在打包，当前树可直接复现。

原因链（每一环都在当前树核实过）：
1) src/game/scenes/StageMapScene.ts 的 drawExamNode 第一行：
   if (!this.textures.exists("atlas_exam_ui")) return;
   纹理不在，整块考试入口不画 —— 不是画成灰的，是根本没有这个节点。
2) 这张图集由 src/game/art/exam-art.ts 的 queueExamUi 排进 loader：
   scene.load.atlas("atlas_exam_ui", "/assets/exam/ui/atlas_exam_ui.png", ".../atlas_exam_ui.json")
3) wechat/engine/scene.ts 的 Loader.start 只从 __LEXI_READ_ASSET__ 取图集文本；
   拿不到就只 push 一条 "asset text missing"，不会 textures.add。
4) __LEXI_READ_ASSET__ 的三处来源（wechat/platform/read-asset.js）：
   - compact.js：只收 warm/atlas 和 atlases
   - atlas-json/index.js：同样只收 warm/atlas 和 atlases
   - art-json-index.js：由 wechat/tools/pack-json.mjs 生成，wanted 只收 classes/chapter
5) 所以 public/assets/exam/**/*.json 一份都没进包。实测（用运行时同一个 reader）：
   node -e "const {readAsset}=require('./wechat/platform/read-asset.js');
            for (const u of ['assets/exam/ui/atlas_exam_ui.json',
                             'assets/warm/atlas/atlas_ui_core.json'])
              console.log(u, readAsset(u) ? 'text' : 'NULL')"
   → 考试 JSON 是 NULL，warm 那张有 11 KB 文本。
   像素其实在：wechat/packages/art-index.js 里
   assets/exam/ui/atlas_exam_ui.png → packages/art-extra-14/assets__exam__ui__atlas_exam_ui.webp
   缺的只有文本。
6) 文本缺失 → textures.add 不执行 → 地图上没有 exam 节点（labelExamHits 也没有可标注的对象），
   考试页中间同样没有 boss。两个症状是同一个原因。

要做的（最小改动）：
1) wechat/tools/pack-json.mjs 的 wanted 过滤里加一条：
   key.startsWith("assets/exam/") || ...
2) 重跑：node wechat/tools/pack-json.mjs
   它会重建 packages/art-json*、art-json-index.js、subpackage-names.js，并同步 app.json 的 subpackages。
3) 确认 app.json 不需要手工改：当前 art-json 1,204,347 B，加考试 259,864 B = 1,464,211 B，
   低于 pack-json 的 1.9 MB 单包线，不会分裂出 art-json-02。
4) 重跑 node wechat/tools/size-report.cjs 刷新 evidence/w10-resource-r4.json，和代码一起提交。

体积账（必须写进提交说明，别只说「加了考试 JSON」）：
- 95 份考试 JSON，259,864 B：ui 3,544 / midterm 64,226 / final 192,094。
- importable 20,693,040 → 20,952,904，距 20 MiB 提示线只剩 18,616 B。
- 主包不变（文本进分包），main 仍 1,746,584 / 2,097,152。

验收（开发者工具，Chrome harness 不算）：
- 在 game 页面 evaluate：
    const s = getCurrentPages()[0]._port.runtime.active();
    [s.key, s.textures.exists("atlas_exam_ui"), s.game.failures.filter(f => /exam/i.test(f)).slice(0, 3)]
  第一项是 stages，第二项 true，第三项为空。
- 进「对战」地图，能看到「期中挑战」；未通关时是 locked 样式也算出现，点它要有反应
  （locked 会提示「先打败前面的章节守护者。」）。
- 进考试，中间有 boss 立绘和 HP 条；该屏仍是 14/48/10/0。
- size-report --check 绿；check-asset-plan 的 unmapped 不增加。

如果 18 KB 余量不能接受：
不要把考试图从包里删掉换数字。做法是把考试 JSON 也做成紧凑帧表（pack-atlas-compact.mjs 同款），
预计 254 KB → 60–80 KB；但那要改 read-asset 的查找顺序和 compact 的键空间，
属于下一步，不要和这次混在一个提交里。
```

涉及位置：
[StageMapScene.ts drawExamNode](https://github.com/jiangbw112/lexiquest/blob/main/src/game/scenes/StageMapScene.ts#L232) ·
[exam-art.ts queueExamUi](https://github.com/jiangbw112/lexiquest/blob/main/src/game/art/exam-art.ts#L140) ·
[scene.ts Loader](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/scene.ts#L110) ·
[read-asset.js](https://github.com/jiangbw112/lexiquest/blob/main/wechat/platform/read-asset.js#L56) ·
[pack-json.mjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/pack-json.mjs#L30) ·
[art-index.js 里的像素映射](https://github.com/jiangbw112/lexiquest/blob/main/wechat/packages/art-index.js#L193)

---

## C3. 失败结算页 `layoutResultsLoss` 实机走查（依赖 C2，也可先用直连绕过）

```
目标：把失败结算页真正走到，量一次 font/hit/gap/overflow，修到 14/44/8/0。

现状：这一页不是独立场景，是考试打输后由 wechat/engine/present.ts 的 prepareExamFailShare
就地改造的：scene.key 仍是 "exam-battle"，打上 __failShare 才走 layoutResultsLoss。
所以「找 result 场景」永远等不到，别再按场景名找。
触发条件：state.phase === "lost"，且页面上已经有「休息一下」和「回地图」两行字。

怎么走到（先试 A，A 不依赖 C2）：
A. 直接从 port 起考试，绕过地图入口：
     const p = getCurrentPages()[0];
     p._port.start("exam-battle", { examId: "exam_g3_s1_mid" });
   然后开始答题，全部故意选错，直到 HP 打空。
B. C2 做完后从地图点「期中挑战」正常进。

要做的：
1) 量几何：照 _run/audit2.cjs 的 snap() 打一份 hits/texts，看 minGap 和 overflow。
   按钮文案先确认是不是「再试一次」「回地图」；若变了，用前缀匹配拿，别硬编码整句。
2) 修 gap 到 8。这页是双栏：左栏标题 + 答对题数，右栏心 + 整句，中间 332 有分栏线 fill。
   最容易挤的是「答对 N 题」贴标题，以及右栏两句之间。
3) 顺手统一字号：结算页按钮现在写的是 place(..., 18, true)，其它页按钮统一 14。
   改成 14；如果坚持 18，在 VERIFY 里写清理由和量出来的 gap。
4) 点「再试一次」，确认重新开的是同一场考试（不是回地图、不是空白）；
   点「回地图」，确认能离开本页。两个都真的点一次，不要只看热区在。
5) 截图存 _run/shots，把这一页的数字写进 VERIFY。

验收：失败页 14/44/8/0；标题、答对数、心、整句都在羊皮纸板内；两个按钮不压板边；
retry 与回地图都真的可用。
```

涉及位置：
[phone-v02.ts layoutResultsLoss](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts#L2434) ·
[present.ts prepareExamFailShare](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/present.ts#L684) ·
[port.js start](https://github.com/jiangbw112/lexiquest/blob/main/wechat/pages/game/port.js#L226)

---

## C4. 真存档通关态下的村子复核（回顾结局）

```
目标：在真实「已通关」存档下确认村口八屏仍是 14/44/8/0，特别是「回顾结局」。

现状：回顾结局只在 save.chapterCleared 时出现，不在 VILLAGE 布局表里，按 s.box(492, 16, 92, 48)
浮在技能牌上；换角色 592、对战 484，两边各 8。
上一轮只在内存里改标志再 start("overworld")，从 overworld 再 start overworld 会把版面套两遍，
量出来的 −24 不可信，不能算验证。

要做的：
1) 先备份：const raw = wx.getStorageSync("lexiquest.save.v1")，把原字符串留在脚本变量里。
2) 写通关态：pep_g3_01 / pep_g3_02 两章的 chapterProgress 置
   { cleared: true, stageWins: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2 } }，save.chapterCleared = true，
   再 wx.setStorageSync("lexiquest.save.v1", JSON.stringify(save)) 写回。
3) wx.reLaunch 重进，从标题走「继续学习」一次进村子。不要二次 start overworld。
4) 量这一帧：回顾结局与换角色、与下方对战牌之间都 ≥8；八屏仍 14/≥44/8/0。
5) 点一下回顾结局，确认进的是结局页，热区没被对战牌抢走。
6) 还原备份，并确认 wx.getStorageSync("lexiquest.save.v1") 与备份逐字节一致。

验收：通关态村子 14/≥44/8/0；回顾结局可点且落在结局页；还原后存档与备份一致。
```

涉及位置：
[phone-v02.ts 搜「回顾结局」](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts) ·
[SAVE_KEY](https://github.com/jiangbw112/lexiquest/blob/main/src/domain/storage.ts#L20)

---

## C5. 真机字体与 14px 闸门复测

```
目标：确认 wx.loadFontFace 在真机上真的挂上了 12 个 TTF；字体生效后字变宽，
      所有「刚好压线」的版面要再量一次。

现状：字体走 wechat/platform/font.ts，readFileSync 把 packages/fonts 的 TTF 读成 Data URL
交给 wx.loadFontFace（基础库 ≥3.7.9，project.config.json 的 libVersion 已写 3.7.9）。
这台 DevTools 里 readFileSync 读不了 .ttf，12 个 face 全部跳过 → 全程系统字体。
也就是说：现有所有 14/44/8/0 都是系统字宽度下量的，换字体会变。

要做的：
1) 真机（或能读 ttf 的环境）打一行字体状态：12 个 face 的 ok/fail 计数，失败带 errMsg。
2) 字体生效后重跑八屏 + 入口三屏 + 考试页，重点看 overflow 和 minGap：
   中文标题变宽最容易撑破衣柜行名、词卡册三行、考试选项。
3) 若某屏只在有字体时溢出，优先缩字号或缩短文案（文案在 src 侧），不要在手机版硬截断。
4) 结论写进 VERIFY：两种字体状态各一行数字，别只写「字体正常」。

验收：字体加载成功与失败两种状态下，八屏 + 入口三屏都是 14/44/8/0；考试页 14/48/10/0。
```

涉及位置：
[font.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/platform/font.ts#L1) ·
[project.config.json](https://github.com/jiangbw112/lexiquest/blob/main/wechat/project.config.json#L1)

---

## 6. 本机自动化的坑（新增的排在前面）

- **`size-report` / `scene-smoke` 不带 `--check` 就会覆写 `wechat/evidence/*.json`**。本地验证统一加 `--check`；
  真需要刷新时，把 evidence 和代码放在同一个提交里，别让它变成 PR 里的无关改动。
- **Chrome harness（`wechat/tools/check-closeout-r13.cjs`）有自己注入的 reader**，
  跑出来的 `atlas=true` 不能当成小程序包内的证据；包内只认 `wechat/platform/read-asset.js`。
- `mini.screenshot({path})` 会报 `saveFile:fail exceeded the maximum size`：清掉
  `wx.env.USER_DATA_PATH/miniprogramLog/log*` 就恢复；截图改成拿 base64 自己写文件更稳。
- 切场景后 `_shown` 还是旧帧，读几何前必须显式 `p.draw()`，否则量到的是上一个场景。
- 不要解构 `ctx.measureText` 再调用，会 `Illegal invocation`，必须挂在 ctx 上。
- 改完 bundle 后第一次连 automator 容易 `timeout waiting for automator response`，
  重跑一次或 `reLaunch` 即可。

---

## 7. 整轮验收命令

```bash
npx tsc --noEmit
node wechat/tools/build-lib.mjs && git diff --exit-code -- wechat/lib
node wechat/tools/check-engine.cjs
node wechat/tools/check-catalog.cjs
node wechat/tools/check-save.cjs
node wechat/tools/check-uuid.cjs
node wechat/tools/check-page-chain.cjs
node wechat/tools/size-report.cjs --check
node wechat/tools/scene-smoke.cjs --check
npx vitest run --testTimeout=30000
```

期望：tsc 0 错；lib 无 diff；五个 check exit 0；两个 `--check` 打印 `check OK`；
scene-smoke 18/18；vitest 660 passed，唯一失败仍是 `desktop/protocol-path.test.ts` 的 macOS 路径问题。

---

## 8. 不在这一轮

- 新美术：衣柜图标、学叶都已交付并接入，没有待画项。
- 发布 / 提审 / 版本号 / tag：等 C2 的考试入口在真机确认之后再谈。
- GitHub token：已配在钥匙串，不再在对话里传；需要换就自己 `git credential-osxkeychain store` 覆盖。
