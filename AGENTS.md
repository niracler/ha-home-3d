# AGENTS.md

AI 编程 Agent 在 `hakoniwa` 仓库中的工作约定。仓库文档（本文件、`docs/adr/` 等）以简体中文为主，保留通用技术术语、领域词表词条和代码标识。

## Agent 协作技能

### Issue 追踪

需求与规格统一记录在 `niracler/hakoniwa` 的 GitHub Issues 中，通过 `gh` 操作。详见 `docs/agents/issue-tracker.md`。

### 分流标签

使用 5 个默认分流标签（`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`）。详见 `docs/agents/triage-labels.md`。

### 领域文档

采用单上下文布局（仓库根目录的 `GLOSSARY.md` 与 `docs/adr/`）。详见 `docs/agents/domain.md`。

## 工程原则与隐私边界

- `hakoniwa` 是作者用于个人 Home Assistant 仪表盘与只读公开展示的个人开源项目。`hacs.json` 保持极简，仅满足个人自定义仓库安装，不引入面向大众分发的 HACS 样板配置。
- 优先采用业界标准工作流与成熟开源库，避免重复造轮子（例如：Blender / Sweet Home 3D → glTF 2.0 `.glb` 作为**模型资产（Model Asset）**、`zod` 负责运行时校验与 JSON Schema 生成、`home-assistant-js-websocket` 提供 Home Assistant 实体类型、Lit 与 HA 设计 Token 构建卡片界面）。
- 变更核心契约前，先阅读对应的 `docs/adr/`：改动 Schema 与 `.glb` **模型资产（Model Asset）**前读 ADR-0001 / 0002 / 0004；改动设备控制指令前读 ADR-0003；改动界面样式、**房间（Room）**构图、拾取、双树 3D 无障碍、**聚焦控制条（Inspector Sheet）**、**空间展品（Exhibit）**与三手势交互前读 ADR-0005 / 0006 / 0007。
- `src/ui/` 下的所有界面改动均以 WCAG 2.2 AA 为目标（对比度 `≥ 4.5:1`、触控热区 `≥ 44×44 px`、键盘可达、`forced-colors`、`prefers-reduced-motion`），编写自定义回退前先核查现代 Web 平台原生能力。
- **私人景箱（Personal Diorama）**的真实户型、坐标、私有 HA 域名与个人照片只放在 `*.local.ts` 与 `public/local-assets/` 中（已由 `.gitignore` 忽略且 `tsconfig.json` 排除）；公开提交只包含**示例景箱（Sample Diorama）**数据。

## Git 与 PR 约定

- 提交信息遵循 Conventional Commits（`feat(ui): ...`、`fix(scene): ...`、`docs: ...`、`test: ...`）。
- 每个 PR 保持独立闭环：只包含该 PR 引入的代码、脚本和 `GLOSSARY.md` 术语。
- 凡涉及画面渲染、布局或界面样式变更（如 3D / 2D 视图或**箱庭卡片（Hakoniwa Card）**视觉）的 PR，描述中必须附真实渲染截图或录屏供设计评审；非视觉 PR 附可运行的验证输出。
- `main` 分支保持绿灯，所有改动均通过 Pull Request 合入（仅允许 Squash 或 Rebase 合并；未经用户明确批准，不得直推 `main`、合并 PR 或发布版本）。
