# Sub-Store 登录网关 (`auth-gateway`)

为 Sub-Store 提供前置访问认证的轻量级独立服务，界面采用与前端一致的清爽现代中性设计（亮/暗自动跟随系统）。支持管理密码与 WebAuthn 通行密钥（Passkey），原生兼容 1Password、iCloud 钥匙串与浏览器自动填充。

<p align="center">
  <img src="../docs/screenshots/login-light.png" width="34%" alt="登录页（亮色）">
  &nbsp;&nbsp;
  <img src="../docs/screenshots/login-dark.png" width="34%" alt="登录页（暗色）">
</p>

## 核心特性

- **纯 Rust 静态单二进制**：HTML、样式与 WebAuthn 客户端脚本在编译期直接内嵌，Release 附带 Linux `x86_64` 与 `aarch64` musl 静态二进制，无需安装 Node.js 或任何运行时依赖。
- **无感前置鉴权**：配合 Nginx `auth_request` 拦截未登录请求并跳转至 `/_auth/login`；密码登录采用局部异步校验，失败时就地提示并选中密码框便于重输。
- **Passkey 条件自动填充**：绑定通行密钥后，点击用户名/密码框即可由密码管理器直接唤起通行密钥；页面长期停留会自动轮换挑战值，避免出现「验证请求已过期」。
- **内置安全与限流**：
  - 登录后访问 `/_auth/settings` 管理通行密钥或退出登录（立即吊销内存会话）。
  - 单 IP 10 分钟内最多 5 次认证尝试（含并发中的校验请求），超限锁定 30 分钟；成功登录后清零计数。
  - 全局每分钟最多 60 次认证尝试、最多 4 路并发 `scrypt` 计算，超额返回 `429`。
  - 会话绑定客户端 IP，支持 `ES256 (P-256)`、`Ed25519` 与 `RS256` 通行密钥算法，并强制设备用户验证（生物识别 / PIN）。

## 安装与运行

### 1. 从 Release 下载安装（推荐）

`auth-gateway.zip` 解压后包含顶层目录 `auth-gateway/`，内含 `substore-auth`（Linux `x86_64`）、`substore-auth-aarch64`（Linux `aarch64`）、配置示例与许可证文件。以下命令会自动校验 SHA-256 并按当前架构安装到 `/opt/substore-auth/`：

```bash
work="$(mktemp -d)"
curl -fsSLO --output-dir "$work" https://github.com/Ethan2258/sub-store/releases/latest/download/auth-gateway.zip
curl -fsSLO --output-dir "$work" https://github.com/Ethan2258/sub-store/releases/latest/download/auth-gateway.zip.sha256
(cd "$work" && sha256sum -c auth-gateway.zip.sha256)
unzip -q "$work/auth-gateway.zip" -d "$work"

install -d /opt/substore-auth
case "$(uname -m)" in
  x86_64)        bin="substore-auth" ;;
  aarch64|arm64) bin="substore-auth-aarch64" ;;
  *) echo "不支持的架构: $(uname -m)" >&2; exit 1 ;;
esac
install -m 755 "$work/auth-gateway/$bin" /opt/substore-auth/substore-auth
cp "$work/auth-gateway/nginx.conf.example" "$work/auth-gateway/substore-auth.service.example" /opt/substore-auth/
rm -rf "$work"
```

如需从源码自行构建（需安装 Rust stable 工具链）：

```bash
cargo build --release --manifest-path auth-gateway/Cargo.toml --locked
```

### 2. 生成凭据与环境变量

使用内置 `gen-env` 子命令生成 `PASSWORD_SALT`、`PASSWORD_HASH` 和 `SESSION_SECRET`（建议通过标准输入传入密码以避免留存在 Shell 历史记录中）：

```bash
printf '%s\n' '你的管理密码' | /opt/substore-auth/substore-auth gen-env
```

将输出写入 `/etc/substore-auth.env`（权限设为 `600`）并补全站点地址等配置：

| 环境变量 | 说明 |
| --- | --- |
| `ORIGIN` | 外部访问地址，例如 `https://sub.example.com`（须与浏览器地址栏完全一致） |
| `PASSWORD_SALT` / `PASSWORD_HASH` | 管理密码的 `scrypt` 盐与哈希（base64url，兼容旧版 Node.js 32/64 字节哈希） |
| `SESSION_SECRET` | 签名会话 Cookie 的随机密钥（base64url） |
| `STATE_FILE` | 可选，通行密钥持久化文件路径，默认 `/var/lib/substore-auth/state.json`（完全兼容旧版 `state.json`） |
| `TRUST_PROXY` | 默认 `false`。仅在使用所附 Nginx 配置且网关仅监听本机回环时设为 `true`，此时只信任回环连接传入的 `X-Client-IP` |
| `SESSION_TTL_SECONDS` | 可选，默认 `86400`（24 小时），允许范围 `300`–`604800`；会话绑定客户端 IP |
| `PORT` | 可选，默认 `3102`，固定监听 `127.0.0.1` |

### 3. 配置 systemd 与 Nginx

- **systemd**：参考 `substore-auth.service.example` 放入 `/etc/systemd/system/substore-auth.service`，服务采用 `DynamicUser=true` 非 root 隔离运行并自动持久化 `StateDirectory=substore-auth`。
- **Nginx**：参考 `nginx.conf.example` 替换域名与 TLS 证书路径并纳入 `http` 配置块：
  - 示例模板对整站做前置认证；若需要公开订阅链接或分享页免登录访问，请单独设计精确受限的 `location` 规则，切勿放开整个后端 API。
  - Nginx 在认证子请求与登录路由中强制覆写 `X-Client-IP $remote_addr`；若前端经过 Cloudflare 等多级代理，需先通过 `set_real_ip_from` 限定可信代理网段。
- 修改配置后先执行 `nginx -t` 校验，再重载 Nginx 并重启网关服务。
- 会话保存在进程内存中，重启网关或升级二进制后旧 Cookie 会自动失效需重新登录，已持久化的通行密钥不受影响；暂不支持多实例共享会话。

## 本地验证

在仓库根目录执行单元测试、编译与端到端行为校验（临时端口与随机凭据，不连接线上环境）：

```bash
cargo test --manifest-path auth-gateway/Cargo.toml --locked
cargo build --release --manifest-path auth-gateway/Cargo.toml --locked
node scripts/check-gateway.mjs
node scripts/check-release.mjs
```

> 硬件通行密钥的完整 WebAuthn 生物识别交互仍需在实际 HTTPS 站点验收。
