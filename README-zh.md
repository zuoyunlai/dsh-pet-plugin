# dsh-pet · DSH 桌面伴侣

在 **DSH Web 界面**右下角养一只小家伙：常驻或随机冒出来，会主动说话（带语音）、
会走路跳舞害羞发怒，旁边挂着一个可以直接聊天的小输入框，形象和脾气可以换。

> 边界：插件只能活在 DSH 窗口里（挂到框架的浮动层槽位），**不能浮在别的软件之上**。
> 想要"整块桌面到处跑"的桌面伴侣，那不是插件能力范围，得另做 Electron 壳。

## At a glance

- **多语言**：面板文案、形象简介与聊天 system prompt 都跟随浏览器界面语言，内置
  `en / zh / es / pt / hi` 五套（`locale/*.json` 的 `pet` 命名空间；slot 按 DSH 约定
  以 `locale: 'pet'` 注册）。每个形象另带一套英文台词，非中文界面下她说英文。

- **挂载点**：`shell.overlay`（宠物本体，全窗浮动层，默认点击穿透）+
  `conversation.input.right`（输入框右侧的 🐾 按钮，宠物找不到时可以靠它叫回来）。
- **单聊**：小输入框里说的话**不进主会话**。宿主半边开了个 `POST /dsh-pet/chat`
  小接口，用一次性 `ctx.llm.stream()` 调用换一两句回复（不建会话、不写会话日志），
  宠物把回复念在气泡里。默认模型**留空 = 跟随宿主当前路由**（留空路由被宿主回
  NO_ADAPTER 时自动回落一次 `deepseek-account` / `deepseek-flash`），
  可在插件配置里改 provider / model / maxTokens / temperature。
- **图标**：`icon.svg` 是插件 logo（玫红 `#e95573` 的「长发剪影」）；输入框右侧的入口按钮用**同一条 path**（内联 SVG，18px），两处永远一致。
- **设置面板**：分组（形象 / 声音 / 显示 / 动作 / 特效）+ 自定义下拉（不用原生 select：Windows 弹出层是系统白底，深色主题下看不清）+ 自绘开关；面板跟着她的位置摆（上方放不下就放左侧），并四面夹进取景口、不钻顶栏。
- **五个内置形象/性格**（全部是**超写实照片风格**立绘，同一套打光与构图；
  五只各 5 张：默认 / 开心 / 害羞 / 生气 / 困）：
  - 薇 · 紫发，从容地挑逗（`assets/pet-violet*.webp`）
  - 绯 · 红发，明目张胆地勾引（`pet-crimson*.webp`）
  - 靛 · 蓝发，慢火慢炖地撩（`pet-indigo*.webp`）
  - 雪 · 银发，冷淡底下的闷骚（`pet-silver*.webp`）
  - 鲸鱼娘 · 深海蓝，乖巧可爱的诱惑（`pet-azure*`）：鲸鳍耳 + 鲸尾的女仆装，
    五张写实立绘（1.23.0 补齐表情）+ 自己的走路 / 跳舞 / 撩头发三条视频片段

  换表情时是**交叉淡入淡出**（180ms），不是硬切；纯透明度过渡，无位移无缩放。
  1.26.1 起立绘**完全静立**——不再有 CSS 自造的呼吸/摇摆（那正是「人物自己在抖」
  的来源），所有动感都来自动作视频本身；默认大小 1.15×。
- **动作序列**：形象可以带 `actions: { dance: [...], hair: [...], walk: [...] }`，
  每套 3–6 张同姿势变化的帧（3 帧按 340ms、6 帧按 230ms 逐帧交叉淡入，像翻页动画；
  薇/绯的跳舞是 6 帧，鲸鱼娘只走视频片段、不带帧序列）。
  五只内置各配齐三套（跳舞 / 撩头发 / 走路），姿势按性格分化：绯是大幅甩发猫步，靛是慢摆缓步，雪是克制直线。跳舞/走路时循环播，发呆时按 0.8%/tick 随机撩一下头发。
  新形象也可以只给视频片段（VP9 + alpha）：动作存活时间按片段自己的时长走，不再写死 5.167s。
  面板里也有「撩头发」按钮可以直接试。
- **立绘怎么加**：把透明底 WebP 丢进 `assets/`，在 `PERSONAS` 里加一项
  `image: '文件名.png'`（多表情时用 `images: { mood: '文件.png' }`）。贴图由宿主路由
  `/dsh-pet/assets/` 提供（放行 png/jpg/webp/webm，路径只取 basename，防越界）。
  抠图脚本 `tools/make-pet-image.py`：**绿幕图优先**（按绿通道领先算 alpha + despill），
  浅色渐变背景只作兜底——那路上皮肤和白底几乎同色（实测色差 0.041），分不开。

