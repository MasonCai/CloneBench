# License 与 AI 集成设计

> 状态：架构决策草案，2026-07-14。本文定义模块边界和交互顺序，不授权跳过 `MILESTONE.md` 实现 P5 AI。

## 1. 产品决策

CloneBench 的本地库、编辑、验证、确定性克隆和本地导出保持免费、离线可用且无需账号。License 不是本地数据的门锁，只管理可选托管服务：托管 AI 额度、未来团队服务和需要服务端成本的集成。

无论授权是否过期或服务端是否可达，用户都必须能打开、编辑、保存、备份和导出本地数据。到期只撤销对应在线 entitlement，不把应用降级成只读查看器。

## 2. 当前实现审计

已有 `src/features/licensing/licenseManager.js` 使用 P-256 ECDSA 校验 `clonebench-license-v1` 签名 token，验签失败、过期、未生效和 audience 不匹配均失败关闭；客户端只包含公钥。这部分可保留为离线 entitlement snapshot 的验证器。

本轮修正的结构问题：

- 授权 UI 原本位于 `pages/Library`，现在归入独立 `features/licensing` 并拥有 `/license` 页面。
- token 读写和状态订阅从 UI 抽出，侧栏会显示真实状态，不再永远写“社区版”。
- 页面不再自动回显已保存 token；只有用户主动粘贴时才显示草稿，并默认遮挡。
- 未注册状态不再展示一整屏“未设置”字段；只在存在签名 payload 时显示授权详情。

当前 token 是签名快照而非密码或 API 密钥，因此篡改会被公钥校验拒绝；但现有浏览器存储仍只是过渡适配。上线在线注册前必须补齐真实 issuer、密钥轮换、撤销、设备管理和安全存储，不能把当前静态公钥验证误称为完整激活系统。

## 3. 独立模块边界

```text
src/features/licensing/
  licenseManager.js        签名快照解码和验证（纯逻辑）
  licenseState.js          本机快照存取和状态事件（可替换 adapter）
  useLicenseStatus.ts      React 只读状态入口
  ui/LicenseCenter.tsx     注册、状态、移除的产品界面

src-tauri/src/licensing/   P5 前按需新增
  vault.rs                 登录 refresh token / BYO key 安全存储
  device.rs                安装 ID 与设备显示名；不采集原始硬件详情
  entitlement.rs           缓存、刷新、宽限期和撤销状态

src-tauri/src/integrations/licensing/
  provider.rs              activate / refresh / deactivate provider trait
  hosted.rs                选定供应商后的薄适配层
```

供应商协议不得渗入 React 页面或确定性生物学引擎。`LicenseCenter` 只消费统一状态：`community / active / grace / expired / invalid / offline`。

## 4. 推荐注册流程

### 4.1 默认社区状态

- 首次启动不弹注册框，不要求登录。
- 授权中心明确列出“本地工作台始终免费”。
- 可选托管功能被触发时才解释其账号、成本和数据边界。

### 4.2 在线账号激活（托管服务启用时）

1. 用户在授权中心选择“登录并启用托管服务”。
2. 使用系统浏览器完成 OAuth/邮箱登录，桌面端只接收短期授权码。
3. Rust 端交换 session；refresh token 进入桌面安全保险库。
4. 服务端返回短期签名 entitlement snapshot，桌面端离线验签并缓存。
5. UI 显示方案、到期时间、当前设备和托管额度；不展示内部 token。

### 4.3 共享实验室电脑

单独提供 machine token 路径，设备名称由管理员填写；不要求每位使用者登录。Geneious 2026 的 Machine Access Token 也把“共享实验室电脑”与个人账户激活分开，这是符合真实实验室环境的必要路径。

### 4.4 离线和失败策略

- 签名 snapshot 支持有限宽限期；宽限期只影响在线服务。
- 断网、服务端故障、设备数超限或撤销，都不得影响本地数据操作。
- 移除注册必须明确说明只释放托管服务，不删除项目或序列。

SnapGene 和 Geneious 目前都把激活、设备席位和解除激活作为独立流程；Keygen 的官方模型也把验证、设备激活和停用拆开。CloneBench 应保留这些状态边界，但避免竞品“断网后进入受限模式”的核心体验。

参考：

