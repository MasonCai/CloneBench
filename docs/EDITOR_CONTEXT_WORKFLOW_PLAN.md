# CloneBench 编辑器上下文与科研工作流优化计划

> 状态：T9-A、T9-B、T9-C、T9-D 与 C 阶段产品验收补充均已完成
> 创建日期：2026-07-10
> 适用范围：Library、Editor、Tools、Sequencing Results，以及它们之间的上下文切换
> 当前执行位置：计划内反馈项已关闭；进入发布前真实样本验证与人工法务复核
> 本文不改变 `PRODUCT_NORTH_STAR.md` 与 `MILESTONE.md` 的顺序；若冲突，以前者为准。

## 1. 为什么需要这份计划

CloneBench 已具备资料库、质粒图谱、序列视图、分析侧栏、工具目录、结果轨道和测序峰图等主要产品骨架，但这些能力还没有完全共享同一个“当前科研对象”。Chrome 实测已经发现：

1. 从 pET-28a(+) 进入 Tools，再打开 ORF，应用会进入 `/editor/example?panel=orfs`，静默把当前质粒换成 pUC19。
2. 在 pUC19 运行测序验证后，不离开 Editor 组件直接切换到 pET-28a(+)；顶部已经显示 5,369 bp 的 pET-28a(+)，底部仍保留 2,686 bp 参考、41% 覆盖度、SNV 1051 和 Read 2/2 的旧结果。
3. 从 `?tool=analyze.codon-usage` 切到 `?panel=verify` 时，右侧“验证”标签可显示为选中，但内容仍是密码子使用工具。
4. 密码子使用等工具接收整条当前序列，却没有明确说明或支持“整条质粒 / 当前选区 / 当前 CDS / 链方向”的输入范围。
5. 在 1400×900 逻辑窗口下，打开大型工具工作区后，Editor 主体宽 1,336 px，其中工具工作区占 588 px，OVE 只剩 748 px；环图和序列图约各 374 px，不能同时保持舒适可读。

这些问题会使“功能已经接入”与“用户在正确分子对象上得到可信结果”脱节。对科研软件而言，上下文错配比缺少一个工具更严重，因此必须先于新增功能数量处理。

## 2. 与现有文档的关系

本计划只负责跨模块执行顺序，不复制专项规格：

- 产品目标与路线：[`PRODUCT_NORTH_STAR.md`](./PRODUCT_NORTH_STAR.md)
- 里程碑与验收：[`MILESTONE.md`](./MILESTONE.md)
- 工程顺序与边界：[`EXECUTION_PLAN.md`](./EXECUTION_PLAN.md)
- SnapGene 熟悉度与差异化布局：[`UX_LAYOUT_STRATEGY.md`](./UX_LAYOUT_STRATEGY.md)
- 工具分类、结果结构和合规：[`TOOLS_WORKBENCH_SPEC.md`](./TOOLS_WORKBENCH_SPEC.md)
- 当前 UX 问题台账：[`UX_ISSUES.md`](./UX_ISSUES.md)
- 持久验证证据：[`VERIFICATION_RECORDS_DESIGN.md`](./VERIFICATION_RECORDS_DESIGN.md)
- C 克隆引擎设计：[`C_CLONING_ENGINE.md`](./C_CLONING_ENGINE.md)
- 存储约束：[`STORAGE_DESIGN.md`](./STORAGE_DESIGN.md)

专项文档的职责保持不变；本计划把它们组织为可逐项交付的用户工作流。

## 3. 设计原则

### 3.1 科研上下文必须是一级产品对象

任何工具、轨道、证据和导出都必须绑定到一个明确的文档上下文：

```ts
type EditorDocumentContext = {
  sequenceId: string;
  sequenceVersion: number | null;
  sequenceChecksum: string;
  name: string;
  length: number;
  circular: boolean;
  selection: null | {
    start: number;
    end: number;
    strand: 1 | -1 | 0;
    featureId?: string;
  };
};
```

浏览器示例没有数据库版本时，也必须使用稳定的示例 ID 和序列 checksum，不能退化为全局 `example` 上下文。

### 3.2 工具运行必须声明输入范围

工具调用上下文至少包括：

```ts
type ToolRunContext = {
  toolId: string;
  document: EditorDocumentContext;
  inputScope: "whole_sequence" | "selection" | "feature" | "manual";
  inputRange?: { start: number; end: number; strand: 1 | -1 | 0 };
  parameters: Record<string, unknown>;
};
```

界面不能只写“使用当前图谱”；必须显示实际名称、版本、拓扑和输入范围。

### 3.3 结果不是临时装饰层，而是有来源的科研产物

所有可展示结果应收敛到 `TOOLS_WORKBENCH_SPEC.md` 的统一结果结构，并补足文档绑定：

```ts
type EditorResultArtifact = {
  id: string;
  toolId: string;
  documentId: string;
  sequenceVersion: number | null;
  sequenceChecksum: string;
  inputScope: string;
  createdAt: string;
  parameters: Record<string, unknown>;
  tracks: unknown[];
  sequenceArtifacts: unknown[];
  warnings: string[];
  stale: boolean;
};
```

硬规则：

- `documentId` 或 checksum 不匹配时禁止把结果画到当前图谱。
- 当前序列修改后，旧结果必须变为“基于旧版本 / 已过期”，不能继续伪装为当前结论。
- 切换文档时，要么恢复该文档自己的结果，要么清空；不得保留上一文档结果。
- PASS、FAIL、覆盖度、变异和克隆产物必须能追溯到输入版本与参数。

### 3.4 路由是工作区状态的单一真源

URL 决定当前文档与主要工作区；组件本地 state 只保存尚未提交的表单输入、折叠状态等临时状态。

- `?panel=verify` 必须显示 Verify panel。
- `?tool=...` 必须显示对应工具工作区。
- 浏览器前进/后退必须得到与 URL 一致的内容。
- 切换 `id` 时必须关闭或重新装载文档级工作区。

### 3.5 不重写 OVE

所有改动继续放在 `src/pages/Editor`、`src/features/*` 和适配层；仅在必要兼容点触碰 `src/view/`，不改变现有 Redux/OVE 主数据流。

## 4. 优先级与执行顺序

```text
T9-A 上下文隔离与路由安全（发布阻断）
→ T9-B 工具输入范围与结果来源
→ T9-C 布局聚焦模式与多文档切换
→ T9-D 验证记录与真实数据体验
→ C1/C2/C3 克隆闭环接入同一上下文模型
→ v0.3 发布打磨
→ P4-P8 SnapGene+AI 超越层
```

每个阶段应拆成独立、可回滚提交，不能把全部 UI 重做成一个大提交。

## 5. T9-A：上下文隔离与路由安全

优先级：P0，正式发布阻断。

### 5.1 工作项

