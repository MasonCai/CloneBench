# 待办任务（TODO backlog）

> 跨会话的待办清单。每项标注**状态**：🟢 可立即推进 / 🟡 需先决策 / 🔴 外部阻塞（需授权/证书/实机/法务）。
> 里程碑硬顺序见 [MILESTONE.md](./MILESTONE.md)：P-0 → v0.1 → v0.2 测序轨道 → C 克隆引擎前置 → v0.3 → 克隆深化/P4…P8。验收口径以 MILESTONE 为准。

## v0.2 测序验证轨道（引擎已代码完整，下列为收尾）

- 🔴 **真实样例回归** — 把授权的 Plasmidsaurus `.gbk` / Sanger / 纳米孔样例放入 `tests/corpus/fixtures/`，套用现有 `tests/corpus/sequencingVerdict.test.mjs` 的同一断言，验证真实错误谱下回归错判率仍为 0。当前已有 16 个**合成** golden 场景把关（`clone-pass-001` 等真实样例见 [tests/corpus/MANIFEST.md](../tests/corpus/MANIFEST.md)）。*阻塞：缺授权 corpus。*
- 🔴 **真 `.ab1` 往返** — `parseSequencingFile` 的 `.ab1` 分派已实现并已测（malformed 拒绝），但真实彩谱解析需要一个真 `.ab1` 二进制 fixture 才能端到端测。*阻塞：缺 fixture。*
- 🟡 **纳米孔质量容忍 / 共识模型** — 当前判定是保守精确匹配（任一 indel → variant → FAIL），对带测序错误的纳米孔 read 会误判。引入 Phred 质量（`.ab1` qualNums 已透传）或错误率阈值 + 多 read 共识。*需先拍板设计（会改判定语义），且缺真实数据校验生物正确性。*

## 验证轨道便捷性（本轮美化已落地，下列为增强）

- 🟢 **从库选参考** — 用户的设计往往已在本地库中；在测序轨道入口加“从库选择参考”（`isTauri()` 守卫 + `src/services/tauri/libraryClient.ts` 的 list/get），桌面态直接读序列字节，免去找文件。
- 🟢 **编辑器“验证当前序列”入口** — 在编辑器工具栏或右侧 dock 加一个动作，把当前打开的序列作为参考并打开测序轨道；不再把独立 `/verify` 作为主体验。
- 🟡 **UI 渲染回归测试固化** — 本轮用一次性 esbuild + `react-dom/server` SSR 冒烟验证了组件渲染；可将其固化为提交测试（需把 esbuild/TSX 渲染接入 `node --test` 流程，权衡新增依赖）。
- 🔴 **浏览器内/原生视觉回归 + 暗色模式实机核对** — 已写 `.bp3-dark` 样式与响应式，但本沙箱无法启动 dev server（`process.cwd()` EPERM，见 [记忆 preview-server-cannot-start]）。需真实 preview/桌面会话；本轮已用 Chrome MCP 对 `vite preview` 构建产物核对 PASS/FAIL/blocked 三态。

## v0.3 公开发布（里程碑顺序，待 v0.2 真样验收与 C 最小闭环后开始）

- 🔴 **T10 签名、公证、更新** — macOS Developer ID + notarization；Windows Authenticode；Tauri updater 签名与更新清单；干净 Windows 机器 WebView2 引导。*需 Apple/Windows 证书 + 实机。*
- 🔴 **T11 合规闸门** — NOTICES、第三方许可证、数据来源清单（`docs/compliance/DATA_SOURCES.md`）；默认酶集来源核清或替换；REBASE/GPL 边界法律复核。*需团队法务。*
- 🔴 **T12 上线打磨** — 首启引导、空状态、帮助；遥测脱敏（不含序列）；性能预算（BAC 打开 <3s、≥2000 质粒列表流畅、搜索 <200ms，见 [EXECUTION_PLAN.md](./EXECUTION_PLAN.md) §12）；`.dna/.gb` 双击关联。*需 preview/实机测性能与体验。*

## 克隆引擎(C)前置 follow-up

- 🟢 **A3 verify 归位编辑器轨道** — 可行性 spike 已完成并给出 GO（见 [A3_VERIFY_TRACK_SPIKE.md](./A3_VERIFY_TRACK_SPIKE.md)）。下一步:先写纯 adapter `src/features/sequencing/sequencingToAlignmentTracks.js`（T9 verdict → OVE `AlignmentView` 的带 gap alignmentTracks）+ 对 16 场景语料的 golden;再接编辑器动作 + `upsertAlignmentRun()` + 判定 banner;最后退役 `/verify` 页/路由、迁移可复用的 `verify.*` 键、旧 URL 重定向。
- 🟡 **酶扫描器富返回值** — 现有自建酶库 `src/features/enzymes/`(42 酶 + `findCutSites` 返回 top 链切点扁平列表)是 C 前置基座,已 golden + 合规登记(`self-built-enzymes-v0.1`)。当 C 克隆引擎进入设计时,`findCutSites` 需扩展为返回富 site 对象(识别起点 / topCut / bottomCut / strand / overhang)以支撑片段与末端计算;届时扩展现有模块,不再另起平行实现。

## 已知环境约束

- 本开发沙箱**无法启动 dev/preview server**（任何被 spawn 的 server 进程 `process.cwd()` 抛 EPERM，与 corepack 无关）。UI 验证改用：`yarn check-types` + `yarn lint` + `yarn build` + esbuild/SSR 渲染冒烟；可视化用 Chrome MCP 指向 `vite preview` 的构建产物。
