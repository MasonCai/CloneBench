# FORMAT_FIDELITY — 格式支持与往返保真记录

> 状态：in progress（T3，2026-07-16）。文本格式（GenBank/FASTA/Teselagen JSON）的实际导入/导出/往返已用可重复脚本证明；`.dna` 读取与 Plasmidsaurus 真样仍 blocked 于授权清楚的 fixture；EMBL 判定为 unsupported。
>
> 证据脚本：[`tests/corpus/formatRoundTrip.test.mjs`](../tests/corpus/formatRoundTrip.test.mjs)（`corepack yarn test` 内运行，纯 Node，合成输入无第三方序列）。解析库：`@teselagen/bio-parsers@0.4.10`（OVE 编辑器所用，npm 可导入）。
>
> 关键陷阱（已被测试钉住）：① `genbankToJson`/`fastaToJson`/`jsonTo*` 为同步返回数组，`anyToJson` 返回 Promise——本仓统一 `await`。② `primer_bind`/`primer` 特征进入 `parsedSequence.primers` 而非 `.features`，只读 `.features` 会漏掉引物。③ FASTA 往返丢失环状拓扑。④ TG-JSON 导入按 `.json` 扩展名路由，不嗅探内容；缺 `.json` fileName 会被误判为 FASTA。⑤ EMBL 经 `anyToJson` 会被 FASTA 兜底解析器静默腐化（success:true 但序列损坏、拓扑/特征全失）——`*.embl` 必须在进入 `anyToJson` 前拒绝。⑥ `anyToJson` 的 success 不可信：垃圾输入也返回 success:true，须检查 messages 中的 “Invalid character” 警告。

## 1. 判定等级

- **native-lossless**：原生库格式或可证明无损路径，完整保留 ibioflow 需要的核心字段。
- **roundtrip-pass**：parse → export → parse 后核心字段一致。
- **lossy-with-warning**：格式天然有损，导出前必须提示用户。
- **read-only**：可读取但不可写出。
- **unsupported**：不可用或未实现。
- **unverified**：尚未用 corpus 证明。

## 2. 核心字段

每次格式验证至少比较：

- `name`
- `circular`
- `sequence`
- `features`
- `primers`
- `parts`
- `translations`
- `description`
- 私有字段保留情况

## 3. 当前矩阵

| Format | Import | Export | Fidelity | Evidence | Notes |
|---|---|---|---|---|---|
| Teselagen JSON | roundtrip-pass | native-lossless | roundtrip-pass | formatRoundTrip.test.mjs | `jsonToJsonString` 为内部无损表示；导入须 `.json` 扩展名；无 id 的对象首次导出会生成新 nanoid，已有 id 则稳定 |
| GenBank `.gb/.gbk` | roundtrip-pass | roundtrip-pass | roundtrip-pass | formatRoundTrip.test.mjs（跨原点 join + complement 已验证） | 序列被小写化；LOCUS/ACCESSION 排版有 cosmetic 差异；`primer_bind` 进 `.primers` |
| Plasmidsaurus `.gbk` | roundtrip-pass（走 GenBank 路径） | roundtrip-pass（GenBank） | roundtrip-pass | formatRoundTrip.test.mjs（合成 dialect）+ 待真样 `plasmidsaurus-001` | `name_PS`/`DEFINITION .`/小写碱基/`primer_bind` 已验证保留并往返；真样回归仍 blocked 于授权 fixture |
| FASTA | roundtrip-pass（仅 name+sequence） | lossy-with-warning | lossy-with-warning | formatRoundTrip.test.mjs | 往返**丢失环状拓扑**；多记录可用；header 空格不分隔 name/desc（只有 `\|`）；导出前必须告警 |
| SnapGene `.dna` | read-only（待真样验证） | **unsupported** | read-only | formatRoundTrip.test.mjs（确认无 `jsonToSnapgene`）+ 待真样 `dna-basic-001` | **写出明确不支持**（库无 `.dna` 序列化器）；读取需授权清楚的真 `.dna` 才能定论 |
| EMBL | **unsupported**（UI 已硬拒绝 `*.embl`） | **unsupported** | unsupported | formatRoundTrip.test.mjs（GenBank 拒绝；anyToJson 经 FASTA 兜底静默腐化） | 无 EMBL 解析器；`importSequenceFromFile` 已在进入 `anyToJson` 前拒绝 `*.embl`，避免“绿色成功 + 垃圾序列” |
| ApE `.ape` | lossy-with-warning（走 GenBank 路径） | roundtrip-pass（GenBank） | lossy-with-warning | formatRoundTrip.test.mjs + sequenceFormatIo.test.mjs | `ApEinfo_fwdcolor` 等保留在 `notes` 并往返，但**不自动映射到 `feature.color`**；导入现会明确要求视觉复核 |
| Plain text | lossy-with-warning | n/a | lossy-with-warning | formatRoundTrip.test.mjs（anyToJson 守卫）+ formatWarnings.test.mjs | `anyToJson` 走 FASTA 兜底，剥离非 IUPAC 字符；success 不可信，须查 messages 的 “Invalid character”；清洗/警告导入前必须二次确认 |

