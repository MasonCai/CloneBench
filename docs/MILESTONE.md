# MILESTONE — CloneBench 执行里程碑

> 本文只定义 **what / acceptance**。产品边界见 [PRODUCT_NORTH_STAR.md](./PRODUCT_NORTH_STAR.md)，执行方法见 [EXECUTION_PLAN.md](./EXECUTION_PLAN.md)，当前阻塞证据见 [PRE_DEVELOPMENT_AUDIT.md](./PRE_DEVELOPMENT_AUDIT.md)。
> 勾选规则：验收点全绿、有测试或证据、无未记录风险，才允许勾选。

## P-0 基线治理

先于一切功能开发。

- [x] **P-0.0 仓库基线** ✅ 2026-06-21
  - 验收：`git init` 完成；当前状态有 baseline commit；`.codegraph/`、`node_modules/`、构建产物不入库。
  - 证据：commit `05f4f08`（baseline，`main`，466 文件）；已确认 `target/`、`.codegraph/`、`node_modules/` 未入库。

- [x] **P-0.1 包管理器与脚本基线** ✅ 2026-06-21
  - 验收：包管理器唯一且写入文档；`install` 命令可重复；双锁文件问题解决；`lint`、`test`、`verify` 脚本存在或有明确 skipped 机制。
  - 证据：`packageManager: yarn@1.22.22`（CLAUDE.md 记录）；`corepack yarn install --frozen-lockfile` → exit 0（对 `yarn.lock` 可重复）；删除 `package-lock.json` 消双锁；新增 `lint`(eslint)/`test`(显式 skip，runner 待 P-0.5)/`verify`(`scripts/verify.sh`) 均可执行。

- [x] **P-0.2 前端构建基线** ✅ 2026-06-21
  - 验收：`check-types` 通过；`lint` 至少对新增代码生效；`build` 通过；失败基线若暂存，必须记录到审计并有 owner。
  - 证据：`yarn check-types` exit 0（3 处缺类型用 `src/types/vendor-shims.d.ts` 临时 shim）；`yarn build` exit 0（移除 `@vitejs/plugin-legacy`，消除 terser 需求）；`yarn lint` exit 0 且 scoped 到 authored 代码（vendored OVE/数据/字典 ignore；`import/no-cycle`、`react/prop-types` 关闭并注明）。stored debt（`@types/*`、`yarn remove plugin-legacy` 待联网）记于 [PRE_DEVELOPMENT_AUDIT.md](./PRE_DEVELOPMENT_AUDIT.md) A-3。

- [x] **P-0.3 Rust/Tauri 基线** ✅ 2026-06-21
  - 验收：`cargo check` 通过，或直接完成 Tauri 2 迁移后通过；当前 Rust/toolchain 要求写入文档。
  - 证据：`cargo update -p time`（0.3.34→0.3.49）后 `cargo check` exit 0（22s）。toolchain = rust/cargo 1.94，Tauri 1 需 `time ≥ 0.3.36`（记于审计 A-4）。仅 `Cargo.lock` 变更。

- [x] **P-0.4 Tauri 1 → 2 迁移** ✅ 2026-06-21（构建级已验证；GUI 原生冒烟待实机）
  - 验收：`@tauri-apps/api`、Tauri CLI、Rust `tauri` 迁到 v2；配置迁到 v2 schema；allowlist 迁到 capabilities/permissions；现有编辑器可启动；冒烟清单无新增阻断回归。
  - 证据：官方 `cargo tauri migrate` + 人工收尾；Rust `cargo check` exit 0（tauri 2.11.3 + plugin-fs/dialog/shell）；前端 `check-types`/`build` exit 0（`@tauri-apps/api@2` + plugin-dialog/fs；`withEditorProps` 2 处 import 改 plugin，`writeBinaryFile`→`writeFile`）；`tauri.conf.json` 迁 v2 schema、`identifier` 修为 `com.ibioflow.app`、window 1400×900；新增 `capabilities/migrated.json`（含 fs 写 scope）；**Vite+Chrome 实测编辑器渲染与迁移前一致**（环/线/序列图、注释、酶切位点齐全，无迁移相关报错）。
  - residual debt（owner：团队）：① `@tauri-apps/cli` 仍 `^1.6.1`（npm 平台二进制在本环境间歇失败；本地脚本改用 `cargo tauri`，CI/可联网时升 `^2` 或移除）；② 原生 app 启动 + 保存/导出（dialog+fs 运行时 + fs scope）需实机 `cargo tauri dev` 按 [SMOKE_CHECKLIST.md](./SMOKE_CHECKLIST.md) 冒烟（headless 无法验证 GUI 窗口）；③ fs 写 scope 取 `$HOME/**` 等较宽，安全收紧待评审。

