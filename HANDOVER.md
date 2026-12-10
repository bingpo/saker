# 作战大屏 · 交接文档

这份文档给下一个接手的人或会话用：现在做到哪、已经定了哪些设计决定、还剩什么、哪些坑不要再踩。它只写交接需要的内容；平台架构见 `docs/01-architecture.md`，协作底线见 `AGENTS.md`，两份都先读。

## 1. 现状

阶段 1 已完成并通过验收，内容是大屏页骨架、OPS 主题、黑红配色和一条主题间共享的事件馈送。

- **页面**：大屏是独立的第二个页面，地址 `/p/<id>/wall`，从控制台的侧栏底部和概览页标题栏在新标签页打开（`web/src/views/GraphView.tsx` 的 `ProjectConsoleLinks`、`web/src/views/Overview.tsx` 的 `actions`）。
- **构建**：第二个 Vite 入口 `web/wall/`（React + TypeScript），和项目控制台共用 `internal/web/static` 与一部分源码（`web/src/lib/` 下的 `format.ts`、`decider.ts`、`project-status.ts`、`hooks.ts`）。`web/tsconfig.json` 的 `include` 含 `wall`。
- **路由**：`cmd/saker/hub.go` 在项目 mux 上挂了 `GET /wall`，处理函数是 `internal/web/web.go` 的 `Wall()`，读 `static/wall/index.html`，`Cache-Control: no-cache`。
- **数据**：四个只读请求，都在 `web/wall/data/client.ts`：`GET /p/<id>/api/board`、`GET /p/<id>/api/workers`、`GET /p/<id>/api/runs/<run>/events?limit=60`、`GET /api/projects`（只为取项目名）。前两个每 5 秒轮询，项目名 60 秒一次。
- **结构**：
  - `web/wall/app.tsx` 是外壳：轮询、主题面板、T 键轮换主题、读取失败时顶部的一行错误。
  - `web/wall/themes.tsx` 是主题登记表，加一款主题就是加一项。
  - `web/wall/data/` 是适配层，全部是不碰 DOM 和时钟的纯函数，Node 测试直接导入。
  - `web/wall/lib/hooks.ts` 是主题唯一能碰页面时钟的地方（`useRafLoop`、`useClock`、`useInterval`、`useFullscreen`）。
  - `web/wall/themes/ops/` 是 OPS 主题。
- **检查**：`pnpm --dir web typecheck`、`pnpm --dir web test`、`pnpm --dir web build`，然后 `go test ./internal/web/ ./cmd/saker/`。大屏的测试是 `web/tests/wall-adapt.test.ts`（适配层）、`wall-render.test.ts`（面板渲染）、`wall-source.test.ts`（来源标注、调色板、入口与路由）。
- **验收**：自动检查全部通过。另外用真实项目账本的临时副本起过隔离实例，逐项比对接口原始值和页面读数，全部一致；空项目、路由与缓存头、控制台里的两个入口、未登录跳登录页再回来也都通过。

## 2. 已定的设计决定

后面的阶段都按这些来，要改先和操作员确认。

- **用词**：实体只有意图、事实、线索。「任务」只指 harness 的一次工具调用，大屏上不把意图叫「任务」。事实类别显示账本原样的类别名（`vuln`、`cred`、`host`、`service`、`loot`、`artifact`、`note`），不另造中文名。
- **真值**：画面上每个数字、每一行文字都来自接口。没有数据就显示 0 或空，不填示例内容。装饰动画不得暗示数据。
- **调色板**：OPS 用黑红。SPIDER、NEURAL 保留各自的深色配色（操作员认可过）。外壳（主题面板、错误行）统一黑红。
- **动效**：表达状态的动效恢复（扫光、呼吸光晕、涟漪），页面入场动画不恢复。
- **不整款移植**：FORGE、HQ 只取部件（执行者卡片、无框的指标头、AI/真人徽标等）。
- **许可**：OPS、SPIDER、NEURAL 的模板和挂载函数在 agent-display 的 v4.0（提交 `b2f6cec`，MIT）和最新提交 `ff44824` 之间逐字节相同，移植以 MIT 版本为准，`NOTICE` 和各文件头都指向 `b2f6cec`。ION 是 v4.0 之后才加的，只有 PolyForm Noncommercial 1.0.0 这一个许可证，见第 4 节。
- **依赖**：不走 CDN，不用网络字体，用系统字体。有现成依赖就用，自己只写产品特有的那一层。

