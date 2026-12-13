# OneKey 演示

这篇文档说明如何演示 OneKey 的 Android 产品流程：资产、收款、转账、兑换和行情。演示不连接真实区块链，也不使用真实资产。

有两种部署方式，按需选择：

| 方式 | 适用场景 | 手机是否需要连电脑 |
| --- | --- | --- |
| [USB 本地演示](#usb-本地演示) | 开发机旁现场演示，改代码后马上重载 | 需要数据线、`adb reverse` 和 Metro |
| [外网安装包](#外网安装包独立-apk) | 出差、会场或给多人发同一个 APK | 不需要。演示服务放在 HTTPS 公网入口后面 |

适合第一次运行这个仓库的人。已经熟悉启动方式时，可直接跳到对应章节和「演示核心场景」。

## 演示里有什么

演示由两部分组成：

| 部分 | 作用 | 默认地址 |
| --- | --- | --- |
| 演示服务 | 提供钱包、兑换、行情和交易记录的本地数据。余额只保存在这个进程的内存里。 | `http://127.0.0.1:18080` |
| Android 开发应用 | 手机上的 OneKey 界面。请求发到上面的演示服务，签名发给模拟冷钱包。 | 手机上的 OneKey 应用 |

模拟冷钱包的名称是 **OneKey Pro (Mock)**。它没有实体设备。应用仍会停在「在设备上输入 PIN 码」和「在设备上确认」，需要手动点过这两步，交易才会继续。

## USB 本地演示

下面几节描述通过 USB 连电脑、用 `127.0.0.1:18080` 演示服务的流程。

## 开始之前

准备下面这些条件。缺任何一项时，先补齐再启动。

| 条件 | 要求 |
| --- | --- |
| 代码 | 已克隆本仓库，并且在仓库根目录操作 |
| Node.js | `22.12.0` 或更高版本 |
| Yarn | `4.x`。仓库锁定为 `yarn@4.18.1`。若 `yarn -v` 不是 4.x，先在仓库根目录执行 `corepack enable`，再执行 `yarn`。不要改用 Yarn 1 |
| Git LFS | 已安装。部分二进制文件依赖它 |
| Android 开发环境 | 已安装 Android SDK，并且 `adb` 可以在终端里运行。JDK 版本不低于 11 |
| 手机 | 一台已开启 USB 调试的 Android 手机，用数据线连到电脑。`adb devices` 里该设备的状态是 `device` |

演示只在这台已连接的手机上验证过。不要把演示地址或演示助记词用于真实资产。

## 安装依赖

在仓库根目录执行：

```bash
yarn
```

依赖已经安装过时，跳过这一步。

## 启动演示

电脑上的演示服务必须先能访问。手机上的应用通过 USB 端口转发访问 `127.0.0.1:18080`，不会访问公网。

### 一条命令同时启动

手机已经连上，并且 `adb devices` 能看到它时，在仓库根目录执行：

```bash
yarn app:android:mock
```

这条命令会依次完成：

1. 选择已连接的手机。多台设备时，用 `yarn app:android:mock --device <序列号>` 指定一台。
2. 执行 `adb reverse`，把手机的 `18080` 端口转到电脑的 `18080` 端口。
3. 启动演示服务。
4. 以演示模式启动 Android 开发应用。演示模式会设置 `ONEKEY_DEMO_MOCK=true`、`ONEKEY_MOCK_HARDWARE=true` 和 `ONEKEY_MOCK_SERVER_URL=http://127.0.0.1:18080`。

第一次编译 JavaScript 包可能需要数分钟。终端持续输出、手机最后打开 OneKey，即表示这条命令还在正常工作。不要在编译完成前关掉这个终端。

### 分开启动后端和手机应用

需要单独看服务日志时，开两个终端，都放在仓库根目录。

**终端 1：启动演示服务**

```bash
yarn mock:demo-server
```

看到 `Listening on http://127.0.0.1:18080` 后，在浏览器打开：

```text
http://127.0.0.1:18080/__mock/state
```

页面返回 JSON，并且包含 `"ok": true`，表示演示服务已经可用。

**终端 2：把端口转到手机，再启动应用**

先确认设备序列号：

```bash
adb devices
```

把 `<序列号>` 换成上一行里状态为 `device` 的那一列。然后执行端口转发：

```bash
adb -s <序列号> reverse tcp:18080 tcp:18080
```

macOS 或 Linux：

```bash
export ONEKEY_DEMO_MOCK=true
export ONEKEY_MOCK_HARDWARE=true
export ONEKEY_MOCK_SERVER_URL=http://127.0.0.1:18080
yarn app:android:device --device <序列号>
```

Windows PowerShell：

```powershell
$env:ONEKEY_DEMO_MOCK = "true"
$env:ONEKEY_MOCK_HARDWARE = "true"
$env:ONEKEY_MOCK_SERVER_URL = "http://127.0.0.1:18080"
yarn app:android:device --device <序列号>
```

两个终端都要保持打开。关掉演示服务后，手机上的余额和报价请求会失败。

## 外网安装包（独立 APK）

这种方式把 **Release 版 APK** 和 **公网 HTTPS 演示服务** 配在一起。装好 APK 后，手机可以离开电脑；不需要 Metro，也不需要 `adb reverse`。

正式商店包不会带上演示开关。只有用下文命令、并显式传入 `ONEKEY_DEMO_STANDALONE=true` 打出来的包才会连演示服务。

### 架构说明

```text
手机上的演示 APK  ──HTTPS──▶  反向代理（终止 TLS）
                                    │
                                    ▼
                          演示服务 127.0.0.1:18080
```

演示服务继续只监听本机（`yarn mock:demo-server` 默认 `127.0.0.1:18080`）。不要把 `18080` 直接暴露到公网明文端口。在服务器上用 Nginx、Caddy 等做 HTTPS 反向代理，把请求转发到 `http://127.0.0.1:18080`。

代理需要支持：

| 能力 | 用途 |
| --- | --- |
| 普通 HTTP API | 钱包、转账、行情等 REST |
| Server-Sent Events | 兑换报价流 `/swap/v1/quote/events`（需关闭缓冲，或等价配置） |
| WebSocket | 通知通道（客户端会把 `https://` 换成 `wss://`） |

### 1. 在服务器上启动演示服务

在部署机器上克隆本仓库并安装依赖后，在仓库根目录执行：

```bash
yarn mock:demo-server
```

确认本机可访问：

```text
http://127.0.0.1:18080/__mock/state
```

返回 JSON 且包含 `"ok": true` 即表示服务正常。

### 2. 配置 HTTPS 反向代理

下面是一段 **Caddy** 示例（把 `demo.example.com` 换成你的域名）：

```text
demo.example.com {
    reverse_proxy 127.0.0.1:18080
}
```

**Nginx** 需要为 SSE 关闭代理缓冲，并升级 WebSocket。示例：

```nginx
location / {
    proxy_pass http://127.0.0.1:18080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_buffering off;
}
```

在任意能访问公网的浏览器打开：

```text
https://<你的域名>/__mock/state
```

看到 `"ok": true` 后再打包 APK。Release Android 禁止明文 HTTP，演示服务地址 **必须是 `https://` 开头**。

### 3. 打包演示 APK

在**能跑 Android 编译环境**的机器上（可与演示服务不同机），在仓库根目录执行。把 URL 换成上一步验证通过的 HTTPS 根地址（不要末尾斜杠）：

macOS 或 Linux：

```bash
export ONEKEY_MOCK_SERVER_URL=https://demo.example.com
yarn app:android:demo-apk
```

Windows PowerShell：

```powershell
$env:ONEKEY_MOCK_SERVER_URL = "https://demo.example.com"
yarn app:android:demo-apk
```

命令会把下面四个变量写进主包和 background 的 Release 脚本包（换域名必须重新打包）：

| 变量 | 值 |
| --- | --- |
| `ONEKEY_DEMO_MOCK` | `true` |
| `ONEKEY_MOCK_HARDWARE` | `true` |
| `ONEKEY_DEMO_STANDALONE` | `true` |
| `ONEKEY_MOCK_SERVER_URL` | 你的 HTTPS 演示入口 |

首次编译可能需要较长时间。成功后终端会打印 APK 路径，一般为：

```text
apps/mobile/android/app/build/outputs/apk/prod/release/app-prod-release.apk
```

### 4. 安装到手机

```bash
adb install -r apps/mobile/android/app/build/outputs/apk/prod/release/app-prod-release.apk
```

也可以通过文件分享安装。打开应用后，在 **钱包** 首页应能看到 **Account #1** 和初始代币余额，行为与 USB 本地演示一致。冷钱包确认步骤见 [演示冷钱包确认](#演示冷钱包确认)；业务场景见 [演示核心场景](#演示核心场景)。

### 外网演示的限制（务必阅读）

| 限制 | 说明 |
| --- | --- |
| 无登录鉴权 | 任何人拿到 APK 和域名都能访问同一份演示数据 |
| 共用内存账本 | 所有安装此 APK 的访客共享同一演示服务进程里的余额与成交 |
| 重置影响所有人 | `POST https://<域名>/__mock/reset` 会清空当前演示账本 |
| 进程重启丢数据 | 演示服务重启后余额回到初始值 |
| 地址写死在包里 | 修改 `ONEKEY_MOCK_SERVER_URL` 后必须重新执行 `yarn app:android:demo-apk` |

不要把演示助记词或演示 APK 用于真实资产。仅用于产品流程展示。

### 外网演示常见问题

| 现象 | 处理 |
| --- | --- |
| 打包报错要求 `https://` | 检查 `ONEKEY_MOCK_SERVER_URL`，不要用 `http://` |
| 首页一直加载、兑换无报价 | 浏览器先确认 `https://<域名>/__mock/state`；检查代理是否放行 SSE 和 WebSocket |
| 与 USB 演示余额不一致 | 外网是服务器上的共享账本；USB 是本机独立进程。各自可单独 `POST /__mock/reset` 或重启服务 |

## 确认已经启动成功

同时满足下面三项，再开始演示：

| 检查 | 成功时的现象 |
| --- | --- |
| 演示服务 | `http://127.0.0.1:18080/__mock/state` 返回 `"ok": true` |
| 端口转发 | `adb reverse --list` 里有 `tcp:18080 tcp:18080` |
| 手机应用 | OneKey 已打开。首页能看到 **Account #1**、法币总资产，以及 ETH、USDC、WBTC、BTC、SOL 等代币 |

首页已经显示 **Account #1** 时，钱包处于可演示状态。第一次安装如果停在引导页，按屏幕上的引导完成进入首页，再继续下表。不要导入真实助记词。

## 演示冷钱包确认

转账、兑换和收款地址验证都会停在模拟冷钱包上。同一次应用运行里，第一笔需要 PIN 的操作会先出现 PIN 卡片；PIN 通过后，后续操作通常只出现「在设备上确认」。

设备图上的 **Enter PIN Code** 和数字键盘是冷钱包屏幕的示意。点这些数字不会推进流程。

| 顺序 | 屏幕上的内容 | 操作 | 点错时的结果 |
| --- | --- | --- | --- |
| 1 | 卡片标题为「在设备上输入 PIN 码」，设备名是 **OneKey Pro (Mock)**，下方有白色 **确认** | 点这张卡片上的 **确认**。这一步代表在设备上完成 PIN | 点卡片右上角的关闭，会取消这次签名 |
| 2 | 顶部出现「在设备上确认」，副标题是 **OneKey Pro (Mock)** | 点这条提示本身，不要点右侧关闭 | 点关闭会取消这次签名。交易不会提交 |

两步都点过之后，应用才显示交易已提交或交易成功。

## 演示核心场景

金额以当前首页余额为准。下表里的 `0.01` 和 `0.1` 是初始余额足够完成的示例。如果之前已经转出或兑换过，改用一个小于「可用」余额的数字。

| 场景 | 从哪里进入 | 怎么操作 | 冷钱包 | 成功时看到什么 |
| --- | --- | --- | --- | --- |
| 查看资产 | 底部 **钱包** | 停在 **现货**。向上滑动可看到更多代币 | 不需要 | 显示 **Account #1**、总资产，以及多条代币。以太坊 ETH、USDC、WBTC、BTC、SOL 都有数量和法币金额 |
| 查看行情 | 底部 **市场** | 打开页面，查看列表中的价格 | 不需要 | 页面展示代币价格，不出现整页空白 |
| 收款 | **钱包** 页的 **接收** | 点 **接收转账**。在 **币种** 里选择网络为 Ethereum 的 ETH。点 **在设备上验证** | 按上一节完成 PIN 和「在设备上确认」。本次运行已经完成过 PIN 时，只做确认 | 显示出该账户的收款地址，并提供 **分享** 和 **复制地址**。模拟账户的以太坊地址是 `0x9858EfFD232B4033E47d90003D41EC34EcaEda94` |
| 转账 | **钱包** 页的 **发送** | 选择网络为 Ethereum 的 ETH。收款地址填入 `0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed`。点 **下一步**。金额填 `0.01`。点 **预览**，核对收款地址、`-0.01 ETH` 和网络费。点 **确认** | 按上一节完成 PIN 和「在设备上确认」 | 出现「交易已提交」。回到首页下拉刷新后，以太坊 ETH 的数量比转出前少 `0.01`，并再减去网络费 |
| 兑换 | 底部 **交易** | 停留在 **兑换 & 跨链** 和 **市价**。支付代币选 Ethereum 上的 ETH，收到代币选 Ethereum 上的 USDC。支付数量填 `0.1`。等报价出现后点 **预览**。核对支付 `0.1 ETH`、预计收到的 USDC、渠道 **OneKey Demo Aggregator** 和滑点 `0.5%`。点 **在设备上确认** | 按上一节完成 PIN 和「在设备上确认」 | 出现交易成功，并写明 `0.1 ETH` 换成对应的 USDC。初始余额下，预计收到大约 `249.25 USDC`。回到 **钱包** 下拉刷新后，ETH 减少，USDC 增加 |
| 查看记录 | **钱包** 页的 **历史记录** | 打开列表，查看最新一条 | 不需要 | 刚完成的转账或兑换出现在列表中。转账显示转出的 ETH 和收款地址缩写。兑换显示付出的 ETH 和收到的 USDC |

收款地址必须是完整的 42 位十六进制地址。输入法如果吃掉末尾字符，页面会提示地址无效。清空后重新输入上表中的地址，直到出现 **下一步**。

## 把余额恢复到初始状态

演示服务的余额在内存中。下面两种方式都会清空当前成交，并回到初始演示余额：

- 在跑着演示服务的终端按 `Ctrl+C`，然后重新执行 `yarn mock:demo-server` 或 `yarn app:android:mock`。
- 不重启进程时，向 `http://127.0.0.1:18080/__mock/reset` 发送 `POST` 请求。

恢复后，在手机 **钱包** 页向下拉动列表，让首页重新读取余额。

应用本地如果还留着上一次演示服务的待确认交易，**历史记录** 的「确认中」分组可能继续显示旧记录。重启演示服务不会自动清掉这些本地记录。新的转账和兑换仍可以成交。判断是否成功时，以下拉刷新后的余额和当前演示服务里的新记录为准。

## 遇到问题时

按顺序检查。前一项没有通过时，先处理前一项。

| 现象 | 先检查 | 处理 |
| --- | --- | --- |
| `yarn app:android:mock` 提示没有设备 | `adb devices` | 打开手机 USB 调试，重新插线，直到该设备状态为 `device` |
| 首页余额一直转圈，或报价失败 | 演示服务是否仍在运行；`adb reverse --list` 是否包含 `tcp:18080 tcp:18080` | 重新启动 `yarn mock:demo-server`，再执行一次 `adb reverse tcp:18080 tcp:18080` |
| 转账金额页可用余额是 `0`，首页却有余额 | 应用是否用演示模式启动 | 停掉应用后，用本文的启动命令重新打开，不要用未设置 `ONEKEY_DEMO_MOCK` 的普通调试命令 |
| 点了发送或兑换后马上成功，没有 PIN 卡片 | 应用是否还在跑旧的脚本包 | 保持演示服务运行，重新执行 `yarn app:android:device`，等新的脚本包加载完成后再试 |
| 地址被标为无效 | 地址是否完整，中间是否夹了空格或中文 | 清空输入框，粘贴或重新输入 `0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed` |
| 兑换按钮不可用，并提示余额不足 | 支付数量是否大于当前 ETH 余额 | 把支付数量改成小于「可用」余额的数字 |

## 相关代码

| 内容 | 位置 |
| --- | --- |
| 一条命令启动（USB） | `yarn app:android:mock`，脚本在 `development/scripts/start-android-mock-demo.js` |
| 外网演示 APK 打包 | `yarn app:android:demo-apk`，脚本在 `development/scripts/build-android-demo-apk.js` |
| 只启动演示服务 | `yarn mock:demo-server`，代码在 `development/demo-mock-server/` |
| 模拟冷钱包 | `packages/kit-bg/src/services/ServiceHardware/mock/MockOneKeyHardwareSDK.ts` |
