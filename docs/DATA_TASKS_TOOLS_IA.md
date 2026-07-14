# 顶层信息架构：数据 · 任务 · 工具

状态：产品方向设计稿，待确认后据此拆任务推进。本文定义 App 顶层导航的重构方向，
统一一代/二代/三代测序与参考序列管理，并规划 AI 集成入口。**不构成建表授权**——任何
新持久化 schema 仍需在 [`STORAGE_DESIGN.md`](STORAGE_DESIGN.md) 单独评审确认。

关联文档：

- [`PRODUCT_NORTH_STAR.md`](PRODUCT_NORTH_STAR.md) — 产品真相源，冲突以它为准。
- [`SEQUENCING_RESULTS_WORKSPACE.md`](SEQUENCING_RESULTS_WORKSPACE.md) — 测序模块 UX 与能力边界（本文的上游）。
- [`VERIFICATION_RECORDS_DESIGN.md`](VERIFICATION_RECORDS_DESIGN.md) — 验证记录 schema（"任务"的持久脊梁）。
- [`STORAGE_DESIGN.md`](STORAGE_DESIGN.md) — 持久化设计，网盘落盘的授权源。
- [`LICENSE_AI_INTEGRATION.md`](LICENSE_AI_INTEGRATION.md) — AI 入口与请求契约（本文 AI 章的上游）。
- [`MILESTONE.md`](MILESTONE.md) — 里程碑顺序，本文任务据此打标。

---

## 1. 背景与问题

当前顶层导航是 **序列库 / 测序 / 工具**（`src/components/SideRail`，`RailModule`）。
测序模块（`src/pages/SequencingResults/index.tsx`，1553 行）把"数据 / 分析 / 结果"三个
模式全渲染进一个 `<main>`，用 CSS `is-mode-*` 的 `display:none` 来回切。由此产生：

1. **"分析" tab 名不副实**：只是"分析准备"——重述参考/read/拓扑 + 一个运行按钮；
   引擎一跑完立刻 `setActiveMode("results")` 把用户弹走。它是结果的**输入半段**，不是
   结果的对等 tab。
2. **数据与任务混杂**：文件管理、运行、证据全挤在一个页面。
3. **结果被困会话**：验证结果活在测序页的临时会话里，刷新即失，尽管 `verification
   records` 其实已持久绑定到序列版本。
4. **只服务一代模型**：引擎是 consensus/单 read 对参考的精确比对，二/三代的深度、
   等位频率、结构变异、de novo 组装均无位置。

## 2. 核心模型：名词层 / 动词层 / 动作层

App 顶层按**认知对象**切分，而非按功能：

| 层 | 顶级项 | 是什么 | 心智 |
| --- | --- | --- | --- |
| 名词 · 数据 | **数据** | 用户拥有的一切资产：质粒图谱、测序 read、厂商交付、参考、附件 | "我的东西"（本地网盘） |
| 动词 · 任务 | **任务** | 每一次分析运行：输入=绑定资产，输出=判定+证据，有状态可回看 | "我在跑什么 / 跑过什么" |
| 动作 · 工具 | **工具** | 工具目录 launcher（不变） | "我要做什么操作" |

资产 →（绑定）→ 任务 →（产出）→ 证据，是贯穿三层的主线。

## 3. 三代测序：同一个动作，方法自适应

验证测序在分子克隆里永远是同一三元组：**参考（设计意图）→ 观测（测序数据）→
判定（差异 + 可存证据）**。代次只改变"怎么观测"和"差异该强调什么"。

