# RED_FLAGS — 合规/隐私红旗登记（发布闸门）

> P-0.7 登记。单一真理来源：所有合规/隐私红旗在此登记并跟踪到关闭。
> **发布规则**：任何 `open` 状态的红旗未解决，不得产出公开发布构建（对应 v0.3 / T11 合规闸门）。
> 数据来源细节见 [DATA_SOURCES.md](./DATA_SOURCES.md)、许可见 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)、NOTICES 见 [NOTICES.md](./NOTICES.md)。非法律意见，上线前请 IP 律师复核 REBASE/GPL 边界。

| ID | 类型 | 项 | 风险 | 证据 | 状态 | 解决于 | owner |
|---|---|---|---|---|---|---|---|
| RF-1 | 字体 | `src/view/Menlo.ttf`、`Monaco.ttf` | Apple 专有字体，不得分发 | 已删除旧字体；`src/view/style.css` 改用 `Source Code Pro` OFL-1.1 字体；license 位于 `src/view/fonts/source-code-pro/LICENSE.md` | resolved | **T6**（换 OFL 等宽） | 团队 |
| RF-2 | 数据/IP | 默认限制酶集 | 可能派生自 REBASE（CC BY-NC，非商用），不得打包 | 默认酶表已禁用：`src/view/utils/restrictionEnzymeRegistry.js` 导出空 registry；`vite.config.js` 将 `@teselagen/sequence-utils` 与 `@teselagen/bio-parsers` 根入口改走不含默认酶表的源码/安全入口；`rg "Eco196I\|Uba1126I\|ErpI\|Bme18I\|AvaII\|BsaI\|EcoRI" dist/assets -S` 无命中 | resolved | **P-0.7**（禁用未知来源默认酶表；未来恢复默认酶库需重新核源） | 团队 |
| RF-3 | 数据 | `src/exampleData/pBACe3.6 GRCm39 insert.gb`（~1.4MB BAC） | 再分发许可不明 | 已从仓库删除；后续 BAC 性能测试必须使用私有 fixture 或来源/许可清楚且记录到 `DATA_SOURCES.md` 的样例 | resolved | **P-0.7/T11**（移除未知来源可分发数据） | 团队 |
| RF-4 | 隐私/网络 | 远程 alignment 上传 | 把整条用户序列 POST 到远程 alignment 服务，违反本地优先 | 已移除 `src/view/ToolBar/alignmentTool.jsx` 的远程 `fetch` 路径；现走 `src/view/ToolBar/localAlignment.js` 本地 `biomsa.align`；`tests/alignment/localAlignment.test.mjs` 覆盖 MSA、pairwise、reference-read 映射 | resolved | **P-0.7/T1**（本地 biomsa，移除外发） | 团队 |
| RF-5 | 许可 | OVE 与 `@teselagen/*` | MIT——可商用，但须保留版权声明 + NOTICES | 已新增 `corepack yarn check:licenses` 并接入 `verify`；2026-06-23 扫描 npm 831 + Cargo 435 条记录，无 unknown/unlicensed/纯 copyleft；仍列出 `@teselagen/*` tarball root NOTICE 缺口、`jszip`/`r-efi` 双授权选择、MPL-2.0 crates | open（工程闸门已建，最终 NOTICES/法律复核未关） | **v0.3/T11**（生成 NOTICES，逐包复核） | 团队 |
| RF-6 | 应用安全 | Tauri 加固：CSP / fs scope / shell 插件 | CSP=null + 过宽 fs 写 scope 会放大任何未来注入；本地优先 app 解析不可信文件时尤需纵深防御 | 2026-06-24 四路对抗安全复审 + 三路加固派生。**已应用**：export 路径校验（`003c2fb`，含测试）；CSP 启用（`94fbf25`）；移除未用 shell 插件（`713fcf9`）；fs 写 scope 去 `$HOME/**`（`33f14da`）。确认无问题项：SQL 全参数化、无命令可达 panic、SVG 导出经 `XMLSerializer` 转义（无存储型 XSS）、toastr/React 转义、产品层无序列泄漏、`restore_backup` 路径稳健。残留：CSP 与 fs scope 仅运行时可证，待 release 实机 smoke（见下「RF-6 待办」） | open（代码加固已落；CSP/scope 需 release smoke 确认后转 resolved） | **v0.3/T11**（安全加固） | 团队 |

## RF-6 待办 / 收口状态

加固已据 3-agent 静态派生应用（每项单独 commit、`cargo check`/`build`/`test` 通过）。CSP 与 fs scope 的运行时行为 headless 无法证，故 RF-6 暂留 `open`，待下列 **release** 实机 smoke 通过后转 `resolved`：

1. **CSP（已应用 `94fbf25`，待 release smoke）**：`tauri.conf.json` `security.csp` 已设
   `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-src 'self'`。
   派生依据：production bundle 内所有 `eval`/`Function` 路径均为死代码（WebKit 有 `window`，全局 shim 不触发），故 `script-src 'self'` 不需 `'unsafe-eval'`。**smoke 用 `cargo tauri build` 后运行 release 包**（非 `tauri dev`——Vite HMR 与 CSP 交互），确认 OVE/Blueprint 渲染、图导出（blob/data）、CSV 导入无 CSP 违规。回退：白屏/EvalError 则加 `'unsafe-eval'`；启用 PapaParse worker 则加 `worker-src blob:`。
2. **fs 写 scope（已应用 `33f14da`，待 release smoke）**：`fs:allow-write-file` 已去 `$HOME/**`，留 `$DESKTOP/$DOWNLOAD/$DOCUMENT/**`。派生依据：dialog `save()` 在运行时对用户所选路径 `allow_file()` 授权，与静态 allow-list 无关，故任意目录的对话框保存仍可写；library 持久化走 rusqlite 不经 plugin-fs。**release smoke**：把图/序列导出到 `$DOWNLOAD/$DOCUMENT/$DESKTOP` 之外的对话框所选目录，确认仍能写（debug 不强制 scope，必须用 release 验证）。
3. **移除未用 shell 插件（已应用 `713fcf9`，已完成）**：`cargo build`/`test` 通过、Cargo.lock 已去 `tauri-plugin-shell`；纯死代码移除，无运行时残留风险。
4. **低优先（未做，按 OVE 边界从简）**：`withEditorProps.jsx` 导出 `defaultPath` 未经 `sanitizeExportBaseName`（仅影响对话框预填，fs scope 服务端兜底，不可利用）；OVE 端口导入失败 `console.error` 打印解析结果（dev console，非遥测/日志，非真泄漏）。二者均在 OVE 端口内。

## 已知但当前不触发（无需登记为 open）

- **pLannotate（GPLv3）**：未集成；若将来用，只能独立进程或自建注释集，不得链入闭源核心。
- **SnapGene 私有内容/常见特征库**：未照抄；`.dna` 读写属互操作可做。

## 关闭规则

- 每条红旗关闭时：把状态改 `resolved`，附 commit/PR 证据与（如涉及法律边界）复核记录。
- RF-2 当前关闭方式是"不打包未知来源默认酶表"，不是确认原数据来源可商用。未来恢复任何默认酶库前，仍需团队（必要时 IP 律师）确认事实可考来源与再分发许可。
- RF-3 若未来重新引入 BAC fixture，必须记录来源/许可与再分发状态，Agent 不得自行判定未知数据可分发。
