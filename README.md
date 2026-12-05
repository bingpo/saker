# Saker

Saker 是围绕事实意图的多 agent 协同渗透测试平台：不设固定打法；侦察、验证与利用方式由模型按现场判断。

> 当前为 0.x 版本。接口与账本格式仍可能变化。升级前请备份实例数据，并核对[账本兼容规则](docs/01-architecture.md#9-兼容与验证边界)。

## 工作方式

一次渗透测试由一个项目承载：操作员写清**起点**（已知信息与范围）、**终点**（验收标准）和**内置约束**（授权范围、禁止动作、时间窗口），之后不再把工作拆成固定步骤。指挥官每轮读到三份文档的原文；执行者拿到内置约束原文与本轮意图，起点与终点不进入执行者上下文。

项目里只流动三种实体：

| 实体 | 含义 |
| --- | --- |
| **意图** | 可独立验收的一项工作；派发后才开始运行 |
| **事实** | 带稳定 ID、断言版本与来源引用的结论 |
| **线索** | 还需要进一步验证的观察或判断 |

指挥官读取项目文档、账本与未决事项，登记下一批可独立验收的意图，并决定派发、改写、合并或停放；执行者在授权范围内调用宿主工具，把结果提交为事实与证据原件。新事实成为下一步意图的前提，于是形成「意图 → 运行 → 事实 → 新意图」的闭环。先打哪里、路径走多深，由模型按现场判断，平台不预设剧本。

指挥官与执行者是同级决策模型：前者登记并派发意图，后者在授权范围内执行并提交事实与证据。看门狗负责存活检查、对账与重启恢复；操作员通过控制台监督现场并完成最终验收。

## 功能特性

工具链由 harness 宿主（Hub 与 scan）提供，可用工具取决于部署方式与授权范围：

- 资产与攻击面侦察、指纹识别、服务与目录发现；
- 漏洞验证与可利用性验证，PoC 在授权范围内执行；
- 浏览器交互、终端命令、HTTP 流量捕获与观测；
- 证据原件留存、结论记录与渗透测试报告交付。

平台不设固定的攻击剧本：能力在分工与试错中沉淀，可复用走法回到账本；平台只负责让现场可见、保住证据、提供停手线，每条结论都能沿事实与证据引用回到原件。

## 架构

```mermaid
flowchart LR
    Operator["操作员"] --> Console["Web 控制台"]
    Console -->|"HTTP API · SSE"| Server["Go 控制面"]
    Server <-->|"项目状态与事实版本"| Ledger[("项目账本 · SQLite")]
    Server <-->|"证据原件与会话材料"| Workspace[("项目工作区")]
    Server <-->|"会话状态与运行事件"| Host["harness 宿主 · Hub / scan"]
```

组件职责、授权边界与数据流向见[架构文档](docs/01-architecture.md)。账本事务、证据核验、通信记录和离线修复见[关键机制详解](docs/02-key-mechanisms.md)。

## 控制台

控制台是操作员的操作面：项目、图谱、运行、通信、证据与报告都在同一个界面里；运行状态、用量、停止原因与待处理事项在项目状态中汇总。项目暂停后，派发与运行停止；因控制面重启而暂停的项目，在对账后自动恢复。

全局态势把运行时间线与时间窗内的失败记录放在同一区域，可从记录直接打开该次运行。桌面图谱选中意图或事实时，可以在详情里打开当前图谱中的前提、产出和引用；选中带证据的事实，可从详情顶部跳到原件列表。

| 需要查看的内容 | 控制台入口 |
| --- | --- |
| 当前意图及关联的事实、证据 | 图谱 |
| 意图的等待条件、关联事实和最近一次运行 | 状态 → 意图 |
| 单次运行的事件、用量、会话及历次运行 | 运行 → 运行记录 |
| 消息、处理结果与持续指令 | 通信 |
| 原始证据和关联材料 | 证据 |
| 渗透测试报告及交付状态 | 报告 |

在概览点击「失败运行」可打开最近一次失败。概览指标、待办和运行事件流各自显示最近读取时间。报告预览用生成时的快照标注来源事实标题，并保留事实 ID、断言版本和证据文件链接。

## 界面

截图由[离线验收脚本](scripts/acceptance/console-gallery.cjs)用合成数据生成，不含真实项目内容。

**项目总览**：运行、待办与暂停原因一眼可见。

![项目总览](docs/images/console-projects.png)

**事实意图图谱**：意图、事实与证据在同一张图里，按目标与时间展开。

![事实意图图谱](docs/images/console-graph.png)

**项目状态**：目标、运行与待处理事项汇总在一页。

![项目状态](docs/images/console-overview.png)

**运行时间线**：跨项目查看项目活动、节点状态与时间线。

![运行时间线](docs/images/console-fleet.png)

**执行者监督**：每个意图的运行状态、最后事件与模型。

![执行者监督](docs/images/console-runs.png)

**报告**：汇总项目发现与证据，生成可下载报告，账本变更后标记为过期。

![渗透测试报告](docs/images/console-reports.png)

## 环境要求

| 用途 | 依赖 |
| --- | --- |
| 构建 Go 控制面 | Go 1.26 或更高版本、Git |
| 修改并重建 Web 控制台 | Node.js 24 或更高版本、pnpm |
| 浏览控制台 | 现代浏览器 |

仓库已包含 Go 构建所需的前端产物。只构建控制面时可直接执行下方对应平台的 Go 命令。完整实例还依赖单独构建的 harness Hub 和 scan。部署边界见[安全策略](SECURITY.md)。

## 构建并启动

控制面、harness Hub 和 scan 节点是三个可执行文件。**本仓库不附带 harness 二进制**，需要从独立的 `saker/fixes` fork 构建；只有发行版安装包才带现成的 `cyber-harness` / `cyber-scan`。从仓库根目录执行：

### Linux / WSL

```bash
# 1) 控制面
go build -o bin/saker ./cmd/saker

# 2) harness：clone 一次（已有 .build/harness-src 就跳过），再用脚本构建
git clone --branch saker/fixes https://github.com/kksty/cyber-harness.git .build/harness-src
HARNESS_DIR=.build/harness-src ./scripts/build-harness.sh

# 3) 启动
./bin/saker --harness ./bin/cyber-harness --scan ./bin/cyber-scan --data ./data
```

### Windows PowerShell

```powershell
# 1) 控制面
go build -o .\bin\saker.exe .\cmd\saker

# 2) harness：clone 一次（已有 .build\harness-src 就跳过），再用脚本构建
git clone --branch saker/fixes https://github.com/kksty/cyber-harness.git .build/harness-src
.\scripts\build-harness.ps1 -HarnessDir .build\harness-src

# 3) 启动
.\bin\saker.exe --harness .\bin\cyber-harness.exe --scan .\bin\cyber-scan.exe --data .\data
```

两个脚本都把产物写到 `bin/cyber-harness(.exe)` 和 `bin/cyber-scan(.exe)`；已有源码时只跑第二步。`make harness` / `make run` 是 Linux 下的等价入口。

- `--harness`：cyber-harness Hub 可执行文件；省略时在 Saker 同目录及 PATH 查找 `cyber-harness`。
- `--scan`：cyber-scan 节点可执行文件；省略时在 Hub 同目录及 PATH 查找 `cyber-scan`。
- `--data`：实例目录，默认 `./data`；控制台令牌在 `<data>/console.token`。
- `--addr`：控制面监听地址，默认 `127.0.0.1:8080`；本机 Hub 默认 `127.0.0.1:18766`。
- 本机宿主未就绪时默认降级启动（控制台与 API 可用，不派发）；需要直接退出时加 `--require-host-ready`。

### 验证

```bash
./bin/saker --version
./bin/saker --help
curl --fail --silent --show-error http://127.0.0.1:8080/healthz
```

Windows PowerShell：

```powershell
.\bin\saker.exe --version
.\bin\saker.exe --help
(Invoke-WebRequest -Uri 'http://127.0.0.1:8080/healthz').StatusCode
```

控制台在 `http://127.0.0.1:8080`，用 `<data>/console.token` 登录。若实例更改了监听地址、端口或令牌文件，使用该实例的配置值。

## 使用流程

1. **建立授权边界**。新建项目，写清起点、终点与内置约束。
2. **让指挥官规划**。指挥官读取项目文档与账本，登记意图并派发；执行者开始第一轮。
3. **在控制台监督**。沿图谱查看意图、事实与证据；在通信页处理消息与人工请求；必要时暂停项目、停止运行或处理工具审批。
4. **复核与交付**。需要独立核验时由操作员发起并留下记录；在报告页发起报告并查看生成与交付状态；项目可导出为 `.sakerproj`。

## 开发与检查

修改前端后，在仓库根目录执行以下命令，再重新构建 Go 控制面。

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

仅修改 Markdown 时，可在仓库根目录运行 `node scripts/check-docs.mjs` 检查本地链接和标题锚点。完整开发检查见[贡献指南](CONTRIBUTING.md#开发环境与检查)。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `cmd/` | 控制面与维护工具入口 |
| `internal/` | 服务端实现，包括 API、项目、账本、宿主、核验与报告 |
| `web/` | 控制台源码及共享 UI 与主题包 |
| `scripts/` | 构建、检查和维护脚本 |
| `docs/` | 架构文档与关键机制详解 |

默认实例目录 `data/` 保存项目账本、证据、运行材料及控制台令牌。备份与目录权限要求见[安全策略](SECURITY.md)。

## 构建清单

本地门禁生成 `.build/build-manifest.json`，记录源码及依赖版本、协议指纹、工具链和二进制摘要。清单可用于核对产物来源，且不会写入 API key。门禁与清单生成方式见[贡献指南](CONTRIBUTING.md#开发环境与检查)。

## 授权与安全

Saker 仅用于操作员拥有或已取得明确书面授权的渗透测试目标。未授权访问、越权测试及由此产生的后果不在本项目支持范围内。漏洞报告、部署要求与凭据处理见[安全策略](SECURITY.md)；开发环境、检查命令与提交约定见[贡献指南](CONTRIBUTING.md)和[协作约定](AGENTS.md)。

项目以 [AGPL-3.0](LICENSE) 发布。第三方内容的来源与许可见 [NOTICE](NOTICE)。