- SnapGene activation: https://support.snapgene.com/hc/en-us/articles/10304161780628-Download-Install-and-Activate-SnapGene
- SnapGene unregister: https://support.snapgene.com/hc/en-us/articles/10304162505492-Unregister-SnapGene
- Geneious machine access token: https://help.geneious.com/hc/en-us/articles/42708120251540-How-to-activate-Geneious-Prime-with-a-Machine-Access-Token
- Keygen machine activation model: https://keygen.sh/docs/activating-machines/
- Tauri Stronghold: https://v2.tauri.app/plugin/stronghold/

## 5. 安全存储决策

- 签名 entitlement snapshot：可缓存到 app data，但每次读取都重新验签；不信任缓存里的 plan/features。
- refresh token、BYO AI key、厂商 API token：必须放 Rust 控制的安全保险库，不进 `localStorage`、SQLite、日志、遥测或前端 Redux。
- Tauri Stronghold 是当前首选候选，但其 vault 解锁体验和跨平台恢复策略需在引入依赖前做原生 smoke；若最终改用系统 Keychain/Credential Manager，也只替换 vault adapter。
- 设备标识默认使用随机 installation ID；如服务商要求 machine fingerprint，只上传不可逆 HMAC，不发送 MAC 地址、磁盘序列号或原始硬件 GUID。
- 私钥只存在于 issuer/KMS，永不进入仓库、CI artifact 或客户端。生产公钥必须支持 `kid` 和轮换；当前 v1 固定公钥不能直接作为生产密钥生命周期方案。

## 6. AI 最合适的产品入口

第一入口不是全局聊天框，而是确定性结果旁的“解释与下一步”。Benchling AI 强调把模型接到已有结构化数据和工作流，而不是让用户把数据搬到孤立聊天窗口；CloneBench 更应利用本地确定性证据这一优势。

优先顺序：

1. **Verify 结论解释**：在 PASS / WARN / FAIL 和证据表旁提供“解释此结果”。默认只发送 verdict、coverage、variant 摘要、质量告警和算法 provenance，不发送完整序列。AI 可解释风险和建议复核步骤，不能修改 verdict。
2. **克隆方案复核**：C 引擎完成后，AI 把确定性产物、junction、失败原因翻译成实验步骤或备选方案。任何 AI 提议必须重新进入 C 引擎模拟，通过后才标为“已验证方案”。
3. **编辑器选区助手**：用户主动选择 feature/区间后执行“解释选区”“生成操作清单”。默认只给 feature metadata；需要碱基内容时显示发送预览并二次确认。
4. **Library 工作整理**：对本地名称、标签、版本历史做离线组织建议；默认不读取序列。批量改名/移动必须预览后确认。

不优先做：悬浮聊天气泡、无上下文“问任何问题”、AI 直接写序列、AI 自行判定克隆正确、默认把整条质粒发送给托管模型。

参考：Benchling AI 将 agents/models 连接到平台内结构化数据和实验工作流：https://www.benchling.com/blog/introducing-benchling-ai

## 7. AI 请求契约

所有 provider 共用最小请求信封：

```ts
type AiRequestEnvelope = {
  intent: "explain-verification" | "review-clone-plan" | "explain-selection";
  sourceDocumentId: string;
  deterministicEvidence: unknown;
  disclosure: "metadata-only" | "selected-region" | "full-sequence";
  provider: "byo" | "hosted" | "local";
  consentReceipt?: { confirmedAt: string; fields: string[] };
};
```

规则：

- `metadata-only` 无需序列上传确认；`selected-region` 和 `full-sequence` 在托管 provider 下必须显示字段预览并二次确认。
- provider 返回建议和引用，不返回可直接覆盖确定性 verdict 的字段。
- 涉及序列/引物/克隆策略的建议必须携带 `verificationStatus: pending | verified | rejected`，只有确定性引擎可以把它改为 `verified`。
- AI 对话、缓存、错误日志和成本记录不得包含未授权的序列内容。

## 8. 分阶段落地

**现在（不跳里程碑）**

- 独立 License Center、真实状态、离线签名校验和免费核心承诺。
- 保留 provider/vault 边界文档，不接真实登录、计费或模型。

**C 与 v0.3 完成后**

- 确认商业模式和 issuer；实现设备激活、停用、密钥轮换、撤销与原生安全存储。
- 把首个 AI slice 定为 Verify 证据解释，先走 BYO-Key 或本地测试 provider，再评估托管额度。

**P5**

- 三 provider 模式共用请求信封、隐私确认、预算/限流和确定性复核。
- Hosted AI 才读取 License entitlement；BYO-Key、离线模型和本地核心不被托管授权锁住。
