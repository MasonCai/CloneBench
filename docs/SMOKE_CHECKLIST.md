# SMOKE_CHECKLIST — CloneBench 无回归冒烟清单

> 用途：P-0 建立现有功能基线；Tauri 2 迁移和 v0.1 改造后重复执行。能自动化的项目后续迁入 `scripts/smoke.sh` 或 E2E。

## 记录格式

```text
Date:
Commit:
Platform:
Build command:
Tester:
Result: PASS / FAIL / PARTIAL
Evidence:
Notes:
```

## P-0 基线

### 启动

- [ ] `yarn dev` 可打开 Vite 页面。
- [ ] `tauri dev` 或等价命令可打开桌面窗口。
- [ ] 首屏无白屏、无阻断性控制台错误。

### 编辑器基础

- [ ] 打开示例质粒。
- [ ] 环形视图可见。
- [ ] 线性视图可见。
- [ ] 序列/行视图可滚动。
- [ ] 环/线切换后 selection 不崩。

### 注释与显示

- [ ] feature label 显示正常。
- [ ] ORF 显示开关正常。
- [ ] primer/part 显示开关正常。
- [ ] 搜索/Find 能定位序列片段。

### 限制酶与虚拟胶

- [ ] 打开 cutsite/restriction enzyme 工具。
- [ ] 默认限制酶表未打包；默认 cutsite 标签不显示且编辑器不崩。
- [ ] 自定义酶入口不崩；自定义酶可用于切点计算。
- [ ] digest/virtual gel 在有自定义/来源清楚的酶输入时能生成预期 UI。

### PCR 与比对

- [ ] PCR 工具可打开。
- [ ] Alignment 工具可打开。
- [ ] 导入 `.fasta`/`.gb` 到 alignment 的入口可用或明确报错。

### 版本历史

- [ ] version history 面板可打开。
- [ ] 修改序列后能看到可恢复记录，或记录当前 demo 限制。

### 导入导出

- [ ] 导入 GenBank。
- [ ] 导入 FASTA。
- [ ] 导入 `.dna` 入口存在；实际支持结果记录到 `docs/FORMAT_FIDELITY.md`。
- [ ] 导出 GenBank。
- [ ] 导出 FASTA。
- [ ] 导出 Teselagen JSON 或当前等价 JSON。
- [ ] 有损导出在 v0.1 后必须出现明确告警。

### 保存

- [ ] 当前 demo 保存行为记录清楚：是否只 toast、是否落盘。
- [ ] v0.1 后：新建序列 -> 保存 -> 关闭重开 -> 数据仍存在。
- [ ] v0.1 后：autosave 不覆盖错误版本。

### 主题与语言

- [ ] 明暗主题切换。
- [ ] 中文界面核心文案可见。
- [ ] 英文界面核心文案可见。

### 性能观察（阈值见 EXECUTION_PLAN §12）

- [ ] 普通质粒（<15kb）打开 < 1s 可交互。
- [ ] BAC 大序列 fixture（私有或来源/许可已记录到 `docs/compliance/DATA_SOURCES.md`）打开 < 3s 可交互。
- [ ] 库列表 ≥2000 质粒滚动流畅（虚拟化，~60fps）。
- [ ] 名称/标签搜索 < 200ms；序列片段搜索 < 200ms。

## Tauri 2 回归

- [ ] capabilities 权限最小化，未出现任意 fs/shell 权限。
- [ ] dialog save/open 可用。
- [ ] path API 可取 app data 目录。
- [x] macOS 启动正常。
- [ ] Windows CI build 正常。
- [x] macOS `.app` 在 Finder/运行时显示 CloneBench 质粒环图标，不显示 Tauri 默认图标。
- [ ] Windows `.exe`、任务栏与安装器显示同一 CloneBench 图标（CI 自动核对 `.exe` 内嵌 ICO，仍需 Windows 可视化确认）。
- [ ] 快捷键 Cmd(mac)↔Ctrl(win) 按平台映射正确。
- [ ] rusqlite/SQLite 原生二进制在 Windows 与 macOS 均加载成功。
- [ ] `.dna`/`.gb` 文件关联：双击打开可用或记录现状（v0.3 目标）。
- [ ] 干净 Windows 机器（无预装 WebView2）仍可启动（捆绑/引导器，v0.3 目标）。
- [ ] 安全存储（Keychain / Credential Manager / Secret Service）：仅 P5 BYO-Key 引入后适用，届时三平台各测一遍。

