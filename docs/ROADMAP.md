# ROADMAP — 比 SnapGene 更好的免费分子克隆工作台

> 本文是当前**执行总纲**(owner 2026-06 重定向后)。目标:做出**比 SnapGene 更好的免费工具**。
> 与既有文档的关系:本图**以图谱(map)为第一优先**,测序比对**作为图谱上的展示方案、不再是独立模块**——这修订了 `PRODUCT_NORTH_STAR.md` 的"测序验证 wedge"框定;待 owner 确认后回头同步 NORTH_STAR / MILESTONE。

## 0. 铁律(不让步)

1. **准确 > 效率 > 体验**——但效率/体验是硬要求,只是不得以牺牲生物学正确性为代价。
2. 凡涉及生物学结论(克隆/引物/酶切/CRISPR/密码子/比对/翻译)的功能:**必须** `tests/corpus/` golden 背书 + 确定性引擎;不抢跑、不靠 UI"看着对"。
3. **不重写 OVE 内核**(`src/view/` 的逻辑/架构);"高颜值"靠**主题皮肤(只改样式)**实现。
4. 单任务单 commit;提交前跑相关 测试/类型/构建/lint,过了再提交;UI 改动 Chrome 实测留证。
5. 新 UI 文案一律双语(`src/lang/zh-CN` + `en-US`)。

## 1. 技术分工(Rust / JS)

- **Rust**:确定性重计算核——克隆装配、全图酶扫描、引物 Tm 热力学、k-mer/比对(T8 可下沉)、大文件、密码子优化。
- **JS**:UI、OVE 集成、轻量分析、图谱轨道渲染。
- 现有 Rust:存储/搜索/备份(rusqlite)。现为 JS、将来可下沉:比对引擎(circularAlign)。

## 2. SnapGene 能力 × 我们现状 × 处置

| 能力 | 现状 | 阶段 |
|---|---|---|
| 环形/线性**图谱**、Feature、酶位点、ORF、翻译、Primer 显示 | ✅ OVE | 深化(A/B) |
| 模拟酶切 / 模拟 PCR / 酶管理 / Auto-Annotate | ✅ OVE | 补全(A) |
| 自动注释常见 feature | 🟡 T5 部分 | A |
| 测序回贴/比对(**图谱轨道**) | 🟡 引擎在(T8/T9),误做成独立页 | **A3 归位** |
| 序列统计(GC/GC-skew/Tm/MW/组成) | ❌ | A4(引擎+golden) |
| 增强查找/选择/批量 | 🟡 | A |
| 质粒对比 / diff | ❌ | B |
| 虚拟凝胶 gel / 限制酶图表 | ❌ | B |
| 地图定制(显示项/标签/配色) | 🟡 | B |
| **克隆引擎**(限制酶/Gibson/GoldenGate/Gateway/TA-TOPO/定点突变) | ❌ | **C(最大差异化)** |
| 完整引物设计 + Tm + 引物库 | 🟡 仅 PCR 模拟 | C |
| CRISPR/gRNA、密码子优化、蛋白分析、BLAST | ❌ | D |
| 多格式导入导出 / 图谱导出 SVG·PNG·PDF / 库管理 | ✅ | 有 |
| 双语 | 🟡 578 处已接、有硬编码漏网 | A1 收口 |
| 高颜值(入口 + OVE 皮肤) | 🟡 | A2 |

## 3. 阶段与工作流

### 阶段 A — 体验地基 + verify 归位(并行,低-中风险,**现在做**)
- **A1 双语收口**:审计硬编码英文(OVE + Library + 编辑器外壳 + toast),补双键;语言切换默认/持久/可靠;消灭 "Not has key"。验收:任意页面切中/英无残留、Chrome 实测。
- **A2 设计系统 + OVE 浅层换肤**:统一设计令牌铺到入口页;OVE 配色/间距/图标皮肤(只改 CSS)。验收:三态观感统一、暗色一致、OVE 功能不回归(Chrome)。
- **A3 verify 归位编辑器轨道**(决策①已批准):退役独立 `/verify`;测序比对接进编辑器,作为图谱/序列视图上的轨道(mismatch/coverage/判定标注);保留 T8/T9 引擎 + 16 场景语料。**可行性 spike 已完成 → GO**(见 [A3_VERIFY_TRACK_SPIKE.md](./A3_VERIFY_TRACK_SPIKE.md)):`AlignmentTool` 是空壳,真正的宿主是 OVE `AlignmentView`(Redux `alignments[]` + `upsertAlignmentRun()`);通过纯 adapter `sequencingToAlignmentTracks`(T9 verdict → 带 gap 的 alignmentTracks)接入,adapter-only、不改 OVE 内核;难点(variants→gapped、跨原点、等长轨道)须 16 场景语料 golden 背书。
- **A4 序列分析引擎**:`src/features/analysis/`——GC 含量、GC skew、Tm(documented 公式)、分子量、碱基组成、长度。纯 JS + golden(已知值)。后续接编辑器统计面板/轨道。

