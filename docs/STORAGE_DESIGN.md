# STORAGE_DESIGN — T2 持久化与本地库设计草案

> 状态：基础存储引擎已确认（rusqlite，2026-06-21）；§12 数据网盘扩展按推荐默认值确认
> （2026-07-15）。后续若改变托管复制、引用保护、备份或任务不可变边界，必须重新评审。
> 目标：让本地库保存、搜索、版本历史、备份、迁移都成为可靠产品能力。

## 1. 决策摘要

推荐：**SQLite，经 Rust 端 `rusqlite` 直连 + Rust 侧安全封装**（已确认，2026-06-21）。

理由：

- 单用户桌面数据量适合 SQLite。
- 事务、索引、搜索、迁移和备份比散落 JSON 文件可靠。
- 支撑本地优先，无账号、无云服务。
- 后续可演进到可选静态加密（rusqlite 可挂 SQLCipher）。

**为什么不用 `tauri-plugin-sql`**：该插件是“前端驱动 SQL”模型（JS 调 `db.execute(sql)`），不向自定义 `#[tauri::command]` 暴露连接池，无法在 Rust 侧把“保存 = 单事务内 更新主表 + 插版本 + 刷新搜索索引 + 写事件 + 校验 checksum”做成原子封装，也不便统一管控迁移/备份/恢复/healthcheck。本设计要求安全逻辑落在 Rust 侧，因此用 `rusqlite` 直连，不引入 `tauri-plugin-sql`。（PART B 的“tauri-plugin-sql 或结构化存储二选一”在此选后者的可控变体。）

不推荐 v0.1 使用散落 JSON 文件作为主库；它会让搜索、版本历史、崩溃恢复和迁移成本变高。

## 2. 数据位置

使用 Tauri path API 的 app data 目录：

```text
<appDataDir>/ibioflow/
├── library.sqlite
├── library.sqlite-wal
├── library.sqlite-shm
├── backups/
├── exports/
└── recovery/
```

不得把用户序列写入项目目录、日志目录或遥测。

## 3. 数据模型

### app_meta