## 3. 适配层里容易踩的账本细节

这些是读服务端代码（`internal/board/board.go`）确认过的，写新主题时会反复用到。

- `goals.open` 是有上限的列表（默认 20 条）。未达成的目标数要用计数算：`goals.total - goals.closed - goals.met`，对应 `unmetGoals`。`goals.total` 包含已关闭的目标。
- 带停止字段的待办意图单独放在 `stopped_intents` 里，不在 `open_intents` 里；看板上的条目不带停止字段，「已停止」只能从它在这个列表里判断。
- `intents.pending` 包含已停止的。`intents.total` 包含已完成和已停放的。
- `done_intents` 只有标题，最新的在前，有上限。
- `frontier[].blocked_on` 非空表示这条意图的前提需要核对。控制台里的说法是「前提需要核对」，不是「阻塞」。
- 上下文占用是 `pulse.context_tokens / pulse.context_window`，只在有在跑的运行时才有（`running_intents[].pulse`、指挥官的 `decider.context_tokens`）。平台没有 token 单价和成本，不要显示成本。
- 已结束运行的日志还在：`GET /p/<id>/api/runs/<run>/events` 对历史运行同样返回真实事件。大屏目前只跟在跑的执行者要事件。

## 4. 剩余阶段

### 阶段 2：SPIDER 和 NEURAL，做成可切换主题

上游代码在 agent-display 的 `index.html` 里（本机克隆在 `C:\Users\Administrator\code\agent-display`，只读参考，不要修改，也不要在里面执行东西）。行号以 `ff44824` 为准。

| | SPIDER | NEURAL |
| --- | --- | --- |
| 模板 | 279–532 | 533–764 |
| 挂载函数 | `mountSpider`，4157–5659 | `mountNeural`，5660–6849 |
| 外部依赖 | 无，纯 Canvas 2D | three.js r147 加 6 个后期处理脚本，泛光是画面的一部分 |
| 字体 | Archivo、JetBrains Mono、Noto Sans SC | Michroma、JetBrains Mono、Noto Sans SC |

**SPIDER 的结构**：一块固定 1920×1080、整体缩放的板子，自上而下是头部（标题、今日产出进度、日期、按钮、时钟）、14 张角色卡（总调度加 12 个工位加巡检蛛）、中间的作战室画布和交付飞轮、底部的质检台、调度规则、执行代码三块，最上面盖一层巡检蛛。作战室的房间是预渲染的静态层，每帧只画动态部分：滚动条、左侧负载屏、大屏、时钟、机架灯、雷达、12 个显示器、飞行的包、13 个角色、气泡。

**SPIDER 的模拟引擎**（要换成真实数据的部分）：`dispatch` 从总调度台飞一个包到工位，`startWork` 开始干活，`finishStage` 通过就交接、不通过就打回（红包、碎纸、巡检蛛锁定），`deliver` 交付到渠道头像，`recordReview` 驱动质检台，`tokenStep` 是 token 账本，`simStep` 里有走动和空闲去沙发。

**NEURAL 的结构**：全屏 WebGL 画布，上面盖一块缩放的 1920×1080 HUD 板。中间是神经团组成的星环，外面一圈 HUD 环带（名字、进度、状态）；左侧是神经团列表，右侧是活动热图、突触日志、巡检蛛面板，底栏六格统计。交互有拖动环绕、滚轮缩放、悬停提示、点击聚焦、`V` 键切换四种视角。设备像素比上限 1.75，帧率低时自动降清晰度和粒子数。

**NEURAL 的模拟引擎**：`dispatch` 沿突触束发一个脉冲，`finishStage` 交接或打回，`deliver` 向渠道落点发一道光，巡检探针在神经团之间飞。五个自定义着色器，泛光用 `UnrealBloomPass`。