### 阶段 B — 图谱深化(对齐 SnapGene 看图体验)
质粒对比/diff、虚拟凝胶、限制酶图表、地图定制、测序轨道打磨、蛋白分析。

### 阶段 C — 克隆引擎(P3,最大差异化;Rust 核 + golden;**需 owner 决策②里程碑提前**)
限制酶克隆、Gibson/In-Fusion/SLIC、Golden Gate/MoClo、Gateway、TA/TOPO、定点突变、克隆历史/产物可视化。每种连接 golden 测;先出设计+验收再写。

### 阶段 D — 高级分析(P4)
CRISPR/gRNA、密码子优化、蛋白分析深化、BLAST/相似性。

## 4. owner 决策(2026-06-25,已拍板)

1. **verify 退役 + 归位编辑器轨道**:✅ 批准。退独立 `/verify`,测序比对作为图谱轨道接进编辑器,保留 T8/T9 引擎 + 16 场景语料。
2. **里程碑重排**:✅ 批准,**克隆引擎(C)提前**到 v0.3 发布前。
3. **酶数据源**:✅ **先自行构建一批**——自建常用限制酶 JSON(识别序列/切点),避开 REBASE GPL;来源/许可记入 `docs/compliance/DATA_SOURCES.md`。
4. **OVE 换肤深度**:✅ **深度换肤 + UI 改造(高优先级)**——含工具条/菜单/状态栏/地图·序列视图视觉;只改样式与外壳,不重写 OVE 逻辑;每步 Chrome 回归。

## 5. 推进顺序(决策已落,OVE 改造提权)

并行/顺序:`A2 设计系统 + OVE 深度换肤`(**提权,优先**)、`A1 双语收口`、`A4 统计接入编辑器面板 + GC skew 轨道`、`A3 verify 归位编辑器轨道`(退独立页→接 OVE alignmentTool)、自建酶库(C 前置)、然后 `C 克隆引擎`(Rust 核 + golden,先设计后实现)、`B 图谱深化`、`D`。
每完成一项:相关验证通过 + 单独 commit;被争用/硬阻塞则只汇总状态与风险。

## 5a. 全权接管(2026-06-26):Codex 停止,解除协调约束

Codex 已停。owner 授权全权负责、大胆调优升级。之前被争用而搁置的工作现可推进:

1. [x] **酶数据基座已落地 + 独立验证**:`restrictionEnzymes.js`(48 个常用酶,含 Type IIS)+ `findCutSites`。**ultracode 多 agent 几何审计:48 个酶 0 错**(site/cutTop/cutBottom/overhang 全部对教科书生化重推一致,6 个独立审计 + 怀疑者反驳)。
2. [x] **A4-rest 酶切位点分析(本提交)**:分析面板加"限制性酶切位点"卡:摘要(N 切/M 唯一/K 不切)+ 酶×切点数×位置表,**唯一切酶**(unique cutter,克隆最有用)高亮置顶。≤60kb 才算(性能)。end-to-end golden(EcoRI/BamHI 唯一切、BsaI Type IIS 下游切、环状跨原点)。Chrome 实测:pj5 = 24 切/13 唯一/24 不切,AatII@6 与序列起始 GACGTC 一致。报告导出含酶切。
3. 继承 Codex 未提交的 cloning WIP(`cloning/digest.js` 等)留后续评估落地。

## 5c. Library 收藏视图(owner 选定方向,2026-06-26)

owner 拍板:布局改造**先做 Library/首页的 SnapGene 式收藏视图**(门面、低风险),按 `docs/UX_LAYOUT_STRATEGY.md`(镜像 IA、差异化表达)。