## v0.1 回归

- [x] 根路径进入 Library。
- [x] Library 空状态提供新建、导入、示例入口。
- [x] 新建空序列并保存。
- [ ] 导入 GenBank 保存入库。
- [ ] 搜索名称命中。
- [ ] 搜索序列片段命中。
- [ ] 标签筛选命中。
- [x] 文件夹移动后重启仍保留。
- [ ] 复制序列生成新 id。
- [ ] 删除进入可恢复状态或明确二次确认。
- [ ] 回收站：删除后在"回收站"可见；恢复回到库；彻底删除后不再出现。
- [ ] 版本历史：多次编辑保存后面板列出里程碑版本；选旧版本可恢复内容（恢复本身记为新版本）。
- [ ] 一键全库导出生成 zip/目录。
- [ ] 自动备份文件可见且可校验。
- [ ] 从备份恢复：改动后选历史备份"恢复" -> 库回到备份状态；当前数据已快照到 `recovery/`；损坏/未通过完整性校验的备份不可恢复。
- [ ] 地图导出（T4）：圆图与线图各导出 SVG、PNG、PDF；PNG 默认 DPI=300（可设 300–1200）；生成的文件非空，且在 PPT/Illustrator/Acrobat 打开——SVG/PDF 保持矢量可编辑、PNG 清晰无锯齿。
- [ ] FASTA 有损导出告警（T3）：对环状/带特征序列导出 FASTA 前弹确认，提示丢失环状/特征/引物；`*.embl` 导入被明确拒绝。
- [ ] 常见特征自动注释（T5）：对含 T7/M13 等位点的序列运行 Auto Annotate Features -> 弹出 CloneBench 常见特征匹配（覆盖正向、反向互补、环形跨原点），用户确认后注释写入且坐标/链向正确。
- [ ] 字体（T6）：序列/等宽文本用 Source Code Pro 渲染，无 Menlo/Monaco 缺失导致的回退错位；macOS 与 Windows 各核对一次。

## Run Log

### Run 2026-06-22 — P-0.6 基线（Tauri 2 迁移后）

- Date: 2026-06-22
- Commit: `7aae744`（P-0.5 后）
- Platform: macOS (darwin 25.3)；`yarn dev`（Vite）在 Chromium 预览中 —— **仅前端，未跑原生 Tauri 运行时**
- Tester: 自动化（Claude，browser preview + DOM 检查）
- Result: **PASS**（前端渲染 + 交互）；原生/Tauri 项 deferred

**PASS（已实测）**
- 启动：`#root` 挂载，无白屏；控制台仅 OVE 既有 React18/`key` 警告，无阻断错误、无 `@tauri-apps` 报错。
- 编辑器基础：Circular / Linear / Sequence Map 三视图渲染；点击 Linear Map 成功切换（179 个 `svg` 节点；环/线切换不崩）。
- 注释与显示：feature label 在环/线/序列视图均可见（araC/araD/CmR/GFPuv/pS8c-vector-backbone/启动子等）。
- 限制酶（历史视图层，RF-2 禁用默认酶表前）：环/线图上酶切位点标注可见（AatII/PvuII/BsaI/...）。
- 菜单/工具栏/状态栏：File/Edit/View/Tools/Help + 工具栏 + 状态栏（Editable/Circular/Length 5299 bp）齐全。
- 主题/语言：明暗 + 语言切换入口存在（右上角图标）。