## 4. 记录模板

```text
Date:
Commit:
Tool/library version:
Fixture:
Source/license:
Operation:
Expected:
Actual:
Result:
Lossy fields:
User warning required:
Notes:
```

## 5. T3 完成条件

- ✅ 每个第一梯队格式都有 fixture 或明确 blocked 原因（GenBank/FASTA/TG-JSON 合成 fixture 已证；`.dna`/Plasmidsaurus 真样 blocked；EMBL unsupported）。
- ✅ `.dna` 读取结论写清楚（read-only，需授权真样才能定论；当前 blocked）。
- ✅ `.dna` 写出结论写清楚（**明确不支持**，库无序列化器）。
- ✅ 有损导出/导入告警：FASTA 导出前已接确认告警（当 DNA 序列为环状或含特征/引物时弹确认；蛋白 FASTA 不复用 DNA 拓扑/特征提示，见 `src/view/withEditorProps/index.jsx` `exportSequenceToFile` + `src/features/formats/formatWarnings.js`）；导入时 “Invalid character(s) detected and removed” 类消息已从 info 提升为 warning，且清洗/警告导入前必须二次确认；`*.embl` 已在进入 `anyToJson` 前硬拒绝（`importSequenceFromFile`）。
- ✅ 往返脚本可重复运行（`tests/corpus/formatRoundTrip.test.mjs`，`corepack yarn test` 内 18/18 通过）。

## 6. 往返证据记录

```text
Date: 2026-06-23
Commit: (this change)
Tool/library version: @teselagen/bio-parsers@0.4.10
Fixture: 合成（tests/corpus/formatRoundTrip.test.mjs 内联，无第三方序列）
Source/license: ibioflow 自撰，public-domain-equivalent
Operation: parse -> serialize -> parse（GenBank/FASTA/Teselagen JSON）
Expected: 核心字段（sequence/circular/features 含跨原点 join 与 complement 链向）稳定
Actual: GenBank/TG-JSON 往返稳定；FASTA 往返丢失环状（已钉为回归）；.dna 无写出；EMBL 经 anyToJson 静默腐化（已钉为守卫）
Result: PASS（10 项正向 + 守卫；见脚本）
Lossy fields: FASTA=拓扑/特征；ApE=color 未映射；plain text=非 IUPAC 字符
User warning required: FASTA 导出、plain-text 清洗导入、EMBL 拒绝——已接 UI；`.dna`/Plasmidsaurus 真样仍待授权 fixture
Notes: primer_bind -> .primers；TG-JSON 导入须 .json 扩展名；anyToJson success 不可信
```
