# EXECUTION_PLAN — CloneBench 落地执行方案

> 本文定义 **how / order / working rules**。产品边界见 [PRODUCT_NORTH_STAR.md](./PRODUCT_NORTH_STAR.md)，任务验收见 [MILESTONE.md](./MILESTONE.md)，当前事实证据见 [PRE_DEVELOPMENT_AUDIT.md](./PRE_DEVELOPMENT_AUDIT.md)。

## 1. 文档分工

| 文档 | 职责 | 不放什么 |
|---|---|---|
| `PRODUCT_NORTH_STAR.md` | 产品定位、战略、长期边界、不可破坏原则 | 临时构建错误、实现细节 |
| `MILESTONE.md` | 可勾选任务和验收标准 | 代码方案、目录长说明 |
| `EXECUTION_PLAN.md` | 执行顺序、目录原则、脚本策略、阶段打法 | 大段专项设计 |
| `PRE_DEVELOPMENT_AUDIT.md` | 当前仓库证据和阻塞快照 | 长期产品战略 |
| `STORAGE_DESIGN.md` | T2 存储设计，需确认后实现 | 非存储功能 |
| `SMOKE_CHECKLIST.md` | 手动/自动冒烟清单 | 产品路线 |
| `docs/compliance/` | 许可证、数据来源、NOTICES | 功能任务清单 |
| `tests/corpus/MANIFEST.md` | 测试语料需求和 golden 元数据 | 产品宣传 |

维护规则：同一事实只在一个权威文档维护，其他文档只链接引用。

## 2. 执行总序

```text
P-0.0 仓库基线
→ P-0.1 包管理器与脚本基线
→ P-0.2 前端构建基线
→ P-0.3 Rust/Tauri 基线
→ P-0.4 Tauri 2 迁移
→ P-0.5 语料库脚手架
→ P-0.6 冒烟基线
→ P-0.7 合规红旗登记
→ v0.1 T1-T7
→ v0.2 T8-T9 测序验证轨道
→ C 克隆引擎前置
→ v0.3 T10-T12
→ P4 高级分析与设计
→ P5 AI 副驾
→ P6 下单与厂商整合
→ P7 本地优先协作
→ P8 Web 查看器与传播
```

原则：

- 仓库已 `git init`（P-0.0 完成，baseline commit 在先）。**每完成一个任务（P-0.x / T-x）就提交一个独立、可回滚的 commit**，不混入无关改动；commit message 标明对应里程碑项与验证证据。
- 每一步都要能回滚，且完成后留下证据。没有证据的“完成”不算完成。
- P3-P8 是确定路线，但不进入 MLP 代码范围；MLP 的任务是先让数据、格式、发布和正确性地基可信。

## 3. P-0 执行策略

### P-0.0 仓库基线

- 初始化 git。
- 提交当前 baseline，不混入修复。
- 确认 `.gitignore` 覆盖 `.codegraph/`、`node_modules/`、`dist/`、Tauri 构建产物和私有语料。

### P-0.1 包管理器与脚本基线

当前审计显示只有 `corepack yarn install --frozen-lockfile` 能基于现有 `yarn.lock` 安装。推荐短期策略：

- 固定 Yarn classic：`"packageManager": "yarn@1.22.22"`。
- 删除或冻结 `package-lock.json`，避免双锁。
- 统一 README、CLAUDE、CI、脚本命令。
- 增加最小脚本：`lint`、`test`、`verify`、`tauri:dev`。

### P-0.2 前端构建基线

先修最小阻塞：

- 缺 typings：`react-dom/client`、`react-router-dom`、`redux-form`。
- `vite build` 缺 `terser` 或 legacy plugin 策略未定。
- lint 脚本不存在。

建议：

- 优先让 `check-types` 和 `build` 变绿。
- ESLint 对历史 OVE 代码可先设基线或分区启用，但新增代码必须受约束。

### P-0.3 Rust/Tauri 基线

原始基线中 Tauri 1 在 Rust 1.94 下 `cargo check` 失败（`Cargo.lock` 锁定 `time 0.3.34`，该版本对新 Rust 有 E0282 类型推断回归）。当前仓库已完成 Tauri 2 迁移，`verify.sh` 必须把 locked `cargo check` 作为硬门槛。

