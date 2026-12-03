# 词境练习家 · 小程序改造交接（美术 + 代码提示词）

仓库：https://github.com/jiangbw112/lexiquest（分支 `main`，基线 `9f3ac1b`）

这份文档把「要画什么」和「要改什么」放在一起，两部分互相独立，可以分别转给美术和 coding agent。

- **A 美术**：只有两张图要新画，含画风、帧规格、可逐帧复制的英文提示词、落盘格式。
- **B 代码**：七条待办，每条一段提示词，带 GitHub 位置、完成标准和现成验证命令。

**关于行号**：`wechat/engine/phone-v02.ts` 和 `wechat/engine/paint.ts` 的版面改动已经提交在 `main` 上
（`f7f89ed` 提交了当时的布局，`e339ee0` 又改过这两个文件）。当前 `main` 上 `phone-v02.ts` 是 3184 行，
`paint.ts` 是 2562 行。行号锚点可用，这两个文件可以给 `#L` 行号。其余文件同样以 `main` 为准，给了 `#L` 精确锚点。

---

# A. 美术

## A1. 统一画风（两批共用）

- 纸雕＋水粉绘本感，平涂为主，允许很轻的纸纹颗粒；不要玻璃拟态、不要霓虹、不要厚涂笔触。
- 统一描边：深褐 `#3B2A20`，线宽约成品边长的 2%（128px 图约 3px），圆头。
- 主色：羊皮纸 `#F7E8CB`、木色 `#9A6B47`、青绿 `#2A9D8F`、珊瑚 `#E76F51`、李子紫 `#5B4B6B`。
- 光源固定在左上偏 45°，阴影短且软，不画出投影到画布外的长影子。
- 透明背景，不要白底、不要格线、不要水印、不要文字。

负向词（两批都要带）：
`photo, 3d render, neon, gradient mesh, drop shadow to edge, text, watermark, frame, border, cluttered background`

## A2. 第一批：衣柜装备图标 `atlas_equip_icons`

