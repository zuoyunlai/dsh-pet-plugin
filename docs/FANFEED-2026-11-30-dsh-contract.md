# dsh-pet × DSH 契约反哺与修订报告（2026-11-30）

- 对照基线：DeepSeek Harness **0.2.2-rc.5**（Desktop 安装，`DSH_INSTALL_DIR` 指向 app.asar 内 `@deepseek-ai/dsh`）
- 被审对象：`dsh-pet-plugin` 1.28.0（本仓工作区，commit 9687fba 之后）
- 报告性质：只读审计 + 随后落地修订的**过程台账**（修订状态逐项回填）
- 审计方法：`cordis_inspect_query` 活体目录（Event / Service / Slots / Theme）+ app.asar 内包源码 + dsh-doc 的 practices / plugin-development / ui-plugin 文档 + `plugin_doctor` + 全量测试

---

## 0. 结论

**工程完成度高，但「契约贴合度」中等。** 入口、打包、插槽、主题、生命周期这一层几乎满分；事件面、LLM 路由、状态存储、i18n、鉴权、索引注入六处仍是自造轮子。其中两处是硬缺陷：

1. **7 个事件订阅只有 `tools/result` 会响**（其余 6 个把 SessionEvent 类型当成了 Cordis 事件）；
2. **README 的版本声明与 `package.json` 相反**，且主推安装命令不会把 bundle 注册进 `dsh.profile.bundles`。

评分（满分 10，按维度而非功能）：

| 维度 | 分 | 判定 |
|---|---|---|
| 入口与打包 | 9 | bundle/patch/exports/icon/engines 形状正确；README 两处反向声明 |
| 宿主事件面 | 4 | 7 个订阅只有 1 个命中；thinking/review/done 不可达 |
| 宿主服务使用 | 6.5 | webServer/commands/tools 形状对；llm 路由漏必填字段并硬编码回落 |
| 客户端契约 | 7 | ModuleLoader id/插槽/React/主题全对；未用 ctx.locale 与全局 session hooks |
| 数据与状态 | 6.5 | 自管 state.json + localStorage；home 解析漏显式配置 |
| 安全边界 | 6.5 | 自建 Host/Origin 闸，未接 connection 准入；变更端点对本地任意进程开放 |
| 测试与可观测 | 7 | 174 pass / 1 环境失败；事件面与 README 未进测试对账 |
| 文档一致性 | 5 | 两处硬矛盾 + 4 个宿主不读的装饰字段 |

> 结论一句话：**不是「各种实现都最佳」。它是一份完成度很高、自我防御很细的插件，但宿主已有的六条通道被换成了自造实现。**

**修订后复核（2026-11-30 13:10）**：F1（事件面）、F2/F3（文档与安装）、F4（LLM 路由）、F5（索引注入）、F7（i18n）、F10（`ctx.tools`）、F13（hoverTimer/自检）已闭合；F6 由「全局 hooks + 保留 /ping 工具通道」部分收敛；F8 的 home 部分已修、storageDomain 记录不采纳；F9 由「token + connection.admit 双通道」收敛；F11/F12 记录定位。修订后 `plugin_doctor` 25 PASS / 3 WARN，全量测试 186 pass / 9 环境失败 / 1 skip。

---

## 1. 核实口径与证据来源

