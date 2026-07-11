# PRE_DEVELOPMENT_AUDIT — 开发前风险审计

> 审计日期：2026-06-21
> 状态更新：2026-06-23（P-0/T1/T2a/RF-2 等已推进；本文件保留原始证据，并在关键阻塞处记录当前状态。）
> 工具：`~/.local/bin/codegraph` v0.9.3、`rg`、Corepack Yarn、TypeScript、Vite、Cargo。
> 用途：记录当前仓库证据和阻塞。任务拆解见 [MILESTONE.md](./MILESTONE.md)，执行顺序见 [EXECUTION_PLAN.md](./EXECUTION_PLAN.md)。

## 1. 总结

原始结论：当前项目不适合直接进入功能开发，必须先完成 P-0 基线治理。当前状态：P-0 基线治理已基本完成；仍需按 [MILESTONE.md](./MILESTONE.md) 继续关闭完整 T2/T3... 与 T11 RF-5（工程许可证闸门已加，最终 NOTICES/人工复核未关）。

阻塞项：

| ID | 严重度 | 问题 | 证据 | 对应任务 |
|---|---|---|---|---|
| A-1 | P0 | 不是 git 仓库，无法可回滚开发 | `git status` 报 `not a git repository` | P-0.0 |
| A-2 | P0 | 包管理器冲突 | `yarn.lock` + `package-lock.json` 并存；`npm ci` 失败；`corepack yarn install --frozen-lockfile` 成功但有警告 | P-0.1 |
| A-3 | P0 ✅ | 前端基线不绿（P-0.2 已处理） | 原：`check-types` 缺 typings；`build` 缺 `terser`；无 `lint` 脚本。现：见 §6 解决记录 | P-0.2 |
| A-4 | P0 ✅ | Rust 基线（P-0.3 已处理） | `cargo update -p time`(→0.3.49) 后 `cargo check` 绿（22s）；Tauri 2 迁移仍待 P-0.4 | P-0.3/P-0.4 |
| A-5 | P0 ◐ | demo 壳已移除；完整本地库仍未全部验收 | 原：`EditorDemo` 硬编码示例；`onSave` 只 toast/callback。现：`src/router/index.tsx` 进入 Library/Editor；Library 已接 list/search/open/duplicate/delete；Editor 已接 save/save-as/import/duplicate/delete 与版本历史读取；完整 T2（autosave、文件夹 UI、重启保留、崩溃恢复、原生保存流）仍按里程碑继续 | T1 ✅ / T2 未全关 |
| A-6 | P0 ✅ | 远程上传序列路径（潜在） | 原：`alignmentTool.jsx:197` 构造整序列 payload POST 到 `j5server.teselagen.com`。现：运行代码移除远程 `fetch`，改走本地 `biomsa.align`，并有 MSA/pairwise/reference-read 适配测试 | P-0.7/T1 |
| A-7 | P0 ◐ | 合规红旗剩 RF-5 | RF-1 字体、RF-2 默认酶表、RF-3 BAC、RF-4 alignment 外发已关闭；`check:licenses` 已接入 `verify` 并阻断 unknown/unlicensed/纯 copyleft；最终 NOTICES/逐包人工复核仍待 T11 关闭 | P-0.7/T11 |

## 2. CodeGraph 结果

命令：

```bash
~/.local/bin/codegraph init -i .
~/.local/bin/codegraph status --json .
```

结果：

- files: 346
- nodes: 3030
- edges: 5564
- languages: JavaScript, JSX, TypeScript, TSX, Rust
- 主要代码集中在 `src/view/` OVE 移植层。

关键入口：

- 原 `src/pages/EditorDemo/index.jsx` 已删除；当前入口是 `src/router/index.tsx` -> `src/pages/Library` / `src/pages/Editor`。
- `src/view/Editor/index.jsx`：OVE 编辑器主体。
- `src/view/withEditorProps/index.jsx`：保存、导入、导出、编辑器 props 聚合。
- `src/view/updateEditor.jsx`：外部 sequenceData 写入 Redux。
- `src/view/redux/index.jsx` 与 `src/store.ts`：VectorEditor Redux reducer/middleware。
- `src/services/tauri/libraryClient.ts`：前端 typed invoke client；Rust 命令在 `src-tauri/src/commands/`。