- [x] Tools 页保留来源文档 ID；从 Editor 进入 Tools 时携带 `fromRecordId`，返回时调用 `editorToolRoute(toolId, recordId)`，不得使用默认 `example`。
- [x] Tools 页顶部显示“当前图谱：名称 · 长度 · 环/线”，没有来源文档时明确显示“未绑定图谱”，并在启动图谱工具前要求选择文档。
- [x] Editor 的 `id` 变化时同步清理或恢复以下状态：
  - `verifyResult`
  - sequencing alignment
  - `toolResultTracks`
  - `dockedTool`
  - 当前 tool/panel query 对应的本地状态
  - 与旧序列相关的 selection/preview layer
- [x] 在 `showAlignment`、结果轨道发布和渲染前校验 document ID、长度与 checksum。
- [x] 统一 query → local state 的同步函数；`panel` 与 `tool` 同时出现时使用明确、测试固定的优先级。
- [x] 切换侧栏 tab 时关闭当前工具工作区；浏览器 back/forward 使用相同规则。
- [x] 对错配结果显示阻断提示，不静默降级，不把旧结果自动套到新质粒。

### 5.2 自动化验收

- [x] pUC19 运行验证 → 切换 pET-28a(+)：不显示 pUC19 verdict、coverage、SNV、峰图或轨道。
- [x] pET-28a(+) → Tools → ORF：返回 `/editor/demo-pet28a?panel=orfs`，名称和长度不变。
- [x] `?tool=analyze.codon-usage` → 浏览器后退到 `?panel=verify`：选中标签与内容均为 Verify。
- [x] 人工构造 checksum 不匹配的 result artifact：拒绝渲染并显示 stale/mismatch 状态。
- [x] 同一文档在 panel/tool 间切换不清除该文档的有效、未过期结果。
- [x] 文档 A、文档 B 各自结果互不污染。

### 5.3 Chrome 验收

1. 打开 pUC19，载入验证示例，确认 FAIL、41%、SNV 1051 和两条峰图。
2. 不经过 Library，直接切换到 pET-28a(+)。
3. 确认旧 VerifyPanel 消失，地图与序列无旧 SNV/coverage layer。
4. 从 pET-28a(+) 打开 Tools，再打开 ORF，确认仍是 pET-28a(+)。
5. 用浏览器前进/后退依次测试 Analysis、Verify、Codon Usage，确认 URL、tab、标题和内容一致。
6. 在验证结果存在时修改当前分子的序列或拓扑，确认结果标记为 stale、旧轨道停止绘制；恢复原上下文后结果与 alignment 可恢复。
7. 直接打开未绑定来源的 Tools，确认顶部显示“未绑定图谱”，图谱联动工具只允许“选择图谱”，不得回退到示例质粒。
8. 从 pET-28a(+) 进入 Tools，确认显示名称、5,369 bp 与环状；打开 ORF 后仍返回 pET-28a(+)。验证结果存在时切换 Analysis、克隆计划与 Verify，确认 reads、verdict、轨道和证据均保留。

### 5.4 2026-07-10 实施记录

本分片完成了 Editor 文档切换清理、Tools 来源文档路由、query 驱动的 panel/tool 状态同步，以及异步 alignment 的文档 ID/长度保护。`SidePanel` 以文档 ID 重新挂载，避免 Verify 局部状态跨质粒残留。

验证证据：

- 自动化：新增 T9-A 路由与上下文 wiring 回归；全量测试 652/652 通过，TypeScript、目标 ESLint 和生产构建通过。
- Chrome：pUC19 示例的 FAIL、41% coverage、SNV 1051 和两条峰图在切换 pET-28a(+) 后全部消失。
- Chrome：`pET-28a(+) → Tools → ORF` 返回 `/editor/demo-pet28a?panel=orfs`，仍显示 pET-28a(+) 与 5,369 bp。
- Chrome：Codon Usage、Verify 间前进/后退时，URL、选中 tab、标题和内容保持一致。

### 5.5 2026-07-10 checksum 与 stale 生命周期分片

本分片新增本地、同步、确定性的序列 SHA-256，并把 document ID、序列长度、checksum 与拓扑绑定到测序验证结果和图谱结果轨道。相同文档被编辑后，旧结果保留为可审阅证据但标记“已过期”，不再覆盖当前图谱或序列；其他文档的结果标记为“结果不匹配”。两种状态均禁用旧轨道显隐操作并提示重新运行。若用户把序列与拓扑恢复到结果生成时的精确上下文，alignment 和轨道会自动恢复。

验证证据：

- 自动化：新增 checksum 已知向量、等长 1 bp 编辑、文档错配、长度/拓扑变化、ID rebind 和结果轨道上下文测试；全量测试 657/657 通过。
- 静态检查：TypeScript 与本分片目标 ESLint 通过；生产构建通过。
- Chrome：pUC19 载入验证示例后，切换环状为线性，3 条结果轨道均显示“已过期”，显隐按钮禁用，图谱不再绘制旧 coverage/SNV；41% coverage、SNV 和 read 证据仍可回看。
- Chrome：恢复环状后，“已过期”状态消失，FAIL verdict、coverage 轨道与 alignment/峰图证据自动恢复。

本分片结束时仍未完成 Tools 页统一 Context Header、同一文档在 panel/tool 切换时的结果保留验收，以及文档 A/B 各自结果的可恢复工作区；前两项已在下一分片关闭。

### 5.6 2026-07-10 Tools 图谱上下文与同文档状态保留分片

本分片移除了 `editorToolRoute` 和 Tools 页面中隐式回退到 `example` 的行为。Tools 现在始终显示图谱上下文条：已绑定时展示名称、长度、环/线与本地记录版本；未绑定或来源失效时明确提示，并把图谱联动工具的动作改为“选择图谱”。独立计算工具仍可直接运行，不被图谱绑定阻断。

Verify 侧栏在 Analysis、工具 dock 与 Verify 之间切换时保持挂载，read 文件、运行参数和判定摘要不会因为视图切换丢失；Editor 持有的有效验证结果也会回填侧栏。stale/mismatch 结果不会作为当前判定回填。

验证证据：

- 自动化：新增未绑定/加载/来源失效/已绑定状态、双语文案和禁止 `example` fallback 的回归；同文档 Verify 结果回填与常驻挂载加入 wiring 检查。
- Chrome：无来源 Tools 显示“No map linked / Map required”，点击唯一上下文按钮进入 Library；不存在的来源显示“Source map unavailable”，没有 pUC19 fallback。
- Chrome：`demo-pet28a → Tools` 显示 pET-28a(+)、5,369 bp、circular；打开 ORF 返回 `/editor/demo-pet28a?panel=orfs`。
- Chrome：pUC19 验证后依次进入 Analysis、Cloning plan、Verify，两个 read 文件、FAIL、41% coverage、3 条轨道、底部峰图证据和可重新运行状态全部保留。

本分片结束时仍未完成文档 A/B 各自结果的可恢复工作区；该项已在下一分片关闭。

### 5.7 2026-07-10 多文档结果工作区分片

本分片为每个稳定 document ID 增加容量上限为 8 的会话内 LRU 结果工作区，保存验证 artifact 与图谱结果轨道。缓存只存在于应用进程内，不写入 localStorage、sessionStorage、URL、日志或遥测；应用重启后的持久验证仍由 T9-D 管理。`new` 和 `import` 等不稳定 ID 不进入缓存，自创建文档完成后结果上下文会安全 rebind 到真实 ID。