| 编号 | 来源 | 用途 |
|---|---|---|
| E1 | `cordis_inspect_query` → Event `listEvents` | 确认 `turn/start`、`step/start`、`tool/call`、`assistant/message`、`turn/end`、`tool/result` **不在** Cordis 事件目录 |
| E2 | `cordis_inspect_query` → Event `agent/status` / `agent/assistant-stream` | 取得真实实时事件的精确 payload（`{agent,status}`、`{agent,frame}`） |
| E3 | `cordis_inspect_query` → Service `llm` / `agentDefaultModel` | `GenerateOptions.provider|model` 必填；`currentSelection()` 存在 |
| E4 | app.asar 内 `dsh-host-webserver/README.md:68-69`、`src/injections.ts` | `tapIndex` 是逃生口；结构化行是 `webserver/index-inject` + `{kind:'global'}` |
| E5 | app.asar 内 `dsh-client-ui-renderer/src/client/registry.ts:94-98,209-270,740-747` | `locale` 选项语义、`slots.inject/register` 由 fiber effect 拥有 |
| E6 | `cordis_inspect_query` → Slots `shell.overlay` / `conversation.input.right` | 标准 props 含 `useSessions`/`useSessionStatus`/`useSessionRetainInfo`；`label` 支持 thunk |
| E7 | app.asar 内 `dsh-client-locale/src/client/index.ts:390-478` | `register(ns, dicts)` / `bind(ns)` / `{name}` 插值 |
| E8 | app.asar 内 `dsh-client-connection/README.md:34-53`、`src/rpc-host.ts:123` | `/api` 每个 RPC 都要已认证 Peer；`admit({headers})` 返回 `{peer}` 或 `{rejection}` |
| E9 | app.asar 内 `dsh-storage-domain/README.md`、`dsh-storage/README.md` | `storageDomain` 面向「非会话业务状态」，需 zod domain spec |
| E10 | app.asar 内 `dsh-home-paths/src/index.ts:101-136` | home 优先级：显式配置 > `$DSH_HOME` > `~/.dsh`（空值视为未设） |
| E11 | app.asar 内 `dsh-package-manifest/src/types.ts:32-41` | `DshManifest` 只有 manifestVersion/bundle/profile/client |
| E12 | app.asar 内 `dsh/src/args.ts:188`、`dsh/src/plugin.ts` | `dsh plugin ...` 只转发 pnpm，不写 `dsh.profile.bundles` |
| E13 | `plugin_doctor`（绝对路径） | 24 PASS / 4 WARN / 5 SKIP，总判定 WARN |
| E14 | 全量测试（逐文件进程内跑） | 174 pass / 1 fail（`spawnSync git EPERM`，沙箱环境） |

### 1.1 测试与体检原始结果

- `tests/assets｜focus｜host｜notify｜overlay.dom｜readme｜runtime｜state｜voice` 全部通过；`push-api.test.mjs` 唯一失败为 `spawnSync git EPERM`（本会话沙箱禁止嵌套进程），不计代码缺陷。
- `node build.mjs` 同样因 `execFileSync(node, …)` 被沙箱拦下（失败发生在写盘前，产物未变）。
- `plugin_doctor`：K1（`ctx.tools` 未 inject）、K3（定时器/监听）、K4（Schema 含箭头函数）、X1（旧发行线不满足 peer）四条 WARN；K3/K4 经源码核对为部分误报（见 §2.2）。

---

## 2. 事实台账

### 2.1 确认的问题