## Behavior

| 能力 | 实现方式 |
|---|---|
| 常驻 / 随机出现 | 齿轮面板切换；随机模式下按「每小时概率」掷骰，并受活跃时段约束 |
| 活跃时段 | 起止时间，支持跨零点（22:00 → 03:00） |
| 主动说话 | 台词包按心情分组随机抽取，气泡 + 语音朗读 |
| 语音 | **可选增强**：宿主装过 `edge-tts`（任意 python，`pip install edge-tts`）就用神经音色（晓晓/晓伊/晓臣等，按形象分配），宿主路由 `/dsh-pet/tts` 合成并缓存，`/dsh-pet/tts/status` 负责探测；没有 python/edge-tts 时**自动退回系统 `speechSynthesis`**。插件本身零依赖；含 87 个立绘与动作素材的包体约 15MB（受 20MB 门禁约束） |
| 小输入框 | **默认收起，鼠标移到人物上才滑出**（1.22.0 起；鼠标从人物移到输入框上不会收起）。设置里「悬停才显示」关掉即恢复常显。回车后**只跟它单聊**：一次性模型调用，回复进气泡，不写进任何 DSH 会话 |
| 动作与表情 | CSS 动画 8 种心情：idle / walk / dance / shy / angry / sleep / talk / happy |
| 被拖动 | 松手落地时有 60% 概率说一句 `drag` 台词；五只齐备（1.24.0 补齐薇/绯/靛/雪），台词五语 |
| 心声 | 低频（7%）冒一句灰色小字的内心 OS，只在自带 `lines.aside` 的形象上出现，**不出声**；五只齐备（1.24.0） |
| 视线跟随 | 瞳孔跟着鼠标走（写 CSS 变量，不触发重渲染） |
| 特效 | 泼墨 / 撒花 / 乌云 / 起雾（可擦）/ 炸弹+碎屏；齿轮面板里有逐个试的按钮 |
| 事件联动 | 一轮真跑过（>4s）再结束时撒花；宿主有工具失败时飘乌云（轮询 `/dsh-pet/ping` 的 `lastErrorAt`） |
| 脾气 | 每个形象带 `temper` 权重表，决定它更爱跳舞还是更爱睡觉 |
| 一键消失 | 齿轮面板「藏 1 小时」，一小时后自动回来 |

## Install (local, no registry)

**通用插件**：不绑定任何一台机器的路径，也不带本地依赖。发布名 `dsh-pet-plugin`。

**推荐路径：宿主 UI**——DSH → Plugins → Add plugin → 选本目录（或填包名 `dsh-pet-plugin`）。
它等价于 `plugin_manager.install_bundle`：安装依赖、把 bundle 注册进 profile、失败回滚，一步到位。

命令行安装（**只装依赖，不会自动启用 bundle**）：

```bash
dsh plugin --profile desktop add dsh-pet-plugin   # 从 npm 装（发布后）
```

`dsh plugin` 只把参数转发给 profile 里的 pnpm；装完还要把 `"dsh-pet-plugin"` 加进
profile `package.json` 的 `dsh.profile.bundles`（或直接用上面的 UI），否则包在、插件不挂。

语音的「甜」是可选增强——宿主上任意一个 python 装了 `edge-tts` 就能启用：

```bash
pip install edge-tts          # 或者用任意虚拟环境
export DSH_PET_PYTHON=/path/to/python   # 不会自动找时显式指定
```

没装也没关系：自动用系统语音（Windows 上是 Huihui，靠面板里的音高/语速调甜）。

**离线兜底：双击本目录里的 `install.cmd`**（先完全退出 DSH）。脚本会做与 UI 相同的事：
1. 在 profile `package.json` 的 `dependencies` 里加
   `"dsh-pet-plugin": "file:E:/Documents/deepseek-harness/default-workspace/dsh-pet"`
2. 在 `dsh.profile.bundles` 里加一行 `dsh-pet-plugin`
3. 在 profile 里跑 `pnpm install`，让 node_modules 真的拥有这个包
4. 回读核对四件事（文件、bundles 行、依赖行、JSON 合法），任何一步不对就回滚

