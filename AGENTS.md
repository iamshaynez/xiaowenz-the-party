# AGENTS.md

面向 AI 编程代理和新贡献者的项目操作手册。开始修改前先读本文件，再按改动领域阅读对应文档和测试。本文件提供导航与约束，不替代代码事实；发现规则、命令或结构已经变化时，应在同一改动中更新本文件。

## 1. 项目速览

- **产品**：碰头 · PARTY，轻量、移动端优先的实时聚会游戏平台。
- **当前游戏**：`most-likely`（谁最可能）与 `piggy-bank`（存钱罐）为 3–12 人，`monster-car`（怪兽汽车）为 2–4 人，`gomoku`（五子棋）为 2 人，`ludo`（飞行棋）为 2–4 人，`dou-dizhu`（斗地主）为 3 人，`texas-holdem`（德州扑克）为 2–6 人，`dou-shou-qi`（斗兽棋）为 2 人；通过房间码或二维码加入，无需注册或下载。
- **生产地址**：<https://party.xiaowenz.com>。
- **技术栈**：Node.js 22+、TypeScript、React、Vite、Fastify、WebSocket、Three.js、pnpm monorepo、Vitest、Playwright。
- **核心形态**：浏览器只发送玩家意图，Node 单进程维护按房间隔离的权威状态机，并向每名玩家发送裁剪后的视图。

## 2. 环境与常用命令

要求 Node.js 22+（推荐 24）和 pnpm 10。

```bash
corepack enable
pnpm install
pnpm dev                 # Web: http://localhost:5173，Server: 3000
```

| 命令 | 用途 |
| --- | --- |
| `pnpm test` | 业务规则与真实 HTTP/WebSocket 网络测试 |
| `pnpm test:ui` | React 组件行为测试 |
| `pnpm test:e2e` | 本地生产模式服务 + 多浏览器完整对局与真实 WebGL 验收 |
| `pnpm test:coverage` | 业务/网络测试与覆盖率门禁 |
| `pnpm typecheck` | E2E 与全部工作区的严格 TypeScript 检查 |
| `pnpm build` | 全部工作区构建 |
| `pnpm check` | typecheck、coverage、UI、build |
| `pnpm check:all` | 完整 CI 门禁：`pnpm check` + 本地 E2E |
| `pnpm exec vitest run tests/business/most-likely.test.ts` | 运行当前游戏的规则回归测试 |

首次运行浏览器 E2E 前执行 `pnpm exec playwright install chromium`。

`pnpm test:e2e:online` 会直接访问生产环境并创建真实房间，不是普通本地测试命令；仅在明确需要线上验收时使用。

## 3. 目录与依赖边界

```text
apps/
  web/                 React 页面、组件、样式与浏览器服务适配器
  server/              Fastify HTTP、WebSocket、房间服务、持久化
packages/
  protocol/            客户端/服务端共享 DTO、消息 schema、公开常量
  game-core/           GameDefinition、动作上下文、领域错误
  games/               游戏纯状态机、内置题库、零件反应、确定性赛事计划与棋牌规则引擎
  room/                房间生命周期、身份权限、游戏组合根
tests/
  business/            玩家可见业务规则与领域边界
  network/             真实端口、真实 WebSocket、恢复与安全边界
  ui/                  React 用户行为
  e2e/                 多浏览器完整流程
scripts/               开发、部署与验收脚本
docs/                  架构、协议、测试、分支和部署规范
```

修改时遵守以下边界：

- 游戏规则放在 `packages/games` 的纯状态机中，不访问 DOM、WebSocket、数据库或系统时钟。
- 共享消息和动作类型放在 `packages/protocol`，客户端、服务端不得各自定义一套不兼容结构。
- 房间身份、房主权限、加入/离开和连接状态放在 `packages/room` 或 server 房间服务，不散落到游戏组件。
- Web 组件通过 `PartyServices` 访问后端，不直接创建 WebSocket。
- 测试按业务承诺组织，不围绕私有方法或实现类名堆叠。

## 4. 不可破坏的架构约束