| 维度 | 一代 Sanger | 二代 NGS 短读 | 三代 长读 |
| --- | --- | --- | --- |
| 输入 | `.ab1` trace / `.seq` | FASTQ(R1/R2) 或厂商 consensus | FASTQ 或厂商 consensus+GenBank |
| read 数 | 几条，覆盖局部 | 上千条，高深度 | 几十~上百，单条可跨全长 |
| 覆盖预期 | 局部（引物走查） | 全长均匀深度 | 单分子全长 |
| 核心分析 | trace 质量修剪 + 比对 | 比对 + 深度 + 等位频率变异 + 缺口 | 比对 / de novo 组装 + 结构变异 |
| 结果重点 | 每 read 变异 + 双链印证 | 深度轨道 + AF + 覆盖缺口 | 全长一致性 + 结构差异 + 地图 |
| 典型参考 | 有（区域） | 有（全长） | 常无 → 组装，观测即真相 |
| 独有价值 | 便宜点验 | 抓混池/杂合克隆(AF~50%) | 抓大缺失/重组/重复区 |

设计原则：

- **代次是"批次/任务"的一等属性**：拖入文件时按扩展名+内容自动识别（`.ab1`→一代；
  多短 read FASTQ→二代；长 read / 单条 consensus→三代），批次头可下拉改。
- **结果面板随代次自适应，判定语言统一**：共享"判定+概览"，然后一代→trace 质量/修剪
  （复用 `SangerQualityOverview`）；二代→深度轨道+AF 变异+覆盖缺口；三代→结构差异+
  全长地图（复用 OVE 环形/线性图）+ 组装接受。
- **单/多样本是正交轴，不是代次**：colony check（一代 8 孔）和 pooled clones（二代）
  都要"每样本一个判定"。样本分组是批次内维度，任何代次可用。

## 4. 顶层导航设计

```text
数据 (本地网盘)            ← 替换"测序"，并吸收"序列库"
  ├─ 序列库    结构化设计序列/图谱（可编辑、版本化，进 OVE）—— 置顶主区
  ├─ 测序数据  原始 read / AB1 / FASTQ / 厂商 consensus 交付
  └─ 附件      其他（引物表、报告、说明、图片…）
任务 (分析与结果)          ← 新增
  └─ 任务 = { 类型 · 绑定输入快照 · 方法/参数 · 状态 · 判定+证据 }
工具 (工具目录)            ← 不变
```

**序列库归属（关键取舍，已选 A）**：序列库并入"数据"作为其结构化主区，同时在导航
置顶"序列库"快捷入口，保证产品皇冠一键可达。质粒图谱因此天然进网盘（它本就是 `.gb`
文件）；"资产 → 绑定 → 任务"对任何类型成立。现有 `src/pages/Library` 内容不重写，
降级为"数据"页的一个分区渲染。

**命名**：umbrella 用 **"数据"**（贴合"本地网盘管理数据"）。不使用"收件箱"——它暗示
临时中转，与网盘的持久语义相反；"收件箱"保留为数据里的一个筛选视图（新进未归档）。

## 5. 数据层（本地网盘）

- **对象**：序列（结构化，版本化）/ 测序文件（原始 read、厂商包）/ 附件。统一分文件夹、
  可搜索、可多选。
- **绑定**：勾选资产 →「绑定分析」→ 选参考（库/文件/无）+ 代次 → 生成一条任务。
- **参考是可绑定的槽，"无参考"是一等公民**：三代 de novo → 组装出观测序列 →
  「提升为库条目 / 存为新版本」，把 Plasmidsaurus 式"寄管子拿真序列"闭环进库。这是
  比 SnapGene 强的关键。

## 6. 任务层

**任务记录模型**（复用并扩展 `VERIFICATION_RECORDS_DESIGN.md`）：

```text
Task {
  id, type(sequencing-verify | …future),
  inputs: 绑定资产快照(参考 sequenceId+version+checksum, read 文件元数据),
  method/params(代次, circular, 修剪…),
  status(queued | running | done | failed),
  outputs: 判定 + 证据(coverage, variants, per-read),
  createdAt, boundSequenceId
}
```

- **列表**：可按 序列 / 判定 / 代次 / 时间 筛；点开=现有结果区（判定·比对·质量·变异）。
- **双向关联**：从某条质粒「查看验证历史」→ 过滤出它的所有任务。把今天困在会话里、
  刷新即失的结果，升级为持久、可审计的一等公民——直接服务 North Star 的"可信验证"。
