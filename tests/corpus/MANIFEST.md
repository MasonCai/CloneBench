# Corpus Manifest — ibioflow correctness fixtures

> 这里记录测试语料需求、来源、许可证和期望结果。私有或许可证不明的真实序列不要提交到公开仓库；可放在 `tests/corpus/fixtures/` 本地使用。

## 目录

```text
tests/corpus/
├── MANIFEST.md
├── fixtures/      # 团队提供的真实样例，默认不提交私有序列
├── golden/        # 期望结果 JSON/TSV
└── synthetic/     # 可提交的人工小样例
```

## 必需团队语料

| ID | 文件 | 用途 | 状态 | 来源/许可 | 期望结果 |
|---|---|---|---|---|---|
| dna-basic-001 | SnapGene 导出的 `.dna` | 验证 `.dna` 读取保真 | missing | 团队提供；确认可用于测试 | name/circular/sequence/features/primers 保真矩阵 |
| plasmidsaurus-001 | Plasmidsaurus `.gbk` | v0.2 消费测序结果 | missing | 团队提供；脱敏 | 能导入并与参考比对 |
| clone-pass-001 | 参考 + 测序结果 | 正确克隆判定 | missing | 团队提供 | PASS |
| clone-fail-snv-001 | 参考 + 单碱基突变结果 | mutation 标注 | missing | 团队提供 | FAIL + SNV 坐标 |
| clone-fail-indel-001 | 参考 + indel 结果 | indel 标注 | missing | 团队提供 | FAIL + indel 坐标 |
| circular-origin-001 | 跨原点环形样例 | 环形坐标边界 | missing | 可人工合成 | 跨原点 feature/alignment 正确 |
| reverse-complement-001 | 反向互补 feature 样例 | feature/annotation 边界 | missing | 可人工合成 | strand=-1 坐标正确 |
| bac-large-001 | BAC 大序列（~1.4MB） | 性能预算 | missing | 团队私有 fixture，或来源/许可清楚并记录到 `docs/compliance/DATA_SOURCES.md` | 打开 <3s（EXECUTION_PLAN §12） |
| digest-known-001 | 已知酶切预期 | 限制酶正确性 | missing | 文献/厂商数据表 | fragment sizes 匹配 |

## 已提交 synthetic T5 语料

| ID | 文件 | 用途 | 状态 | 来源/许可 | 期望结果 |
|---|---|---|---|---|---|
| common-features-t5 | `synthetic/common-features-t5.json` | 小型常见特征自动注释边界 | committed | project-created，可提交 | T7 promoter 跨原点、M13 forward 正向、M13 forward 反向互补、T7 terminator 正向坐标均匹配 `golden/common-features-t5.json` |
| digest-fragments-001 | `synthetic/digest-fragments-001.json` | 限制酶切片段几何边界 | committed | project-created，可提交 | 10 bp 环形序列 EcoRI/BamHI 两切点；线性/环形片段、跨原点片段选区与序列均匹配 `golden/digest-fragments-001.json` |
| ligation-insert-mass-001 | `synthetic/ligation-insert-mass-001.json` | 连接反应插入片段质量计算 | committed | project-created，可提交 | insert mass = vector mass × insert/vector 长度比 × 摩尔比；ng/ug 单位换算匹配 `golden/ligation-insert-mass-001.json` |
| restriction-scan-metadata-001 | `synthetic/restriction-scan-metadata-001.json` | 限制酶扫描行元数据 | committed | project-created，可提交 | EcoRI inside-site、BsaI Type IIS outside-site、NotI non-cutter 的 cut geometry/overhang/site/positions 匹配 `golden/restriction-scan-metadata-001.json` |

## 已提交 synthetic 测序验证语料（v0.2 / T9）

`tests/corpus/sequencing-verdicts.json`（由 `scripts/corpus/build-sequencing-corpus.mjs` 确定性生成）+ golden 测试 `tests/corpus/sequencingVerdict.test.mjs`。判定结果**按构造已知**（突变是我们引入的），引擎须复现，回归集错判率为 0。覆盖 v0.2 总验收的已知正确/错误/跨原点用例：