**DEFERRED / 待实机（本轮未实测）**
- 酶切弹窗 / 虚拟胶 / PCR / Alignment / 版本历史面板：入口在 Tools 菜单，未逐一打开。
- 导入/导出真实文件、保存落盘：当前 demo 仅 toast（真持久化 = T2）；原生 save/dialog/fs 需 `cargo tauri dev` 实机。
- BAC 大序列性能：未测；未知来源 BAC 样例已移出仓库，需私有或来源清楚的 fixture 再测。
- Alignment：远程 `j5server` 外发路径已移除；本地 `biomsa.align` 适配由 `corepack yarn test` 覆盖。Vite+Browser 已打开 alignment 弹窗，并用 `pj5_00001` + `short-read` 创建本地 alignment；浏览器资源请求无 `j5server`/`alignment/run`/`teselagen.com`。
- 限制酶：RF-2 后默认酶表已禁用，后续 smoke 不应再期待默认 AatII/PvuII/BsaI 等 cutsite 标签；需用自定义或来源清楚的酶数据验证切点/虚拟胶。
- Tauri 2 回归段（capabilities/path/文件关联/WebView2/Windows）：需原生 `cargo tauri dev` 与 CI 实测。

**结论**：作为"无回归"基线 —— Tauri 2 迁移后前端渲染与交互与迁移前一致，无新增阻断回归。原生壳冒烟（保存/文件关联/WebView2/Windows）待团队实机按本清单逐项跑。

### Run 2026-06-23 — T2 原生壳启动与本地库句柄

- Date: 2026-06-23
- Commit: `6704e4f`
- Platform: macOS (darwin 25.3)；`corepack yarn tauri:dev`
- Tester: 自动化（Codex，terminal + macOS process evidence）
- Result: **PARTIAL**（原生进程与本地 SQLite 句柄通过；窗口视觉/控件树验证受当前辅助功能限制）

**PASS（已实测）**
- `corepack yarn tauri:dev` 成功启动 Vite + Tauri dev binary；终端显示 `target/debug/iBio-flow` 运行。
- `lsappinfo find name=iBio-flow` 返回 `ASN:...-"iBio-flow"`，macOS 已登记可见 app 进程。
- dev server 监听 `[::1]:1420`；`curl -g http://[::1]:1420/` 返回 `iBio flow` 标题、`#root` 和 `/src/main.tsx`。
- `lsof -p <iBio-flow pid>` 显示原生进程打开 `/Users/mason.cai/Library/Application Support/com.ibioflow.app/library.sqlite`、`library.sqlite-wal`、`library.sqlite-shm`，证明 Tauri 运行时能加载本地 app data SQLite/WAL。
- 自动化门禁同一提交通过：`corepack yarn verify`、`cargo test --locked --manifest-path src-tauri/Cargo.toml`、`git diff --check`。

**PARTIAL / 仍需实机**
- Computer Use 无法按 `iBio-flow` app 名读取窗口树（返回 `Invalid app: iBio-flow`），系统截屏路径也受当前 macOS 权限/显示接口限制；因此本轮没有把首屏视觉、按钮点击、关闭重开 UI 流程记为通过。
- T2 保存流仍需人工或可授权桌面环境补测：新建/导入 -> 保存 -> 关闭重开、folder move/root filter/search UI 重启保留、真实 dialog/fs 导入导出、崩溃恢复、Windows CI/WebView2/rusqlite 二进制。

### Run 2026-07-05 — T6 字体替换 macOS 前端 smoke

- Date: 2026-07-05
- Commit: `2a5b130`
- Platform: macOS (darwin 25.3, arm64)；`corepack yarn dev --host 127.0.0.1` + Chrome，前端 smoke
- Tester: 自动化（Codex，Chrome DOM/computed-style 检查）
- Result: **PASS**（macOS/Chrome 前端字体渲染）；Windows 显示 smoke 仍 deferred