- [x] **浏览器预览样例数据**(本提交):原浏览器模式 Library 为空(真实库需实机 Tauri),无法开发/验证收藏视图。新增 `demoLibrary.ts`(6 个样例:pj5/pUC19/pET-28a/pcDNA3.1/EGFP/gRNA + Vectors/Inserts 两文件夹),浏览器模式渲染并支持文件夹/搜索客户端过滤。实测:6 条记录 + 2 文件夹渲染。
- [x] **收藏卡片网格视图(本提交)**:列表 → 响应式卡片网格,每卡:拓扑徽章(环状靛蓝/线性绿)+ 格式(GENBANK/FASTA)+ 名称 + 长度 + 标签 chips + 更新日期 + 操作行(移动/打开/复制/删除)。SnapGene 式瓷砖,差异化用我们的卡片设计系统。双语 `library.topo.*`。Chrome 实测:6 卡 5 列、徽章/标签/格式齐全。
- [x] **排序 + hover 操作 + 预览搜索(本提交)**:工具栏加排序下拉(最近/名称/长度,客户端排序统一用于原生+demo);卡片操作行改 hover 显示(默认干净,opacity 0→1 不重排);浏览器预览模式开放搜索(demo 客户端按名称/标签过滤)。修了工具栏 grid 列(加 sort 列后 refresh 换行 + sort 撑满 → 改 `minmax auto 32px 1fr`)。Chrome 实测:三种排序顺序正确、搜索 CRISPR→gRNA、hover 显隐、工具栏同行。
- [x] **卡片地图缩略图(本提交)**:每张卡顶部加 `PlasmidGlyph`——环状=靛蓝圆环+起点缺口、线性=绿色带帽横条,中心标尺寸(kb/bp)。纯拓扑+长度驱动的装饰性 glyph(无真实 feature 数据),SnapGene 瓷砖观感 + 我们自己的简洁着色风格;长度移入 glyph(去掉冗余行)。Chrome 实测:6 卡环/条正确、靛蓝/绿配色、5.3kb/720bp 标注。
- [x] **列表/网格视图切换(本提交)**:工具栏加视图切换(grid-view/list 两键),`viewMode` 状态。**同一卡片标记,两套 CSS 布局**(`grid--grid`/`grid--list`)——列表模式把卡片重排为横向行(glyph 左、拓扑/格式、名称、标签、日期),零 JSX 重复。Chrome 实测:grid 5 列 ↔ list 1 列、card-body flex-direction row。双语 `library.view.*`。
- [ ] 卡片密度选项;(原生模式)真实 feature 弧线缩略图。

## 5d. 编辑器右侧停靠面板(UX 战略旗舰,2026-06-26)

把分析/酶切从 Tools 弹窗升级为 SnapGene 式**常驻右侧面板**(建在 `.ibf-editor__body` 内、OVE **外**的附加 sibling;OVE 根 `flex:1 1 auto; min-width:0` 会自动收窄,实测安全;只通过 store 通信,不碰 OVE)。

- [x] **v1 面板骨架 + 分析摘要(本提交)**:可折叠右栏(300px ↔ 28px 把手)+ 标签条(Analysis 激活,Enzymes/Features 占位);Analysis 标签实时摘要卡(长度/分子量/GC/ORF 数),订阅 store 防抖 250ms 更新;"完整分析"按钮开既有弹窗。新轻量 `analysisSummary.ts`(只算摘要,不跑 48 酶扫描)。**实测:OVE 由 1470→1170 自动收窄、图谱照常渲染(零破坏);摘要 5299bp/3.27MDa/43.9%/31 与弹窗一致;折叠→把手 OVE 回到 1442。**
- [x] **Enzymes 标签(本提交)**:把酶切表搬进面板——可点击切换 Analysis↔Enzymes,Enzymes 激活时按需扫描(防抖 400ms,只在该标签可见时算)。摘要(N切/M唯一/K不切)+ 酶卡列表(名称/切点数/位置,唯一切酶靛蓝高亮)。把酶切扫描抽到共享 `restrictionScan.ts`(弹窗 + 面板复用,DRY)。实测:面板与弹窗均 24切/13唯一,数据一致;86/86 测试过。
- [x] **Features 标签(本提交)**:注释列表,读 `sequenceData.features`(兼容数组/keyed-object 两种 OVE 形态),按 start 排序;每行名称 + 链(+/−)+ 类型徽章 + 区间。仅该标签可见时算。实测:pj5 = 22 个特征(araC/CDS、operator O2/protein_bind…)与图谱一致。
- [ ] Enzymes/Features 点击在图上高亮 / 跳转(需写 OVE store,谨慎)。
- [ ] Primers 标签 + History/Versions 标签,继续补齐 SnapGene-familiar 右侧工作台。
- [ ] 验证叠加/轨道(北极星差异化):退独立 `/verify` 主体验,将 T9 verdict 转为 OVE AlignmentView tracks + verdict banner。
- [ ] AI 辅助:必须在确定性验证路径之后接入,不得直接产出生物学结论。

## 5b. 生物正确性审计(2026-06-26,ultracode 多 agent)