| # | 事实 | 证据 | 影响 |
|---|---|---|---|
| F1 | 订阅了 6 个不存在的 Cordis 事件：`tool/result`（单数）、`turn/start`、`step/start`、`tool/call`、`assistant/message`、`turn/end`；只有 `tools/result` 有效 | `index.js:176-218` vs E1；`docs/subsystems/session.md:43/89/109` | `hostPhase` 只会是 `tool`；`thinking/review/done` 分支不可达；按 agent 归属只剩工具事件；20s 自检只在工具事件为 0 时告警 |
| F2 | README 声称「刻意不声明 peer、安装器不强制 engines」，与 `package.json` 相反 | `README.md:177-181`、`README-zh.md:191-195` vs `package.json:44,113`；DSH `plugin_manager` 文档 | 0.1.x 上不是「装上挂不出来」而是装不上；文档误导 |
| F3 | 主推安装命令 `dsh plugin --profile desktop add …` 只转发 pnpm，不写 `dsh.profile.bundles` | E12 | 按 README 装完包不会被启用，用户还得手工加 bundles 行或走 UI |
| F4 | `llm.stream` 在留空时省略必填的 `provider/model`，靠 `NO_ADAPTER` 后硬编码 `deepseek-account/deepseek-flash` 兜底 | `index.js:727-772`；E3 | 「跟随宿主当前路由」不成立；路由不可用时多打一次请求且报错信息误导 |
| F5 | 索引注入用 `tapIndex` 拼 `<script>`，而非 `webserver/index-inject` 的 `{kind:'global'}` 行 | `index.js:826-840`；E4 | 静态部署只携带结构化行，tap 不会被带走；手拼 HTML 也无必要 |
| F6 | 8s 常驻 `/ping` 轮询承担运行/结束状态；根插槽已有 `useSessions/useSessionStatus` 未用 | `index.js:219-385`、`60-behavior.js:14-39`；E6 | 常驻请求；8s 粒度；无会话选中时 `running` 只能靠 phase 边沿（而 phase 又缺事件） |
| F7 | i18n 未接 `ctx.locale`：`locale: 'pet'` 未注册命名空间，`label` 传静态字符串，组件用自己的 `t()` | `client.js:6143-6160`；E5/E7 | 语言切换后 slot label 不跟随；`locale` 选项成死配置；无法被宿主语言链扩展 |
| F8 | 状态自管 `$DSH_HOME/dsh-pet/state.json`，home 自行解析（`env || ~/.dsh`，空白值未处理） | `index.js:291-374`、`lib/registry.js:46-55`、`lib/tts.js:20-25,116`；E10 | 显式配置 home 时可能写错目录；重复实现原子写与版本 |
| F9 | 端点准入自建 Host/Origin/Sec-Fetch-Site 三闸；未接 `connection.admit`；无 Origin 的本地进程一律放行 | `index.js:430-530,1354-1365`；E8 | `/chat`（烧 token）、`/state`（读写聊天记录）、`/tts` 对本地任意进程开放 |
| F10 | `ctx.tools` 属性兜底访问 | `index.js:1304-1309`；plugin_doctor K1 | 可选服务应统一 `ctx.get`；属性读在未注入时会抛（虽被 catch） |
| F11 | `install.ps1` 手改 profile `package.json` 并跑 pnpm | `install.ps1:12-14`；plugin-development 文档 | 与 `install_bundle` 的职责重复；发布型插件应主推 UI/install_bundle |
| F12 | `dsh.capabilities/commitments/compatibility/disclosure` 是宿主不读的装饰字段 | `package.json:66-101`；E11 | 承诺不可被宿主强制，容易被当成安全契约 |
| F13 | `hoverTimer` 未随卸载清理；自检不暴露死订阅 | `60-behavior.js:289`、`99-entry.js:167-190`、`index.js:225-238` | 卸载后最多多跑一次 notify；死订阅静默 |

### 2.2 经核实为误报/可接受的项

| 项 | 结论 |
|---|---|
| plugin_doctor K3 的 `statePushTimer` | 误报：`99-entry.js:186-189` 已在卸载清理 |
| plugin_doctor K3 的 Notification 监听 | 误报：监听挂在 `Notification` 实例上，随实例回收，不是全局监听 |
| plugin_doctor K4（Schema 含箭头函数） | 误报：`Config` 字段全是 string/number/array/boolean，箭头函数在 schema 之外 |
| plugin_doctor X1（0.1.7/0.0.1 不满足 peer） | 预期行为：本插件只支持 0.2 线 |
| `push-api.test.mjs` 失败 | 环境性：沙箱禁止 `spawnSync git`，非代码缺陷 |
| `ctx.slots.inject/register` 未包 `ctx.effect` | 正确：`SlotRegistry` 内部已用 caller fiber 的 effect 持有（E5），无需再包 |

---

## 3. 修订项（R1–R9）

> 状态列在修订过程中回填：`待办` → `进行中` → `已完成` / `不采纳（附理由）`。