**PASS（已实测）**
- 打开 `http://127.0.0.1:1420/#/editor/example?panel=enzymes`，OVE 编辑器和右侧 Enzymes 面板渲染。
- `document.fonts.check('12px "Source Code Pro"')` 返回 `true`，页面样式表包含 `Source Code Pro` `@font-face`。
- `.ve-monospace-font`、`.veCircularViewLabelText`、`.veRowView .ve-monospace-font`、`.ibf-sidepanel__enz-pos` 的 computed `font-family` 均为 `"Source Code Pro", ui-monospace, Consolas, "Liberation Mono", monospace`。
- 页面 DOM 与样式表扫描未出现 `Menlo`、`Monaco`、`SFMono-Regular`。
- 圆形图酶切标签可见（`veCircularViewLabelText` 19 个；示例含 HindIII/EcoRI/BamHI 等标签），未见因字体替换导致的空白或明显错位。

**DEFERRED / 待实机**
- Windows 字体渲染仍需在 Windows 构建或 Chrome/Edge 环境下按同一 T6 条目核对。

### Run 2026-07-07 — Enzymes map visibility + i18n Chrome smoke

- Date: 2026-07-07
- Commit: `4c63b5f` + 当前未提交的 editor UX/i18n 工作树（非发布干净树证据）
- Platform: macOS (darwin 25.3, arm64)；`corepack yarn dev --host 127.0.0.1` + Chrome
- Tester: 自动化（Codex，Chrome DOM/交互检查）
- Result: **PASS**（前端酶切图谱显示、shown/hidden 过滤、中英文面板文案）

**PASS（已实测）**
- 打开 `http://127.0.0.1:1420/#/editor/demo-puc19?panel=enzymes`，pUC19 示例图谱渲染，右侧 Enzymes 面板打开。
- 默认 `Common 6+ enzymes / 常用 6+ 酶` 列出 17 个图谱显示酶；圆图/线图 DOM 中可见 EcoRI、BamHI、HindIII、SapI 等 cut-site 标注。
- 点击“从图谱隐藏当前显示 (17)”后，OVE 图谱 cut-site 标注清空；侧栏切换到 hidden review，17 行均标记为“已从图谱隐藏”。
- 在所有当前显示酶已隐藏后切回“仅看图谱显示”，侧栏显示 0 行和空态文案，图谱没有回退重绘隐藏酶。
- 切换到 English 后，Enzymes tab、filter controls、summary、row status 均显示英文；面板文本扫描未发现中文残留。

**自动化/单元佐证**
- `node --test tests/analysis/enzymeMapPuc19.test.mjs tests/editor/sidePanelI18n.test.mjs` 通过（3 tests）。

**DEFERRED / 待干净树复测**
- 本次验证依赖当前未提交的 editor UX/i18n 工作树；相关变更完成独立提交后，需要在干净树上重复该 smoke。

### Run 2026-07-13 — T2 isolated native save/autosave/crash-reopen smoke

- Date: 2026-07-13
- Commit: `99fd062` + 本次 T2 first-save tab rekey 修复
- Platform: macOS (darwin 25.x, arm64)；`cargo tauri dev` + Computer Use
- Tester: 自动化（Codex，原生 Tauri 窗口 + 隔离 SQLite 只读核对）
- Result: **PARTIAL**（本轮覆盖的新建保存、autosave、强杀重启、序列搜索通过；完整 T2 仍受存储设计确认与剩余 GUI smoke 约束）

**隔离边界**
- 运行时通过 Tauri config override 使用 bundle id `com.ibioflow.smoke`，数据写入独立的 `Application Support/com.ibioflow.smoke/library.sqlite`，未触碰正式 `com.ibioflow.app` 用户库。
- 测试序列为本轮手写 30 bp 合成 DNA；不包含用户序列或外部 fixture。