- [x] **P-0.5 测试语料库脚手架** ✅ 2026-06-21
  - 验收：`tests/corpus/` 结构存在；manifest 列出缺失语料；golden 断言脚手架可运行；私有语料默认不提交。
  - 证据：`tests/corpus/{synthetic,golden,fixtures}` + `loadCorpus.mjs` + `corpus.test.mjs`；`yarn test`（`node --test`）3 通过；`yarn test:corpus` 报告 0/7 团队 fixture（列出缺失、不打印序列）；私有 `fixtures/*` 已 gitignore。runner 用 Node 内置 `node --test`（非 vitest——npm 大依赖树本环境间歇失败，正确性测试是纯 Node 逻辑），见 [EXECUTION_PLAN.md](./EXECUTION_PLAN.md) §9。

- [x] **P-0.6 冒烟清单基线** ✅ 2026-06-22（前端基线；原生壳待实机）
  - 验收：[SMOKE_CHECKLIST.md](./SMOKE_CHECKLIST.md) 跑过一次并记录日期、平台、commit、结果、阻塞项。
  - 证据：SMOKE_CHECKLIST「Run Log」记录 2026-06-22 一次基线（commit `7aae744`）：Vite+Chrome 实测启动/三视图/环线切换/注释/酶切位点/菜单栏齐全且无阻断回归；原生 Tauri 项（保存/dialog/fs/文件关联/WebView2/Windows）记为 deferred，待团队 `cargo tauri dev` 实机逐项跑。

- [x] **P-0.7 合规红旗登记** ✅ 2026-06-22
  - 验收：Apple 字体、默认酶集来源、示例序列来源、远程 alignment 上传路径均登记到 `docs/compliance/` 或审计报告；未解决项不得在发布清单中关闭。
  - 证据：[compliance/RED_FLAGS.md](./compliance/RED_FLAGS.md) 登记 RF-1..RF-5（字体/酶集/BAC/alignment 外发/NOTICES），含证据、状态、解决里程碑、owner + 发布闸门规则（任一 `open` 不得出公开构建）。RF-1/RF-2/RF-3/RF-4 已关闭；RF-5 已有 `check:licenses` 工程闸门，但 NOTICES/逐包人工复核仍保持发布闸门 open。

## v0.1 本地库基座

- [x] **T1 去 demo** ✅ 2026-06-22（Chrome 实测）
  - 验收：README 冲突标记清理；首屏进入 Library；路由至少有 Library 与 `Editor/:id`；EditorDemo 不再是主入口；调试面板、scratch 自动加载、`MyCustomTab`、调试日志不进入主流程；新增 UI 中英文齐全。
  - 证据：README 重写（去 GitLab 模板/冲突标记）；新增 `src/pages/Library`（空状态首页：新建/导入/示例）+ `src/pages/Editor`（干净 OVE 包装 + back-to-library，`showMenuBar` 等显式开）；router 改 HashRouter `/`→`/library`、`/editor/:id`，删 `routers.tsx`；**删除整个 `src/pages/EditorDemo/`（2756 行 demo）**——MyCustomTab/scratch 自动加载/console 调试全不进主流程；新增 UI 走 `src/lang` 语义键（zh+en）。Chrome 实测：启动落 Library、点"示例"进编辑器、菜单栏(File/Edit/View/Tools/Help)+主题/语言切换+三视图渲染无回归。check-types/lint/build 全绿。