对 15 个自包含分析引擎做了对抗式审计:每个引擎一个审计 agent **从第一性原理独立重推**(不轻信代码与 golden,因二者同一作者写、共享盲点不会被测试发现),再由怀疑者 agent 逐条反驳。

**结论:核心生物正确性全部通过。** 9 个引擎(codonTable/baseComposition/dnaMass/primerTm/proteinStats/translate/orfFinder/gcTrack/digestFragments/packIntervals)的公式、常数表(NCBI 密码子表、dNMP 质量、ExPASy/EMBOSS/Kyte-Doolittle)、坐标约定、环状跨原点、反向互补、**以及全部 golden 期望值**均独立重推一致;大规模 fuzz(ORF 11k+、packIntervals 60w+、digest 1w+)零分歧。**零确认缺陷**。

发现 6 项**轻微健壮性缺口**(仅非法输入边界,非正常数据的正确性问题):

- [x] **restrictionMap.digest().cutCount 内部不一致**(本提交,已修):cutCount 用 `cleanPositions`(不取模、不滤端点)而 fragments 用 `digestFragments`(取模 len、线性滤端点),边界上自相矛盾(如 100bp 上位置 105 应是 1 刀不是 2)。改为**由 fragments 反推 cutCount**,构造上永不矛盾;补 golden(取模回绕/线性端点刀/不变式)。
- [x] **sequenceSearch 超长 query 守卫**(已修):`L > n` 守卫原本只对线性生效;环状下超长 query 落空、`matchesAt` 只解一次回绕属未定义行为。改为两种拓扑都 `L > n → []`(超长 motif 在长度 n 的分子上无离散位点);`L == n` 仍允许。补 golden。
- [x] **extractRegion NaN 坐标守卫**(已修):非有限 from/to(NaN/undefined)原会让 NaN 透传进 slice 与特征坐标;改为非有限即返回空区域。补 golden。
- [ ] editSequence:两处非法输入边界健壮性。
- [ ] reverseComplementFeatures:潜在长度不匹配健壮性。

(以上待后续一次性 hardening;均非 UI 已接线路径,低紧急。)

## 6. A2 深度换肤执行清单(提权进行中,纯样式,零 Codex 争用)

约束:只动样式文件(`src/theme.css`、`src/pages/{Editor,Library}/style.css`、组件级 css),不改 OVE 逻辑/DOM;每步 Chrome 实测前后对比;**不碰图谱要素语义色**(feature/part/酶切位点的色彩有生物含义)。

- [x] **A2-1 工具条图标按钮**(`5ad72b3`):根因——主题 `.bp3-intent-primary` 的 `!important` 填充覆盖了 `minimal`,把 OVE 工具条的透明图标按钮(`bp3-button bp3-minimal bp3-intent-primary`)变成实心靛蓝方块。修法:实心填充限定 `:not(.bp3-minimal)`;minimal-primary 仅用强调色作图标色 + 柔和 hover/active 底。Chrome 实测:图标透明+靛蓝、激活态柔和靛蓝、Library 实心 CTA 无回归。
- [ ] A2-2 菜单栏(File/Edit/View/Tools/Help)间距、hover、激活态精修。
- [x] **A2-3 标签页**(本提交):OVE 用 `.veTab`/`.veTabActive`(非 bp3-tab),旧规则选错类、激活下划线漏成 Blueprint 蓝。修法:`.ibf-editor .ve-draggable-tabs .veTabActive` 取靛蓝(OVE 内联设色,需 `!important`)+ 加粗 600 + hover 取色。Chrome 实测:激活页 `rgb(79,70,229)` 文字+下划线、字重 600。附:发现右侧两个标签页都叫 "Sequence Map"(10022/10143 同译)——已开后台任务修。
- [ ] A2-4 状态栏密度/分隔/取色精修。
- [x] **A2-5 分析面板内部视觉**(本提交):摘要改 2×2 指标卡(白底/圆角/大号 ink 数值)、GC skew 与 ORF 表各自成框卡片、曲线加靛蓝渐变面积填充(SVG linearGradient)、表格行 hover。Chrome 实测:`grid 225×225`、4 卡 `radius 10px`、`fill url(#ibf-spark-fill)`、12 行 ORF。check-types/build 干净。其余弹窗(重命名/导出/冲突)留待后续统一。
- [~] A2-6 地图/序列视图外壳(进行中):
  - [x] **地图旋转/缩放滑块**(本提交):OVE 默认灰色 Blueprint 滑块 → 填充轨道靛蓝、底轨 accent-soft、白底靛蓝描边手柄 + hover 柔光环;`.ibf-editor .ove-slider` 作用域。实测:缩放填充 `rgb(79,70,229)`、手柄描边靛蓝。
  - [x] **选区光标 + 轴线/标尺取色**(本提交):圆形/序列图谱的选区光标三角(`.veCaret`/`.vePolygonCaretHandle`)由灰→靛蓝(与选区面板一致);轴环(`.veAxisLine`,内联描边需 `!important`)由纯黑→柔灰 `#a8b0be`;轴数字(`.veSerial text`)→ muted。实测:光标 `rgb(79,70,229)`、轴线 `rgb(168,176,190)`、要素色不变(`rgb(0,111,239)`)。
  - [ ] 画布留白 / 中心标签排版(后续,不动要素语义色)。