- **已有脊梁**：`libraryClient.listLatestVerificationStatuses(ids)` /
  `listVerificationRecords(sequenceId)` / `getVerificationRecord(id)` 已存在。任务 tab
  的库参考路径**无需新后端**即可聚合（列序列→查最新状态→下钻记录）。文件参考的会话
  验证今天不持久（诚实限制，见 §8）。

## 7. AI 集成

对齐 [`LICENSE_AI_INTEGRATION.md`](LICENSE_AI_INTEGRATION.md) §6–8 与 CLAUDE.md 数据规则：
**AI 只做解释/建议/措辞，生物结论一律来自确定性引擎；托管 AI 未经二次显式确认不得
接收私有序列内容；默认离线、绝不自动外发。** 入口按层：

- **数据层**：元数据级智能整理——识别代次/文件角色、read↔参考配对建议、去重、自动归档、
  命名规范。仅用文件名/大小/类型元数据，不外发序列内容。
- **任务层**：判定的自然语言解读（"这个突变落在 AmpR，是同义突变，可能不影响功能"——
  措辞来自 AI，事实来自引擎的结构化变异+后果）；下一步建议（"覆盖 60%，建议补一条
  反向引物走查这段"）；报告摘要起草。
- **发起层**：自然语言任务启动器（"验证我上周那批菌落"→解析到资产+任务），复用工具
  目录 launcher 模式。
- **全局助手**：读当前本地上下文答疑；任何涉及序列内容外发前二次确认。

AI 入口全部 **MLP 后路线（P4–P8）** 落地，先在 UI 上留"敬请期待"的诚实占位，不做假 UI。

## 8. 能力现状与边界（诚实）

引擎实测（`parseSequencingFiles.js` / `verifySequencing.js`）：今天只做
**"consensus / 单 read 对参考的精确比对"（exact-match，任何 mismatch 即变异）**。

| 场景 | 现状 |
| --- | --- |
| 一代 Sanger（AB1+修剪+环形比对） | ✅ 真支持 |
| 二/三代 **厂商 consensus** FASTA/GenBank（当一条 read 比对） | ✅ 现可用，缺 IA 接线 |
| 二/三代 **原始 FASTQ**（深度/AF/组装） | ❌ 未实现：无 FASTQ 解析器、无深度/AF/consensus/组装模型 |
| 测序原始文件持久化 / 文件夹（真网盘） | ❌ 今天会话级、不落盘；持久化撞 T2 存储硬边界 |

`verifySequencing` 注释自陈：nanopore 误差模型 + 多读 consensus 是 follow-up。

## 9. 分阶段落地

每阶段一到数个可回退提交，按里程碑顺序，不越 T2 存储 / MLP AI 边界。

**当前进度（2026-07-15）**：Phase 1、Phase 2 均已完成。`/data/sequencing` 只负责导入、
参考绑定、代次/拓扑与样本分组，`/tasks/new/sequencing` 只负责运行和证据；两个入口使用独立
DOM 分支，旧 CSS 模式开关和旧模式文案已删除。文件对象仅通过当前进程内草稿桥接跨页，
不会写入浏览器存储或伪装成持久数据。

代次/观测类型按文件元数据保守识别并接入能力门控；原始二/三代 FASTQ 只可在当前会话整理，
不会误进现有 consensus/Sanger 比对引擎。多样本必须逐组确认后独立解析、独立比对、独立判定。
单条无参考共识序列可复用序列库结构化解析器提升为库条目；多记录或有损解析警告会阻断，
且提升后不会与自身比对。任务页可读取并打开完整的脱敏证据记录。上述能力仍不代表原始文件
或通用任务已经落盘。P3 设计已补入 `STORAGE_DESIGN.md` §12，但仍受六项显式确认门槛；
P4/P5 仍受引擎/AI 里程碑约束。

### Phase 1 — 顶层 shell（纯 UI，不碰引擎/存储）· 里程碑 v0.2 内 · ✅ 已完成

- ✅ P1.1 SideRail 增 `tasks` 模块 + 路由 `/tasks`；`/sequencing-results` `/library`
  路由保留。lang zh+en 双语。（commit d55b580 / 3303b24）