1. **服务端权威**：随机题目、投票、倒计时、揭晓、计分和阶段推进均由服务端校验与执行；不得信任客户端提交的分数、身份或阶段。怪兽汽车的种子、公开 `RacePlan`、随机完赛顺序与最终 standings 也由服务端生成，客户端不能上报位置或名次。
2. **按玩家裁剪视图**：私密信息必须在服务端视图中剔除，不能先广播再靠前端隐藏。涉及隐私的改动必须检查实际网络载荷。怪兽汽车的 builds、完整计划和 `finishOrder` 从倒计时起向参与者与旁观者公开，不要误把它们当作私密字段。
3. **权限在领域层执行**：自投、旁观者投票/装车、非房主推进或再来一局、越权改分等必须在服务端拒绝，不能只禁用按钮。
4. **动作可恢复、可幂等**：客户端生成 `actionId`；同一动作重发返回原结果，不同内容复用动作号必须冲突。客户端使用 `room.version` 丢弃过期快照。
5. **房主不是主机**：房主只是权限角色，服务端计时不能依赖房主浏览器在线。
6. **状态可序列化**：游戏状态必须支持 `structuredClone` 和 JSON 快照恢复。不兼容的规则或状态结构变更必须提升游戏 `version`，不得静默误载旧快照。`monster-car` 当前为版本 1；每槽从四款增至八款属于合法 ID 的追加，20 个旧 ID 及其顺序不变，旧版本 1 快照仍须恢复。比赛中的计划和时间边界必须原样恢复，不得重掷；再来一局沿用既有字段保留每名参与者最后提交的 build，同时重置 ready、plan、时间边界和 standings。
7. **时间边界可测试**：游戏规则使用注入的时钟和随机数；不要通过真实等待 60 秒验证超时。赛事采样是纯函数，必须支持任意时刻、任意顺序采样而不依赖前一帧。
8. **单实例边界**：当前房间运行时驻留单个 Node 进程。不得通过简单增加副本做负载均衡；扩容需要房间路由或共享运行时设计。
9. **竞演与庆典不逐帧联网**：怪兽汽车只在状态实际变化时广播房间视图；浏览器根据公开计划本地渲染，不得增加逐帧位置消息或让动画帧率影响规则。`finished` 后的云朵操场、循环编队合影、礼花和结果卡收起均是本地展示，不得新增服务端 `celebrating` 阶段或让庆典推进/改写 standings。
10. **展示随机与赛事随机隔离**：`CarIdentity`、`ShowPlan`、天气、社交与相机只能使用 `presentation/deterministic.ts` 的具名哈希或既有公开数据，不得消费 `createMonsterCarRacePlan` 的 RNG，也不得改变其调用顺序。“惊喜一下”可用本地 `Math.random` 修改草稿，但只有既有 `build-car` 能提交；ShowPlan、指针旋转、换件/起步动效与合影均不是协议或快照字段。

详细说明见 `docs/ARCHITECTURE.md` 和 `docs/PROTOCOL.md`。

## 5. 编码与改动约定

