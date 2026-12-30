<div align="center">
  <img src="public/favicon.svg" width="68" height="68" alt="Sub-Store Logo" />
  <h1>Sub-Store</h1>
  <p>
    极简黑白灰风格的 Sub-Store 前端重制版，附带零依赖 Rust 登录网关（密码 / Passkey）
  </p>
  <p>
    <a href="https://github.com/Ethan2258/sub-store/releases/latest">
      <img src="https://img.shields.io/github/v/release/Ethan2258/sub-store?style=flat-square&color=18181b" alt="Latest Release" />
    </a>
    <a href="https://github.com/Ethan2258/sub-store/actions/workflows/main.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/Ethan2258/sub-store/main.yml?branch=master&label=release&style=flat-square" alt="Release CI" />
    </a>
    <a href="https://github.com/Ethan2258/sub-store/actions/workflows/sync-upstream.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/Ethan2258/sub-store/sync-upstream.yml?label=upstream%20sync&style=flat-square" alt="Upstream Sync" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-GPL--3.0-475569?style=flat-square" alt="GPL-3.0 License" />
    </a>
  </p>
  <p>
    <a href="#界面预览">界面预览</a> ·
    <a href="#核心改进">核心改进</a> ·
    <a href="#发布产物">发布产物</a> ·
    <a href="#快速部署">快速部署</a> ·
    <a href="auth-gateway/README.md">登录网关</a> ·
    <a href="#本地开发">本地开发</a>
  </p>
</div>