Editor 在离开文档、经过 Library/Tools 导航或组件卸载时保存当前结果工作区；重新打开同一文档后先恢复其 artifact，再由 document ID、length、checksum 与 topology 校验决定是否绘制。有效结果恢复 alignment、峰图与轨道，旧版本结果继续按 stale 规则阻断，不会因为缓存而绕过上下文检查。

验证证据：

- 自动化：新增 A/B 隔离、空工作区移除、防御性数组复制与 LRU 淘汰测试；Editor wiring 覆盖卸载保存、按 ID 加载和禁止持久浏览器存储；全量测试 665/665 通过。
- Chrome：pUC19 生成 41% coverage、SNV 1051、3 条轨道；经 Library 打开 pET-28a(+) 时不出现任何 pUC19 证据。
- Chrome：pET-28a(+) 独立生成 11% coverage、SNV 251、2 条轨道；返回 pUC19 后恢复原 41% / SNV 1051 / 3 轨道且无 pET 证据。
- Chrome：再次返回 pET-28a(+) 后恢复 11% / SNV 251 / 2 轨道，alignment 与两条峰图证据同步恢复，且无 pUC19 证据。

至此 T9-A 的来源路由、文档切换清理/恢复、checksum/stale 生命周期、Tools 未绑定阻断、panel/tool 状态保留和 A/B 结果隔离均完成。下一执行位置为 T9-B，不在本阶段提前实现持久验证记录。

## 6. T9-B：工具输入范围与结果来源

优先级：P0/P1。上下文安全完成后立即实施。

### 6.1 工具输入范围默认值

| 工具类型                 | 默认输入                           | 规则                                                    |
| ------------------------ | ---------------------------------- | ------------------------------------------------------- |
| 序列总览、GC、限制酶扫描 | 整条当前序列                       | 显示拓扑；环状状态继承图谱，不硬编码                    |
| 密码子使用               | 当前 CDS，其次合法选区             | 没有 CDS/合法选区时不得默认统计整条质粒并给出“正常”结论 |
| DNA 翻译                 | 当前 CDS或选区                     | 显示链方向与 reading frame                              |
| 蛋白属性                 | 已翻译蛋白或显式蛋白输入           | DNA 输入只提示引导，不计算假蛋白结果                    |
| 引物设计                 | 当前选区/特征作为 target           | 显示 target 坐标、链和模板版本                          |
| PCR 模拟                 | 当前质粒 + 当前引物                | 环状状态继承图谱；产物回投地图                          |
| Digest / Virtual Gel     | 整条当前分子                       | 环状状态继承图谱；片段和必须等于模板长度                |
| 克隆                     | 用户明确选择的 vector/insert/parts | 每个输入显示来源文档与版本                              |
| 测序验证                 | 当前打开设计的精确版本             | reads 可替换，参考不可在后台静默切换                    |

### 6.2 工作项

- [x] 为单一图谱输入工具增加统一的 Context Header；Clone 多输入使用独立协议。
- [x] Context Header 支持“整条 / 选区 / 当前特征 / 手动输入”，只显示工具允许的范围。
- [x] 合法选区存在时，工具按照上表决定自动采用还是仅推荐，不能无提示忽略。
- [x] 每个工具声明 `allowedInputScopes`、`defaultInputScope` 和 `outputKinds`。
- [x] 运行后保存实际输入范围和参数，而不是只保存结果值。
- [x] 能回投图谱的结果统一进入 Result Tray；数值工具保留在 dock，但仍显示来源上下文。
- [x] 轨道行显示工具名、范围、结果状态和 stale 状态；详情可查看版本、参数和时间。
- [x] 当前序列编辑后标记结果 stale；用户可一键重跑、保留旧证据或移除。

### 6.3 验收

- [x] 选择一个 CDS 后打开 Codon Usage，默认只统计该 CDS，并显示其坐标与链。
- [x] 未选择 CDS 时打开 Codon Usage，界面要求选择输入范围，不悄悄统计整条非编码质粒。
- [x] 选择跨原点区域后，支持该范围的工具能正确读取；不支持的工具明确阻断。
- [x] Digest、PCR 和 Verify 默认拓扑与当前图谱一致。
- [x] 工具结果点击后，环图和序列图定位到同一坐标。
- [x] 修改模板 1 bp 后，旧验证/引物/克隆结果显示“基于旧版本”（Clone product 的 construction history 固定来源 checksum、文档版本与坐标；后续编辑不会把来源静默改绑到新版本）。

### 6.4 2026-07-10 输入范围契约与 Analysis Context Header 分片

本分片为全部 catalog tool 增加 `allowedInputScopes`、`defaultInputScope` 和 `outputKinds`，并由 validator 强制检查合法范围、默认值归属和非空输出类型。首个 UI 接入面是 Analysis 工具 dock：统一 Context Header 显示来源图谱、长度、拓扑、实际输入范围和坐标；“整条图谱 / 当前选区 / 手动输入”只按当前工具允许范围出现。

新增 0-based inclusive 选区提取适配器，覆盖线性范围、环状跨原点范围和非法坐标阻断。Editor 订阅 OVE selection layer，把当前文档与选区实时传给工具；非手动输入的文本框只读，避免用户误以为编辑的是原始图谱。

Codon Usage 与 Translate DNA 当前只允许“当前选区 / 手动输入”。没有选区时默认空的手动输入，并明确提示选择 CDS/范围或手动粘贴目标编码序列；不再把整条质粒静默作为编码序列。其他已接入分析工具根据契约在整条图谱、选区和手动输入间切换。

验证证据：

- 自动化：新增线性选区、环状跨原点、非法范围、默认 scope fallback、catalog contract 和双语 wiring 测试。
- Chrome：无选区打开 Codon Usage，仅显示禁用的 Selection 与空 Manual，结果为 0 codons，并明确说明不会自动使用整条质粒。
- Chrome：在 pUC19 选择 MCS 396–452 后打开 Codon Usage，Context Header 显示 Selection、57 bp；输入为精确 57 nt，结果为 19 codons、GC3 63.2%。
- Chrome：同一选区切换 Sequence Overview 后默认恢复 Whole map，显示完整 2,686 bp，证明默认范围由工具契约决定，而非全局硬编码。

仍未完成：CDS feature/链方向语义、其他工具 dialog 的统一 Context Header、运行参数与实际 input scope 写入 result artifact，以及 Result Tray 来源详情。因此 T9-B 尚未整体完成。

### 6.5 2026-07-10 CDS 特征、链方向与阅读框分片

本分片把 Feature 从只用于图谱展示的注释升级为 Analysis 工具可消费的明确输入范围。Codon Usage 与 DNA Translate 的默认范围改为“当前 CDS，其次当前选区，再次手动输入”；只有与 OVE selection 精确匹配的 CDS 才能启用 Feature，坐标相同但元数据不足且存在歧义时不猜测，非 CDS 特征安全回退到 Selection。