## 7. A4 分析面板引擎接入(自包含,golden,零 Codex 争用)

把 `src/features/analysis/*` 纯引擎逐个接到编辑器分析面板(`ui/AnalysisDialog`)。每个引擎自包含(仅依赖 `codonTable.js` 的 `normalizeSeq`/`reverseComplement`,**不碰** `sequencing/circularAlign.js`)+ golden 测试(手算值)。

- [x] **A4-comp 碱基组成**(本提交):新 `baseComposition.js`(A/C/G/T/N 计数+占比,基于 `normalizeSeq`)+ golden(4 用例,含 RNA U→T、去噪、空序列不 NaN);面板加"碱基组成"卡:水平堆叠条(A 绿/C 蓝/G 琥珀/T 红)+ 图例(碱基/占比/计数)。Chrome 实测:4 段宽和=100%,A1409+C1211+G1115+T1564=5299=长度,GC=43.9% 与 GC 卡一致。
- [x] **A4-prot ORF 蛋白属性**(本提交):ORF 表加 **pI(等电点)+ GRAVY(疏水性)** 两列,接已 golden 的自包含 `proteinStats`(Expasy 质量 / EMBOSS pKa / Kyte-Doolittle)。Chrome 实测:12 行 pI 6.4–12.8、GRAVY −0.66…+0.76,数值生物学合理。双语 23/23。
- [ ] A4-rest 限制性内切酶位点表(**仍待解争用**:`restrictionEnzymes.js` 被 Codex 改,且 `findCutSites` 经 `circularAlign.js` 间接依赖争用区——两条路都碰半成品,暂缓不强行)。
- [x] **A4-mw 分子量卡**(本提交):新 `dnaMass.js`(双链 = 顶链 + 互补链残基质量和,自包含基于 `baseComposition`)+ golden(4 用例手算)。面板加"分子量(双链)"卡,pj5=3.27 MDa。约定:**自由酸残基质量**(~617 g/mol/bp),比"≈650"钠盐经验值低约 5%,是约定差异非错误;已在引擎注释说明。
- [x] **A4-sel 选区分析 + 引物 Tm**(本提交):面板读 OVE `selectionLayer`(`{start,end}`,-1/-1 为无),有选区时顶部显示高亮"选区"卡:区间/长度/GC/**Tm(基础)**。新 `primerTm.js`——文档化无参数公式(Wallace N<14;基础 GC 公式 14≤N≤50;明确标注"基础"非最近邻)+ golden(5 用例)。Chrome 实测:选 101–130 → 30bp/GC36.7%/Tm 57.5°C(= 64.9+41·(11−16.4)/30 手算一致)。**不做整条质粒 Tm**(只对短寡核苷酸有意义)。
- [x] **A4-sel-seq 选区序列检视器**(本提交):选区卡增加序列(5'→3')+ 反向互补(5'→3')两行,等宽 + Copy 按钮(≤200bp 显示);把选区卡变成轻量引物/寡核苷酸检视器。补 `reverseComplement`/`normalizeSeq` 直接 golden(5 用例)。Chrome 实测:选 101–130 → 正链 `GAGAAATAGAGTTGATCGTCAAAACCAACA`、反向互补 `TGTTGGTTTTGACGATCAACTCTATTTCTC`(独立校验一致),双行均大写归一。
- [x] **A4-report 分析报告复制**(本提交):分析弹窗顶部加"复制报告"按钮,把当前全部分析(长度/MW/GC/ORF 概览 + 碱基组成 + 选区 + ORF 蛋白表)格式化为纯文本一键复制到剪贴板,便于贴进实验记录/论文。自包含(纯字符串拼装 + clipboard,复用已算结果),双语标签。
- [ ] A4-tm-nn 最近邻 Tm(SantaLucia 1998 + 盐校正)升级:**需权威 fixture** 才能验证参数表,暂缓。