- [ ] **T2 持久化 + 本地库**
  - 验收：团队确认 [STORAGE_DESIGN.md](./STORAGE_DESIGN.md) 后再实现；本地库支持序列和文件夹核心模型；支持 list/get/create/update/delete/search；OVE `onSave/onSaveAs/onImport/onDuplicate/onDelete` 接真实存储；autosave 和版本历史落盘；关闭重开数据保留；模拟崩溃恢复不丢最近成功保存的数据。
  - 决策：`STORAGE_DESIGN.md` §12 数据网盘扩展已于 2026-07-15 按推荐默认值确认，可实施托管对象、批次/资产/样本/任务/标签、引用保护及分层备份；不包含 Phase 4 FASTQ 深度分析或 Phase 5 AI。
  - 进展：Rust 侧 rusqlite 命令已覆盖 list/get/create/update/delete/restore/duplicate/search/folders/versions/backup/list-backups/restore-backup/export；前端 Library 已接 list/search/open/duplicate/delete、回收站 list/restore/permanent delete、文件夹 create/rename/delete/filter/move、备份与用户选择目录导出完整库包（`library.sqlite` + `manifest.json`），并支持从备份原地恢复（先把当前库快照到 `recovery/`，完整性校验通过才回填，损坏备份拒绝，命令名仅限 `backups/` 目录防路径穿越），Editor 已接 save/save-as/import/duplicate/delete、debounced autosave、版本历史只读加载与保存冲突恢复（重新加载/另存副本）；autosave 更新主行且不追加 `sequence_versions` 快照，create 首次落盘已事务化；文件型 DB reopen 测试覆盖文件夹移动与 autosave 当前行保留，崩溃前未提交事务测试覆盖最后提交状态保留，备份清单测试覆盖 SQLite 完整性校验，恢复备份测试覆盖原地替换 + 当前库预快照 + 损坏备份拒绝，导出包测试覆盖 manifest 与 SQLite 快照可读。缺口：原生 Tauri 保存流、关闭重开 UI、进程级崩溃恢复仍需实机 smoke。
  - 数据网盘进展：schema v4 与 SHA-256 对象目录已接批次/资产/样本/标签、不可变任务输入、逐样本证据、流式导入/去重/取消、分页筛选、回收站与任务引用保护；每日元数据备份自动轮转，完整数据备份先估算目标空间并逐对象校验，恢复前自动完整快照且失败回滚；选中批次可携带文件、标签、样本、任务证据和精确参考版本导出/再导入。1,000 批次/10,000 文件元数据测试不读取对象本体。隔离原生 release 已通过 AB1 导入、2 GB 长文件取消、staging 清理、完整备份/恢复、自动恢复快照及重启持久化；受控 ENOSPC 测试证明磁盘写失败不提交对象。数据网盘 Phase 3 环境验收已关闭。

- [ ] **T3 核心格式**
  - 验收：用 corpus 证明 `.dna`、GenBank、FASTA、EMBL、ApE、Plasmidsaurus `.gbk` 的实际导入能力；导出 GenBank、FASTA、Teselagen JSON；`.dna` 写出能力明确为支持或不支持；有损导出前告警；往返测试记录到 `docs/FORMAT_FIDELITY.md`。

- [ ] **T4 发表级导出**
  - 验收：环/线图可导出 SVG、PNG、PDF；PNG 可设 ≥300 DPI；SVG/PDF 尽量保持矢量；字体处理合规；在 PPT/Illustrator 或等价工具中验证清晰度和可编辑性。
  - 进展：圆形图和线性图已在 `src/features/export/` 接入 SVG/PNG/PDF 导出；导出从固定尺寸离屏 `CircularView`/`LinearView` 渲染，不抓取 live split-pane DOM；圆图 SVG 会替换圆心 `foreignObject` 为纯 SVG text，圆图 PDF 走 `jspdf` + `svg2pdf.js` 矢量转换；线图 SVG 使用测量式 compositor，把 OVE 已渲染出的子 SVG、标签文字、标签线和简单 HTML shape 转成 standalone SVG，线图 PDF 同样走 `svg2pdf.js`，PNG 从导出 SVG 按 DPI rasterize；PNG DPI 输入限制 300-1200。Headless Chrome smoke 已验证 Editor 示例页出现圆图/线图 SVG/PNG/PDF 按钮，默认 DPI=300，并实际生成非空 SVG/PNG/PDF Blob。缺口：外部 PPT/Illustrator 或等价工具清晰度/可编辑性验证仍需实机人工确认；长线图仍是固定宽度 overview；字体嵌入/替换与 T6 字体合规联动收口。