新增 Feature 输入适配器，沿用 0-based inclusive 与环状跨原点提取规则。反向链 Feature 会在进入分析工具前转换为生物学意义上的 coding 5'→3' 序列；`codon_start` 被归一化为内部 0-based frame，并在 Context Header 中显示为带链方向的阅读框。Feature 范围下阅读框继承注释并锁定，避免用户无意间把注释语义与计算参数拆开；普通 Selection 仍保留六框翻译和可编辑 frame。

验证证据：

- 自动化：新增精确 Feature 解析、重叠歧义拒绝、反向链 reverse complement、反向跨原点 CDS、`codon_start` 继承，以及 Analysis wiring 测试；本分片定向测试 28/28 通过。
- Chrome：pUC19 AmpR（CDS，1626–2486，反向链）自动进入 Feature，Context Header 显示 − 链、阅读框 −1、861 bp；Codon Usage 得到 287 codons，DNA Translate 只展示 biological coding row（− / −1），不再误导为六个等价结果。
- Chrome：切换到 MCS（misc_feature，396–452）后自动回退 Selection，显示 57 bp 并得到 19 codons；不会把非 CDS 注释冒充编码特征。

仍未完成：把统一 Context Header 扩展到 Primer、Digest、PCR、Clone 和 Verify 等 dialog；把实际 input scope、Feature 标识、链、frame 与运行参数写入 result artifact；完善 Result Tray 来源详情与 stale 生命周期。因此 T9-B 尚未整体完成，下一片优先做“结果来源可追溯”，再扩展其余 dialog。

### 6.6 2026-07-10 结果来源与参数可追溯分片

本分片新增 sequence-free `ToolRunProvenance` 协议，结果只保存工具 ID、实际 input scope、输入长度/范围、Feature 标识、链、frame、结构化参数、文档名称/版本与计算时间；不复制输入序列。现有 `DocumentContext` checksum 继续负责绑定精确碱基、长度与拓扑，避免 provenance 成为第二份序列存储或泄漏路径。

Analysis 的实时结果新增可折叠“结果依据”，展示当前计算实际使用的范围、来源、Feature、坐标、链/阅读框、参数与时间。CDS 模式不再重复暴露内部 0-based frame，只显示符合用户习惯的带链阅读框。数值分析仍留在 dock，不为了“留痕”制造无意义的图谱轨道。

Result Tray 轨道新增来源详情按钮；展开后可复核工具、实际输入、来源质粒/版本、拓扑、参数、时间和 checksum 短指纹。Sequencing Verify、Digest、Enzyme Tools/Virtual Gel、PCR/Primer 图谱回投均开始写入结构化 provenance；旧轨道没有 provenance 时仍能显示 document ID、拓扑和 checksum，不破坏已有会话缓存。stale/mismatch 继续由 checksum/topology 协议判断，详情可回看但旧轨道不能重新显示到图谱。

验证证据：

- 自动化：新增 Feature/selection/whole/manual provenance 规范化、安全参数白名单、无序列快照、非法 scope/长度拒绝、轨道 provenance 保留、Analysis/Result Tray wiring 与各图谱发布器 contract 测试。
- Chrome：pUC19 AmpR Codon Usage 的“结果依据”显示当前特征、861 bp、AmpR CDS、1626–2486、反向链/−1 和计算时间。
- Chrome：AatII Digest 片段发布到图谱后，Result Tray 详情显示酶切图谱、整条图谱 2,686 bp、pUC19 环状、AatII、计算时间和来源指纹 `8a205af08518…`。

仍未完成：Primer、Digest/PCR、Clone、Verify dialog 本体统一采用 Context Header；跨原点 Selection 的完整 Chrome 操作验收；stale 结果的一键重跑；Clone product construction provenance（归 C 阶段）。下一片优先把 Context Header 扩展到 Primer 与 Digest/PCR，并同时消除它们各自的模板/拓扑重复说明。

### 6.7 2026-07-10 Primer、PCR 与 Digest 上下文联动分片

本分片将共享 Context Header 接入 Primer Tools、经典 Digest dialog 与 Enzyme Tools/Virtual Gel。Catalog 明确了 Primer Design、Mutagenesis、Sequencing Primer、Simulate PCR、Restriction Scan、Digest Map 和 Virtual Gel 各自允许的 input scope 与默认值，UI 不再自行猜测。

Primer 在编辑器内明确区分“当前图谱模板”和“目标范围”：Feature/Selection 只定义 target，模板仍是整条当前分子。选择 Feature 或 Selection 后目标坐标自动同步；修改坐标会显式切换为“手动坐标”。编辑器内模板与拓扑默认锁定，避免用户无意修改副本后仍以为结果可回投当前图谱；Standalone Tools 仍保留可编辑模板。Simulate PCR 不伪造 target 语义，只允许整条当前图谱或显式手动模板。

Digest dialog 现在固定显示当前图谱、长度、拓扑与 Whole map 范围。Enzyme Tools/Virtual Gel 默认继承当前完整分子，序列与拓扑只读；选择 Manual 后才显示可编辑序列与拓扑控件，切回 Whole map 会恢复当前图谱，不保留可能污染结果的手动副本。

Primer 图谱结果 provenance 进一步记录真实 target 长度、Feature、坐标和链，而不是把整条模板长度误写成输入长度；无 reading frame 的 Primer 结果详情只显示“链”，不显示“链/阅读框”。

验证证据：

- 自动化：新增 Primer/Digest/Enzyme Context Header wiring、catalog scope、编辑器七处 context 注入、只读/手动切换、Feature provenance 与双语文案检查；定向测试 40/40 通过。
- Chrome：无选区打开 PCR Primer Design，来源显示 pUC19 2,686 bp 环状，目标范围为“手动坐标”，模板只读且不重复显示拓扑控件。
- Chrome：选择 AmpR 后自动采用 Feature，目标坐标同步为 1626–2486；发布图谱结果后详情显示 PCR 引物设计、当前特征 861 bp、AmpR CDS、反向链、pUC19 环状和来源指纹。
- Chrome：经典 Digest 显示 Whole map / pUC19 / 2,686 bp / 环状；Virtual Gel 默认 Whole map 且序列只读，切换 Manual 后序列可编辑并出现拓扑控件。

仍未完成：Verify 的统一 Reference Context Header、跨原点 Selection 的完整 Chrome 验收、stale 结果一键重跑，以及 Clone 多输入的 vector/insert/parts 上下文协议（后者与 C 阶段共同实施）。下一片优先关闭 Verify reference 上下文和跨原点工具验收，不在单一 Context Header 中硬塞 Clone 的多输入语义。

### 6.8 2026-07-10 Verify 参考绑定与跨原点工具闭环分片

Verify 现在接入只读 Reference Context Header，在选择 reads 和运行验证之前显示当前设计名称、长度、拓扑、本地版本与 checksum 短指纹。参考范围固定为 Whole map / Current design；reads 仍可替换，但参考序列不能在 Verify 内编辑或静默切换。