**PASS（已实测）**
- 新建空白文档，在 OVE 序列视图插入 30 bp 后用 `Cmd+S` 保存；记录获得稳定 UUID 并进入隔离库。
- 首次保存原本会同时留下 dirty `/editor/new` 与已保存记录两个标签；本轮复现后修为 tab `rekey`。复测时新建→保存前后标签总数不增加，当前草稿原位变成已保存记录；Save As 仍保留源标签语义。
- 已保存记录尾部再插入 1 bp；等待 debounced autosave 后 dirty 标记消失，编辑器显示 31 bp。
- 随后直接终止 dev app 进程并以同一隔离 bundle id 重启；记录仍以 31 bp 打开，证明最近成功 autosave 在进程终止后保留。
- SQLite 只读核对显示该记录 `length(sequence)=31`、row `version=3`，`sequence_versions` 仍只有 create baseline 1 条；autosave 更新当前行但没有制造版本历史快照。
- 重启后回到 Library，用完整 31 bp 序列搜索，只返回该 31 bp 记录。

**DEFERRED / 仍需团队或后续实机**
- `STORAGE_DESIGN.md` 目前仅 rusqlite 引擎已确认，整体设计仍待团队确认，因此本轮不勾选 T2 完成。
- 文件夹创建/移动/筛选重启、回收站恢复、备份恢复、原生 open/save dialog 与正式 release CSP/fs runtime grant 本轮未重复；继续沿用清单待测状态。
- 正常窗口关闭与重新打开已由强制进程终止这一更严格路径覆盖数据保留，但退出前未保存草稿的产品策略仍需团队确认。

### Run 2026-07-13 — T2 isolated release bundle + folder persistence smoke

- Date: 2026-07-13
- Commit: `25ea00a` + 本次 release bundle 修复
- Platform: macOS (darwin 25.x, arm64)；unsigned release `.app` + Computer Use
- Tester: 自动化（Codex，隔离 Tauri bundle id + 原生窗口交互）
- Result: **PASS**（release 启动/路由、保存、文件夹移动与重启持久化）；备份恢复仍 deferred

**隔离边界**

- release smoke 使用 bundle id `com.ibioflow.smokerelease` 与产品名 `CloneBench Smoke Release`，未读取或写入正式 `com.ibioflow.app` 用户库。
- 测试数据仅包含文件夹 `Release smoke` 和本轮手写 36 bp 合成 DNA。

**发现并修复的发布阻断**

- 原始 release `.app` 白屏；HTML 和资源加载完成，但入口报错 `undefined is not an object (evaluating 'p.Component')`。
- 根因是自定义 `manualChunks` 强制拆分 React/Blueprint/Teselagen 后产生发布态初始化循环；路由级 lazy chunk 在 Tauri app protocol 下也无法可靠切换 Editor。
- 修复为 Tauri 相对资产基址 `base: "./"`，移除危险 vendor 手工分包，并让桌面工作区保持在 release entry graph。保留原 CSP 后复测通过。

**PASS（已实测）**

- unsigned release `.app` 从 `tauri://localhost#/library` 正常渲染 Library，无白屏；Editor 路由可进入并完整渲染 OVE。
- 创建文件夹 `Release smoke`；进入 Editor 插入 36 bp，`Cmd+S` 保存并获得稳定 UUID。
- 回到 Library 将记录从 Unfiled 移到 `Release smoke`，文件夹筛选显示 1 条 linear / 36 bp 记录。
- 终止 release 进程并重启同一隔离 app；文件夹、记录和 folder membership 全部保留，重新点击文件夹仍显示同一记录。
- 自动化门禁：724 tests、production build、TypeScript 与 ESLint 均通过；release `.app` 保留 CSP 打包成功。

**DEFERRED / 仍需后续实机**

