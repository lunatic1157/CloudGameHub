<p align="center"><img src="src/ui/assets/cloud.svg" width="112" alt="CloudGameHub"></p>
<h1 align="center">CloudGameHub</h1>
<p align="center">云游戏集成启动器 · 集中管理你的网页云游戏</p>

CloudGameHub 是一个 Windows 桌面启动器。在窄侧栏里选择游戏，直接操作真实官网，再把当前网页转入独立游戏窗口。减少普通浏览器的地址栏、标签页和快捷键干扰，让窗口留给游戏。

![官网嵌入界面](docs/screenshots/official-page.png)

> 当前源码版本为 **0.2.0**。截图使用独立测试配置、未登录的公开官网页面，不表示所有游戏、账号或支付流程均已验证兼容。本项目与游戏发行商无隶属关系。

## 下载与使用

使用 `CloudGameHub-0.2.0-win-x64.zip`，完整解压后运行 `CloudGameHub-win32-x64/CloudGameHub.exe`。已公开的发行包见本仓库 **Releases**，本地构建包在 `dist/`。

- Windows 10/11 x64；需要网络和可用的显卡驱动。
- 不需要安装 Node.js、.NET 或 WebView2。请保留完整程序目录，不要只复制 EXE。
- 当前包未签名，更新需要手动替换程序目录（见下节），可从设置手动检查更新。可用 Release 中的 `SHA256SUMS.txt` 核对下载文件。

1. 首次游戏列表为空。点击 **＋**，输入名称和官方 HTTPS 网页云游戏入口。
2. 点击侧栏图标，在内嵌官网里手动登录。图标自动从官网获取，也可在编辑里换成自己的图片。
3. 点击顶栏 **开始游戏**，将当前页面转入独立窗口。也可先在官网进入排队或游戏，再转入窗口。
4. 启动器保持可操作，可以继续选择其他游戏、手动切号或打开新窗口。

普通官网开始按钮保留原站行为；官网请求 HTML 全屏时会自动转入游戏窗口。不会用重新打开 URL 代替当前页面转移。

## 更新

便携版没有安装器，也没有自动更新，更新时需要手动替换程序目录：

1. 退出 CloudGameHub，包括所有游戏窗口。程序是单实例的，旧进程还在时双击新 EXE 只会唤回旧窗口。
2. 下载新 ZIP，按 Release 里的 `SHA256SUMS.txt` 核对。
3. **不要直接覆盖解压**：把旧的 `CloudGameHub-win32-x64` 目录改名或删除，再把新 ZIP 解压到原来的同一位置、同一目录名。目录名不变，桌面快捷方式才会继续有效。
4. 运行新版，在设置里确认版本号。游戏列表和官网登录资料在 `%APPDATA%/CloudGameHub`，替换程序目录不会清空。

从 0.2.0 起，设置里提供“检查更新”按钮（只在点击时访问 GitHub Releases）。安装包版本直接运行新的 `setup` 覆盖安装即可。

## 功能

- 自行导入、编辑和移除游戏，自动保存列表；没有预装游戏。
- 直接嵌入官方页面，保留登录、认证及必要的 HTTPS 网页弹窗。
- 当前页面连同状态转入独立窗口，关闭一个窗口不关闭其他窗口。
- 按游戏条目保存登录资料，保留官网允许持久化的状态。
- 图标默认取自官网，也可以换成自己的本地图片，或一键恢复自动图标。
- 侧栏长按图标约 0.5 秒可拖动排序，`Alt+↑` / `Alt+↓` 也能调整；顺序单独保存。
- 单会话模式（云鸣潮默认开启）：转入窗口后启动器不再开第二个官网页面，避免同账号互踢。
- 设置里可创建桌面／开始菜单快捷方式，并可手动检查更新。
- 选择新窗口以窗口模式或真正全屏启动；紧凑浅色界面和 Windows 原生窗口按钮。
- 移除浏览器菜单命令并忽略菜单快捷键；除软件保留键外，按键直接交给官网／游戏，不吞掉 Ctrl 组合键。

| 操作 | 快捷键 |
| --- | --- |
| 切换真正全屏 / 窗口 | `F11` |
| 显示启动器 | `Ctrl+Shift+L` |
| 切换应用 | `Alt+Tab` |
| 关闭当前窗口 | `Alt+F4` |

`Esc` 留给官网和鼠标释放，不将游戏窗口切成窗口模式。系统最大化与真正全屏不同。

## 界面

| 导入游戏 | 显示设置 |
| --- | --- |
| ![导入游戏](docs/screenshots/import.png) | ![显示设置](docs/screenshots/settings.png) |

<details>
<summary>首次启动的空游戏库</summary>

![首次启动](docs/screenshots/empty-library.png)

</details>

示例游戏由测试脚本临时导入，发行包首次启动仍为空列表。官网画面和游戏图标归对应权利人所有。

## 登录与隐私

每个导入条目使用一份持久会话。同一游戏的启动器页面、游戏窗口及弹窗共享登录资料；在官网切号、退出或重复登录可能影响该游戏的其他页面，结果遵循官网规则。不同条目分别保存。

没有账号管理器、密码保存、自动登录、Cookie 复制或遥测。登录有效期和账号并发规则由官网决定。配置和浏览器数据保存在当前用户的 `%APPDATA%/CloudGameHub`，与程序目录分离，不进入仓库和发行包。

仅导入你确认过的官方入口。网站自身的浏览器提示、排队、计费和安全验证会正常保留，不绕过限制。外部应用协议和文件下载当前被拦截，部分认证／支付流程可能需要系统浏览器。详见 [使用指南](docs/USER_GUIDE.md)、[兼容情况](docs/COMPATIBILITY.md) 和 [安全说明](SECURITY.md)。

## 开发与构建

采用 Electron 和原生 HTML/CSS/JavaScript，无前端构建服务及 npm 生产依赖。Windows x64 开发环境需要 Node.js 24 和 npm。

```powershell
npm ci
npm start
```

```powershell
npm test
npm run test:integration
npm run test:persistence
npm run package
```

构建产物在 `app/` 和 `dist/`。打包使用源码白名单，检查 ASAR 内容，生成 ZIP、SHA-256 与审计记录。[完整构建说明](docs/BUILD.md) · [依赖与许可](docs/DEPENDENCIES.md) · [更新记录](CHANGELOG.md)

## 反馈与贡献

欢迎通过仓库 Issues 报告问题。请附游戏、公开入口、系统版本、步骤与现象，不要上传账号、验证码、完整用户数据、私密 URL 或已登录截图。贡献前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

代码采用 [MIT License](LICENSE)，Electron 和 Chromium 的第三方许可随包保留。