```sql
CREATE TABLE app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

用途：schema version、app version、最近迁移状态、库格式版本。

### folders

```sql
CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
```

### sequences

```sql
CREATE TABLE sequences (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  circular INTEGER NOT NULL DEFAULT 1,
  sequence TEXT NOT NULL,
  sequence_data_json TEXT NOT NULL,
  format_origin TEXT,
  source_path TEXT,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  checksum TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_opened_at TEXT,
  deleted_at TEXT
);
```

### search index（名称/标签 与 序列片段 是两类问题，分开处理）

名称、标签用 FTS5（external-content，绑定 `sequences` 的内部 rowid；插入/更新/删除用触发器同步）：

```sql
CREATE VIRTUAL TABLE sequences_fts USING fts5(
  name,
  tags,
  content='sequences',          -- external content，不重复存原文
  content_rowid='rowid',         -- 用 sequences 的隐式 INTEGER rowid，不是对外的 TEXT id
  tokenize='unicode61 remove_diacritics 2'
);
-- 需配套 AFTER INSERT/UPDATE/DELETE 触发器维护 sequences_fts
```

**序列片段搜索不能用 FTS5。** DNA 是一条无分词长串，`unicode61` 分词器无法满足“查一段 20bp 子序列”。子序列搜索本质是子串匹配：v0.1 用 `instr(sequence, :needle)` / `LIKE`（先用名称/标签/长度/文件夹过滤缩小候选集，再对候选做子串扫描；对 ≥2000 质粒量级可接受），同时检索正链与反向互补。若实测不达标，再引入 k-mer 倒排索引。该路径必须满足性能预算“片段搜索 < 200ms”（见 [EXECUTION_PLAN.md](./EXECUTION_PLAN.md) 与 [MILESTONE.md](./MILESTONE.md) T12）。

> 关键约束：`sequences.id` 对外是 TEXT(UUID)；FTS 只用 SQLite 内部 `rowid` 关联，切勿把 TEXT id 当成 FTS rowid。

### sequence_versions

```sql
CREATE TABLE sequence_versions (
  id TEXT PRIMARY KEY,
  sequence_id TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  sequence_data_json TEXT NOT NULL,
  editor_state_json TEXT,
  reason TEXT NOT NULL,
  checksum TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

### library_events

```sql
CREATE TABLE library_events (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

## 4. Rust 命令

命名使用 snake_case，返回可序列化结构。

```rust
library_list_sequences(query, folder_id, tags, limit, offset, sort) -> Vec<SequenceSummary>
library_get_sequence(id) -> SequenceRecord
library_create_sequence(input) -> SequenceRecord
library_update_sequence(id, patch, expected_version) -> SequenceRecord
library_delete_sequence(id, hard) -> ()
library_duplicate_sequence(id, name) -> SequenceRecord
library_search_sequences(query, limit) -> Vec<SequenceSummary>

library_list_folders() -> Vec<FolderRecord>
library_create_folder(input) -> FolderRecord
library_update_folder(id, patch) -> FolderRecord
library_delete_folder(id) -> ()

library_export_all(target_path) -> ExportReport
library_create_backup(reason) -> BackupReport
library_list_backups() -> Vec<BackupSummary>
library_restore_backup(backup_id) -> RestoreReport
library_healthcheck() -> HealthReport
```

错误类型至少区分：

- validation
- not_found
- conflict
- io
- migration
- corrupt_database

## 5. 前端数据流

```text
LibraryPage
  -> useLibraryQuery()
  -> src/services/tauri/libraryClient.ts
  -> invoke("library_list_sequences")
  -> Rust command
  -> SQLite

EditorPage/:id
  -> library_get_sequence(id)
  -> updateEditor(...sequenceData)
  -> OVE Editor
  -> onSave / autosave
  -> library_update_sequence(expected_version)
  -> update route state + toast + version history
```

原则：

- `src/view/` 不直接 import library client。
- `EditorPage` 是 OVE 与本地库之间的 adapter。
- OVE 的 `stateTrackingId` 不能替代数据库 `version`。
- 保存成功后才更新 `lastSavedId` 和数据库 version。

## 6. 保存与冲突

- 每次保存必须带 `expected_version`。
- Rust 在事务内校验版本。
- 版本不匹配返回 conflict，不覆盖。
- v0.1 UI 至少提供：重新加载、另存为副本。
- 后续可补 diff/merge。

显式保存事务内必须：

1. 更新 `sequences`。
2. 插入 `sequence_versions`（仅里程碑保存，见下）。
3. 同步 FTS（触发器或显式）。
4. 写 `library_events`。
5. 更新 checksum。

### autosave 与版本增长（避免 BAC × 高频快照撑爆库）

- **区分 autosave 与显式/里程碑保存**：autosave 只更新 `sequences` 主行（刷新 FTS/checksum），**不**每次插 `sequence_versions`——BAC（~1.4MB）按秒级快照会迅速撑爆库。
- 仅在显式保存、导入、克隆步骤等“里程碑”事件插入 `sequence_versions`；两次里程碑之间最多保留一个“未提交工作快照”用于崩溃恢复。
- 版本裁剪默认（可团队调整）：每条序列保留最近约 50 个里程碑版本 + 时间衰减（近 7 日全留，更早按周/月抽稀）；裁剪在事务内、可重算。
- `sequences.sequence`（裸序列，供子串搜索）与 `sequence_data_json`（OVE 完整状态）都保留是有意的：前者服务搜索，后者服务无损还原；但**版本行只存 `sequence_data_json`**，不再冗存裸序列。

## 7. 备份、恢复、迁移

- SQLite 开 WAL。
- 迁移前自动 backup。
- **备份必须用 SQLite 在线备份（`VACUUM INTO 'tmp'` 或 backup API），不可直接拷贝 `.sqlite` 文件**：WAL 模式下裸文件拷贝会漏掉尚未合并的 WAL 帧，得到旧/损坏备份。生成的备份文件再 fsync → atomic rename 落位。
- 启动时跑 `library_healthcheck`。
- 一键导出完整库包（目录或 zip）：至少包含 WAL-safe `library.sqlite` 快照和 `manifest.json`；manifest 记录 schema version、app version、导出时间、文件清单和非序列内容统计，不包含 `sequence` / `sequence_data_json`。
- 保留策略建议：最近 7 日每日、最近 4 周每周、最近 6 月每月。
- 迁移必须可检测、可重复、失败可回滚到迁移前备份。

## 8. 隐私与日志

- 不在日志中打印 `sequence`、`sequence_data_json`、完整导入文件内容。
- 崩溃报告不得包含序列。
- 导出/备份由用户显式触发或在本地自动执行，不上传。
- 后续 AI/网络功能不得绕过本地库隐私边界。

## 9. 当前实现默认值（正式 T2 验收前仍需产品确认）

- **静态加密**：v0.1 当前实现 **延后**（到 P5 BYO-Key 阶段一起做）；v0.1 先把可靠落盘/备份/迁移做对。`app_meta` 预留，便于日后切 SQLCipher。
- **软删除保留**：当前实现默认 **30 天**（`deleted_at` 标记；超期可永久清理；UI 提供"回收站"恢复）。
- **版本裁剪**：当前实现每序列保留最近 **~50 个里程碑版本 + 时间衰减**（近 7 日全留，更早抽稀）；autosave 不计版本（见 §6）。
- **`source_path`**：当前实现 **保留但可关**（默认开；遥测/日志绝不含；用户可关闭并清空）。
- **包管理器**：Yarn 1（P-0.1 已固定、删 `package-lock.json`）。

## 10. T2 完成定义

- Library 新建、导入、保存、重启后数据保留。
- 搜索名称、标签、序列片段可用。
- 文件夹基础操作可用。
- 版本历史落盘。
- autosave 不覆盖冲突版本。
- 一键导出和自动备份可验证。
- 模拟崩溃后最近成功事务不丢。

## 11. 测序结果与编辑器投影边界

当前已落地的 `verification_records` 只保存一次分析的摘要证据：参考序列
ID/版本/checksum、覆盖度、read 摘要、变异摘要、导入警告、输入文件名与大小、
引擎版本。它不保存原始 AB1 字节、峰图数组、FASTQ/BAM/VCF、gapped alignment
或可复用的共识序列。这一限制是刻意的隐私边界，不应由前端用 URL、
`localStorage` 或隐藏 JSON 绕过。

当前工作流因此分为两种：

- 测序结果页运行中的某一条已比对序列，可以通过短时、一次性内存 handoff 投影到
  编辑器；handoff 绑定精确的 `sequence_id + version + checksum + topology`，打开后
  立即销毁。
- 已保存记录在重启后仍可恢复 coverage/variant 摘要轨道，但不能假装恢复未保存的
  原始峰图或完整序列。

后续若要让“测序”模块长期管理 Sanger 原始峰图、二代/三代原始文件、共识序列及
多个分析版本，需要单独确认新的存储设计（建议拆分 dataset、sample、file、
analysis run、artifact），并明确原始文件保留策略、容量、校验和、删除/备份语义。
在该设计确认前不得新增相关表，也不得宣称已经支持原始 NGS/Nanopore 数据管理。

## 12. 数据网盘扩展设计（已确认，可按本节实施）

本节补齐 [`DATA_TASKS_TOOLS_IA.md`](DATA_TASKS_TOOLS_IA.md) 所需的数据网盘语义。
2026-07-15 已批准 §12.8 推荐默认包，可据此创建 migration、Rust commands 与 UI；完成
相应实现和验收前，仍不得在 UI 宣称原始测序文件已经持久化。

### 12.1 文件本体：SQLite 管元数据，对象目录管大文件

FASTQ/BAM/AB1/厂商交付包不应作为 BLOB 塞进 `library.sqlite`。建议使用本地托管、按内容
寻址的对象目录：

```text
<appDataDir>/ibioflow/
├── library.sqlite
├── objects/sha256/ab/cd/<full-checksum>.blob
├── staging/<import-session-id>/
├── backups/
└── recovery/
```

- 默认“导入”=复制到托管对象目录；原路径只作为可清除的来源元数据，不作为唯一数据源。
- 对超大文件允许后续增加“仅链接外部文件”，但必须显示易失/离线状态，不能与托管文件混淆。
- 对象以 SHA-256 + byte size 唯一标识，相同内容只存一份；数据库行通过 checksum 引用对象。
- 列表、搜索、标签和任务历史只查元数据，不读取文件本体；这样上万文件仍可分页/虚拟滚动。
- 文件内容、路径和 checksum 不进入遥测或普通日志。

### 12.2 候选实体边界

候选模型保持“资产 → 绑定 → 任务 → 证据”的单向关系：

| 实体 | 最小职责 | 关键字段（候选） |
| --- | --- | --- |
| `data_batches` | 一次导入/厂商交付或实验批次 | id, name, method, folder_id, state, created_at, deleted_at |
| `data_assets` | 原始 read、共识、参考、附件的元数据 | id, batch_id, kind, format, original_name, byte_size, checksum, storage_mode, object_path, deleted_at |
| `samples` | 批次内生物样本，不等同于文件 | id, batch_id, name, state, created_at, deleted_at |
| `sample_assets` | 样本与文件的显式角色绑定 | sample_id, asset_id, role, source, confirmed_at |
| `analysis_tasks` | 一次不可变输入快照上的运行 | id, type, method, status, params_json, created_at, started_at, finished_at, error_code |
| `task_inputs` | 任务创建时的资产/序列版本快照 | task_id, source_kind, source_id, source_version, checksum, role, snapshot_json |
| `analysis_artifacts` | 判定、证据或可复用派生产物 | id, task_id, sample_id, kind, summary_json, evidence_json, checksum, object_path |
| `tags` / `entity_tags` | 跨序列、批次、样本、文件和任务的标签 | tag id/name/color；entity_type/entity_id/tag_id |

约束：

- `sample_assets` 的自动分组只能写“待确认”状态；用户确认后才可成为任务输入。
- 每个样本必须创建独立任务或独立 sample-scoped artifact，不能把多样本合成一个 verdict。
- `task_inputs` 创建后不可原地修改；重跑创建新任务，并记录 `rerun_of`，保证历史可审计。
- 库参考必须快照 `sequence_id + version + checksum + topology`；文件输入必须快照 asset id + checksum。
- 派生 consensus 可先作为 artifact；用户执行“提升为库条目”后再事务化创建 `sequences`，并记录来源。
- 原始二/三代 reads 的存在不等于分析能力存在；任务类型必须受确定性引擎能力表门控。

### 12.3 文件夹、标签与可扩展列表

- 复用现有 `folders` 层级作为数据目录；`sequences` 与 `data_batches` 都可挂 folder，单个文件默认
  随批次管理，避免用户面对数万 read 时逐文件整理。
- 标签使用规范化表，不继续为新实体复制 `tags_json`；支持批量打标签、交集筛选和标签重命名。
- 固定智能视图：最近导入、未归档、待绑定参考、可分析、需复核、发现差异、回收站。
- 默认列表粒度是“批次”，展开后才加载样本和文件；支持服务端分页、稳定排序和多选批处理。
- 搜索索引只放名称、样本名、标签、厂商/格式和备注；绝不把原始序列或 read 内容送进 FTS。

### 12.4 流式导入与崩溃恢复

一次导入必须可取消、可报告进度，并按以下顺序提交：

1. 在 `staging/<import-session-id>` 流式复制，同时计算 checksum，不把全文件读入内存。
2. 做格式/大小/重复项预检；压缩包先列清单并防路径穿越、软链接逃逸和解压炸弹。
3. 用户确认冲突策略后，把新对象 fsync 并原子移动到内容寻址目录。
4. 单事务写 batch/asset/sample 草稿与 import event；事务成功后文件才对列表可见。
5. 启动 healthcheck 清理超时 staging，并把“有对象无元数据 / 有元数据无对象”报告为可修复状态。

同一批次导入部分失败时保留成功项和逐文件错误清单，但不可把不完整批次标成“可分析”。

### 12.5 删除、引用与容量

- 批次/文件先软删除进入 30 天回收站；恢复时保持样本绑定和标签。
- 被已保存任务输入引用的 asset 即使从数据视图删除，也必须保留对象，直到任务/证据保留策略允许清理。
- 对象删除采用引用计数/可达性扫描，不因删除一个重复文件行而误删共享内容。
- 设置页显示：数据库、原始文件、派生产物、staging、备份各自占用；支持按批次查看大文件。
- 清理动作先展示将影响的任务和不可恢复内容；默认只清 staging/可重建缓存，不自动删原始证据。

### 12.6 备份与导出语义

原有“完整库包 = SQLite + manifest”只适合序列库。引入大文件后必须区分：

- **元数据备份**：SQLite + 对象清单；体积小，但不能恢复原始测序文件。
- **完整数据备份**：WAL-safe SQLite + manifest + 所有可达对象；可能数十 GB，必须显示估算体积、目标空间和进度。
- **选中批次导出**：可移植包包含批次/样本/标签、引用的序列版本、文件与任务证据；导入时重新校验 checksum。

自动轮转默认只覆盖元数据备份。完整数据备份必须由用户选择目标目录并显式开启；任何模式都不上传云端。

### 12.7 最低验证矩阵

- 10,000 文件 / 1,000 批次分页、筛选和批量标签不读取文件本体。
- 20 GB 单文件流式导入内存稳定；取消、磁盘满、应用崩溃后 staging 可恢复/清理。
- 重复导入只新增元数据引用；删除一个引用不破坏另一个批次。
- 多样本批次逐样本任务；部分确认、漏文件、参考版本变化均阻断或标记 stale。
- 软删除/恢复保持绑定；已保存任务引用的原始对象不会被垃圾回收。
- 元数据备份与完整数据备份分别恢复，UI 不把前者描述成“包含原始文件”。
- 文件名、路径、标签、序列内容均不出现在遥测/崩溃日志。

### 12.8 已确认的实现决策（2026-07-15）

为避免把架构选择题留给使用者，建议以以下默认包一次性批准；若没有明确反对项，后续实现与
验收均以此为产品基线：

| 决策 | 推荐默认值 | 首版取舍 |
| --- | --- | --- |
| 文件存储 | 导入即托管复制到内容寻址对象目录 | 外部链接推迟，首版不处理路径漂移/离线重连 |
| 目录与标签 | `folders` 跨序列和批次共用；新实体使用规范化 `tags/entity_tags` | 现有序列标签通过 migration 兼容迁移，不在前端维护两套语义 |
| 保留与引用 | 回收站 30 天；被任务输入或证据引用的对象永久保护，直到引用任务被明确永久删除 | 自动清理仅覆盖无引用对象、staging 和可重建缓存 |
| 备份 | 自动轮转元数据备份；完整数据备份由用户选择目标并手动触发 | 两种备份在 UI 中始终分名，完整备份先估算容量 |
| 对象目录位置 | 首版固定在 app data；外置盘迁移推迟 | 不在首版引入卷离线、重连和多库切换状态机 |
| 任务边界 | 批准 §12.2 候选实体、不可变 `task_inputs`、逐样本 `analysis_artifacts` | 重跑创建新任务；不覆盖历史输入或合并多样本判定 |

确认记录：**“批准 STORAGE_DESIGN §12，按推荐默认值实施。”** 该确认批准本节的存储边界，
不提前批准 Phase 4 分析引擎或 Phase 5 AI 能力。

1. 默认存储模式确定为“托管复制”，外部链接推迟。
2. `folders` 扩展为跨序列/批次共用目录；新实体标签使用规范化表。
3. 回收站保留 30 天；任务引用永久保护原始文件与派生产物。
4. 自动备份仅覆盖元数据；完整数据备份显式触发并先提示容量。
5. 首版对象目录固定在 app data，外置盘迁移与离线/重连行为推迟。
6. 批准候选表、不可变任务输入和逐样本 artifact 边界。

以上六项已按推荐默认值确认；实现仍须逐项满足 §12.7 验证矩阵并保持可回退提交。