**数据映射**（上游的画面元素对应到平台的数据）：

| 上游 | 平台 |
| --- | --- |
| 总调度 / 核心 | 指挥官（`board.decider`） |
| 12 个工位 / 神经团 | 执行者名单的前 12 个，顺序同控制台名单（`web/src/views/Workers.tsx`，在跑的在前） |
| 巡检蛛那张卡 / 巡检蛛那一行 | SPIDER 换成「覆盖」卡（`board.coverage_summary`：已测、未测、主机）；NEURAL 换成「账本」行（事实数、带证据、仅引用、已撤回） |
| 渠道头像 / 渠道落点 | 账本的七种事实类别，落账的事实飞向对应类别 |
| 知识库柜 | 账本 |
| 今日产出对目标 | 已达成目标对目标总数 |
| 大屏上的 token 速率柱 | 各执行者的上下文占用，标明是占用而不是速率 |
| 质检台 | 证据台：带证据的事实占比、近期事实的证据数、按类别计数、最近三条落账 |
| 调度规则 | 指挥官上一轮：`decider.last_actions`、`last_notes`、`last_digest` |
| 执行代码 | 运行记录，复用 OPS 的打字机 |
| 活动热图（近 30 秒） | 在跑执行者的上下文增长（相邻两次轮询的 `context_tokens` 之差），没有在跑的就全是 0 |
| 突触束 | 静态拓扑是装饰；上面跑的脉冲只在真实事件时出现 |

- **槽位**：分配要稳定，执行者在场期间不换槽；不足 12 个时空槽显示空位；超过 12 个在界面上标「另有 N 个执行者」。
- **事件驱动场景**：派发是总调度到工位的包，落账是工位到账本，完成是绿色的包，停止是红色的包加工位上的红标。这四种事件走阶段 1 的共享事件馈送（`diffFeed`），需要给它加一种「停止」（意图新进入 `stopped_intents`）。
- **开屏布场**：按当前账本状态摆好，有在跑运行的在敲键盘，等待和排队的在待命，已停止的挂红标，已完成的坐在工位上但调暗。不走动、闲置去沙发这类是装饰，可以保留。
- **交付飞轮**：和 OPS 主舞台是同一族画法。先比对，能复用 `web/wall/themes/ops/stage.ts` 就复用（传调色板和尺寸），差异的部分再移植。
- **three.js**：用 npm 的 `three@0.147.0`，和上游同一个版本，ESM 方式引入，连同 `examples/jsm/postprocessing` 下的 `EffectComposer`、`RenderPass`、`ShaderPass`、`UnrealBloomPass` 一起由 Vite 打包。NEURAL 主题用 `React.lazy` 懒加载，three 只进它自己的 chunk，不能拖慢默认主题的首屏。`NOTICE` 加 three.js 的 MIT 条目。
- **要替换的文案**：「数字战术大屏」「示例数据」「DAY 11」「质检台」「rules.py」「DEVELOPED BY @赛博老爸」这些都不能带进来，派单、接手、交接、打回、交付几个动词要按上面的用词改。来源和水印位置按 OPS 的做法处理：标注换成产品自己的名字，来源署名放在主题面板、`NOTICE` 和文件头。
- **验收**：适配层的测试在 Node 里跑；画面用 1920×1080 的无头 Chrome 对着假接口截图，和上游同尺寸的截图并排比。上游截图用无头 Chrome 打开 `file:///…/agent-display/index.html#spider` 或 `#neural` 生成。假数据里必须有一条带长串不可断 ASCII 的标题，原因见第 6 节。

### 阶段 3：ION

做成大屏主题还是运行页的一个标签页，由接手的人看完画面后定。上游的卡片墙是 DOM 上的 `matrix3d`，WebGL 的等离子层可以分开，接缝难度中等。

许可要先和操作员确认：ION 只有 PolyForm Noncommercial 1.0.0，而本仓库是 AGPL-3.0，照代码移植的话这一部分只能按非商业条款分发，文件头和 `NOTICE` 要如实写。操作员表示过许可不是问题，但这一点需要明确点头。

### 阶段 4：控制台