- [x] **T5 小型常见特征自动注释**
  - 验收：只内置来源明确、许可允许的小型常见特征集；记录来源；支持正向、反向互补、环形跨原点 golden 测试；不接入 pLannotate；不照抄 SnapGene 私有库。
  - 进展：已新增 `src/features/annotation/commonFeatures.js`，仅内置 T7/T3/SP6 promoter、M13 forward/reverse primer site、T7 terminator 这类短 exact-match seed motifs；来源记录在 `docs/COMMON_FEATURES.md` 和 `docs/compliance/DATA_SOURCES.md`，明确不使用 pLannotate、SnapGene 私有库、REBASE 或第三方 feature table。Editor 通过现有 OVE Auto Annotate Features 流程接入 `getCustomAutoAnnotateList`，用户仍需在 OVE 的创建页确认新增注释。`tests/annotation/commonFeatures.test.mjs` 与 `tests/corpus/synthetic/common-features-t5.json`/`golden/common-features-t5.json` 覆盖来源元数据、feature-only custom list、正向、反向互补、环形跨原点坐标。验证：`corepack yarn verify` 通过；缺口：可视浏览器/原生 Tauri 人工 smoke 仍需确认菜单弹窗与最终创建流。

- [ ] **T6 字体替换**
  - 验收：移除 Menlo/Monaco 文件和引用；替换为 OFL 开放等宽字体；NOTICES 更新；Windows/macOS 显示无明显错位。

- [ ] **T7 CI 构建与跨平台基础**
  - 验收：Windows 和 macOS CI 至少跑 install、check-types、lint、test、Tauri build；产物可下载；签名/公证仍留到 v0.3。
  - 跨平台基础（北极星 §9，Windows 最易漏测）：快捷键 Cmd↔Ctrl 按平台映射；所有路径走 Tauri path API（不硬编码分隔符）；Windows 构建捆绑/引导 WebView2 运行时；rusqlite/SQLite 在 Windows/macOS 各带对的原生二进制。
  - 打包图标进展：已用项目自有的质粒环标志建立 `src-tauri/app-icon.svg` 单一母版，并用 `yarn icons:generate` 可重复生成 PNG/ICNS/ICO 与 Windows Store 全套尺寸；自动化门禁校验尺寸、容器、Tauri 默认图标黑名单，并在打包后核对 macOS `.app` 的 ICNS / Windows `.exe` 的内嵌 ICO。macOS unsigned `.app` 已在 Finder 实测为 CloneBench 图标；Windows 包内图标由当前 CI gate 继续验证。此项不代表 T7 其他跨平台验收已全部完成。

**v0.1 总验收**：启动进 Library；新建/导入/保存/重启数据仍在；核心格式可验证；导出图可用于发表级场景；常见特征可注释；字体合规；Windows/macOS 构建产物存在；冒烟清单通过；新增 UI 中英文齐全。

## v0.2 测序验证轨道

- [ ] **T8 环形感知比对引擎**
  - 验收：支持参考与测序结果任意起点偏移；处理纳米孔 indel；跨原点坐标正确；算法选择和限制记录清楚。
  - 进展：`src/features/sequencing/circularAlign.js` 实现 fitting 比对（read 端到端贴到参考子串）+ Gotoh 仿射 gap（indel 罚分 = gapOpen+(len-1)*gapExtend）；环状/任意偏移/跨原点用「参考加倍（ref+ref）+ 坐标取模」处理，双链都试取高分；`callVariants` 输出 SNV/insertion/deletion 含跨原点正确坐标。算法与限制记于模块头。大参考（≥ANCHOR_MIN_REF=20kb）已加 k-mer 锚定 + banded 快路径：对加倍参考建一次 k-mer 索引（双链共享）、由 read 种子投票对角线（FREQ_CAP 屏蔽重复）、在锚点附近窗口跑同一套仿射 fitAlign，触边再放宽一次；小参考保持逐字节相同的全 DP 路径。`tests/sequencing/circularAlign.test.mjs` 现 13 个 golden：原 9 个合成 case（偏移 0/内部偏移/跨原点 refStart40 refEnd64/跨原点 SNV/仿射 insertion/2bp deletion/反向互补 strand-1/线性不误报）+ buildKmerIndex/findAnchor 单测 + 等价测试（4kb 参考 40 条随机 read 含 perfect/SNV/ins/del/跨原点/反向互补，断言 anchored 结果 deepEqual full-DP）+ 200kb 规模 smoke（跨原点 read+SNV 坐标正确，~40ms，full-DP 超 MAX_PRODUCT 被拒）。缺口：判定层已由合成回归语料覆盖（含跨原点，0 错判，见 v0.2 总验收）；真实样例 corpus fixture 仍待授权。