架构判断：

- Library/Editor 不能靠修改现有单一路由完成，需要新应用壳。
- 持久化要通过 `EditorPage` adapter 接 OVE 回调，不能把业务存储写进 `src/view/`。

## 3. 命令基线

### 安装

```bash
npm ci
```

失败：React 18 与 Blueprint 3 peer dependency 冲突。

```bash
npm ci --legacy-peer-deps
```

失败：`package-lock.json` 与 `package.json` 不同步。

```bash
corepack yarn install --frozen-lockfile
```

成功，但警告存在 `package-lock.json`。

### 前端

```bash
corepack yarn check-types
```

失败：

- `react-dom/client` 缺类型。
- `react-router-dom` 缺类型。
- `redux-form` 缺类型。

```bash
corepack yarn build
```

失败：

- `[vite:terser] terser not found`。

```bash
corepack yarn run lint
```

失败：

- `Command "lint" not found`。

### Rust

```bash
cd src-tauri
cargo check
```

失败：

- `time-0.3.34` 在当前 Rust 1.94 下触发 `E0282`。

## 4. 代码证据

### Demo 壳 / 本地库入口

- 原始阻塞：`src/router/routers.tsx` 只注册 `EditorDemo`；`src/pages/EditorDemo/index.jsx` 构造器写入 `DemoEditor` 和 `exampleSequenceData`；`EditorDemo` 的 `onSave` 只执行 `console.info`、toast、`onSuccessCallback()`。
- 当前状态：`src/pages/EditorDemo/` 已删除；`src/router/index.tsx` 注册 `/library` 与 `/editor/:id`；`src/pages/Editor/index.tsx` 的 `onSave` 调用 `libraryClient.create/update`，普通浏览器预览仍以 temporary/coming-soon 方式提示。
- 未全关范围：T2 已有文件型 DB reopen 自动化证据；原生 Tauri 保存流、关闭重开 UI、崩溃恢复仍需继续按里程碑实机验证。

### OVE 关键连接点

- `src/view/withEditorProps/index.jsx`
  - `handleSave`
  - `importSequenceFromFile`
  - `exportSequenceToFile`
- `src/view/updateEditor.jsx`
  - 将外部 `sequenceData` tidy 后 dispatch 到 `VectorEditor`。

### 网络路径

- `src/view/ToolBar/alignmentTool.jsx:183-206` 中 `seqInfoToSend` 包含 `sequence/name/id`，POST 到 `http://j5server.teselagen.com/alignment/run`。
- 全量扫描确认：`src/` 下唯一会发送数据的端点即此处；其余 teselagen/GitHub/StackOverflow 链接均为注释或帮助 href，非运行时外发。
- 该 `fetch({url,...})` 为非标准签名（文件无 `fetch` import），且 `replaceProtocol` 把 `http://` 换成页面协议（Tauri 下为 `tauri://`）→ 实际大概率不会成功外发，属**潜在**而非活跃；仍须移除/改本地 biomsa。
- 2026-06-22 更新：运行代码中的 `j5server`、`alignment/run`、`REMOTE_J5`、`replaceProtocol` 路径已移除；alignment tool 改用 `src/view/ToolBar/localAlignment.js` 调用本地 `biomsa.align`，不再组装远程上传 payload。

### 合规红旗

- `src/view/Menlo.ttf`
- `src/view/Monaco.ttf`
- `src/view/style.css` 引用 Menlo/Monaco。
- 原 `src/view/selectors/restrictionEnzymesSelector.jsx` 使用 `@teselagen/sequence-utils` 默认酶表；2026-06-23 已改为空 registry，构建通过 Vite alias 避开 `sequence-utils`/`bio-parsers` 中的未知来源默认酶表。
- 原 `src/exampleData/pBACe3.6 GRCm39 insert.gb` 来源未记录；2026-06-22 已从仓库删除，避免随源码分发未知来源 BAC 数据。

## 5. 后续处理位置

- 任务和验收：`MILESTONE.md`
- 执行顺序：`EXECUTION_PLAN.md`
- 存储设计：`STORAGE_DESIGN.md`
- 冒烟验证：`SMOKE_CHECKLIST.md`
- 合规记录：`docs/compliance/`
- 语料需求：`tests/corpus/MANIFEST.md`