| # | 修订项 | 内容 | 验收 | 状态 |
|---|---|---|---|---|
| R1 | 文档与版本声明 | README 两份改为「声明了 engines/peer、区间外会被安装器拦下」；安装改为 UI/`install_bundle` 优先，CLI 补「还需进 `dsh.profile.bundles`」；`dshReleases` 更新到 0.2.2-rc.5 | README 与 `package.json` 无相反陈述 | 已完成 |
| R2 | 事件面 | 用 `agent/status`、`agent/assistant-stream`、`agent/error`、`tools/result` 重写 phase 投影；删除死订阅；`/ping` 暴露每个事件的命中数；自检按事件名报告 | 新增事件测试；`listeners` 不再含 5 个死名字 | 已完成 |
| R3 | LLM 路由 | 留空时读 `ctx.get('agentDefaultModel').currentSelection()` 传入 provider/model/reasoningEffort；硬编码回落仅在仍无路由时 | 三条路由用例（宿主默认/无服务/显式优先） | 已完成 |
| R4 | 客户端 i18n | 在 client apply 里 `ctx.get('locale').register('pet', dicts)` + `bind('pet')`；`t()` 优先宿主；slot `label` 改 thunk；保留 `<html lang>` 兜底 | 新增 runtime 用例；plugin_doctor K1 转 PASS | 已完成 |
| R5 | 索引注入 | 首选 `ctx.on('webserver/index-inject', table => push global rows)`（BASE/API/TOKEN）；0.2.1 老宿主保留 `tapIndex` 兜底（同一组值） | 新增 host 用例 | 已完成 |
| R6 | 全局会话 hooks | 根插槽 `PetRoot` 增加 `GlobalSessionWatcher`（`useSessionStatus`），驱动 `globalRunning` 与 done 边沿；有全局 hook 时停用旧兜底 | 新增 overlay.dom 真 React 用例 | 已完成 |
| R7 | home 与状态 | 抽出 `lib/home.js` 统一解析；registry/tts 全部复用；`state.json` 保留（storage-domain 不采纳，理由见 §3.1） | 新增 home 用例 | 已完成（部分不采纳） |
| R8 | 鉴权 | 变更端点增加 per-process token（索引注入下发，`x-dsh-pet-token`），并接受 `connection.admit` 的已认证 Peer；`/announce` 保持脚本入口；CORS 放行该 header | 三条鉴权用例 | 已完成 |
| R9 | P3 小项 | 去掉 `ctx.tools` 属性读；卸载清 `hoverTimer`；`install.ps1` 定位为兜底；`defineTool`/装饰字段/`immediately`/subprocess 记录不采纳理由 | plugin_doctor K1 消失 | 已完成（部分记录） |

### 3.1 明确不采纳的三项（记录理由）

1. **`defineTool` 化 `pet_say`**：`ToolSchema.parameters` 的线上契约就是 `Record<string, unknown>`（`dsh-llm` 的 `ToolSchema`），裸 JSON Schema 合法；`defineTool` 是宿主包 `@deepseek-ai/dsh-tools` 的创作糖，引入它会把「零运行时依赖」变成「依赖宿主内包」，收益（类型提示）只在 TS 编译期，本仓是纯 JS。保留现状。
2. **state 迁 `ctx.storageDomain`**：域规格需要 zod schema（`defineDomain` + `domainTable`），而本插件零依赖；`storage-domain` 行在最小 profile 中也不保证挂载。保留文件存储（已原子写 + 0600 + 版本字段），只修 home 解析。
3. **TTS 改 `ctx.subprocess`**：`ctx.subprocess` 会清洗环境变量、要求显式 stdio 契约；现有 worker 依赖当前 env/管道细节，改造收益（托管生命周期）可由现有 `killWorker()` 覆盖，风险大于收益。保留 `node:child_process` 并在报告中记录。
4. **装饰性 manifest 字段与 `immediately` 保留**：`dsh.capabilities/commitments/compatibility/disclosure` 不在 `DshManifest` 里（E11），宿主不读也不强制；删掉会丢失市场/审计工具可能消费的自述信息，保留并在本报告中明确「不是宿主契约」。`dsh.client.immediately: true` 是 stage-one prefetch，宠物要在首屏出现；去掉会晚一拍，296KB 的预取代价可接受。