内容是动效恢复、执行者卡片、token 消耗墙、图谱按意图着色。执行者卡片取 FORGE 的部件，指标头和 AI/真人徽标取 HQ 的部件。

约束在 `web/src/app.css` 和 `web/tests/fa3-app-css.test.ts`：图谱之外现在没有任何动效，测试只允许 `saker-progress` 一个关键帧，禁止 `100vh` 和 `100vw`，并钉死了品牌色的值。恢复动效时这些测试要一起改。旧版装饰样式在 git 历史里已经找不回来，不要去找。

token 消耗墙能用的真实数据和第 3 节一样，只有上下文占用和它的增长。

## 5. 未处理的细节

- `/p/<id>/wall/` 带尾斜杠会得到 Go 默认的纯文本 404。控制台里的链接都不带尾斜杠，没有处理。
- 运行记录面板只跟在跑的执行者。没有在跑的运行时可以改为显示最近一条已结束的运行，事件接口是支持的，现在没做。
- 超过 3 个目标时汇聚节点轮换的逻辑，真实项目覆盖不到（手头的真实项目各只有 1 个目标）。它是在隔离实例里用一个一次性的合成项目（4 个目标，中途关闭和新增各一次）对着真实进程验证的，185 个采样点都和仓库的槽位函数一致。
- 在跑执行者的实况画面只做过部分合成的验证：真实项目都是暂停状态，验证时是在浏览器里把一个执行者标成在跑，事件用的是真实的历史运行。
- `stash@{0}` 是一份没有采用的早期原生移植，可以丢弃。
- 仓库根目录的 `.zcode/` 是本机工具生成的，没有入库。

## 6. 踩过的坑

- **只用中文标题的假数据会漏掉布局缺陷**。中文每个字都能断行，最小内容宽度很小；真实账本的标题里有长串不可断的路径和令牌。执行者面板的两栏文字重叠就是这样漏掉的。grid 的隐式 `auto` 列会被不换行文字的最小内容宽度撑开，要写成 `minmax(0,1fr)`。
- **颜色值要和上游比亮度**。OPS 的飞轮连线一开始给了 `#46505f`，相对亮度只有上游 `#34d996` 的约六分之一，连线层几乎看不见。现在是 `#b4bdcb`，`wall-source.test.ts` 钉住了调色板。
- **`--no-decider` 不关派发**。它只是不启动指挥官。看门狗每 30 秒跑一次，会恢复被暂停打断的意图、唤醒到期的等待意图，重启后还会自动重派，这些都只看项目的暂停标志，和有没有模型无关。起隔离实例前要先确认项目是暂停的。
- **起隔离实例的做法**：二进制构建到临时目录。数据目录复制一份，只在副本上操作。副本的 `settings.json` 可能带着真实的模型连接，启动前清掉它的模型配置。宿主二进制也复制到临时目录再运行，直接从 `bin/` 运行会锁住那两个文件。只监听 127.0.0.1，`--console-token` 传新的令牌。
- **仓库的 `data/` 里没有项目**。真实项目在 WSL 里，约 2.5G。复制时先在 WSL 里打成 tar 再解包，NTFS 上建不了的符号链接和只差大小写的同名文件会丢，和界面无关。
- **无头 Chrome**：新无头模式下 `--window-size=1920,1080` 的实际视口是 1904×985，要用 `Emulation.setDeviceMetricsOverride` 固定成精确的 1920×1080。用 Node 连调试端口要加 `--remote-allow-origins=*`。上次异常退出留下的 `DevToolsActivePort` 文件会让下一次连错端口，启动前删掉。
- **Git Bash**：会把 `/p/…` 这样的参数当成路径转换掉，需要一致地关掉路径转换（`MSYS_NO_PATHCONV=1`），这时 curl 的 cookie 文件要用 Windows 路径。
- **写脚本**：正则里的反斜杠经 `node -e` 和 shell 两层会被吃掉，脚本要用写文件的工具落盘再执行。批量替换时同一个文件不要分两次改，后一次会从前一次还没写回的原文读起，把前一次盖掉。
- **仓库里的文件是 CRLF**，改动时保持。