| 场景 | 用途 | 期望 |
|---|---|---|
| clone-pass-full / cross-origin-pass / linear-pass | 干净全覆盖（含跨原点、线性） | PASS，0 variant |
| clone-pass-tworead-rc | 正向 + 反向互补两读段联合全覆盖 | PASS |
| clone-fail-snv / -insertion / -deletion / -multi | 已知 SNV/插入/缺失/多变异标注 | FAIL + 正确类型与坐标 |
| cross-origin-fail-snv | 变异坐标恰在原点（refPos 0） | FAIL + 跨原点坐标正确 |
| rc-fail-snv | 反向互补链变异，坐标回到正向参考系 | FAIL + refPos 25 |
| homopolymer-deletion | 同聚物 GGG 内缺失，仿射 gap 定位（确定性取最左 refPos 42） | FAIL + deletion |
| cross-origin-insertion | 插入坐标恰在原点（ref 59 与 0 之间） | FAIL + insertion refPos 0 |
| over-length-read | 读段比参考长（60bp 参考上的 80bp 读段，绕原点一圈） | PASS，全覆盖 |
| multiread-one-variant | 多读段一清一带 SNV，变异归属正确读段、任一坏读段即 FAIL | FAIL + readId 归属 |
| partial-coverage-warn / offtarget-warn | 无变异但覆盖不全 / off-target 未对上 | PASS_WITH_WARNINGS |

共 16 场景，回归错判率 0。真实样例（`clone-pass-001`、`clone-fail-snv-001`、`clone-fail-indel-001` 等，见上表）授权后放入 `fixtures/`，沿用同一断言扩展此回归集（带真实纳米孔/Sanger 错误谱）。

### 已提交 synthetic AB1 色谱语料

`tests/corpus/synthetic/ab1/` 由
`scripts/corpus/generate-ab1-fixtures.py` 确定性生成，覆盖干净读段、SNV、
插入、缺失、跨原点 SNV、低质量与混合峰。黄金契约位于
`tests/corpus/golden/ab1-synthetic.json`，真实解析器/判定/QC 集成测试位于
`tests/sequencing/ab1SyntheticFixtures.test.mjs`。

这些文件是项目自建模拟色谱，明确标注为 **not instrument output**。它们可公开
提交并用于回归，但不能替代真实仪器兼容性证据；团队授权的真实 AB1 仍应放入
`tests/corpus/fixtures/`，默认不提交。

### 已提交 Sanger 质量/修剪策略 golden

`tests/corpus/golden/sanger-trim-policy.json` 是项目自建的 CC0 合成质量数组与
混合峰索引，覆盖干净读段、低质量首尾、全低质量、自定义阈值、末端/内部混合峰。
期望区间采用 0-based half-open 坐标，测试位于
`tests/sequencing/sangerTrimProjection.test.mjs`。该策略只给出可审计的区间建议，
不重判或修改碱基；数据明确不是仪器输出，真实仪器兼容性仍为 `unverified`。

### 已提交 Sanger 修剪后重分析 golden

`tests/corpus/golden/sanger-trim-reverification.json` 是项目自建、CC0-1.0 的
合成参考序列与读段，覆盖干净首尾修剪、末端变体排除、内部变体保留、反向读段、
环形跨原点、无质量值的显式人工修剪，以及非法/过短区间。测试位于
`tests/sequencing/reverifyWithSangerTrims.test.mjs`，证明选择区间会实际作用于
sequence、每碱基质量和色谱映射后再进入确定性验证，同时不修改原始 parsed record。
该语料不是仪器输出，不提供真实 AB1 仪器兼容性声明。

## Fixture 记录模板

```text
ID:
Path:
Format:
Purpose:
Source:
License / permission:
May commit: yes/no
Expected:
Edge cases:
Last checked:
```

## Golden 文件 + 脚手架（P-0.5 已落地）

脚手架：`tests/corpus/loadCorpus.mjs`（加载/汇总）、`tests/corpus/*.test.mjs`（`node --test`）、`scripts/corpus/verify-corpus.mjs`（状态报告，不打印序列）。命令：`yarn test`、`yarn test:corpus`。

每个可提交的 synthetic fixture 对应一个 `tests/corpus/golden/<id>.json`。已有可运行示例 `circular-origin-001`（跨原点环形用例），golden 用 `summary` 比对：

```json
{
  "id": "circular-origin-001",
  "summary": {
    "name": "synthetic circular origin case",
    "circular": true,
    "length": 120,
    "featureCount": 2,
    "crossesOrigin": true
  },
  "source": "synthetic",
  "license": "project-created"
}
```

接入真实团队 fixture（T3/T5/v0.2）后，golden 改存**权威期望结果**（SnapGene 输出/文献/已知酶切），比对逻辑替换为对应的格式/比对/酶切 validator。