---

## 4. 验收结果

1. **构建**：`node build.mjs` → 17 parts / 6299 lines / 295.2 KB，`gen-personas` 与现有 `src/30-personas.js` 逐字节一致；语法检查改为进程内 `vm.Script`，沙箱里不再因 `execFileSync` EPERM 失败。
2. **全量测试**（逐文件进程内跑，共 196 条）：**186 pass / 9 fail / 1 skip**。9 条 fail 全部来自 `push-api.test.mjs` 的 `spawnSync git EPERM`（本会话沙箱禁止嵌套 git 进程），与代码无关；skip 是 Windows 无 POSIX mode 的既有用例。
   - 新增/改写：R2 事件 4 条、R3 路由 3 条、R4 locale 1 条、R5 index-inject 1 条、R6 全局 hook 1 条、R7 home 1 条、R8 鉴权 3 条。
3. **smoke**：通过（5 形象 × 8 心情、i18n 5 语言 73 键）。
4. **plugin_doctor**（绝对路径）：**25 PASS / 3 WARN / 5 SKIP**。K1 由 WARN 转 PASS；剩余 K3（定时器静态扫描，`statePushTimer`/`hoverTimer` 已有卸载清理、Notification 监听挂实例）、K4（Schema+箭头函数，文件级误报）、X1（旧发行线，预期）三条已在 §2.2 说明。
5. **关键行为回归**：`/ping` 的 `events` 计数、无 token 401 / 有 token 通过 / admit Peer 通过、index-inject 三行、`ctx.locale` 注册与宿主翻译、`agentDefaultModel` 路由，均有用例锁定。

### 4.1 未验证项（需重启宿主后人工复核）

- **Host 侧改动未在运行中的宿主里生效**：当前 DSH 进程加载的是旧 `index.js`；事件面、index-inject、token 三处要重启后才会真正运行。客户端 bundle 走 HMR 会先更新，旧宿主对未知 header 无感，不会在这段窗口里 401。
- `dsh-app://` 载体的 token 注入路径（目录服务是否把 global 行带到该载体）未实测。
- `push-api.test.mjs` 需要非沙箱环境（允许 `git` 子进程）才能跑绿。

---

## 5. 修订记录（过程台账）

> 按时间追加；每条记录：现象 / 根因 / 影响 / 处置 / 状态。