- 若需要迁移前的运行截图/冒烟基线（P-0.6 的“tauri dev 能开窗”依赖它先能编译）：用一行 `cargo update -p time`（升到 0.3.36+）解开 Tauri 1 编译，不必整体 pin 旧 Rust。
- 不为 Tauri 1 长期维护旧工具链；拿到基线后立即推进 P-0.4 Tauri 2 迁移。

### P-0.4 Tauri 2 迁移

参考官方文档：

- [Upgrade from Tauri 1.0](https://v2.tauri.app/start/migrate/from-tauri-1/)
- [Capabilities](https://v2.tauri.app/security/capabilities/)
- [Using Plugin Permissions](https://v2.tauri.app/learn/security/using-plugin-permissions/)
- [Dialog plugin](https://v2.tauri.app/plugin/dialog/)
- [File System plugin](https://v2.tauri.app/plugin/file-system/)
- [Updater plugin](https://v2.tauri.app/plugin/updater/)

> 不引入官方 SQL 插件：存储用 Rust 端 `rusqlite` 直连（见 §5 / STORAGE_DESIGN）。

迁移要点：

- 使用官方迁移工具作为第一步，再人工收紧权限。
- `allowlist` → `capabilities`。
- 修正 bundle identifier。
- 前端 Tauri import 迁到 v2 plugin API。
- CSP 不再保持 `null`。
- 默认不启用 shell open，外链后续统一封装。

### P-0.5 语料库脚手架

- 维护 `tests/corpus/MANIFEST.md`。
- 私有真实语料放 `tests/corpus/fixtures/`，默认不提交。
- synthetic 用例可提交。
- 脚本只输出 fixture ID、checksum、状态，不打印私有序列。

### P-0.6 冒烟基线

- 按 [SMOKE_CHECKLIST.md](./SMOKE_CHECKLIST.md) 执行。
- 记录平台、commit、结果、证据。
- 能自动化的项目后续迁入 E2E 或 `scripts/smoke.sh`。

### P-0.7 合规红旗登记

开发前必须登记：

- Apple Menlo/Monaco 字体。
- `@teselagen/sequence-utils` 默认限制酶数据来源：已处理为不打包未知来源默认酶表。`restrictionEnzymeRegistry.js` 导出空 registry，`vite.config.js` 规避 `sequence-utils`/`bio-parsers` 预打包入口；未来如恢复默认酶库，必须先记录来源、许可、再分发状态。
- 原 `src/exampleData/pBACe3.6 GRCm39 insert.gb` 来源不明，已从仓库删除；BAC 性能样例必须使用私有 fixture 或来源/许可清楚且记录到 `docs/compliance/DATA_SOURCES.md` 的样例。
- 远程 alignment 上传序列路径：已处理。`alignmentTool.jsx` 不再把整条序列 POST 到 `j5server.teselagen.com`，现通过 `localAlignment.js` 在本地调用 `biomsa.align`，保留 MSA/pairwise/reference-read 入口，并为 v0.2/T8 环形比对铺路。

## 4. 目录原则

目标结构按需渐进创建：

```text
src/pages/Library/          # v0.1 本地库首页
src/pages/Editor/           # v0.1 OVE 适配页
src/features/library/       # 本地库前端状态与 UI
src/features/formats/       # 导入导出与保真告警
src/features/export/        # 发表级图导出
src/features/licensing/     # 独立授权中心；本地核心永久免费，托管服务按权益
src/features/annotation/    # 小型常见特征集
src/features/sequencing/    # v0.2 测序验证轨道
src/features/cloning/       # P3 克隆引擎与引物设计
src/features/advanced/      # P4 CRISPR/密码子/蛋白/BLAST/批量
src/features/ai/            # P5 AI 副驾
src/features/ordering/      # P6 下单与厂商整合
src/features/collaboration/ # P7 本地优先协作
src/features/web-share/     # P8 Web 查看器/静态分享
src/services/tauri/         # typed invoke client
src/view/                   # OVE 移植层，尽量少动

src-tauri/capabilities/     # Tauri 2 permissions
src-tauri/migrations/       # SQLite migrations
src-tauri/src/commands/     # thin command layer
src-tauri/src/db/           # connection, models, migrations
src-tauri/src/safety/       # backup, recovery, atomic write
src-tauri/src/integrations/ # P5/P6 外部 provider 和厂商集成
```

规则：

- `src/view/` 只做适配、bugfix、必要兼容，不承载产品业务。
- Library、格式、导出、注释、测序验证、克隆、AI、下单、协作分 feature 放置。
- Rust command 层保持薄，数据安全逻辑下沉。
- 测试和脚本从一开始按领域落位，避免后补大迁移。

## 5. T2 存储闸门

T2 实现前必须确认 [STORAGE_DESIGN.md](./STORAGE_DESIGN.md)。

当前推荐方向（详见 [STORAGE_DESIGN.md](./STORAGE_DESIGN.md)）：

- SQLite，经 Rust 端 `rusqlite` 直连（**不用** `tauri-plugin-sql`，理由见 STORAGE_DESIGN §1）。
- Rust 侧负责事务、迁移、备份（`VACUUM INTO`/backup API，不裸拷 WAL 库）、恢复、导出。
- 保存必须带 `expected_version`。
- 名称/标签搜索用 FTS5；序列片段搜索用子串/k-mer，不用 FTS5。
- OVE 回调由 `EditorPage` adapter 接入，不在 `src/view/` 内硬写业务存储。

任何改动如果改变这些原则，先更新 `STORAGE_DESIGN.md` 并重新确认。

## 6. v0.1 开发打法

### T1 去 demo

- 先建 Library/Editor 路由壳。
- 再从 EditorDemo 提取必要 editor 配置。
- 删除或隔离 demo-only 行为：调试面板、scratch 自动加载、自定义 tab、console 噪音、假保存。
- 远程 alignment 入口已改走本地 `biomsa.align`（保留多序列比对能力、移除 j5server 外发；见 P-0.7）。

### T2 持久化 + 本地库

- 先实现 Rust DB 和命令。
- 再实现 typed client。
- 再做 Library UI。
- 最后接 OVE 回调、autosave、版本历史。
- 每一步都要有最小测试或手动证据。

### T3 格式

- 先测 `@teselagen/bio-parsers` 实际能力。
- 再更新 UI 支持矩阵。
- 有损导出告警必须早于正式导出功能完成。
- 结论写入 `docs/FORMAT_FIDELITY.md`。

### T4-T7

- T4 导出：优先真矢量 SVG，再 PNG/PDF。
- T5 注释：小而准，来源明确，golden 覆盖边界。
- T6 字体：删除专有字体，NOTICES 同步。
- T7 CI：先 unsigned build，签名留到 v0.3。
- T7 图标：`src-tauri/app-icon.svg` 是桌面包唯一母版；修改后运行 `yarn icons:generate`，不手工编辑生成的 PNG/ICNS/ICO。CI 在上传产物前运行包内图标核对，禁止 Tauri 默认模板图标回归。

## 7. v0.2 开发打法

- 正确性优先于格式覆盖。
- 环形参考使用明确坐标策略，所有跨原点结果回投到原坐标。
- 输出结论必须有证据和 warning。
- 低质量、低覆盖、重复区域歧义宁可 warning，不可假阳性 PASS。

## 8. C 前置与 v0.3 后开发打法

### C 克隆引擎前置 / 克隆深化

- 先做确定性 domain engine，再接 UI 和 AI。
- 每种克隆方法先支持最小闭环，再扩展参数。
- 产物、引物、步骤和失败原因必须可追溯。
- 任何“推荐方案”都必须能用 engine 重新模拟。
- C 前置只交付最小可靠闭环；Gateway/TA-TOPO、图形化克隆历史和高级引物设计可在 v0.3 后继续深化，但不得伪装成已验证能力。

### P4 高级分析与设计

- CRISPR、密码子、蛋白、BLAST、批量功能按独立 feature 交付。
- 数据源、算法限制和物种/数据库版本必须随结果展示。
- 网络搜索必须显式触发，私有序列上传必须二次确认。

### P5 AI 副驾

- AI 先做解释、整理、建议，不直接写入生物学结论。
- BYO-Key、托管 API、离线本地模型共用 provider abstraction。
- 托管 API 的额度/entitlement 读取独立 License 模块；本地核心、BYO-Key 和离线模型不被托管授权锁住。
- AI 上下文采用最小必要原则；默认不发送完整序列。
- 所有 AI 建议若涉及序列、引物、克隆策略，必须接确定性验证。

### P6-P8 增长与传播

- 下单整合服务于现有工作流，不变成厂商货架。
- 协作保持本地优先和低基建，不走企业 SLA 路线。
- Web 查看器默认只读、可撤销、清晰标识公开/私有边界。

## 9. 脚本策略

实际命令（P-0.1/0.4/0.5 已落地）：

```json
{
  "scripts": {
    "dev": "vite",
    "tauri:dev": "cargo tauri dev",
    "build": "vite build",
    "tauri:build": "cargo tauri build",
    "check-types": "tsc --noEmit --pretty",
    "lint": "eslint .",
    "test": "node --test 'tests/**/*.test.mjs'",
    "test:corpus": "node scripts/corpus/verify-corpus.mjs",
    "check:licenses": "node scripts/licenses/check-licenses.mjs",
    "verify": "bash scripts/verify.sh"
  }
}
```

说明：
- **测试 runner 用 Node 内置 `node --test`，不引 vitest**：npm 在本环境对大依赖树（vitest、`@tauri-apps/cli`）间歇返回 malformed，且正确性测试是纯 Node 逻辑（导入 bio-parsers/sequence-utils 即可）。需要 React 组件/DOM 测试时再按需引 vitest。
- `tauri:dev`/`tauri:build` 走 **`cargo tauri`**（cargo 网络可靠；`cargo install tauri-cli@2` 一次）；npm `@tauri-apps/cli` 升 `^2` 留到 CI/可联网时。
- `test:roundtrip`（格式往返保真）属 **T3**，届时新增 `scripts/corpus/format-roundtrip.mjs`。

`verify.sh` 可支持阶段性 skip，但必须显式输出 skipped 原因；当前 Tauri 2 阶段的前端 `build` 与 locked `cargo check` 都是硬门槛。

## 10. PR / 变更模板

```text
Milestone:

What changed:

Verification:

Smoke checklist:

Data/IP notes:

Known gaps:
```

正确性相关变更还必须补充：

```text
Golden fixtures:
Expected:
Source/license:
Edge cases:
Unverified:
```

## 11. 当前阶段非目标

以下能力已进入 P3-P8 路线，但在 MLP 完成前不进入代码实现：

- 真克隆引擎。
- AI 副驾。
- CRISPR/gRNA。
- 下单聚合。
- 富注释/BLAST。
- 第三梯队重格式。
- OVE 重写。

## 12. 性能预算（临时基线，可测）

北极星要求“定义并验证”性能；先给可测的临时阈值，T12 前由团队复核调整。BAC 大序列基准样例不得使用来源不明的可分发数据；用私有 fixture 或先在 `docs/compliance/DATA_SOURCES.md` 记录来源、许可和再分发状态。

| 场景 | 临时阈值 | 备注 |
|---|---|---|
| 打开普通质粒（<15kb） | < 1s 可交互 | 冷启动除外 |
| 打开 BAC（~1.4MB） | < 3s 可交互 | 需私有或来源/许可清楚的 BAC fixture |
| 库列表 ≥2000 质粒滚动 | 列表虚拟化，滚动 ~60fps | 不一次性渲染全部 |
| 名称/标签搜索 | < 200ms | FTS5 |
| 序列片段搜索（≥2000 条） | < 200ms | 子串/k-mer，达不到再上 k-mer 索引 |
| autosave 写入（含 BAC） | < 300ms，不卡 UI | 写操作在 Rust/异步 |

阈值写进 [SMOKE_CHECKLIST.md](./SMOKE_CHECKLIST.md) 性能项与 [MILESTONE.md](./MILESTONE.md) T12 验收。