## 6. 审计附注

- `.codegraph/` 已加入 `.gitignore`，避免本地索引目录误提交。
- 本审计是 2026-06-21 的快照；完成 P-0 后应更新或归档本文件中的已解决阻塞。
- ✅ 已解决：A-1 —— 2026-06-21 已 `git init` 并提交 baseline（`main` 分支），P-0.0 完成。
- ✅ 已解决：A-2（P-0.1）—— 固定 Yarn 1（`packageManager: yarn@1.22.22`）、删除 `package-lock.json` 消双锁；`corepack yarn install --frozen-lockfile` 可重复。
- ✅ 已解决：A-3（P-0.2）：
  - check-types 绿——`react-dom/client`/`react-router-dom`/`redux-form` 暂用 ambient shim（`src/types/vendor-shims.d.ts`），待 npm registry 稳定后换 `@types/*`。
  - build 绿——移除 Tauri 桌面不需要的 `@vitejs/plugin-legacy`（消除 terser 依赖；该 devDep 暂留 `package.json` 以保持 lock 一致，待可联网时 `yarn remove`）。
  - lint 绿且 scoped——ignore vendored `src/view`、scratch、exampleData、待退役 EditorDemo、demo-only renderToggle、bulk i18n 字典、`dist`；关闭 `import/no-cycle`（OVE 图上的性能炸弹，否则 `eslint .` 不终止）与 `react/prop-types`（TS 冗余）；config 文件加 node globals；authored 代码经 `eslint --fix` 清理。
  - **residual debt（owner：团队）**：① 待联网装 `@types/react-dom`/`@types/react-router-dom`/`@types/redux-form` 并去 shim；② 待联网 `yarn remove @vitejs/plugin-legacy`；③ i18n 字典与 OVE 暂不纳入 lint。
- ✅ 已解决：A-4（P-0.3）—— `cargo update -p time`（0.3.34→0.3.49，连带 serde/syn 的 semver 内升级）后 `cargo check` 绿（22s）。**toolchain：rust/cargo 1.94**；Tauri 1 需 `time ≥ 0.3.36`。仅 `Cargo.lock` 变更。注：Tauri 1→2 迁移在 P-0.4，将重写 Cargo 依赖。
- ✅ 已解决：P-0.4 Tauri 1→2 迁移（构建级验证）—— `cargo tauri migrate` + 人工收尾；`cargo check` 绿（tauri 2.11.3 + plugin-fs/dialog/shell）、前端 `build`/Chrome 渲染绿。residual：JS `@tauri-apps/cli` 未升 `^2`（npm 平台二进制本环境间歇失败，本地用 `cargo tauri`）、原生 GUI 冒烟 + fs scope 收紧待实机/评审。详见 MILESTONE P-0.4。
- ✅ 已解决：`verify.sh` 基线闸门补强——前端 `build` 与 locked `cargo check` 已纳入硬门槛，不再沿用 A-4 初期的 informational Rust check。
- ⏳ 仍未解决：A-5 中完整 T2 验收项（Library/Editor 核心存储流已接上；autosave 和文件夹 UI 已接；文件型 DB reopen 已自动化覆盖；原生 Tauri 保存流、关闭重开 UI、崩溃恢复仍需实测）、A-7 中 RF-5（工程许可证闸门已接入；NOTICES/逐包人工复核仍待 T11）。
- 网络说明：本环境 crates.io 可用（cargo 正常）；npm registry 出现过 "registry may be down" 间歇失败（P-0.2 因此用 shim + 移 plugin-legacy 规避）。P-0.4 需 `@tauri-apps/api@2`/`cli@2`（npm）+ tauri 2 crates，开工前需确认 npm 可用。
- ✅ 已解决：A-6（P-0.7/T1）—— `alignmentTool.jsx` 已移除远程 fetch/URL/payload，改用本地 `biomsa.align`；`corepack yarn test` 覆盖 MSA、pairwise、reference-read 到 Redux payload 的映射。注意：这只是本地 alignment 适配，不等同于 v0.2/T8 的环形感知测序验证引擎。