- [ ] **T9 验证工作流归位编辑器轨道**
  - 验收：可导入 Plasmidsaurus `.gbk` 与 Sanger/纳米孔结果；比对回设计参考；在当前编辑器图谱/序列视图显示 read track、coverage、mutation/insertion/deletion 与 PASS / PASS_WITH_WARNINGS / FAIL 证据；独立 `/verify` 退为临时入口、兼容跳转或被移除，不作为最终主体验。
  - 进展：`src/features/sequencing/verifySequencing.js` 在 T8 引擎上实现判定引擎：把一条或多条 read 比对回设计参考，标注 SNV/insertion/deletion（跨原点坐标正确），输出 PASS（全 read 干净、参考全覆盖、无 variant）/ FAIL（任一 variant）/ PASS_WITH_WARNINGS（无 variant 但覆盖不全或有未对上的 off-target read）+ 证据（coverage、per-read、variantsByType、unaligned read）。阈值为保守的精确匹配基线、可按调用调整；纳米孔共识/质量容忍/错误模型列为后续。判定引擎经对抗复审加固：保留调用方给的 falsy id（0/""，用 `??`）、非字符串 reference/sequence 抛 TypeError、删除不可达的 lowIdentity 警告分支。`tests/sequencing/verifySequencing.test.mjs` 9 个合成 golden（含 id 保真、类型校验）。导入侧已接线：`src/features/sequencing/verifyFromParsedFiles.js`（纯模块，消费已解析对象）把 bio-parsers 输出桥接到判定引擎——`parsedFileToRead`（id 优先级、归一化、quality 透传）、`inspectParsedFile`（复用 `formatWarnings` 出 blocking/lossy/severity，不重复分类）、`verifyFromParsedFiles`（参考被阻断时返回 PASS_WITH_WARNINGS+blocked 而不抛），`tests/sequencing/verifyFromParsedFiles.test.mjs` 10 个 golden。真解析适配器已接：`src/features/sequencing/parseSequencingFiles.js`（薄、impure）按扩展名分派——`.ab1/.abif` 走 `ab1ToJson`（原始字节：Node Buffer / 浏览器 File-Blob），其余走 `anyToJson`（带 fileName 提示），把 bio-parsers 结果归一化为 parsedFile；`parseSequencingFiles` 配对参考（首记录）+ 展开的多记录 read；`parseAndVerify` 解析+判定便捷封装（仍与纯引擎可分离）。`tests/sequencing/parseSequencingFiles.test.mjs` 8 个**集成**测试穿过真解析器：gbk 参考+匹配 FASTA→PASS、SNV→FAIL（refPos 正确）、lossy（剥离非法字符）read 透出与库导入一致的 lossy/warning、缺参考报 blocked 不抛、多记录 FASTA 展开、`.ab1` 分派已验。UI 面板已接：独立路由 `/verify`（`src/pages/Verify/`，避开 OVE 耦合）+ `src/features/sequencing/ui/` 7 个展示组件（FilePicker 用 Dropzone 收 Web File、双运行时通用；VerdictBanner 含 blocked 态显示「Cannot verify yet」而非通过；EvidenceGrid 覆盖率条；VariantTable A→G/+TT/−AC；PerReadList；ImportWarnings）；本地 state、无 Redux、未碰 `src/view/`；Library 头加「验证」入口；全部走双语 `verify.*`（53 键各一）。流程经「理解→实现→对抗复审」多 agent 工作流：复审 21 项→确认 12→修 4（去重、a11y、count 占位、key），其余作为非问题记录。验证：check-types/eslint/`vite build` 干净 + SSR 渲染冒烟 11/11。缺口：真 `.ab1` 往返（需真彩谱二进制 fixture）、**浏览器内实测**（本沙箱无法起 dev server，`process.cwd()` EPERM，标记未验证）、真样判定（v0.2 总验收已由合成回归语料覆盖、0 错判；真实样例待授权）仍待。
  - 编辑器归位进展：T9 verdict 已转换为 OVE 可消费的 coverage/variant selection layers；PCR、digest、clone junction 与 sequencing 结果共用结果托盘，可在圆图与右侧序列层定位、隐藏、恢复和清除。测序证据面板可收起，关闭时同步清理测序轨道；Chrome 已走通合成示例的覆盖、SNV 定位与生命周期。
  - AB1 语料进展：`scripts/corpus/generate-ab1-fixtures.py` 已确定性生成可公开提交的 clean/SNV/insertion/deletion/cross-origin-SNV/low-quality-mixed 六类合成色谱；`tests/sequencing/ab1SyntheticFixtures.test.mjs` 穿过真实 `ab1ToJson`、判定引擎与 chromatogram QC，并用 Biopython 做第二解析器兼容检查。Node 侧原生 Buffer 的 byteOffset/byteLength 丢失问题已在解析适配器修复。合成文件明确标注“not instrument output”，仍不能替代授权真实仪器 AB1/Plasmidsaurus 样例。
  - 峰图联动进展：AB1 文件名、`chromatogramData` 与 QC 已从解析器穿过判定层进入编辑器 read alignment track，导入后自动打开峰图层；反向 read 会同步翻转样本顺序并交换 A/T、C/G 通道，环状跨原点 read 按参考显示顺序重排，避免峰图与右侧碱基错位。验证面板把“比对与峰图证据”提前到判定头部下方，逐 read 显示平均 Q、低质量与混峰状态；浏览器合成示例首屏可见 2 条峰图（clean=清晰、SNV mixed=警告），并与 coverage 1–600/801–1300、SNV 1051 的图谱结果轨道一致。示例峰图明确只用于 UI 演示，不冒充仪器证据。
  - 持久任务归位进展：新任务证据冻结样本实际使用的资产与 read 顺序；Tasks 可将单条 Sanger read 或共识序列按冻结参考重新运行确定性比对后送入编辑器，并显示来源任务/样本/文件与返回入口。资产 checksum、参考版本/拓扑、任务证据拓扑或引擎版本任一不一致均阻断；raw NGS、多序列及旧任务缺映射不伪造编辑器轨道。任务重跑创建 `rerun_of` 新记录，旧记录不覆盖；应用以进程锁避免第二实例误收口活跃任务。

