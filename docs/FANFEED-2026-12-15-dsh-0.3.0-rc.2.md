# DSH 0.3.0-rc.2 兼容性实查与 dsh-pet 1.30.0 修订报告

日期：2026-12-15
对象：`dsh-pet-plugin@1.30.0`（上一版 1.29.0）运行于 DeepSeek Harness Desktop `0.3.0-rc.2`

## 1. 结论

1. **不会被 rc.2 拒载**：`dsh-pet-plugin@1.29.0` 在 0.3.0-rc.2 上宿主行与两个客户端插槽均已挂载。
2. **版本声明必须放宽**：旧 `engines.dsh = ">=0.2.1-alpha.2 <0.3.0"` 仅因 DSH 使用
   `semver.satisfies(..., { includePrerelease: true })` 而恰好放行 `0.3.0-rc.2`；对正式版
   `0.3.0` / `0.3.1` 为 false，升级时会拒载。已改为 `>=0.2.1-alpha.2 <0.4.0-0`。
3. **桌面端 HTTP 通道是真正的运行断点**：0.3.0-rc.2 桌面页面在 `dsh-app://app` 下，只把
   `dsh-app://app/...` 请求经主进程转发给 Host 并附私有凭据；插件把 `http://127.0.0.1:<port>`
   绝对地址注入给客户端并优先使用，直连会被宿主来源栅栏/鉴权挡回。已改为桌面壳内一律走相对路径。

## 2. 证据

### 2.1 加载与契约（0.3.0-rc.2 活体）

- `cordis_inspect Runtime.getVersion` → `0.3.0-rc.2`。
- `plugin_manager list_bundles`：`dsh-pet-plugin@1.29.0`（source `file:E:\...\dsh-pet`）
  `enabled:true installed:true`；`list_plugins`：`include:dsh-pet` `fiberPhase:"active"`。
- `cordis_inspect client Slots`：`shell.overlay` 的 `dsh-pet`（order 200）与
  `conversation.input.right` 的 `dsh-pet-toggle`（order 50）均 `active:true`。
- 工具表含 `pet_say`；`commands.register`、`tools.register`、`llm.stream`、
  `agentDefaultModel.currentSelection`、`connection.admit` 仍存在且形状兼容；
  `tools/result`、`agent/status`、`agent/assistant-stream`、`agent/error`、`webserver/index-inject`
  仍在 Event 目录，`agent/assistant-stream` 的 `start/chunk/end` 与
  `text-delta/reasoning-delta` 形状未变。
- `@deepseek-ai/schemastery` 3.20.0 满足 `^3.18.2`；运行时 Node 24.22.3 满足插件 node 范围。

### 2.2 版本判定

用 DSH 自带 semver 7.8.6 与 `{ includePrerelease: true }` 实算：

| 范围 | 0.2.2-rc.5 | 0.3.0-rc.2 | 0.3.0 | 0.3.1 | 0.4.0-alpha.1 |
|---|---:|---:|---:|---:|---:|
| `>=0.2.1-alpha.2 <0.3.0`（旧） | true | true | false | false | false |
| `>=0.2.1-alpha.2 <0.4.0-0`（新） | true | true | true | true | false |

### 2.3 桌面壳 HTTP 断点

- DSH `dsh-host-webserver` 对未声明 `auth` 的路由默认 `required`；路由注册后仍要过
  `webserver/authorize` 的 `isTrustedApiRequest`：`sec-fetch-site: cross-site` 直接拒、
  `Origin` 必须是本监听器的 http(s) 同源，`dsh-app://app` 不匹配。
- DSH 桌面主进程 `main.js`：`protocol.handle('dsh-app')` 把 `dsh-app://app` 非静态请求交
  `forwardWebRequest(request, hostUrl, hostCookie)`，其中附 `dsh-desktop-session` 私有凭据并删除
  `origin`/`cookie`/`sec-fetch-site`。私有凭据只在主进程与 Host 间流转，不进浏览器 cookie jar。
  HTTP(S) 请求没有全局 cookie 钩子（只有 `ws://` 有 `onBeforeSendHeaders`）。
- 插件 `index.js` 经 `webserver/index-inject` 推出 `__DSH_PET_BASE__ = ctx.webServer.getOrigin()`
  与 `__DSH_PET_API__` 绝对地址；客户端 6 处直接读取并优先使用。