非要用终端的话：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\Documents\deepseek-harness\default-workspace\dsh-pet\install.ps1"
```

必须在 **cmd 或新开的 PowerShell** 里执行。不要把 `ExecutionPolicy Bypass -File ...`
这一截粘进已经打开的 PowerShell 里——在那里 `ExecutionPolicy` 会被解析成
`Get-ExecutionPolicy`，报一个看不懂的「无法绑定参数 Scope」。

> **为什么必须是依赖而不是复制**：DSH 启动时会用 pnpm 校正 profile，
> 只手工复制进 `node_modules` 的包**会在下一次启动时被清掉**（这也是你昨晚装好、
> 今天早上它消失的原因）。声明成 `file:` 依赖后它才会被 pnpm 当作正经包保留。

- 改了代码要刷进已装副本：双击 `update.cmd`（只复制文件，不碰 profile，**DSH 开着也能跑**），
  然后 `Ctrl+R` 刷新窗口；没变化再重启 DSH
- 查状态：双击 `verify.cmd`
- 卸载：双击 `uninstall.cmd`

## Verify

```powershell
node --check client.js
node tests\smoke.mjs        # 假 window + React 桩，真跑一遍渲染，覆盖全部 5 形象 × 8 心情
node --test tests\host.test.mjs   # 宿主路由：注册/状态/限流/路径穿越（要在已装目录里跑）
node "%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-plugin-guide\bin\dsh-plugin-dev.js" check --cwd .
```

> `host.test.mjs` 需要 `@deepseek-ai/schemastery`，所以请在**已安装目录**里跑：
> `cd ~/.dsh/profiles/desktop/node_modules/dsh-pet-plugin && node --test tests/host.test.mjs`

预览（不用装进 DSH 也能先看长什么样）：

```powershell
node tests\preview.mjs
chrome --headless=new --screenshot=preview.png --window-size=1200,760 "file:///.../preview.html"
```

## Customize

- **客户端产物是生成的**：改 `src/*.js`，然后 `node build.mjs` 拼成 `client.js`（DSH 只加载这一个
  文件）。别手改 `client.js`；`npm test` 会先重建再跑冒烟。
- **形象 / 台词 / 脾气**：`pets/<id>/pack.json` —— `images`（五种表情）、
  `actions`（跳舞 / 撩发 / 走路各三帧）、`voice`（pitch/rate）、`temper`（心情权重）、
  `lines` 与 `linesEn`（中英台词包）。
- **界面文案**：改 `locale/*.json` 的 `pet` 命名空间，再 `node build.mjs` —— 字典在构建时注入
  产物，所以 locale 文件是唯一真源。加语言：先 `node tools/gen-locales.cjs` 出骨架，再补翻译。
- **动作动画**：`src/70-style.js` 里加 keyframes，在 `src/96-overlay.js` 按 `mood` 挂 class。
- **动作视频**：pack 里可以带 `clips: { dance: "pet-x-dance.webm" }`——带 alpha 通道的 VP9 WebM。视频高度分档（1.25.0）：stage 片段 **960**（2K 母版单代重出，4K 屏 zoom 场景）、四只原版的 hair/walk **768**（768 母版原生）、其余 **640**；普通片段约 5.167 秒，stage 片段约 10.125 秒。`tools/assets-manifest.cjs` 会记录尺寸、时长、编码器、像素格式、alpha 模式、字节数和 SHA-256；资产测试会锁定这些值，并检查总预算不超过 20 MB。
  该动作播放时她用循环 `<video>` 而不是翻帧，这是做到真 24fps 的唯一办法。
- **立绘**：透明底 WebP 丢进 `assets/`，在 `pets/<id>/pack.json` 里引用，再 `node build.mjs`
  （它会先从 `pets/` 生成 `src/30-personas.js`）。宿主路由 `/dsh-pet/assets/` 只放行白名单里的图片与 webm 扩展名。

## 运行期扩展（1.21.0）

- **免重构建的自定义形象**：把 `$DSH_HOME/dsh-pet/pets/<id>/pack.json`（素材放同目录；
  `license` 对内置包是发布门禁的必填项，用户包运行期不校验、缺了也照常加载）
  丢进宿主目录——启动时扫描、与内置五只合并，经 `GET /dsh-pet/personas`
  下发；资产走 `/dsh-pet/pets/<id>/…`（realpath 包含检查 + 扩展名白名单 + 超限 413）。
  客户端拿不到列表时回落内置表。**包必须满足渲染契约**，否则整包拒载（fail-closed，
  宿主日志一条警告）：`name` + `clips`、`image`（SVG 形象则要完整 `colors` 色表）；
  `voice` / `temper` 出现时，`voice.pitch` / `voice.rate` 必须是有限数、
  `temper` 必须是「心情 → 正数」映射。
- **台词覆盖**：`$DSH_HOME/dsh-pet/voice.json`——
  `{"<personaId>|*": {"lines|linesEn|linesEs|linesPt|linesHi": {"<mood>": ["…≤300字, ≤200条"]}}}`，
  按 mood 合并，坏片段 warn 后丢弃；整个文件坏掉则警告并忽略，不影响启动。
- **让桌面伴侣开口**：`POST /dsh-pet/announce` `{"text":"…"}`（≤300 字、限流 30/分）。
  `/dsh-pet/ping` 新增 `phase`（working|tool|review|done，15 秒新鲜窗口）与 `announce`
  （seq 防重放）——agent 工作时桌面伴侣会走位/撩发。
- **状态落宿主盘**：`GET/POST /dsh-pet/state`。双方都带 `updatedAt`（新者胜：宿主里
  的旧快照再也盖不回本地的新设置）；客户端在每次保存设置/历史后 500ms 防抖回传。
  history 以 `{role, content}` 对象存储——旧版本留下的 `"[object Object]"` 字符串
  在读取时被丢弃并迁移，不会写回 localStorage。设置键在宿主侧走白名单
  （≤64 项；history ≤200 条 × 8000 字）。
- **关掉自动碎碎念**：设置 `statusBubbles: auto|off`——off 时心情/问候/闲聊自动台词静默，
  点按/拖拽/announce 播报不受影响。
- **分发合规**：每个 pack 声明 `license`，`THIRD_PARTY_NOTICES.md` 随包分发，
  资产测试两道都锁。

## Security model

- 宿主路由三道准入，都不绑定端口或域名：`Host` 必须是回环地址、宿主自身 origin，或
  插件配置 `allowedHosts` 里登记的域名（反代 / 局域网部署用）；带了 `Origin` 就必须
  与本次 `Host` 同源，或是桌面壳（`dsh-app://app`、`dsh-app://shell`）；带了
  `Sec-Fetch-Site` 就只接受 `same-origin`/`none`。三者都没有的非浏览器客户端放行
  —— 这是本机 HTTP 端点的固有限度，见下。
- 变更端点（`/chat`、`/state`、`/tts`、`/tts/warm`）额外要求页面注入的 per-process
  token（请求头 `x-dsh-pet-token`，随索引注入下发）；拿不到 token 的本地进程只能打
  `/ping`、`/personas` 与 `/announce`。宿主有 `connection` 服务时，已认证 Peer 也可放行。
- 语音合成是 `POST` 端点、直接回音频字节；不存在可以喂给 `<audio src>` 的 GET URL，
  所以页面（或本机其它进程）没法靠"指向一个地址"就让宿主合成。
- 合成音频缓存在系统临时目录，上限在**每次合成后**复检（不是只在启动时），落盘走
  「随机临时名 + rename」，预先埋好的符号链接改不了落点。
- 页面送来的一切（设置、聊天历史、人设 id）都当数据：校验、限长，绝不拼成指令或标记。
- 神经音色会把朗读文本发往微软 edge-tts 端点；关掉它（或干脆不装 `edge-tts`）就全部留在
  本机，面板里有这句提示。

## Known limits

- **宿主版本**：在 dsh `0.2.1-alpha.2` 上开发，在 `0.2.2-rc.5`、`0.3.0-rc.2` 与 `0.4.0-rc.1` 上实测运行。
  它需要 `webServer` 服务，以及 `shell.overlay` / `conversation.input.right` 两个插槽。
  桌面壳页面在 `dsh-app://app` 下：客户端一律走相对路径（`/dsh-pet/...`），由主进程转发给
  Host 并附带私有凭据；**不要直连注入的 `http://127.0.0.1:<port>` 绝对地址**，那是跨站请求，
  会被宿主来源栅栏挡回。Web profile 仍优先使用注入的绝对 origin。
  `package.json` 声明了 `engines.dsh = ">=0.2.1-alpha.2 <0.5.0-0"` 与
  `peerDependencies["@deepseek-ai/dsh"] = ">=0.2.1-0 <0.5.0-0"`；宿主的
  `plugin_manager` / `install_bundle` 会先看 `engines.dsh` 再看 DSH peer 范围，
  **区间外会拦下安装与激活**（不是「装上但挂不出来」）。


- 神经语音是**可选增强**：宿主得有 python + `edge_tts`，否则退回系统 `speechSynthesis`
  （Windows 上就是那几个 SAPI 音色，靠面板的音高/语速调）。`speak()` 是唯一出口，替换容易。
- 浏览器自动播放策略：页面没有用户手势前可能不出声，点一下宠物即可解锁。
- 设置存在浏览器 localStorage，并在每次保存后回传宿主（`$DSH_HOME/dsh-pet/state.json`，
  带 `updatedAt` 新者胜）；同一 `DSH_HOME` 下换浏览器/清缓存不再丢设置与聊天历史。
- 已开源发布：GitHub [zuoyunlai/dsh-pet-plugin](https://github.com/zuoyunlai/dsh-pet-plugin)，npm `dsh-pet-plugin`（MIT）。装法：`dsh plugin --profile desktop add dsh-pet-plugin`。