**v0.2 总验收**：语料库中已知正确/错误样例判定与 golden 一致，含跨原点用例；回归集错判率为 0；主体验在编辑器轨道内完成，而不是依赖独立验证页。
  - 进展：合成回归语料已落地——`tests/corpus/sequencing-verdicts.json`（12 场景：PASS 全覆盖/双读段含反向互补/跨原点/线性；FAIL SNV/插入/缺失/多变异/原点处 SNV/反向互补链 SNV；WARN 部分覆盖/off-target）+ `tests/corpus/sequencingVerdict.test.mjs`，按构造已知判定，**回归错判率 0**（12/12）。缺口：真实 Plasmidsaurus/Sanger 样例（带真错误谱，`clone-pass-001`/`clone-fail-*`，见 MANIFEST）授权后放入 `fixtures/` 扩展同一断言。

## C 克隆引擎（v0.3 前置）

- [ ] **C1 dsDNA / digest / ligation 基座**
  - 验收：双链 DNA 模型、线性/环状 digest、blunt/5'/3' overhang、兼容末端 ligation、circularize 全部有手推 golden；每个 fragment 和 product 带 provenance；不碰 OVE 内核。
  - 进展：已有 `src/features/cloning/dseq.js` 与 `digest.js` WIP/测试迹象；需按当前代码重新审计并补齐验收证据后才能勾选。

- [ ] **C2 最小克隆闭环**
  - 验收：限制酶克隆、overlap assembly、Golden Gate / MoClo、定点突变至少各有一个 happy path 和关键 failure path；产物序列、junction、步骤、失败原因可追溯；所有生物学结论来自确定性引擎和 golden fixture。
  - UI 闭环进展：非定向限制酶克隆的每个确定性产物均可分别打开或保存，并使用自身 junction 证据；限制酶、Gibson、Golden Gate 统一展示 `planClone` 的步骤、junction、警告与失败原因。保存后的 `clonebenchConstruction` 在序列库重开时显示来源版本、记录时间、步骤、连接边界、警告和假设。未修改生物学引擎，现有克隆 golden 全部通过；多代 genealogy 与从序列库选择其他 insert/part 仍属后续。