- 宿主探测（本机 127.0.0.1:4314）：
  - 无凭据 `GET /dsh-pet/ping` → `401 unauthorized`（裸文本来自 webserver，不是插件 JSON）；
  - 带 `Origin: dsh-app://app` → `403 forbidden`（同样来自宿主准入层）。
- 影响：`/ping`、`/personas`、`/state`、`/chat`、`/tts*` 与贴图直连都被挡；宠物可能仍靠本地数据
  渲染，但单聊、设置/历史同步、神经音色与阶段机宿主投影不可用。
- 这不是 0.3.0-rc.2 新增：本机残留的 0.2.2-rc.1 安装目录 `main.js` 已有 `dsh-app://app` 转发但尚无
  `readyCookie`/`dsh-desktop-session`；0.2.2-rc.2 升级指南已要求桌面改用私有凭据、路由默认 required。
  1.29.0 标注在 0.2.2-rc.5 tested，但没有在桌面壳真机覆盖到这条绝对直连路径。手边没有
  0.2.2-rc.5 二进制，无法把断点精确钉到某一版。

## 3. 1.30.0 修订

| 项 | 修订 |
|---|---|
| 基址选择 | `src/10-util.js` 新增 `petBase()` / `petApiUrl()`：`location.protocol === 'dsh-app:'` 返回 `''` / `'/dsh-pet/chat'`；其他环境保持原注入绝对地址优先 |
| 客户端路径 | `40-settings.js`、`41-runtime.js`（`assetUrl`）、`50-voice.js`（status/tts/warm）、`60-behavior.js`（chat 与失败诊断）、`99-entry.js`（ping/personas/state）全部改用新 helper；`x-dsh-pet-token` 头保留 |
| 宿主注入 | 不改 `webserver/index-inject` 行为，旧客户端仍收到同一组 global；由新客户端在桌面壳内忽略绝对地址 |
| 版本声明 | `package.json`：version `1.30.0`；`engines.dsh`、`dsh.compatibility.dsh` → `>=0.2.1-alpha.2 <0.4.0-0`；`peerDependencies["@deepseek-ai/dsh"]` → `>=0.2.1-0 <0.4.0-0`；`dshReleases`/`dshOperations` 加 `0.3.0-rc.2`（`start: tested`） |
| 文档 | README 中英文同步宿主范围与桌面相对路径约定；CHANGELOG 加 1.30.0 条目 |
| 回归 | `tests/harness.mjs` 支持注入 `protocol`/`windowGlobals`，`fetchLog` 记 headers/credentials；`tests/runtime.test.mjs` 新增 3 条（桌面壳相对路径 + token 头 + 音色/贴图；Web 绝对 origin 保持；源码只允许两个 helper 读注入地址） |

## 4. 验证

- `npm test` 退出码 `0`：**199 tests / 198 pass / 1 skip / 0 fail**；skip 为
  `P0-1：state.json 是 0600、目录是 0700（POSIX）`（Windows 无 POSIX mode）。
- `smoke` 通过（含 `neural tts: POST + blob /dsh-pet/tts`、两个 slots、5 个形象）。
- `node --check index.js`、`git diff --check`、`node tools/gen-personas.cjs --check` 均退出码 0。
- `client.js` 两次构建 sha256 一致：`005C17330AB93FAA48E1D891E1792C5956F50D27B2E13AEA016C5ABDD715CB6E`；
  1.30.0 / 17 parts / 6326 lines / 296.0 KB。
- `install.ps1 -Update` 刷新本机 desktop profile 副本；`client.js`、`index.js`、`package.json`、
  `README-zh.md`、`CHANGELOG.md` 哈希与源码一致；刷新后 `list_bundles` 报
  `dsh-pet-plugin@1.30.0 enabled:true installed:true`，`include:dsh-pet` 为 `active`。
- 新客户端 bundle 需在 DSH 窗口按一次刷新（Ctrl+R / 刷新按钮）生效；`dsh-unlag` 当前为手动
  重载模式（`auto reload is off`），未重启桌面端。

## 5. 遗留与限制

- 本次真机核验的是加载、版本判定、插槽与宿主侧拒绝探测；桌面端新客户端 bundle 的最终人工
  确认需在刷新页面后进行。自动化侧由 VM 台架跑真实构建产物 `client.js` 断言协议与 URL。
- `devDependencies.react` 仍为 `^18.3.1`（仅测试桩，运行时由宿主提供 React 19）；本次未升级，
  避免无谓的 lockfile 变更。
- 发版记录见下节（发布后回填）。

## 6. 发版回执（2026-12-15）

待发布完成后回填。