移除了 Verify 内独立且默认写死为 `true` 的 circular 复选框。每次运行直接从 OVE 当前 design snapshot 读取序列与拓扑，因此线性分子不会在用户尚未操作时被误按环状验证；reference checksum 或 topology 变化继续通过 `contextKey` 清理当前 verdict，并由 artifact context 标记旧证据 stale。

跨原点范围完成 UI 闭环：Digest 产生的环状跨原点片段保留 `start > end`，Result Tray 显示回环标记，OVE selection 不把坐标排序；随后打开支持 Selection 的分析工具时，Context Header 显示跨原点坐标与精确长度，提取器按“末端 + 起点”顺序提供序列。Provenance 同样保留原始跨原点坐标，不把它错误规范化为另一段区间。

验证证据：

- 自动化：新增 Verify reference context 注入、fingerprint、禁止 `setCircular`、运行时读取 `design.circular`、双语文案和跨原点 provenance 不重排测试；定向测试 37/37 通过。
- Chrome：pUC19 Verify 显示 Current design、2,686 bp、环状与来源指纹 `8a205af08518…`，页面不再出现可编辑“参考为环状”控件。
- Chrome：AatII 2622→BamHI 417 的 482 bp 跨原点 Digest 片段进入 Result Tray，范围显示 `2622–417 ↻`，OVE 状态显示从 2622 到 417 的 482 bp 选区。
- Chrome：保持该选区打开 Codon Usage 后自动采用 Selection，Context Header 显示“跨原点 2622→417 · 482 bp”，得到 160 个完整密码子。

仍未完成：stale 结果一键重跑、结果点击后环图/序列图同步定位的完整验收，以及 Clone vector/insert/parts 多输入 provenance（与 C 阶段共同实施）。下一片优先关闭 stale rerun 与结果定位体验，再判断 T9-B 是否可关闭。

### 6.9 2026-07-10 stale 重跑与图谱—序列同步定位分片

Result Tray 的当前结果点击后会保留明确的焦点行，并把同一个 OVE selection 同步投到环图/线图和右侧序列层；跨原点结果继续保留 `start > end`，序列层显示末端与起点两段选区，并自动滚动到可见位置。焦点只是一种导航状态，不修改序列、Feature 或结果内容。

带 provenance 的同文档 stale 结果新增“基于当前图谱重跑”。重跑采用审阅优先协议：恢复来源工具、安全参数和仍合法的输入范围，但不自动覆盖旧结果；用户确认并重新发布后才产生当前版本结果。其他文档的 mismatch 结果继续阻断。若旧坐标在序列缩短或环状改线性后已无效，系统清除伪选区、回退手动审阅并明确提示，不把失效坐标冒充当前输入。Digest 会恢复原酶组合；Verify 回到保留 reads 的当前设计验证面板。

验证证据：

- 自动化：新增 same-document stale、document mismatch、缺失 provenance、跨原点合法范围、拓扑/长度变化后坐标失效回退，以及 Result Tray 重跑与 sequence scroll wiring 测试。
- Chrome：AatII 2622→BamHI 417 的 482 bp 结果点击后 Result Tray 焦点行高亮，序列层生成 2 段带同一结果标题的跨原点选区并滚动到对应位置。
- Chrome：把 pUC19 从环状切为线性后，旧结果显示“已过期”和重跑入口，图谱不绘制旧轨道；重跑恢复 AatII + BamHI 与当前线性上下文，旧证据仍留在 Result Tray，且失效的跨原点范围不会被复用。
- 浏览器控制台只有 OVE 既有的 `ReactDOM.render` React 18 兼容警告，本分片没有新增运行错误。

T9-B 的单图谱输入、结果来源、stale 生命周期和定位闭环至此完成。剩余两项不混入本分片：先审计 catalog 中所有 `outputKinds` 可回投结果是否都已进入 Result Tray；Clone vector/insert/parts 的多输入 provenance 与产物 junction 联动按 C 阶段协议实施。

### 6.10 2026-07-10 editor output 覆盖审计与 Compare 联动分片

本分片完成 44 个 editor-integrated tool 的输出呈现审计，并把呈现位置固化为产品契约。输出不再笼统理解为“都进入 Result Tray”，而是按用户后续动作分流：数值、表格和报告留在 dock；GC、限制酶和翻译使用原生 editor layer；Feature/Primer 写入可编辑 annotation；坐标证据进入 Result Tray；克隆和酶切片段可打开 product map；测序保留 alignment；格式转换输出文件。一个工具可以同时使用多个目的地。

覆盖契约当前统计为：32 个工具使用 dock、15 个使用 Result Tray、7 个产生 product map、4 个写入 editor annotation、3 个使用 editor layer、2 个使用 editor navigation、1 个使用 alignment、6 个输出文件。测试要求全部 44 个 editor tool 都声明至少一个目的地，新增工具漏接产品工作流时会直接失败。

审计发现 Compare 是最后一个真实断点：Sequence Diff 的位置按钮此前只产生一次临时 selection，未写入 Result Tray，也未校验用户是否修改过 reference。现在 Sequence Diff、Feature Diff 和 Map Diff Report 的可定位变异/参考特征变化都会发布带 checksum、topology、tool ID 和安全参数的 Result Tray 轨道；新增到 query、但当前 reference 不存在的 Feature 明确显示为“仅待比较图谱”，不会伪造当前图谱坐标。

Compare 发布前会把参考序列和拓扑与当前图谱精确比较。只有完全一致时位置按钮可用；一旦用户编辑 reference 或更改 topology，Context 区立即显示不匹配提示并禁用所有新位置发布。query 序列不写入 provenance；仅保存变异类型、长度等 sequence-free 参数。线性末端 insertion 锚定最后一个可见碱基，环状 deletion 与 Feature 继续保留跨原点范围。

验证证据：

- 自动化：新增 SNV、deletion、线性末端 insertion、环状跨原点 deletion、线性/跨原点 Feature 的 OVE inclusive 坐标适配测试；新增 44 个工具输出目的地完整性与 Compare source-bound wiring 测试。
- Chrome：在 pUC19 待比较序列第 101 位制造 T→A 后，Compare 显示 1 个 SNV；点击位置 101 后 Result Tray 生成 `SNV，位置 101` 轨道，环图与序列同步选中 101–101。
- Chrome：继续把 reference 第 1 位改为其他碱基后，Context 显示“参考序列或拓扑已不再匹配当前图谱”，位置 101 的发布按钮禁用；已发布的原始当前图谱证据仍可审阅。
- 浏览器控制台只有 OVE 既有的 `ReactDOM.render` React 18 兼容警告，本分片没有新增运行错误。

至此 T9-B 的单图谱工具输入、来源、结果去向、stale 重跑和图谱—序列定位闭环关闭。Clone vector/insert/parts 多输入 provenance 不再借用单图谱 Context Header，将按 C 阶段独立协议验收。

## 7. T9-C：布局聚焦模式与多文档切换

优先级：P1。目标是降低视线跳跃，而不是继续增加常驻面板。

### 7.1 四种布局预设