- 回收站恢复、备份恢复、原生 open/save dialog、正式签名/公证包与 Windows 可视化启动未在本轮执行。
- 备份恢复属于破坏性数据替换，本轮未在没有单独确认的情况下触发。
- 移除不安全分包后主入口约 5.05 MB（gzip 1.60 MB）；桌面正确性已恢复，后续性能优化需以 release 原生 smoke 为门禁重新设计。

### Run 2026-07-13 — T7 packaged app icon smoke

- Date: 2026-07-13
- Commit: `4a9d391` + 本次 T7 图标修复
- Platform: macOS (darwin 26.3.1, arm64)；unsigned release `.app` + Finder + Computer Use
- Tester: 自动化（Codex，bundle resource 校验 + 原生 Finder/应用启动）
- Result: **PASS**（macOS `.app` 图标和运行时）；Windows 包内自动校验待 CI，Windows 可视化仍 deferred

**发现并修复的发布问题**

- `src-tauri/icons/*` 全部仍是 Tauri 黄/青默认模板；已有 release `.app/Contents/Resources/icon.icns` 与默认模板哈希完全一致。
- 旧 ICNS 只有单一 512px representation，旧 ICO 只有 16/32/128/256；不满足现代 macOS/Windows 小尺寸覆盖。
- 新增项目自有 `src-tauri/app-icon.svg` 母版，复用侧栏的环形质粒、feature arc 和 origin tick 语义；Tauri 2 CLI 统一生成 17 个桌面/Windows Store 资产，未提交无关 Android/iOS 输出。

**PASS（已实测）**

- `cargo tauri build --ci --no-sign --bundles app` 成功生成 `CloneBench.app`；包内 `icon.icns` 与仓库生成资产 SHA-256 一致，`CFBundleIconFile=icon.icns`。
- Finder 图标视图中，新 `CloneBench.app` 显示深青/赭色质粒环；同目录的旧隔离 `CloneBench Smoke Release.app` 仍显示 Tauri 黄/青图标，视觉对照明确。
- 原生启动新 `.app` 后 Library 正常渲染，无白屏；图标修复未影响 T2 release 启动路径。
- 快速回归覆盖 Tauri config 引用、PNG 尺寸、ICNS/ICO representation、默认模板哈希黑名单，以及 CI 的打包后图标步骤。

**DEFERRED / 环境边界**

- 本机完整 `targets=all` 在 DMG Finder 美化 AppleScript 阶段遇到 `AppleEvent timed out (-1712)`；`.app` 已在此前完成并通过图标/运行时验证。这是本机 Finder 自动化权限/超时，不是图标或二进制构建失败；macOS GitHub runner继续验证完整 DMG。
- Windows `.exe` 的内嵌 ICO由新增 CI 步骤自动阻断；Explorer、任务栏和安装器的人工视觉确认仍待 Windows 实机。

### Run 2026-07-14 — T2 recycle bin and backup recovery smoke

- Date: 2026-07-14
- Commit: 本次 T2 永久删除保护修复
- Platform: macOS (arm64)；isolated unsigned release `.app` + Computer Use
- Tester: 自动化（Codex，隔离 Tauri bundle id + 原生窗口交互 + Rust tests）
- Result: **PASS**（回收站恢复、备份创建、损坏备份拒绝、后端有效备份恢复）

**隔离边界**

- release smoke 使用 bundle id `com.ibioflow.smokerecovery` 与产品名 `CloneBench T2 Recovery Smoke`，未读取或写入正式 `com.ibioflow.app` 用户库。
- 测试数据仅包含本轮手写 42 bp 合成 DNA；备份、损坏样本和 SQLite 状态变更均限制在隔离数据目录。

**发现并修复的功能问题**

- Rust `delete_sequence(..., hard=true)` 原本允许活跃记录绕过回收站直接永久删除；即使 UI 只在回收站提供此操作，陈旧或伪造 IPC 仍可能造成不可恢复的数据丢失。
- 永久删除现在只接受已经软删除的记录；对活跃记录返回 validation error，并增加定向回归测试。
- Library 和 Editor 的中英文普通删除文案改为“移到回收站 / Move to Trash”，明确该操作可恢复，和“永久删除”区分。