- 使用严格 TypeScript；配置包含 `noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`verbatimModuleSyntax` 等，不使用 `any`、忽略注释或降低配置来逃避错误。
- 保持现有 ESM、`import type`、命名、文件组织和中文用户文案风格；错误码保持稳定，用户可读消息清晰。
- 做满足需求的最小完整改动，不顺手重写无关模块；功能、测试、文档和迁移在同一分支完成。
- 新游戏推荐顺序：先写完整对局与越权测试，再实现 `GameDefinition`，接入 registry/protocol，增加 Web 视图，最后补真实多客户端与浏览器 E2E。
- 修改协议、公开规则、命令、部署方式或分支流程时，同步更新对应文档；不要只在代码里留下隐性约定。
- 不提交 `node_modules/`、`coverage/`、`playwright-report/`、`test-results/`、`artifacts/`、`data/` 或其他生成物。

## 6. 测试要求与完成标准

采用 RED → GREEN → REFACTOR：先写能证明业务行为的失败测试，确认失败原因，再写最小实现并重构。

- **business**：覆盖完整阶段、平票/计分、非法输入、越权和版本边界；怪兽汽车还须覆盖 40 个 ID 与旧 ID 顺序、随机名次与零件无关、计划 JSON 往返、同种子一致性、任意顺序时间采样、多项 secondary 与通用回退。固定种子的 events/finishOrder/pace/finishAtMs golden 用于证明展示改动没有消耗赛事 RNG；再来一局及恢复快照后都必须保留已提交 build。斗兽棋还须覆盖完整吃子矩阵、水陆/鼠象/跳河/陷阱边界、完整合法对局、确定性托管与快照恢复。
- **network**：使用真实 Fastify 端口与 `ws` 客户端；不得用 mock WebSocket 代替真实连接。鉴权、私密视图、幂等、心跳、限流和恢复应在这一层验证；怪兽汽车要检查所有客户端收到同一公开计划、新零件原样进入计划、竞演中没有逐帧 `room` 快照、重启不重掷，以及再来一局后各端 build 一致且重启后仍保留。斗兽棋要检查参与者/旁观者公开棋盘、非法动作、幂等冲突、托管、断线与服务重启后的完整对局。
- **ui**：从角色、标签、按钮和可见文本验证行为。内存服务和二维码 mock 不能证明真实网络或扫码能力；jsdom 也不能证明 WebGL/GPU 渲染、动画帧或真实音频输出。怪兽汽车的 mock `MonsterCarCanvas`/`PartThumbnail` 只验证 React 数据流、四款一页的货架、仅本地惊喜草稿与缩略图回退；无 WebGL 测试分别覆盖 40 款 `CarAssembly`/`ReactionLibrary`、纯 `ShowPlan`/社交/导演相机、固定天气池、循环 `FinaleMotion` 与操场相机。这些证明的是模型、纯函数与固定资源契约，不等于真实绘制。
- **e2e**：验证多玩家完整旅程、刷新恢复、最终结算和再来一局；怪兽汽车的真实 Three.js 画布与当前页四张缩略图必须在 Chromium 中验收，并覆盖结果卡自动收起、手动展开、庆典画布和重开后保留零件。只断言稳定阶段、最终名次与持久选择，不断言恰好出现的倒计时文案、某个竞演中间名次、瞬时反应/天气/队形或相机位置；纯函数的精确时刻契约放在 UI 层。异步测试必须可靠清理端口、连接和浏览器。

覆盖率门禁：语句 85%、函数 85%、分支 80%、行 85%。不得降低阈值、删除有效断言或跳过必要测试来让 CI 变绿。

提交前运行与改动匹配的测试；进入 `dev` 前必须通过 `pnpm check:all`。如果未运行或测试失败，必须明确报告，不能声称已经验证。

## 7. 分支、提交与 PR（强制）

`main` 和 `dev` 都是受保护分支，包括管理员在内都不得直接 push、强推或删除，必须通过 PR。必需审批人数为 0，但仍必须等待 CI 通过。

每次开发都从最新 `dev` 创建新分支：

```bash
git switch dev
git pull --ff-only origin dev
git switch -c feat/<short-name>  # 修复使用 fix/<short-name>
```

- 不从 `main`、旧功能分支或其他集成分支创建 `feat/*`、`fix/*`，不复用旧分支。
- 一个分支只承载一项独立工作；提交信息使用 Conventional Commits，如 `feat:`、`fix:`、`docs:`、`test:`、`chore:`。
- 功能与修复 PR 的目标必须是 `dev`，使用 squash merge；发布流程使用 `release/* → main` 和 merge commit，详见 `docs/BRANCHING.md`。
- GitHub 已开启合并后自动删除远端源分支。

PR 合并后必须同步并回到 `dev`：

```bash
git switch dev
git pull --ff-only origin dev
git fetch --prune origin
git branch -D feat/<short-name>  # squash merge 后，确认 PR 已合并再删除
```

任务完成提交、PR 合并和远端同步后，本地当前分支必须停留在 `dev`。

## 8. 安全、数据与生产边界

- 仓库已公开，绝不能提交 `.env`、密钥、会话、恢复令牌或含私人信息的调试材料。
- `resumeToken` 是敏感凭证，不能仅凭 `playerId` 或房间码鉴权，也不能写入日志、公开 issue、截图或测试附件。
- `data/party.json` 等快照包含恢复令牌，等同敏感数据；不得提交或公开，生产持久卷必须受保护。
- 保持 Origin 校验、消息 schema 校验、请求体/帧大小限制和速率限制；放宽这些边界需要明确安全理由和测试。
- 当前产品无第三方字体或追踪请求；新增外部请求必须说明必要性，避免泄露房间或玩家数据。
- 线上 E2E 会操作真实生产房间；失败 trace 和截图可能包含昵称或会话信息，不得公开上传。
- release PR 合入 `main` 会触发生产部署，不要把普通功能 PR 直接指向 `main`。

## 9. 当前游戏与内容维护

当前游戏：

- `most-likely`：每轮秘密投给一名其他参与者，可改票，不能投自己；全员提交或 60 秒后揭晓，最高票得 1 分，平票共同得分，最后按累计分数排行。UI 提供 3、5、8 轮，房主负责开局、推进和再来一局。
- `piggy-bank`：3–12 人，秘密选择守护或砸罐，锤子有限；砸罐者平分罐中金币，守护者获得安慰币。随机事件改变结算，实际落幕轮保密，余币终局平分。
- `monster-car`：2–4 人、单场 `rounds: 1`、游戏版本 1；五个槽位各八款零件，共 40 款。120 秒组装（全员准备可提前结束）→ 3.2 秒倒计时 → 30 秒竞演 → 结算与本地持续庆典。完赛顺序由种子随机决定，与零件无关；零件只影响外观、primary/secondary 反应、高光与社交互动。公开 `RacePlan` 支持 JSON 快照和任意时刻确定性采样，竞演与赛后游乐场都不逐帧广播；再来一局保留已提交 build、重置其余赛事状态并生成新种子。

任意游戏到达 `finished` 后，房主可发送房间级 `end-game` 结束本局回大厅：`game` 清空、`phase` 回到 `lobby`，所有旁观者转回参与者，之后可换游戏重新开局。该动作仅在 `finished` 可用、复用 `actionId` 幂等、不改快照结构；`monster-car` 的 build 保留只属于 `play-again`，回大厅后重开为全新一局。

#### 棋牌室（gomoku / ludo / dou-dizhu / texas-holdem / dou-shou-qi）

五子棋与斗地主共用 `apps/web/src/components/tabletop/` 渲染套件：`TabletopStage.ts`（俱乐部灯光、机位阻尼相机、WebGL 宿主）、`textures.ts`（木纹/毛毡/牌面/骰子等全程序化 Canvas 纹理，带缓存）、`props.ts`（扑克牌/骰子/徽章工厂；几何与材质共享缓存，`userData.shared` 标记的资产不做释放）。斗兽棋复用其中的 `TabletopRenderer`、`TabletopScene`、`CameraRig` 与 `damp`，自行实现软陶灯光、`rendering/AnimalModelFactory.ts` 全身八兽、`BoardModel.ts` 立体地形和固定粒子池；真实硬件 30fps，SwiftShader/llvmpipe 等软件渲染降为 8fps、DPR 1 且关闭阴影。飞行棋与德州扑克不依赖 WebGL：飞行棋使用 `apps/web/src/components/ludo/` 的 **2D SVG 棋盘**（`LudoBoard.tsx` + `boardGeometry.ts` 纯几何），骰子为 DOM 点阵元件；德州扑克使用 `apps/web/src/components/texas-holdem/` 的 **2D 俯视 SVG 牌桌**（`TexasHoldemBoard.tsx` + `tableGeometry.ts` 纯几何，椭圆毡布、座位环绕、自己恒在正下方，横/竖屏两套布局预设 `tableLayout`），下注操作仍在 DOM 操作栏。斗兽棋保留 `DouShouQiBoard.tsx` 与 `AnimalToken.tsx` 作为 WebGL 失败后的完整 SVG 降级。修改时遵守：

- 扑克牌号是共享契约：`suit = floor(id/13)`、`rank = id%13`（0='2'…12='A'，A 大）、52/53 为小/大王；斗地主与德州扑克共用，不得重排或复用编号。
- 五子棋：15×15 自由长连规则，`next-board` 仅房主提前推进，超时服务端自动落子（中心螺旋首个空位，确定性）。
- 飞行棋：骰子只由服务端掷；`move-plane` 的 `plane` 是**相对本机**编号 0–3（服务端换算全局），视图 `movablePlanes` 同为相对编号；己色格 p%4==2 跳 +4、p==18 沿虚线航线飞 +12 可连跳，航线横穿棋盘并与对面家（座位 +2）跑道第 3 格交叉、撞回交叉点上的对方飞机（两人局无对面家）、终点反弹、三连 6 作废。2D 棋盘几何纯函数在 `apps/web/src/components/ludo/boardGeometry.ts`（`ringCell`/`homeCell`/`hangarSlot`/`planeAt`/`flyLane`/`flyCross`/`planeHeading`）可无浏览器渲染直接测试；SVG 棋盘本身在 jsdom 可测，不需要 WebGL 降级。
- 斗地主：叫分 1/2/3 每人一次、两轮流局后强制坐庄；倍数 = 叫分 ×2^炸弹 ×春天/反春；牌型引擎在 `packages/games/src/dou-dizhu/combo.ts`（`parseDouDizhuCombo`/`douDizhuBeats`），UI 即时校验复用同一实现但服务端是最终权威。手牌与底牌按玩家裁剪，`revealedHands` 只在手牌结果后公开。
- 德州扑克：起始 2000 vs 盲注 10/20（100BB）、每 6 手翻倍；`bet`/`raise-to` 的 amount 均为本街投入总额；最小加注线、短全下不重开行动权、未跟注退款、边池分层与零头筹码顺时针分配都按国际惯例在服务端结算；牌力评估在 `packages/games/src/texas-holdem/evaluator.ts`。弃牌者的底牌永不进入任何视图。2D 牌桌几何纯函数在 `apps/web/src/components/texas-holdem/tableGeometry.ts`（`seatAnchor`/`betAnchor`/`dealerAnchor`/`communitySlot`/`pairCardAnchor` 等）可无浏览器渲染直接测试；SVG 牌桌在 jsdom 可测，不需要 WebGL 降级。
- 斗兽棋：固定 2 人、单场版本 1；标准 7×9 布阵与象 8 至鼠 1 等级。`move-animal` 只提交规范棋盘索引 from/to；服务端与前端提示共用 `douShouQiLegalTargets`，但服务端始终重新校验。岸上鼠克象、象不能吃鼠，水陆之间不能吃子；狮虎横/纵跳河受双方鼠阻挡；陷阱把敌棋压为 0，己穴禁入，入敌穴/全歼/无合法着法获胜。每回合 60 秒，超时按起点和终点索引顺序执行首个合法着法。公开 `seats` 不受房间玩家列表前移影响，己方视角在下方只旋转坐标，不倒置动物。
- 斗兽棋 3D 展示：`DouShouQiCanvas` 只创建本地 `DouShouQiWorld`，相机支持 360° 旋转、俯仰、缩放和复位；拾取与提交继续使用规范索引。独立 `heading` 让红蓝双方真实面对面，等级 Sprite 不继承身体转向并按相机近侧定位。`moveAnimation.ts` 仅用 `lastMove/moveCount`，首次挂载/重复快照不播，只有前后棋盘吻合的 N→N+1 播放，跨步吸附，重开清空；当前没有 movedAt/matchId，不承诺恢复动画中段。被吃对象只在短暂表演期暂存，资源按场景缓存并由唯一 owner 释放。`sampleDouShouQiAnimalInteraction` 提供象跺地、狮吼扑、虎挥爪、豹连闪、狼长嚎、犬扑玩、猫肉垫、鼠翻筋斗的专属通道，必须映射到对应 rig 部件并在结束/重开时归位。任何动画、选择、粒子和相机都不得进入协议或触发逐帧广播。
- 五款游戏超时都自动托管（能过则过/面对下注弃牌/斗地主跟牌自动不要/飞行棋自动掷骰与移动/斗兽棋按固定顺序走合法着法），托管行为必须是确定性的纯函数。
- 3D 面板的 `onFailure` 必须用 `useCallback` 固定引用——内联函数会让 3D 画布随每次快照整体重建（已踩过坑）。WebGL 不可用或上下文丢失时，3D 面板切换完整 DOM 降级（五子棋棋盘按钮网格、斗地主文字手牌、斗兽棋 SVG 棋盘）；飞行棋与德州扑克的 2D SVG 无 WebGL 依赖，不需要降级。键盘操作（五子棋方向键+回车、斗地主 ←→/空格/回车、斗兽棋方向键+回车/空格/Escape、R 复位相机）与指针操作并存。

`most-likely` 题库位于 `packages/games/src/prompts.ts`，当前为 **100 道静态题、10 个类别**；每类编辑结构为 **6 道喜剧向 + 4 道轻松向**。修改题库时：

- 保持题目唯一、格式为“谁最可能……？”，避免仅换几个词的近重复。
- 优先使用具体动作、反差和轻微出糗制造笑点，避免敏感议题、身份攻击和针对玩家现实弱点的恶意评价。
- 保留 100 题及 60/40 编辑结构，除非需求明确要求改变；洗牌和同局不重复逻辑位于游戏状态机。
- 修改后校验总数、唯一性和规则测试。

`monster-car` 的零件 ID 是协议、快照与渲染器之间的稳定契约，定义在 `packages/protocol/src/monster-car.ts`；反应目录与通用回退在 `packages/games/src/monster-car/parts.ts`，计划与采样在 `packages/games/src/monster-car/race.ts`。整车和缩略图共用 `rendering/models/` 的模型工厂；运动通道在 `rendering/ReactionLibrary.ts`。修改零件时必须同步协议枚举、反应目录、模型工厂/运动配置、业务/网络测试与 `docs/CAR_ASSETS.md`，不得让零件影响配速或完赛顺序。追加 ID 且保持旧 ID、字段与阶段兼容时可保留版本 1；重命名、删除或改变既有 ID 含义不是加法变更。

Three.js 代码通过 `GamePanel` 的 `React.lazy` 随怪兽汽车面板按需加载。模型、头像旗、缩略图、赛道、着色器、天气/反应粒子、烟花和 Web Audio 音效均在仓库代码内程序化生成，不加载外部模型、贴图或音频文件。车库预览支持指针/键盘旋转；改装通过 `CarAssembly.setPart` 只替换变化槽位、释放旧模型并播放本地换件动效。零件货架每页四款，选项复用单个 `PartThumbnailBaker` 和静态 data URL，不为每个选项创建常驻 WebGL canvas；“惊喜一下”只改本地 draft，不能隐式提交。

`presentation/ShowPlan.ts` 从既有 RacePlan 和公开头像生成可 JSON 序列化的纯本地展示计划；`CarIdentity` 的配色、花纹、比例、悬挂相位和旗帜按玩家/头像稳定派生。六个故事各自绑定天气与配色；社交时刻、分阶段反应、导演相机、按车辆数轮换的 `FinaleMotion` 合影及 `PlaygroundCamera` 都按绝对时间采样。`WeatherField`（360/180 点）、`ParticleField`（420/220 实例）与 `FireworksField`（576/288 点）保持固定容量，更新不得扩张池。primary 与各项 secondary 使用独立运动进度，反应粒子只取 primary 的粒子类型；减少动效只削弱表现，不改权威时间或名次。

结果卡 5 秒自动收起且手动操作会取消旧计时器；合影每 20 秒循环，在 6.4–9.4 秒停稳，不能新增网络消息或快照字段。修改 `RenderSurface` 时保持 `ResizeObserver`、动画帧、WebGL 上下文监听、几何体/材质/头像纹理和音频的清理，并保留 WebGL 初始化失败或上下文丢失后的 DOM 降级；规则与结算不能依赖画布、缩略图或音频可用。详见 `docs/CAR_ASSETS.md`。

不要只凭 UI 文案推断实际规则，以状态机和测试为准。旁观者下一局加入、房主离线后的推进、断线时未确认动作的 pending 状态等仍是薄弱边界；触及这些区域时先补回归测试。

## 10. 交付前检查清单

- [ ] 改动来自最新 `dev` 上的新 `feat/*` 或 `fix/*`，且没有修改无关内容。
- [ ] 服务端权限、私密视图、幂等和快照兼容未被绕过。
- [ ] 已添加或更新能证明业务行为的测试，而非只验证实现细节。
- [ ] 相关测试通过；进入 `dev` 前 `pnpm check:all` 和 CI 均通过。
- [ ] 未降低类型、覆盖率或安全要求，未提交生成物和敏感数据。
- [ ] 协议、架构、规则、命令或流程变化已同步到文档，必要时更新本文件。
- [ ] PR 目标正确；合并后远端源分支已删除，本地已同步并停留在 `dev`。
- [ ] 最终说明实际修改、验证结果和仍未解决的问题，不夸大完成度。

## 11. 详细文档索引

- `README.md`：项目概览、快速开始、部署入口与当前规则
- `docs/ARCHITECTURE.md`：权威状态机、操作路径、快照、恢复与扩容边界
- `docs/PROTOCOL.md`：HTTP/WebSocket 消息、Session、隐私与错误码
- `docs/TESTING.md`：TDD、测试分层、覆盖率、真实 Chromium/jsdom 边界与线上验收
- `docs/CAR_ASSETS.md`：怪兽汽车程序化资产、零件 ID、反应协议、回退与渲染生命周期
- `docs/BRANCHING.md`：分支、PR、合并、发布和本地清理流程
- `docs/DEPLOYMENT.md`：生产部署、环境变量、更新与冒烟验证