基于 [sub-store-org/Sub-Store-Front-End](https://github.com/sub-store-org/Sub-Store-Front-End) 构建，保留全部上游功能与配置兼容性，可直接替换现有 Sub-Store 前端静态文件，并每日自动同步上游更新。

---

## 界面预览

### 宽屏桌面端（暗色 / 亮色）

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/desktop-dark.png" alt="桌面端暗色模式" />
    </td>
    <td width="50%">
      <img src="docs/screenshots/desktop-light.png" alt="桌面端亮色模式" />
    </td>
  </tr>
</table>

### 移动端与登录网关

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/mobile-dark-subs.png" alt="订阅列表（暗色）" /></td>
    <td width="25%"><img src="docs/screenshots/mobile-light-subs.png" alt="订阅列表（亮色）" /></td>
    <td width="25%"><img src="docs/screenshots/mobile-dark-editor.png" alt="订阅编辑" /></td>
    <td width="25%"><img src="docs/screenshots/mobile-light-my.png" alt="我的" /></td>
  </tr>
</table>

<details>
  <summary>查看可选 Rust 登录网关页面截图（亮色 / 暗色）</summary>
  <br />
  <p align="center">
    <img src="docs/screenshots/login-light.png" width="32%" alt="登录网关（亮色）" />
    &nbsp;&nbsp;
    <img src="docs/screenshots/login-dark.png" width="32%" alt="登录网关（暗色）" />
  </p>
</details>

> 以上界面截图均使用虚构示例数据渲染。

---

## 核心改进

### 极简黑白灰界面
- **纯正 Zinc 无彩灰阶**：告别花哨配色，亮色采用干净浅灰底（`#f4f4f5`）配纯白卡片与深黑主按钮（`#18181b`），暗色采用纯正深黑底（`#09090b`）配微抬升卡片与纯白主按钮（`#fafafa`）；亮/暗文字与控件对比度均满足 WCAG AA 标准（设置中仍可切换上游其他主题）。
- **克制灰阶流量进度**：已用流量以同色系柔和灰阶平铺在订阅卡片上并展示百分比；用量低于 3% 保持卡片纯净，达到 90% 时加深灰阶提示。可在「我的 → 更多设置 → 订阅进度样式」中开关。
- **规整布局与细节打磨**：宽屏桌面端采用通栏半透明顶栏与对齐左侧导航栏；筛选栏与编辑分区改为胶囊标签；「我的」页面采用同步概览卡片与分组列表；全面重绘配套无彩极简 SVG / PWA / Apple Touch 图标。没有自定义图标的条目默认显示灰色图标，开启「更多设置 → 恢复默认图标」可换回彩色原版。
- **克制动效与可访问性**：浮起单条式通知卡片、底栏滑动指示胶囊与页面过渡动画；系统开启「减弱动态效果」时自动全部关闭。
- **清晰版本溯源**：关于页展示实际构建版本标签，直链对应 GitHub Release、源码快照与 GPL-3.0 许可证。

### 首屏加载与性能优化
- **按需拆分与预加载**：首屏通过 HTML `modulepreload` 并行加载订阅页和当前语言包。其余标签页在空闲时逐个预取，后台页面、省流模式和 2G 网络会跳过预取。标签管理、代码编辑器、日志与二维码按需加载。静态资源带十六进制内容哈希，适配后端长期不可变缓存。
- **并行初始化与秒开缓存**：订阅列表和后端环境就绪后即可查询流量。批量刷新遵循用户设置的并发上限，单条刷新优先排队。每次回包只更新对应卡片，浏览器按后端区分缓存，合并写入订阅名和流量数值（7 天有效，不保存链接与节点信息）。旧缓存首次升级时会重新获取。
- **优先刷新屏幕内的订阅**。滚动、搜索或筛选后，下一次有空闲请求时会优先查询当前可见的卡片。点击单条刷新时只有该按钮进入等待状态，其他卡片仍可操作。手动全量刷新会等后端清理响应头缓存后再查询流量。
- **自动调整并发**。并发数留空时，Node 后端默认使用 6 个并发，开启省流模式、使用 2G 网络或其他后端时使用 3 个。自动模式下每遇到一次 HTTP 429 或 503，本批流量查询就减少一个并发，最低降至 3 个。手动设置的并发数和等待时间仍然优先。
- **长列表与手势**：订阅、文件、同步、分享和归档优先渲染首屏，靠近视口时再加载卡片控件，滚远后释放闲置控件。横滑菜单的按钮在触摸或点击展开时加载。拖拽、搜索和批量选择仍针对完整列表。横滑时卡片跟随手指，松开后吸附。连续切换标签页时可以立即响应下一次点击。
- **零闪烁同色骨架屏**：脚本执行前即渲染与当前系统亮/暗配色完全一致的占位骨架，刷新不闪屏。

### 零依赖 Rust 登录网关（可选）
- `auth-gateway/` 是使用纯 Rust 编写的独立前置认证网关，前端模板与 WebAuthn 脚本编译期直接内嵌，发布包提供 Linux `x86_64` 与 `aarch64` musl 静态单二进制，无需安装 Node.js。
- 支持管理密码（`scrypt`）与 WebAuthn 通行密钥（Passkey 条件自动填充，兼容 1Password、iCloud 钥匙串），内置单 IP 失败锁定与全局并发限流。完整部署文档见 [auth-gateway/README.md](auth-gateway/README.md)。

---

## 发布产物

每次推送到 `master`（纯文档改动除外）都会自动执行完整构建与测试，并发布带版本号标签（格式 `上游版本号-运行编号`）的 [GitHub Release](https://github.com/Ethan2258/sub-store/releases/latest)：

| 产物文件 | 内容与用途 |
| --- | --- |
| `dist.zip` | 前端静态构建产物（解压后为 `dist/`，含 `LICENSE` 与 `NOTICE`），可直接替换上游前端 |
| `dist.zip.sha256` | `dist.zip` 的 SHA-256 校验文件 |
| `auth-gateway.zip` | Rust 登录网关发布包（解压后为 `auth-gateway/`，含 Linux `x86_64` / `aarch64` 静态二进制、Nginx/systemd 示例与许可证） |
| `auth-gateway.zip.sha256` | `auth-gateway.zip` 的 SHA-256 校验文件 |

---

## 快速部署

### 方式一：一键脚本部署 / 更新前端（Linux）

依赖 `root` 权限与 `curl`、`unzip`、`sha256sum`、`realpath`、`flock`（全新安装还需要 `systemd`）：

```bash
curl -fsSL https://raw.githubusercontent.com/Ethan2258/sub-store/master/scripts/deploy.sh | bash
```

- **自动校验与原子切换**：自动校验 `dist.zip.sha256`，保留旧版目录支持随时回滚。
- **已有安装无感更新**：自动识别正在运行的本机 Sub-Store 进程或 Docker 容器（如 `xream/sub-store`）并仅更新挂载出的前端目录，不动后端与数据；若容器未挂载前端目录，脚本会输出精确的一次性挂载指引。
- **全新安装默认仅监听回环**：新装服务监听 `127.0.0.1:3001`，请务必配合 HTTPS 反向代理对外提供服务（切勿直接暴露后端端口）。

### 方式二：手动或 Docker 挂载部署

```bash
mkdir -p ~/sub-store && cd ~/sub-store
curl -fsSLO https://github.com/sub-store-org/Sub-Store/releases/latest/download/sub-store.bundle.js
curl -fsSLO https://github.com/Ethan2258/sub-store/releases/latest/download/dist.zip
curl -fsSLO https://github.com/Ethan2258/sub-store/releases/latest/download/dist.zip.sha256
sha256sum -c dist.zip.sha256
rm -rf dist && unzip -q dist.zip

SUB_STORE_BACKEND_MERGE=true \
SUB_STORE_BACKEND_API_HOST=127.0.0.1 \
SUB_STORE_BACKEND_API_PORT=3001 \
SUB_STORE_FRONTEND_PATH="$PWD/dist" \
SUB_STORE_FRONTEND_BACKEND_PATH=/替换为随机路径 \
node sub-store.bundle.js
```

使用 Docker（如 `xream/sub-store`）时，将解压后的 `dist` 目录通过 `-v` 挂载进容器，并将环境变量 `SUB_STORE_FRONTEND_PATH` 指向该挂载路径即可。

### 方式三：接入 Rust 登录网关（可选）

需要为 Sub-Store 站点增加统一密码 / Passkey 登录页时，请参照 [auth-gateway/README.md](auth-gateway/README.md) 下载 `auth-gateway.zip` 并配置 Nginx `auth_request` 与 systemd 服务。

---

## 自动同步上游

仓库每天定时运行 [`sync-upstream.yml`](.github/workflows/sync-upstream.yml) 同步 `sub-store-org/Sub-Store-Front-End` 的 `master` 分支：
- 自动保留本仓库独占配置与设计层文件，重新应用依赖安全覆写，并在全部多语言、前端构建、Rust 网关单元测试与端到端校验通过后自动合并并触发新 Release。
- 语言文件、`package.json`、锁文件、图标与工作流文件的冲突由 `scripts/merge-upstream.sh` 自动处理；仍需人工判断时开一个 Issue 列出冲突文件，同一次上游更新只提醒一次，合并后自动关闭。

---

## 本地开发

前端需要 **Node.js 24** 与 **pnpm 11**；登录网关需要 **Rust stable** 工具链。

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev     # 启动前端开发服务器 http://127.0.0.1:8888/
pnpm build   # 类型检查并构建生产静态包
```

本地运行与 CI 相同的完整校验套件：

```bash
pnpm check:locales
cargo test --manifest-path auth-gateway/Cargo.toml --locked
cargo build --release --manifest-path auth-gateway/Cargo.toml --locked
pnpm check:gateway
node scripts/check-release.mjs
```

---

### 长列表性能复测（可选）

先运行 `pnpm build`。以下命令将 Playwright 单独安装到临时目录，避免修改项目依赖。

```bash
bench_dir="$(mktemp -d)"
npm install --prefix "$bench_dir" playwright
"$bench_dir/node_modules/.bin/playwright" install chromium
NODE_PATH="$bench_dir/node_modules" node scripts/benchmark-lists.cjs dist
```

可将最后的 `dist` 换成两个生产构建目录，例如 `../baseline/dist dist`，交替运行三轮并分别输出中位数。脚本会拦截全部请求，用 200 条模拟订阅在 Chromium 手机视口下测试，每次使用空缓存，关闭动效和 Service Worker。可设置 `CHROMIUM_PATH` 指定本机 Chromium。

- `firstCardMs` 是从导航开始到首次在动画帧中检测到订阅卡片的毫秒数。
- `trafficMs` 是从导航开始到全部模拟流量请求返回后再经过两帧的毫秒数。此时记录已挂载的卡片数 `cards` 和超过 50 毫秒的主线程任务数 `longTasks`，再等 500 毫秒统计缓存写入次数 `cacheWrites`。
- `clearMs` 是清空搜索框后经过两帧的毫秒数。脚本还检查搜索结果数量、恢复后的列表长度和末项内容。

在命令末尾加上 `--scroll` 会改用 300 条模拟订阅，逐帧滚到底部再返回顶部，核对首尾内容和条目总数。脚本在两端分别统计仍挂载的卡片数（`bottomCards`、`topCards`）和主动回收垃圾后的 JavaScript 堆占用（`bottomHeapBytes`、`topHeapBytes`）。堆占用不包含浏览器的全部内存。

### 流量刷新复测（可选）

沿用上面的 Playwright 临时目录，执行以下命令。只有一个构建时可省略 `../baseline/dist`。

```bash
NODE_PATH="$bench_dir/node_modules" node scripts/benchmark-flow.cjs ../baseline/dist dist
```

脚本通过本机 HTTP 服务模拟 Node 后端，默认使用 300 条订阅、每条 50 毫秒延迟，开启动效并关闭 Service Worker。每轮用空缓存打开手机视口，收到至少 3 个流量响应且首个进度条出现后立即跳到末尾，检查每条订阅只查询一次，记录以下结果并输出三轮中位数。

- `visibleMs` 是跳转到末尾至检测到最后一张卡片流量条的毫秒数。
- `batchMs` 是首个流量请求开始至最后一个流量响应结束的毫秒数。
- `lastRequestedAt` 是最后一条订阅实际发出请求的顺序，`peak` 是服务端观测到的并发峰值。

可用环境变量 `FLOW_COUNT`、`FLOW_DELAY`、`FLOW_ROUNDS` 分别调整订阅条数、每次响应延迟（毫秒）和轮数。设置 `FLOW_LIMIT` 可复测手动并发上限。

结果适合在同一台机器上比较前端开销。真实刷新耗时还受设备、网络、并发设置和订阅服务响应速度影响。

---

## 许可证与致谢

本项目遵循 [GPL-3.0](LICENSE) 开源许可证，完整版权归属与第三方组件许可说明见 [NOTICE](NOTICE)。

```text
Copyright (C) Sub-Store 前端的原作者和贡献者
Copyright (C) 2026 ZHENG YI HENG（本仓库的修改）
```

- 全部修改均以 GPL-3.0 公开，可在[与上游仓库的代码对比](https://github.com/sub-store-org/Sub-Store-Front-End/compare/master...Ethan2258:sub-store:master)中完整审阅。
- 第三方 MIT 组件：`src/views/editCode/` 下部分模块来自 CodeMirror，`auth-gateway/public/webauthn-browser.js` 来自 [@simplewebauthn/browser](https://github.com/MasterKale/SimpleWebAuthn)。
- 感谢 [Sub-Store](https://github.com/sub-store-org/Sub-Store) 与前端上游维护者、@KOP-XIAO 的 resource-parser，以及 @Orz-3 和 @58xinian 提供的图标资源。
