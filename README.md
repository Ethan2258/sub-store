# Sub Store

暖灰配色的 Sub-Store 前端，基于 [sub-store-org/Sub-Store-Front-End](https://github.com/sub-store-org/Sub-Store-Front-End)。界面重新设计过，功能和上游一致，可以直接替换上游前端。

<p align="center">
  <img src="docs/screenshots/mobile-dark-subs.png" width="24%" alt="订阅列表（暗色）">
  <img src="docs/screenshots/mobile-light-subs.png" width="24%" alt="订阅列表（亮色）">
  <img src="docs/screenshots/mobile-dark-editor.png" width="24%" alt="订阅编辑">
  <img src="docs/screenshots/mobile-light-my.png" width="24%" alt="我的">
</p>

<p align="center">
  <img src="docs/screenshots/desktop-dark.png" width="90%" alt="电脑宽屏">
</p>

截图使用示例数据。

## 界面

- **暖灰主题**：亮色是象牙白底配白色卡片，暗色是暖炭灰；只用一种陶土色点缀主按钮、开关、选中的选项、当前标签和侧栏当前页。卡片是实色加细边框，只有顶栏、底栏这类悬浮条带有轻微模糊。亮色和暗色下文字对比度都达到 WCAG AA。设置里仍可切换上游的其他主题。
- **订阅卡片**：已用流量直接铺在卡片底色上（宽度等于已用比例，超过 90% 加深），百分比接在流量后面，例如「1.23 GB / 100 GB · 1.2%」；用量不到 3% 时不画底色。在「我的 → 更多设置 → 订阅进度样式」里可以关掉。
- **更清楚的选项**：筛选（全部 / 海外 / …）和编辑页分区是胶囊标签；「来源」「合并来源」这类按钮式选项，选中项实心填充，未选中项淡化。
- **统一的图标**：没有自定义图标的订阅、文件、分享显示灰色的默认图标，放在中性底块上；自定义图标保留原色。
- **我的**：设置项按分组排成列表，像系统设置一样。
- **电脑宽屏**：顶栏贴合页面，侧栏是内容左侧的导航列，当前页有底色；在 Windows 100% 缩放下小字也清楚。
- **通知**：浮起的小卡片，没有倒计时进度条，新通知替换旧通知，不会叠在一起。
- **动效**：页面切换淡入或左右滑动，底栏当前标签的底块跟着滑动，按下有回弹，弹窗和通知有进出场动画；系统开启「减弱动态效果」时全部关闭。
- **关于页**：显示实际的发布版本（如 `v2.34.6-77`）并链接到对应 Release 和源代码，保留上游署名和 GPL-3.0 许可证信息。

## 速度

- 首页只下载订阅页用到的代码和当前语言，并在 HTML 里提前开始下载；其他标签页在空闲时预取，编辑器、日志和二维码库用到时才加载。首页脚本约 0.68 MB（gzip 后约 227 KB）。文件名带内容哈希，可以长期缓存。
- 启动时订阅、组合、文件、分享、同步配置和设置并行请求，订阅列表一到就开始查流量。
- 浏览器会记住每个订阅上次的流量（只存订阅名和用量数字，不存链接和节点，保留 7 天），打开页面立即显示，新数据回来后自动替换。
- 脚本加载完之前先显示和页面布局、配色一致的占位卡片，刷新时不会闪成别的样式。

## 登录网关（可选）

`auth-gateway/` 是放在 Sub-Store 前面的登录页，配色和前端一致：管理密码、通行密钥（Passkey），1Password、iCloud 钥匙串等密码管理器可以直接填充。部署方法见 [auth-gateway/README.md](auth-gateway/README.md)。每个 Release 都附带 `auth-gateway.zip`。

## 部署

一键脚本，需要 Linux、root 和 `curl unzip sha256sum realpath flock`，新装还需要 systemd：

```bash
curl -fsSL https://raw.githubusercontent.com/Ethan2258/sub-store/master/scripts/deploy.sh | bash
```

脚本会校验下载的 SHA-256。已有安装只更新前端，旧版本保留；回滚时停止服务，把前端符号链接指回上一版再启动。Docker 需要把前端目录单独挂载出来，没挂载时脚本会给出具体步骤。新装的服务只监听 `127.0.0.1:3001`，请自己配 HTTPS 反向代理（参考 `auth-gateway/nginx.conf.example`）。

也可以手动部署，让后端同时提供前端页面：

```bash
mkdir -p ~/sub-store && cd ~/sub-store
curl -fLO https://github.com/sub-store-org/Sub-Store/releases/latest/download/sub-store.bundle.js
curl -fLO https://github.com/Ethan2258/sub-store/releases/latest/download/dist.zip
rm -rf dist && unzip -q dist.zip

SUB_STORE_BACKEND_MERGE=true \
SUB_STORE_BACKEND_API_HOST=127.0.0.1 \
SUB_STORE_BACKEND_API_PORT=3001 \
SUB_STORE_FRONTEND_PATH="$PWD/dist" \
SUB_STORE_FRONTEND_BACKEND_PATH=/换成一串随机路径 \
node sub-store.bundle.js
```

然后通过 HTTPS 反向代理访问，在前端里填上同样的后端路径，不要把后端端口直接开放到公网。用 Docker（如 `xream/sub-store`）时，把 `dist` 挂载进容器，并让 `SUB_STORE_FRONTEND_PATH` 指向它。

## 发布与同步

- `master` 每次改动都会自动发布 [Release](../../releases)（只改文档和 `docs/` 时不发布）。标签是 `版本号-运行编号`，例如 `2.34.6-77`。最新版可直接下载 `releases/latest/download/dist.zip` 和 `auth-gateway.zip`，旁边的 `.sha256` 是校验和。
- 每天自动同步上游，构建和检查通过后才合并并发布。有冲突时会开 PR 或 Issue 等待手动处理；上游改了工作流文件时，需要一个带 `workflow` 权限的 `SYNC_TOKEN` 密钥才能自动处理。

## 本地开发

需要 Node.js 24 和 pnpm 11。

```bash
corepack enable
pnpm i
pnpm dev     # http://127.0.0.1:8888/
pnpm build
```

CI 还会跑 `pnpm check:locales`、`pnpm check:gateway`（先 `npm ci --prefix auth-gateway --ignore-scripts`）和 `node scripts/check-release.mjs`。

## 许可证

[GPL-3.0](LICENSE)，版权和第三方许可证见 [NOTICE](NOTICE)。

```
Copyright (C) Sub-Store 前端的原作者和贡献者
Copyright (C) 2026 ZHENG YI HENG（本仓库的修改）
```

本仓库的修改同样按 GPL-3.0 提供，可以在[与上游的对比](https://github.com/sub-store-org/Sub-Store-Front-End/compare/master...Ethan2258:sub-store:master)里查看。每个 Release 的压缩包都附带 `LICENSE` 和 `NOTICE`，发布说明里有对应源代码的链接。第三方代码保留各自的许可证：`src/views/editCode/` 下两处来自 CodeMirror（MIT），`auth-gateway/public/webauthn-browser.js` 来自 [@simplewebauthn/browser](https://github.com/MasterKale/SimpleWebAuthn)（MIT）。

## 致谢

- [Sub-Store](https://github.com/sub-store-org/Sub-Store) 与前端上游的维护者。
- @KOP-XIAO 的 resource-parser。
- @Orz-3 和 @58xinian 的图标。