1. **图谱聚焦**：环图或线性图占主区域，序列与 dock 可收窄。
2. **序列聚焦**：序列图占主区域，地图保持缩略导航。
3. **分析/设计聚焦**：工具 dock 扩大，但地图与序列至少保留一个可操作主视图。
4. **验证证据聚焦**：alignment/峰图为主，地图和序列保留同步定位上下文。

### 7.2 工作项

- [x] 右侧 dock 支持拖拽调整，普通范围建议 280–520 px。
- [x] 工具工作区不再仅用固定 `42vw`；在 1400 px 窗口下提供布局切换，而不是把地图和序列各压到约 374 px。
- [x] 记忆用户对不同工作流的布局偏好，但损坏的 localStorage 必须安全回退并自愈。
- [x] VerifyPanel 高度可调；折叠后保留 verdict、coverage、variant 和未读警告摘要。
- [x] 右侧 icon tab 支持展开文字标签；首次使用默认展开，熟练用户可收窄为图标。
- [x] 地图高密度标签提供预设：关键特征、唯一切点、全部酶、仅选中。
- [x] 增加打开文档标签栏，至少支持 vector、insert、product、reference 并行打开。
- [x] 文档 tab 显示未保存、只读、验证状态和 stale 证据标记。

### 7.3 1400×900 验收

- [x] 默认布局下 pUC19 地图、序列和侧栏文字可读，关键操作无截断。
- [x] 工具工作区打开时，用户能一键切到地图或序列聚焦，不必关闭工具。
- [x] 峰图模式首屏能看到 verdict、至少一条完整 read 峰图和 variant 定位。
- [x] 320 px/520 px/验证面板高度等调整在重启后按工作流恢复。
- [x] 多文档切换不污染 selection、tool result、alignment 或侧栏内容。

### 7.4 2026-07-11 布局聚焦、可调面板与偏好恢复分片

Editor 顶栏新增“均衡 / 图谱 / 序列 / 分析”四种布局预设，不需要关闭当前工具即可切换。预设通过现有 OVE adapter 和外层 CSS 调整两个 OVE panel 的空间比例，并在图谱/序列模式下激活对应原生 tab；未改写 `src/view/`。工具工作区删除固定 `clamp(480px, 42vw, 620px)`，改为 280–520 px 的产品级 dock 宽度。

普通编辑、工具和验证分别保存 mode 与 dock width：默认分别为 320 px 均衡、520 px 分析、360 px 验证。鼠标拖拽 separator、键盘方向键、Home/End 均可调宽。偏好使用 schema-versioned localStorage；非法 JSON、旧 schema、越界数值和缺字段会回退到安全默认值并自动覆写修复，不把损坏配置留给下一次启动。

右侧 tab 首次默认显示图标和文字，熟练用户可收窄为 52 px 图标栏；选择全局记忆。VerifyPanel 使用同一偏好模型保存 220–640 px 高度，支持鼠标和键盘调整。折叠 bar 保留 verdict、coverage、variant、read 和未读 import warning 数量；点击警告入口会展开并定位到警告区。

Chrome 发现 VerifyPanel 原有 `ResizeObserver` 只绑定首次创建的 track DOM：折叠销毁节点后，展开的新节点没有重新观察，峰图会变为空白。本分片改为 callback ref + element-dependent observer；折叠/展开复测后 AlignmentView 与两条合成峰图重新渲染。

验证证据：

- 自动化：新增三工作流默认值、280–520 px clamp、220–640 px Verify 高度、损坏 localStorage 自愈、局部非法字段归一化、工作流隔离、布局/拖拽/标签/峰图 observer wiring 与双语检查。
- Chrome 1400×900：普通均衡布局为 Editor 1016 px + dock 320 px，OVE 地图/序列各 507 px；工具默认 Editor 816 px + dock 520 px，OVE 两区各 407 px。
- Chrome 1400×900：工具保持打开时切图谱聚焦后 dock 320 px，OVE 两区变为 761/254 px；序列聚焦为 243/771 px。鼠标把 dock 从 340 拖到 400 px、键盘从 320 调到 340 px均成功。
- Chrome：工具 mode/340 px 与普通编辑 sequence mode/320 px 分别恢复，证明工作流偏好不互相污染；侧栏文字收窄为 52 px 后重载仍保持。
- Chrome 1400×900：Verify 默认 420 px，键盘调至 440 px并在重载后恢复；折叠摘要保留 FAIL、41% coverage、1 variant、2/2 reads，重新展开后两条峰图恢复，首屏可见 verdict、完整 read 峰图和 SNV 轨道。
- 全量自动化 703/703、TypeScript、目标 lint 与生产构建通过；浏览器只有 OVE 既有 `ReactDOM.render` React 18 兼容警告。

### 7.5 2026-07-11 图谱标签预设与多文档工作区分片

Enzymes 面板新增“关键元件 / 唯一切点 / 全部酶 / 仅已选酶”四档图谱标签密度预设。预设同时更新 OVE 既有的 restriction enzyme filter 与 annotation label visibility，不在产品层复制图谱渲染逻辑。“仅已选酶”在未选择时使用显式空过滤，不会悄悄退回全部酶。

Editor 新增会话级打开文档标签栏。标签元数据不保存序列副本：持久文档继续从本地库加载，未保存产物/片段继续使用已有 session draft。拓扑与来源共同区分 vector、insert、product、reference；克隆产物明确以 product 打开，酶切片段以 insert 打开，只读演示文档标为 reference。tab 显示未保存、只读、PASS/WARN/FAIL 验证状态及 stale 证据；关闭未保存文档前需确认。

文档切换继续使用原有按 document id 隔离的结果工作区，并在 route change 时清除 selection、移除当前 alignment、重建 SidePanel。切换前刷新待处理自动保存；session draft 会写回原 token，但仍保留“未保存”标记。Chrome 回归发现 OVE 初始化 tracking 变化会误报只读文档未保存，已改为内容 fingerprint + read-only guard；又发现新文档尚未加载时旧 OVE 状态可能覆盖新 draft，已增加 document loading barrier，加载完成前禁止自动保存。

验证证据：

- 自动化：新增四档图谱标签纯函数测试、四类文档并行打开/状态隔离/相邻关闭测试，以及标签栏、双语、SidePanel 重建、selection/alignment 清理 wiring 检查。
- Chrome 1400×900：关键元件模式的圆图可见标签为 AmpR、lacZα、MCS、M13 fwd；全部酶模式显示 PvuII、HindIII、EcoRI、DraI 等标签；选中 EcoRI 后“仅已选酶”只保留 EcoRI 酶标签。
- Chrome：同一工作区并行显示 vector pUC19、insert digest fragment、product Validated product、reference EGFP insert；产物/片段保持未保存标记，reference 保持只读标记。
- Chrome：product 显示 2 条 junction result，切换 reference 后 result 归零、selection 归零且无 VerifyPanel；切回 product 后名称、长度和两条 junction 仍恢复。产物 draft 在 product → reference → product 后保持 `pUC19 · Validated product`，证明旧文档未覆盖新草稿。
- 全量自动化 711/711、TypeScript、目标 lint 与生产构建通过；构建只有既有的大 chunk 与 browser externalization 警告。