- [ ] **C3 引物与 UI 薄接入**
  - 验收：只实现有 golden 支撑的 overlap/mutagenesis primer；编辑器侧只做薄面板/动作入口，不让 AI 或 UI 直接生成未验证结论。

**C 总验收**：用户可从一个当前质粒生成至少一种可验证克隆产物，看到产物序列、junction、步骤和失败原因；没有 golden 的方法必须显示为未验证或不可用。

## v0.3 公开发布

- [ ] **T10 签名、公证、更新**
  - 验收：macOS Developer ID + notarization；Windows Authenticode；Tauri updater 签名和更新清单可用；干净 Windows 机器安装不缺 WebView2（捆绑或引导器生效）。

- [ ] **T11 合规闸门**
  - 验收：NOTICES、第三方许可证、数据来源清单完整；默认酶集来源已核清或替换；REBASE/GPL 边界经团队法律复核。

- [ ] **T12 上线打磨**
  - 验收：首启引导、空状态、帮助可用；遥测脱敏且不含序列；性能预算达标（临时基线见 [EXECUTION_PLAN.md](./EXECUTION_PLAN.md) §12：BAC 打开 <3s、≥2000 质粒列表流畅、搜索 <200ms 等）；`.dna/.gb` 文件关联可双击打开（可选，至少记录现状）。

**v0.3 总验收**：Windows/macOS 可安装、不过度拦截；自动更新可用；合规闸门关闭；首启体验顺畅；v0.2 测序轨道和 C 克隆最小闭环不被发布打磨回退。

## MLP 后路线（P4–P8 + 克隆深化）

> C 已前置到 v0.3 前；v0.3 后继续做克隆/引物深化与 P4-P8。这些是**确定的产品路线，不是删除项**；但**当前只保留一行级目标，详细验收待进入各里程碑时再展开**（现在写死细颗粒验收属过早精确，且易被误读为已承诺范围）。完整描述见 [PRODUCT_NORTH_STAR.md](./PRODUCT_NORTH_STAR.md) §6“SnapGene+AI 超越层”。

- [ ] **克隆与引物深化**：在 C 的最小闭环基础上补 Gateway、TA/TOPO、图形化克隆历史、高级引物设计与更完整失败诊断。
- [ ] **P4 高级分析与设计**：CRISPR/gRNA、密码子优化/CAI、蛋白分析、BLAST/相似性、批量、质粒 diff、酶学深度（数据源须可授权可追溯）。
- [ ] **P5 AI 副驾**：BYO-Key/托管/离线三模式 + 可插拔 provider + 幻觉/隐私防线（AI 只提议，结论须经确定性引擎）。
- [ ] **P6 下单与厂商整合**：oligo/合成/测序下单前检查 + Plasmidsaurus 等结果回流（上传须二次确认）。
- [ ] **P7 本地优先协作**：共享包/审阅/变更记录 + 可选同步（显式开启、可关、隐私边界清楚）。
- [ ] **P8 Web 查看器与传播**：只读 Web 图谱 + 公开模板/教育/SEO（私有序列默认不上传）。

## 执行协议

1. 开发前先 `git init`（P-0.0）；此后**每完成一个任务（P-0.x / T-x）就提交一个独立、可回滚的 commit**，message 标明里程碑项与验证证据，不混入无关改动。
2. MLP 严格按 P-0 → v0.1 → v0.2 测序轨道 → C 克隆引擎前置 → v0.3；MLP 后按克隆深化 → P4 → P5 → P6 → P7 → P8。
3. T2 实现前必须确认 `STORAGE_DESIGN.md`（存储引擎已定 rusqlite）。
4. 涉及正确性的功能必须有 golden 测试。
5. 单个文件控制行数、保持一屏可读；仅在确有必要时才允许较长文件。
6. 克隆深化与 P4-P8 是明确产品路线，不是删除项；但不得绕过当前已批准的测序轨道、C 引擎和发布闸门。