**PASS（已实测）**

- 从原生 Library 创建有效 SQLite 备份；隔离目录生成 `library-2026-07-14T01-42-24-944321Z.sqlite`。
- 将合成记录置入回收站后，原生 Trash 显示该记录；点击 Restore 后记录回到 Library，Trash 清空。
- 原生恢复对话框识别手写损坏的 `corrupt-smoke.sqlite`，显示完整性错误并禁用 Restore。
- Rust backup/restore 测试覆盖有效恢复、损坏备份拒绝和较新 schema 拒绝；library 测试覆盖回收站列表、恢复、清除和新增的活跃记录永久删除保护。
- 2,000 条合成记录下，名称搜索约 30–32 ms，子序列搜索约 58–61 ms，满足当前 smoke 预算。

**DEFERRED / 操作边界**

- 原生 UI 的有效备份 Restore 会覆盖当前隔离库并删除备份后创建的重复记录，属于需要操作时确认的破坏性动作，本轮未点击；同一恢复路径的 Rust 有效恢复测试已通过。

### Run 2026-07-15 — Phase 3 isolated managed-data lifecycle smoke

- Date: 2026-07-15
- Commit: `260c12b` + 本次错误展示与存储耗尽回归修复
- Platform: macOS (arm64)；isolated unsigned release `.app` + Computer Use
- Tester: 自动化（Codex，隔离 Tauri bundle id + 原生窗口交互 + Rust 故障注入）
- Result: **PASS**（托管导入、长文件取消、完整备份/恢复、恢复前快照、强杀重启持久化）

**隔离边界**

- 使用 bundle id `com.ibioflow.smokephase3` 与产品名 `CloneBench Phase 3 Smoke`；数据仅写入
  `Application Support/com.ibioflow.smokephase3`，未读取或修改正式 `com.ibioflow.app` 用户库。
- 输入为仓库合成 `clean.ab1` 和 2 GB 稀疏 FASTQ 取消夹具；没有使用用户序列。完整备份写入单独的
  `Documents/CloneBench Phase 3 Backups` 目录。

**PASS（已实测）**

- 原生“导入批次”选择合成 AB1 后，数据页显示 1 个批次、1 个托管对象、6.7 KB 对象空间和 0 个
  staging 文件；批次详情识别文件为 `AB1 · Raw read`。
- 创建完整数据备份后，重复导入同一 AB1 形成第二个批次且复用既有对象；恢复备份后批次从 2 个回到
  1 个，对象仍可读，并在隔离数据目录下生成包含数据库与对象的恢复前完整快照。
- 终止应用进程并以相同 bundle id 重启；恢复后的批次、托管文件和对象统计保持不变。
- 导入 2 GB 稀疏 FASTQ 时点击“取消导入”；结果批次标记为 `Incomplete`，0 文件、0 B，界面明确提示
  已取消，存储统计保持 1 个对象且 staging 文件为 0。
- 为避免故意填满用户仅剩约 20 GiB 的磁盘，磁盘满场景使用 Rust 受控 ENOSPC 故障注入：写入在首个
  1 MiB 块后失败，断言返回 I/O 错误、staging 清零且对象目录没有新增提交。

**发现并修复**

- 原生恢复选择了不含 manifest 的父目录时，Tauri 的结构化错误曾显示为 `[object Object]`；数据页现
  优先提取 `{ kind, message }` 的 `message`，所有数据网盘操作共用同一错误规范化路径。
- 新增磁盘写失败回归测试，与既有取消测试共同覆盖“失败不留下 staging、不提交半对象”的安全边界。

**仍属平台发布验证**

- Windows 原生文件选择器、路径权限与可视化启动仍待 Windows 实机；不影响本次 macOS 本地数据闭环。