## 8. T9-D：验证记录、真实数据与产品信任

优先级：P1。涉及存储结构的实现必须先确认 `VERIFICATION_RECORDS_DESIGN.md` 与 `STORAGE_DESIGN.md`，本计划不视为存储授权。

### 8.1 工作项

- [x] Editor Verify 和 Sequencing Results 共用同一 verification record payload。
- [x] Editor Verify 可保存证据到当前 `sequence_id + sequence_version`。
- [x] 参考版本已变化时保存返回 conflict，不把证据写到新版本。
- [x] Library/History 显示验证记录、verdict、覆盖度、变异数和创建时间。
- [x] 独立工作区明确命名为“测序结果”，编辑器内动作命名为“比对”。
- [x] 单个质粒验证默认从 Editor 开始；批量/plate/vendor package 才进入独立工作区。
- [x] 原始序列和 read 不进入日志；raw file 默认不持久化。
- [x] 授权真实 AB1/Plasmidsaurus 样例到位前，继续明确标注合成峰图不是仪器输出。
- [x] 浏览器预览中的 pET-28a(+)、pcDNA3.1(+)、EGFP 和 gRNA scaffold 要么换成许可清晰的真实参考，要么改名并显示“合成布局示例，非真实参考序列”。
- [x] 不再让真实质粒名称与重复 `ATGCGTAC` 骨架、ORF 0 同时出现而无显眼说明。

### 8.2 验收

- [x] 保存的 verification record 可在重启后从当前质粒历史打开。
- [x] 记录明确显示参考名称、版本、checksum、read 文件元数据和 verdict。
- [x] 修改序列后旧记录仍可查看，但标注为验证旧版本。
- [x] 当前图谱只显示主动选择的有效记录轨道。
- [x] 示例页面不会让分子生物学家误以为合成骨架是真实 pET-28a(+)/pcDNA3.1(+) 序列。

### 8.3 2026-07-11 持久化验证记录与产品信任闭环

Editor Verify 与批量测序结果现在都调用 `createVerificationRecordInput`，由同一个隐私裁剪 builder 生成 Tauri command payload。Editor 在运行验证时捕获当时的 `sequence_version`，保存时作为 `expectedSequenceVersion` 发送；显式保存或其他操作让版本变化后，Rust 返回 conflict，不会把旧证据写到新版本。Rust 进一步校验 source surface、summary 数值、JSON 形状、input file allowlist 以及参考长度/拓扑，拒绝 raw/content/sequence 等额外文件字段。

“当前质粒验证”可保存、列出并打开记录详情；显示参考名、版本、verdict、coverage、reads、variants、checksum 与仅含名称/字节数的输入文件元数据。主动选择且版本/checksum/长度/拓扑全部匹配的记录会重建 coverage/variant 轨道；选择旧记录会先清除当前 sequencing 轨道，只显示详情和“旧版本”提示，不把旧坐标绘制到当前图谱。OVE 修订历史合并版本与验证记录，按创建时间显示来源、verdict、coverage、aligned/total reads 和 variant count。

独立页面改名“批量测序结果”，Editor header 改名“当前质粒验证”。合成峰图在两个入口均显示“非仪器输出”警告。浏览器占位记录不再冒用 pET-28a(+)、pcDNA3.1(+)、EGFP insert 等真实名称，统一改为 `Synthetic ... layout` 且 `formatOrigin=synthetic`。

### 8.4 2026-07-14 测序结果中心与编辑器单序列边界

顶层入口采用“测序 / Sequencing”，工作区采用“测序结果 / Sequencing
results”，不再用难以理解的“验证”作为导航名。编辑器内部采用“比对 /
Compare”，只接受一条共识或 read 序列；内部 `verify` 标识、判定枚举和数据库字段
为兼容性保留，不直接作为用户文案。

当前真实文件能力只表述为 AB1 峰图与 FASTA/GenBank 共识序列，不宣称原始
NGS/Nanopore 支持。测序结果页可以从序列库选择精确版本的设计作为参考，并把
任意一条已对齐结果通过短时一次性内存 handoff 打开到编辑器。handoff 校验
version/checksum/长度/拓扑且不进入 URL、日志或持久存储；编辑器只接收选中的一条
序列，批量 reads 继续留在结果页。持久化记录仍为 summary-only，重启后只能恢复
coverage/variant 证据轨道，原始测序数据长期管理需另行确认存储设计。

验证证据：

- 前端自动化：共享 command shape、PASS/FAIL/BLOCKED、raw 字段裁剪、saved coverage 重建、Editor/History wiring、旧记录禁画与双语/信任文案通过。
- Rust：5 个 verification record 定向测试通过，覆盖 create/list/get/delete、bad verdict、stale version conflict、unknown sequence、raw 字段拒绝、参考不匹配、级联删除和文件型数据库关闭重开恢复。
- 原生 Tauri 隔离 smoke：使用临时 bundle id `com.ibioflow.smoke`，未写入现有用户库。导入 60 bp 合成 FASTA，Editor 生成 FAIL / 100% / 1 SNV / 2 reads，保存 v1 后详情显示 checksum 与两个 synthetic FASTA 文件元数据，并激活 coverage/SNV 轨道。
- 原生重启：关闭并重开隔离应用后，“当前质粒验证”恢复 1 条 FAIL v1 记录；OVE 修订历史显示“当前质粒验证 · FAIL · 覆盖度 100% · reads 2/2 · 变异 1”。
- 全量门禁：前端 716/716、Rust 32/32 通过；TypeScript、目标 lint 与生产构建通过。

## 9. C 阶段如何复用本计划

C1/C2/C3 不应再创建另一套孤立克隆 dialog。克隆闭环必须复用同一上下文与结果协议：

```text
当前 vector/insert/parts
→ 明确版本和选区
→ 确定性模拟
→ product + junction + primers + steps + warnings
→ 图谱/序列结果轨道
→ 另存为新文档
→ provenance 连接到来源文档
→ 后续测序记录验证该 product 版本
```

### C 阶段产品验收补充

- [x] vector、insert 和 part 均显示来源文档、版本和坐标。
- [x] 产物必须能在新文档 tab 打开，不能只停留在 dialog 表格。
- [x] junction 点击后同步定位产物地图与序列。
- [x] primer 可一键加入对应产物或来源模板，且不写错文档。
- [x] 失败原因、歧义产物和 assumptions 不折叠成一个模糊 toast。
- [x] construction history 能从 product 反查 vector、insert、酶、引物、步骤和输入版本。
- [x] 未经 golden 验证的方法显示未验证或不可用。

### 9.1 2026-07-11 克隆多输入协议与最小闭环

Clone 工具不再把所有输入当成无来源文本。新增 sequence-free descriptor，分别记录 vector、insert、part、template 的角色、来源类型、文档 ID/名称、版本、0-based 坐标、拓扑、长度与 checksum；当前图谱自动绑定精确文档，手工输入明确显示“未关联已保存文档”。Gibson、Golden Gate 和重组的每个 part 都有独立来源卡，不用用户从多行文本反推身份。