- ✅ P1.2 **任务页** `src/pages/Tasks`：聚合库参考验证记录（`libraryClient.list` +
  `listLatestVerificationStatuses` + `listVerificationRecords`，无新后端），列表+判定筛选
  +stale 标记+下钻运行历史，并通过 `getVerificationRecord` 打开输入元数据、引擎、逐 read、
  变异和警告摘要；不展示原始 reads/峰图/比对字符串。浏览器预览显示诚实的"需要桌面版"
  兜底。（commit d55b580 / bddbfd7）
- ✅ P1.3 **数据 umbrella（导航层）**：rail 里把 序列库 / 测序 / 附件(禁用，待存储) 收进
  "数据"组，任务/工具作同级。`/data` 与 `/data/library` 均进入现有序列库，测序资产进入
  `/data/sequencing`，不复制或重写 `Library` 行为。（commit 3303b24 / 63bb1c5）

### Phase 2 — 测序模块拆分 + 代次感知 · 里程碑 v0.2 内 · ✅ 已完成

- ✅ P2.1 文件管理进入 `/data/sequencing`，运行+结果进入 `/tasks/new/sequencing`；两者只渲染
  各自 DOM 分支，旧 `is-mode-*` CSS 开关与三模式文案已删除。跨页 File/Blob 仅保留当前进程
  引用，刷新即清空，直到 P3 获批。（commit 63bb1c5）
- ✅ P2.2 批次/任务具有代次属性（自动识别+下拉），厂商 consensus 可作观测；单条无参考
  consensus 可提升入库，重名沿用序列库策略，多记录/有损解析显式阻断，提升后从观测集合移除，
  不会产生自比对假结论。（commit 71e34e0 / 452317b / 3651258）
- ✅ P2.3 样本矩阵（每样本一判定）作为批次内维度。多样本需显式完成分组复核，独立运行并
  在结果区切换判定；当前仍是会话级，不宣称持久化。（commit 7af977d / 6b0001e）

### Phase 3 — 真网盘持久化 · **门槛：STORAGE_DESIGN 确认（T2）**

- 测序文件 + 任务记录 + 文件夹/附件落盘 schema。对象目录、候选实体、分页/标签、流式导入、
  回收站/引用保护和备份语义已形成评审提案（commit 41cd171）；`STORAGE_DESIGN.md` §12.8
  六项明确确认前不创建 migration 或 Rust commands。

### Phase 4+ — 深度分析引擎 · 里程碑 MLP 后

- FASTQ 解析 → 深度/AF 变异 → de novo 组装，配 golden fixtures。**Owner: Codex（引擎/测试）**

### Phase 5+ — AI 入口 · 里程碑 MLP（P4–P8）

- §7 各入口，按 AI 请求契约实现。**Owner: 协调**

## 10. 验收与冒烟

- 顶层三项 数据/任务/工具 可达；序列库置顶入口一键可达；旧书签 `/sequencing-results`
  `/verify` 正常重定向。
- 任务页能列出并打开一条已保存的库参考验证记录（等价现有 `SMOKE_CHECKLIST` 保存-回看）。
- 数据页序列库分区与独立 `Library` 页行为一致（不回归）。
- UI 文案 zh+en 双语齐全；未实现能力显式"敬请期待"，无假 UI、无未验证的生物结论。
- 2026-07-15 Phase 2 收口基线：TypeScript、ESLint、843 项测试和生产构建全部通过；Vite
  仍报告既有大 chunk 警告，不影响构建成功。

## 11. 协作与所有权

- **引擎 / 解析 / Rust 命令 / golden 测试**：Codex（其擅长且正在 `feat(sequencing)` 迭代）。
- **顶层 shell / 路由 / 数据·任务·工具 页面骨架 / lang / CSS**：前端。
- **测序模块拆分**：交界区，动 `src/pages/SequencingResults` / `SideRail` / `lang` / CSS
  前先 `git diff` 核对 Codex 状态，小步提交，避免共享分支冲突。