| 时间 | 项 | 现象 / 根因 | 处置 | 状态 |
|---|---|---|---|---|
| 12:59 | 开工 | 需先把「文档说的」与「宿主源码/活体目录说的」对齐 | 核实 Event/Service/Slots/Theme 活体目录 + 5 个内包源码 + 官方 practices 文档；落盘本报告 | 完成 |
| 13:02 | R1 | README 与 package.json 互相打脸；另发现 `dsh plugin add` 只转发 pnpm、不写 `dsh.profile.bundles`（E12） | 两份 README 改写；安装主路径改 UI/`install_bundle`；`dshReleases` 更新 | 完成 |
| 13:03 | R2 | 6 个订阅是 SessionEvent 类型，`ctx.on` 永不触发 | 事件块重写为 `agent/status`/`agent/assistant-stream`/`agent/error`/`tools/result`；`/ping` 增 `events`；旧「单数 tool/result 兼容」用例改为「它不是 Cordis 事件」；新增死订阅守卫 | 完成 |
| 13:04 | R3 | `GenerateOptions.provider/model` 必填，旧实现靠 NO_ADAPTER 兜底 | 读 `agentDefaultModel.currentSelection()`；旧 S7 用例（断言不传）与新契约相反，改写为三条 | 完成 |
| 13:05 | R4 | `locale: 'pet'` 未注册、label 静态 | 客户端 `ctx.get('locale')` 注册 + bind + label thunk；harness 增 locale 桩 | 完成 |
| 13:05 | R4 复盘 | 直接读 `ctx.locale` 会让 plugin_doctor K1 报「未声明服务」 | 改为可选访问 `ctx.get('locale')`；K1 转 PASS | 完成 |
| 13:06 | R5 | `tapIndex` 是逃生口，静态部署不携带 | 首选 `webserver/index-inject` 的 global 行（BASE/API/TOKEN）；`tapIndex` 降级为 0.2.1 兜底（同值，重复赋值无副作用） | 完成 |
| 13:06 | R6 | 运行态只靠 session 作用域的 `useSession`，根插槽的全局 hooks 未用 | 抽 `useRunningWatcher`，新增 `GlobalSessionWatcher` + `globalRunning/globalHookSeen`；有全局 hook 时停用旧兜底 | 完成 |
| 13:07 | R7 | `DSH_HOME` 在两处各解析一遍，空白值未按宿主规则处理 | 新增 `lib/home.js`，registry/tts 复用；storage-domain 记录不采纳 | 完成 |
| 13:08 | R8 | 变更端点无鉴权，本地任意进程可调 | per-process token（索引注入下发）+ `connection.admit` 双通道；客户端 6 处 fetch 带头；测试台架自动补 token；新增 3 条鉴权用例 | 完成 |
| 13:09 | R9 | `ctx.tools` 属性读；`hoverTimer` 未清；build 依赖 spawn | 删除属性兜底；卸载清 timer；`build.mjs` 进程内化；`install.ps1` 注明 UI 优先 | 完成 |
| 13:09 | 施工事故 | `build.mjs` 先 `import('./tools/gen-personas.cjs')`，而该脚本成功时 `process.exit(0)`，把 build 一起截断（表现为「构建无输出但退出 0」） | 给 gen-personas 加 `require.main === module` 守卫并导出；build 的语法检查改 `vm.Script` | 已修复 |
| 13:10 | 验证 | 全量 196 条：186 pass / 9 env-fail / 1 skip；smoke 通过；doctor 25/3/5 | 已复跑两轮；一次聚合跑出现 1 条 state 用例瞬时失败，单独连跑 4 次与第二轮聚合均绿，记为**不可复现的 flake**，后续观察 | 完成（附观察） |
| 13:11 | 收尾 | 报告/CHANGELOG/README 更新 | 状态回填、发版留给维护者 | 完成 |
| 13:12 | 终检 | 构建两次 sha256 相同（可复现）；全量聚合 3 轮稳定 186/9/1；`git diff --check` 干净；所有改动文件 `node --check` 通过；改动**未提交** | 等维护者决定 commit/push | 完成 |

---

## 6. 发版回执（2026-11-30）

- 版本：**1.29.0**；tag `v1.29.0` → `d9d3f21`（= 本地 HEAD）
- main CI：Test run `46365053507` 绿（含 Windows 作业；首轮 `9575a5d` 因 install.ps1 丢 BOM 变红，已在 `d9d3f21` 修复）
- npm：`dsh-pet-plugin@1.29.0`，`dist.shasum` `c82c77b3fc41fda2b2532fe9492deb58284a4cce`。
  CI 没有 `NPM_TOKEN` secret（release.yml 明确跳过 npm），改由维护者 web 登录后本机 `npm publish`。
- Release：https://github.com/zuoyunlai/dsh-pet-plugin/releases/tag/v1.29.0 （draft 已转正，资产已挂）
- 资产：`dsh-pet-plugin-1.29.0.tgz`，sha256 `8430275baee2d5185178d0b465988bdffc2d89ae58493c364f6a540afff4a623`
- 三方对齐：tag sha = main HEAD；npm `dist.shasum` = 本地 `npm pack` shasum；Release 资产 sha256 = 本地 pack sha256。