产物通过 `constructionHistory` 保存输入 descriptor、方法、酶、junction、步骤、引物、warnings、assumptions 与创建时间；新产物 tab 顶部可直接反查。限制酶产物继续生成 Result Tray junction 轨道，点击后 OVE 图谱与序列各生成一个 focus selection。诱变工作流已有 golden fixture，因此从 internal 提升为正式 Clone 工具；有效设计单击打开产物时，把正反向引物写入该产物的 OVE primer annotation，来源模板不被误写。

失败原因与 warnings 分开显示，assumptions 使用独立的模型边界区域；无 golden fixture 的方法不作为可运行工作流开放。真实授权 AB1 与 Plasmidsaurus 团队 fixture 当前仍为 `0/7`，本版本只验证项目自建 synthetic AB1、公开/项目自建 GenBank 路径，并公开标注真实仪器/厂商样例**尚未验证**，不得据此宣称厂商级兼容。

验证证据：

- golden/unit：全量前端 719/719，Rust 32/32；新增来源/构建历史测试覆盖角色、版本、坐标、checksum、步骤、junction、引物、assumptions 和非法输入拒绝。
- Chrome 1400×900：pUC19 限制酶方案显示 vector 当前文档与 insert 手工来源；产物新 tab 显示 restriction、EcoRI/BamHI、3 步和两条 junction。点击 junction 后图谱/序列 focus selection 数为 2。
- Chrome 诱变：错误 reference 显示 `ref mismatch`；有效 A→C 设计生成两条 46–85 bp 引物，单击打开后产物图谱显示正/反向引物，construction history 显示引物 2、步骤 4。
- 原生 Tauri 隔离 smoke：`com.ibioflow.smoke` 中来源显示 version 1，限制酶产物新 tab、构建历史和两条 junction 轨道可见；重启后隔离库记录恢复，重新构建的 `.app` 显示正式诱变工作流。此前同一隔离应用已完成导入文件对话框、保存、重启与 verification record 恢复；Rust 2000 条序列边界测试通过。
- 工程门禁：check-types、目标 lint、生产 build、corpus、license 与 font 检查通过；依赖无 unknown、unlicensed 或 copyleft-only。发布前仍需对 NOTICES 与 manual-review license 条目完成人工法务复核。

## 10. 信息架构调整

### 10.1 Library

Library 继续以序列为基础，但逐步加入：

- 打开的文档
- 最近实验上下文
- construct/product 关系
- verification 状态
- 最近结果

卡片底部避免长期堆积无文字图标；高频主动作保留，次要动作进入更多菜单。

### 10.2 Tools

Tools 不应以“44 个引擎已接入”等研发计数作为客户主信息。建议改为：

- 当前图谱可用操作
- 最近使用
- 收藏
- 当前选区建议
- 最近结果
- 全部工具搜索

工作流分类与技术分类可以并存，但必须解释两者是同一工具集合的两种入口。

### 10.3 Editor

Editor 是单质粒科研任务的主工作区：

- 地图/序列是空间上下文。
- 右侧 dock 是当前对象的检查与操作。
- 底部证据区只用于 alignment、峰图、diff 等横向证据。
- dialog 只用于短暂确认，不承载需要持续对照图谱的长工作流。

### 10.4 Sequencing Results

独立工作区服务批量结果，不与 Editor Verify 争夺“验证”主入口。完成分析后必须能打开指定质粒版本并恢复对应轨道。

## 11. 用户习惯与效率

在不复制 SnapGene 视觉表达的前提下，保留行业通用习惯：

- Cmd/Ctrl+S 保存，Cmd/Ctrl+F 查找，撤销/重做和复制粘贴语义一致。
- 选择序列或特征后，右侧立即出现可用操作，而不是先去 Tools 找工具。
- 支持右键或 selection action bar：添加特征、翻译、设计引物、提取、复制反向互补、查看酶切。
- Tools 搜索支持实验室常用俗称；涉及商标的 alias 是否加入搜索元数据，需产品/法务确认。
- 用户可收藏高频工具，并通过 Cmd/Ctrl+K 打开命令面板。
- 专业参数默认折叠，但算法、数据源、假设和 warning 始终可查看。

## 12. 发布门禁

完成下列条件前，不应宣称与 SnapGene 功能对等：

- [x] T9-A 所有上下文污染回归测试通过。
- [x] Editor Verify 与当前设计版本强绑定。
- [x] Digest/PCR/Verify 的拓扑默认值均继承当前分子。
- [x] 工具输入范围在 UI 可见且可复核。
- [x] 多文档切换无结果污染。
- [x] C 最小克隆闭环通过 golden 和 UI 验收。
- [x] 真实授权 AB1/Plasmidsaurus 样例完成兼容验证，或公开说明尚未验证（当前采用后者，见 9.1）。
- [x] 原生 Tauri 保存、重启、恢复、文件对话框和大数据量 smoke 通过。
- [x] 新增 UI 文案中英文齐全。
- [x] 合规与数据源工程闸门关闭（发布前人工法务复核仍保留）。

## 13. 建议提交切片

每片独立验证、独立提交，避免与当前 dirty worktree 混合：

1. `T9: isolate editor document results and clear stale verification state`
2. `T9: preserve record context across Tools routes and browser history`
3. `T9: add tool input-scope contract and context header`
4. `T9: bind result tracks to document checksum and stale lifecycle`
5. `T9: add editor focus layouts and resizable tool dock`
6. `T9: distinguish editor verification from batch sequencing workspace`
7. `T9: persist editor verification records`（存储设计确认后）
8. `C: open deterministic clone products as versioned editor documents`

每个提交至少记录：

- 对应里程碑项
- 受影响的用户场景
- 自动化检查
- Chrome 或 Tauri smoke
- 中英文文案状态
- 生物正确性 fixture/golden 状态

## 14. 每轮推进模板

后续执行时，每轮只选择一个可回滚切片：

```markdown
### 本轮目标

- Milestone：T9-A / T9-B / T9-C / T9-D / C1 / C2 / C3
- 用户场景：
- 明确不做：

### 实现

- [x] 代码
- [x] 双语
- [x] golden / unit test

### 验证

- [x] targeted tests
- [x] check-types
- [x] targeted lint
- [x] build
- [x] Chrome 1400×900
- [x] Tauri smoke（如涉及本地文件/存储）

### 交付证据

- 修改文件：
- 测试结果：
- 剩余风险：
- 下一片建议：
```

## 15. 超越 SnapGene 的判断标准

超越不以工具数量衡量，而以完整、可追溯、低切换成本的科研闭环衡量：

```text
设计版本
→ 克隆方案与确定性模拟
→ 引物与实验步骤
→ 产物文档与 construction history
→ 测序文件与图谱/序列证据
→ 绑定版本的确定性结论
→ 可导出、可复核、可继续设计
```

在这个闭环稳定之前，AI 只能解释和建议；闭环稳定之后，AI 才能基于最小必要上下文帮助用户组织下一步，并由确定性引擎验证每个生物学结论。