**为什么需要**：[wardrobe-list.ts](https://github.com/jiangbw112/lexiquest/blob/main/src/domain/wardrobe-list.ts#L20)
里已经写好了 `EQUIP_ICON_ATLAS = "atlas_equip_icons"`、帧名 `equip_{id}`、显示尺寸 48 或 64。
图集不存在时，衣柜每件衣服左边只能画一个汉字（整 / 背 / 饰 / 头 / 装），实机上就是这五个字，看得出是临时占位。

**交付规格**

| 项 | 值 |
| --- | --- |
| 图集名 | `atlas_equip_icons` |
| 单帧尺寸 | 128×128（@2x，实机按 48–64 逻辑像素绘制） |
| 安全边 | 四周留 8px 透明，图形接触不超过 112×112 |
| 格式 | 一张 PNG 图集 + 一份 Phaser JSON hash（帧名见下表） |
| 背景 | 透明 |
| 一致性 | 六张同批出，同一视平线、同一描边、同一光向；缩到 48px 仍要认得出 |

**帧名与内容**

| frame | 对应物品 | 画面要点 |
| --- | --- | --- |
| `equip_traveler` | 旅行短衣 | 叠好的短上衣，袖口有补丁，米白配深褐腰带 |
| `equip_forest-cape` | 林间斗篷 | 一小片深绿斗篷，领口有叶脉扣，边缘一片锯齿叶 |
| `equip_star-sash` | 星光绶带 | 斜挂的赭黄绶带，末端一颗四角星 |
| `equip_forest_leaf_cape` | 林叶披肩 | 三片叠起来的叶子披肩，青绿到橄榄渐变（不超过两档） |
| `equip_acorn_pin` | 橡实别针 | 橡实胸针，壳斗有交叉刻痕，别针从背面露出一点 |
| `equip_forest_wreath` | 森语花环 | 藤环，正面三片叶、两颗小果 |

**提示词（英文，逐帧替换 `{SUBJECT}`）**

> A single small inventory icon of {SUBJECT}, flat gouache storybook style, thick rounded
> dark-brown outline (#3B2A20), warm parchment (#F7E8CB), wood brown (#9A6B47), teal (#2A9D8F),
> coral (#E76F51) accents, soft light from upper-left, centered, 3/4 top-down view, generous
> transparent margin, no background, no text, no frame, crisp silhouette that stays readable at
> 48 pixels, 128x128.

**验收**

1. 六个图标并排缩到 48px，仍能分辨「衣服 / 斗篷 / 绶带」三类。
2. 每张图形都落在 112×112 内，四角透明。
3. 衣柜列表里替换汉字后，卡片宽度不变（`layoutWardrobe` 的 chip 是 40×40）。

## A3. 第二批：学堂「Aa」卡上的叶枝 `study_leaf_card`

**为什么需要**：[phone-v02.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts#L1203)
的学一学卡左侧有一块 88×88 的羊皮纸小卡（搜 `text: "Aa"`），桌面稿在这里画了一支叶枝，
但这张图没进图集，现在卡里只有一行 `Aa` 占位字（代码注释写明了）。

**交付规格**

| 项 | 值 |
| --- | --- |
| 帧名 | `study_leaf_card`（挂在 `atlas_ui_core` 即可，和 `panel_parchment` 同图集） |
| 单帧尺寸 | 176×176（@2x，实机 88 逻辑像素） |
| 背景 | 透明（卡片底由九宫格 `panel_parchment` 画，这张只出叶枝） |
| 备注 | 不要画卡片边框，不要画字母；留出中间偏下的空白给 `Aa` 字压在叶枝上方 |

**提示词（英文）**

> A small decorative sprig of three forest leaves drawn in flat gouache storybook style,
> thick rounded dark-brown outline (#3B2A20), olive and teal greens (#2A9D8F, #6B8E4E) with a
> single coral (#E76F51) berry, soft light from upper-left, centered in a 176x176 transparent
> canvas with 16px margin, no card, no border, no lettering, no shadow outside the sprig.

**验收**

1. 贴在 88×88 羊皮纸卡上时，叶枝不盖住左侧的 `Aa` 字。
2. 描边粗细与 `panel_parchment` 的边框一致（约 3px @2x）。

## A4. 交付落盘（交回来之后放哪、什么格式）

| 项 | 要求 |
| --- | --- |
| 落地目录 | `public/assets/warm/atlas/`（和 `atlas_wardrobe.png/.json` 同级，别放进 `wechat/assets`） |
| 文件命名 | `atlas_equip_icons.png` + `atlas_equip_icons.json`；叶枝那张出 `study_leaf_card.png`，我合并进 `atlas_ui_core` |
| JSON 格式 | Phaser hash：`{"frames": {"equip_traveler": {"frame": {"x":0,"y":0,"w":128,"h":128}, ...}}, "meta": {"size": {"w":…,"h":…}}}`，与 [atlas_wardrobe.json](https://github.com/jiangbw112/lexiquest/blob/main/public/assets/warm/atlas/atlas_wardrobe.json) 同构 |
| 帧约束 | **每帧等大、不旋转、不 trim**。引擎只读 `frames[name].frame` 和 `meta.size`，trim 过的图会画歪 |
| 帧名 | 严格按 A2 表格的 `equip_{id}`，连字符保留（`equip_forest-cape`） |

交回来之后我这边按顺序做：
[pack-atlas-compact.mjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/pack-atlas-compact.mjs)（重建主包帧表，已在仓库 [tools/](https://github.com/jiangbw112/lexiquest/tree/main/wechat/tools)）
→ [pack-art.mjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/pack-art.mjs)（字节进 art 分包）
→ [check-asset-plan.cjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/check-asset-plan.cjs)（`unmapped` 不许增加）
→ 衣柜 preload 与手机版 chip 接图 → [size-report.cjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/size-report.cjs) 复核主包余量。

## A5. 明确不需要新画的

- **掌握徽章** `badge_mastery_lit / dim / none`：已经在 `atlas_ui_core` 里，词卡册现在真的画出来了
  （虚线圆＝未熟练）。之前判断「图集缺帧」是误读，`pixelMissing` 只是 `ImageNode` 的默认值，
  没有任何代码把它置回 false。
- **按钮、面板、九宫格、进度条、地图节点**：`atlas_ui_core` / `atlas_map` / `atlas_wardrobe` 齐全。
- **六个职业的 side / top**：`public/assets/classes/v1.0/` 下 png 和 json 都成对存在。

---

# B. 代码

## B0. 全局约束（每条任务都默认带上）

```
仓库：https://github.com/jiangbw112/lexiquest（分支 main，基线 9f3ac1b）
本机自动化：/Users/bowenjiang/WorkBuddy/2026-11-10-14-27-41/_run（不在 repo 内，跑 DevTools 用，需先开 9420 端口）

硬约束：
1. 不改 desktop/，不跑 desktop 的测试。
2. src/ 是桌面版真源。改 src 必须同时跑 npx vitest run 对应文件，且不能改桌面行为。
3. 版面判据只有四条：font ≥ 14、hit ≥ 44、gap ≥ 8、overflow = 0。
   量法：node _run/audit.cjs（村口八屏）、node _run/audit2.cjs（入口三屏）。minGap 的算式
   是 paint.ts 的 neighborGap，不要自己另算一套。
4. 任何改动之后的最小回归：
   npx tsc --noEmit
   node wechat/tools/build-lib.mjs
   node wechat/tools/check-engine.cjs
   node wechat/tools/scene-smoke.cjs      # 期望 18/18
5. 图集一律不要在 BootScene 里排队；按需场景的 preload 里加。
6. 手机版布局全在 wechat/engine/phone-v02.ts 的 composeV2 分派里，一个场景一个 layoutXxx。
```

## B1. 衣柜接入装备图标图集 `atlas_equip_icons`（阻塞：等美术）

```
目标：衣柜行首那个 40×40 的圆角小框里显示真图标，替换现在的单字占位（整/背/饰/头/装）。

现状（都已存在，别重写）：
- src/domain/wardrobe-list.ts：EQUIP_ICON_ATLAS = "atlas_equip_icons"、
  equipIconFrame(id) => `equip_${id}`、equipIconDisplaySize(cellWidth)、
  equipIconMark(slot) 单字兜底（图没到位时用）。
- src/game/scenes/WardrobeScene.ts 已有 `textures.exists(EQUIP_ICON_ATLAS)` 分支，
  只是从没加载过这张图集，所以永远走兜底。
- wechat/engine/phone-v02.ts 的 layoutWardrobe：每行 chip 画的是 row.mark 文字。

要改三处：
1) WardrobeScene.preload() 在
   queueWarm(this, ["atlas_ui_core", "atlas_wardrobe"], ["bg_room"]) 后面加
   this.load.atlas(EQUIP_ICON_ATLAS, "assets/warm/atlas/atlas_equip_icons.png",
                   "assets/warm/atlas/atlas_equip_icons.json");
   —— 只加在衣柜场景，不要加 BootScene，也不要加 src/game/warm/load.ts 的 ATLASES 表。
2) layoutWardrobe：行节点名是 `wardrobe:{id}`。按 id 取图标：
   const id = String(node.name).slice("wardrobe:".length);
   const icon = sceneImages(ctx.scene, equipIconFrame(id)).find((n) => n.visible !== false);
   命中就 placeImage(icon, chip) 并 hide(row.mark)；没命中保留 row.mark 文字（灰度兜底）。
   注意：图标在手机版是「场景图」不是 chrome，chrome 晚于场景图画，别塞进 chrome。
3) src/domain/wardrobe-list.test.ts 里 it("reserves a fixed icon well ...") 现在断言的是
   「图集还不存在」：PNG/JSON 不存在、BootScene 不含、WardrobeScene 不含 `atlas_equip_icons.png`。
   这些断言在图上位后全部要反过来写：PNG+JSON 存在、BootScene 仍不含、WardrobeScene preload 含
   this.load.atlas(EQUIP_ICON_ATLAS。别直接删这个 it，改写成「图标到位后」的契约。

验收：
- 衣柜四行（穿着中的那一行也在）行首都是图标，没有单字。
- 衣柜屏仍是 14/44/8/0。
- 点第二行仍能穿上（equippedOutfitId 从 traveler 切到 forest-cape 再切回来）。
- npx vitest run src/domain/wardrobe-list.test.ts 通过。
```

涉及位置：
[wardrobe-list.ts](https://github.com/jiangbw112/lexiquest/blob/main/src/domain/wardrobe-list.ts#L20) ·
[WardrobeScene.ts preload](https://github.com/jiangbw112/lexiquest/blob/main/src/game/scenes/WardrobeScene.ts#L45) ·
[WardrobeScene.ts 图标分支](https://github.com/jiangbw112/lexiquest/blob/main/src/game/scenes/WardrobeScene.ts#L207) ·
[wardrobe-list.test.ts](https://github.com/jiangbw112/lexiquest/blob/main/src/domain/wardrobe-list.test.ts#L245) ·
[phone-v02.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts#L490)（`function layoutWardrobe`）

## B2. 学堂「Aa」卡换成叶枝 `study_leaf_card`（阻塞：等美术）

```
目标：学一学页左侧那块 88×88 羊皮纸小卡，背景加一支叶枝，Aa 字压在叶枝上方。

现状：wechat/engine/phone-v02.ts 里
  const aa = s.box(84, 196, 88, 88);
  chrome.push({ frame: "panel_parchment", box: aa });
  captions.push({ text: "Aa", ..., font: 26, family: FONT_LATIN });  // 注释写明是占位

要改：
1) 在 panel_parchment 之后加 chrome.push({ frame: "study_leaf_card", box: aa });
   叶枝帧出在 atlas_ui_core 里（和 panel_parchment 同图集，已随场景加载，不用新排队）。
2) 现在那句 captions.push 要加 layer: "over"。
   原因：chrome 晚于普通 caption 绘制，不加 over 的话 Aa 会被叶枝盖住（上次「？」就是这么消失的）。
3) 图集里还没有这帧时，不能白画一块：用 chrome 前先判断
   const hasLeaf = sceneImages(ctx.scene, "study_leaf_card").length > 0; 返回 0 就跳过，保留纯羊皮纸。

验收：
- 学一学页截图里，小卡有叶枝且 Aa 清晰在叶枝之上，不糊成一团。
- 学堂屏仍是 14/46/8/0（audit.cjs 的「学堂」一行）。
```

涉及位置：[phone-v02.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts#L1203)（`text: "Aa"`）

## B3. 失败结算页 `layoutResultsLoss` 实机走查（现在就能做）

```
目标：把失败结算页真正走到，量一次 font/hit/gap/overflow，修到 14/44/8/0。

现状：wechat/engine/phone-v02.ts 的 layoutResultsLoss 写完了（标题「差一点点！」、
本场答对数、右栏心与整句、再试一次/回地图在板外），但从没在实机上进入过。
之前只验证过胜利页（对战 胜利！2/8）。考试未通过走的是同一页。

怎么走到：进对战，第一题起全部故意选错，直到 HP 打空 → 结算页。
若对战失败页不可达，用考试：p._port.start("exam-battle", { examId: "exam_g3_s1_mid" })
（章节未通会弹门槛，需要先把 chapterProgress 的两个章节置为
 {cleared:true, stageWins:{1:2,2:2,3:2,4:2,5:2}}，跑完记得把存档还原）。

要做的：
1) 量几何：_run 下照 audit2.cjs 的 snap() 打一份 hits/texts，看 minGap 是几。
2) 修到 8。注意这条页是「双栏」：左栏标题+题数，右栏心+整句，中间 332 有一条分栏线 fill。
   容易挤的是「答对 N 题」贴着标题、以及右栏两句之间。
3) 若 retry/map 两个按钮不在 units 里（文字里带「再试一次」「回地图」），说明场景文案变了，
   改成按前缀匹配拿，别硬编码整句。

验收：失败页 14/44/8/0，标题、答对数、心、整句都在羊皮纸板内，两个按钮不压板边。
```

涉及位置：[phone-v02.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts#L2434)（`function layoutResultsLoss`）

## B4. 真存档通关态下的村子复核（回顾结局）

```
目标：在真实「已通关」存档下确认村口八屏仍然 14/44/8/0，特别是新加的「回顾结局」。

现状：回顾结局只在 save.chapterCleared 时出现，不在 VILLAGE 布局表里，会按设计坐标
浮在技能牌上。我加了 s.box(492, 16, 92, 48) 放在「换角色」左边（换角色 592，对战 484，
两边各 8）。但只在内存里改 chapterCleared 再 start("overworld") 验过 —— 从 overworld 再
start overworld 会把版面套两遍，那次量出来的 −24 不可信，不能算验证。

要做的：
1) 造一份真存档：把 pep_g3_01 / pep_g3_02 两章 chapterProgress 置
   {cleared:true, stageWins:{1:2,2:2,3:2,4:2,5:2}}，chapterCleared=true，
   然后 wx.reLaunch 重进，从标题「继续学习」正常走到村子（不要二次 start）。
2) 量这一帧：gap 是否 8，回顾结局与换角色、与下方对战牌之间是否都 ≥8。
3) 点一下回顾结局，确认它进的是结局页而不是技能页（热区没有被对战牌抢走）。
4) 结束后把存档还原（脚本里先备份原始 JSON）。

验收：通关态村子 14/≥44/8/0，回顾结局可点且落在结局页。
```

涉及位置：[phone-v02.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/engine/phone-v02.ts#L314)（`回顾结局`）

## B5. 真机字体与 14px 闸门复测

```
目标：确认 wx.loadFontFace 在真机上真的把 12 个 TTF 挂上了；字体一旦生效，字宽会变，
      所有「刚好压线」的版面要再量一次。

现状：字体走 wechat/platform/font.ts，用 readFileSync 把 packages/fonts 里的 TTF 读成
Data URL 交给 wx.loadFontFace（官方要求基础库 ≥3.7.9，project.config.json 的 libVersion 已写 3.7.9）。
在这台 DevTools 里 readFileSync 读不了 .ttf，12 个 face 全部跳过 → 全程系统字体。
也就是说：这一轮所有的 14/44/8/0 都是**系统字宽度**下量的，换字体会变。

要做的：
1) 真机（或能读 ttf 的环境）打一行字体状态，确认 12 个 face 的 ok/fail 计数。
2) 字体生效后重跑八屏 + 入口三屏的闸门；重点看 overflow 和 minGap：
   中文标题变宽最容易撑破卡片（衣柜行名、词卡册三行、考试选项）。
3) 若某屏只在有字体时溢出，优先缩字号/缩短文案（文案在 src 侧，别在手机版硬截断）。

验收：字体加载成功与失败两种状态下，八屏 + 入口三屏都是 14/44/8/0。
```

涉及位置：
[font.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/platform/font.ts) ·
[wechat/project.config.json](https://github.com/jiangbw112/lexiquest/blob/main/wechat/project.config.json)

## B6. 考试页 boss 为什么是空的（子包加载）

```
目标：确认考试战斗页中间的 boss 在真机上会出来；不出来就补一条主包兜底。

现状：boss 图在 packages/art-extra-09/10/11 子包里（src/game/art/exam-art.ts 走
scene.load.atlas(key, imageUrl, dataUrl)），DevTools 这个环境 wx.loadSubpackage 缺失，
子包读不到 → 考试页中间空一块。判定为环境限制，但**没有在真机确认过**。

要做的：
1) 真机跑一次考试（exam_g3_s1_mid），看 boss 是否出现；顺便看有没有加载失败日志。
2) 若真机也空：说明 loadSubpackage 路径在移植层没接对，去 wechat/pages/game/port.js
   和 wechat/src/install-host.ts 找 loadSubpackage 的桩，补真实调用。
3) 若只是 DevTools 限制：在 wechat/VERIFY.md 记一条「考试 boss 未在 DevTools 可见，
   原因 wx.loadSubpackage 缺失，真机已确认/待确认」，别为它改布局。

验收：考试页有 boss 立绘 + HP 条，且该屏仍是 14/48/10/0。
```

涉及位置：
[exam-art.ts](https://github.com/jiangbw112/lexiquest/blob/main/src/game/art/exam-art.ts) ·
[port.js](https://github.com/jiangbw112/lexiquest/blob/main/wechat/pages/game/port.js) ·
[install-host.ts](https://github.com/jiangbw112/lexiquest/blob/main/wechat/src/install-host.ts) ·
[VERIFY.md](https://github.com/jiangbw112/lexiquest/blob/main/wechat/VERIFY.md)

## B7. 包体预算（加美术前后各跑一次）

```
现状（node wechat/tools/size-report.cjs）：
  main 1,725,655 B = 1.65 MB / 2 MiB，余量 363 KB
  importable total 20,416,605 B = 19.47 MB（20 MB 是服务商代开发的提示线，
  个人主体走 30 MB 线，当前通过）

要做的：
1) 两张图进来之前先记一次 main 与 total。
2) atlas_equip_icons（6 帧 128×128）估 60–120 KB，放主包没问题；但要注意图集 PNG 的落点是
   art-ui 分包还是主包 —— 以 check-asset-plan.cjs 的 unmapped 不增加 + size-report 为准。
3) 若主包超 2 MiB，优先把 PNG 字节挪分包（帧表还在主包 assets/atlas-json/compact.js，
   引擎只需要 frame 矩形），不要去砍字号。

验收：size-report 的 main ≤ 2,097,152 B（2 MiB），余量至少留 100 KB；total 仍低于 20 MB 提示线；unmapped 不新增。
```

涉及位置：[size-report.cjs](https://github.com/jiangbw112/lexiquest/blob/main/wechat/tools/size-report.cjs)

## B8. 已知不是问题（别再去「修」）

- **对战章节卡不再挤**。现在章节信息按 92/119/145/169 四行排，实测 14/48/8/0。
- **结算页词条不是 6px 间距**。`scene-inventory.md` 里记的 170×80 chip + pitchY 86 是桌面版；
  手机版胜利页已改成 23px 行距的文字列表。
- **`check-asset-plan.cjs` 的 unmapped 19** 是 canopy boss、六职业 `*_top@2x`、`map/village.png`
  这类参考/公共素材，运行时一张都没请求（八屏扫描 `__LEXI_IMAGE_REQUESTS__` 为空）。
- **`pixelMissing: true`** 只是 ImageNode 的默认值，没有任何代码把它置回 false，不能当缺图依据。
- **12 个 webfont 在这台机器被跳过**是环境问题，见 B5，不是代码错。

## B9. 本机自动化踩过的坑

- `mini.screenshot({path})` 会报 `saveFile:fail exceeded the maximum size`：清掉
  `wx.env.USER_DATA_PATH/miniprogramLog/log*` 就恢复；截图改成 base64 自己写文件更稳。
- 切场景后 `_shown` 还是旧帧，读几何前必须显式 `p.draw()`，否则量到的是上一个场景。
- 不要解构 `ctx.measureText` 再调用，会 `Illegal invocation`，必须挂在 ctx 上。
- 改完 bundle 后第一次连 automator 容易 `timeout waiting for automator response`，
  重跑一次或 `reLaunch` 即可。
