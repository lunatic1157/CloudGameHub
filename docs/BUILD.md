# 开发、验证与构建

## 环境

Windows 10/11 x64，Node.js 24、npm、Git。依赖由 `package-lock.json` 固定，首次安装需要访问 npm 和 Electron 官方二进制发布源。不需要游戏账号、API 密钥、.NET 或 WebView2。

在任意目录检出仓库，进入项目根目录：

```powershell
npm ci
npm start
```

## 验证

```powershell
npm test
npm run test:features
npm run test:integration
npm run test:keyboard
npm run test:persistence
npm run test:chrome
npm run test:ui
npm run test:routing
npm run test:trust
```

模型测试检查配置、notice 接受版本、快捷方式参数解析和图标缓存。集成测试使用本地模拟站点，验证活页转移、弹窗、SSE/WebRTC、会话共享、窗口生命周期和 Esc/F11。键盘测试验证可信的按下／抬起事件、组合键修饰符，以及页面、导航、缩放和窗口保持不变。持久化测试在四次独立进程中验证 Cookie、localStorage、IndexedDB 恢复与退出。`test:routing` 用多进程验证每游戏快捷方式、冷/热启动与静默生命周期；`test:trust` 用隔离 root 验证首次说明门控、清登录缓存与完全重置。两者都会产生被忽略的 `output/` 证据。

`test:chrome` 在当前 Windows 显示缩放下，仅捕获测试窗口，比较原生按钮和网页窗口栏的底色与高度。`test:ui` 匿名打开两款官网检查图标和布局，不登录、不进入实际云游戏；测试游戏不会加入默认列表。

测试数据和截图在被忽略的 `output/`，不接触正常用户游戏库。测试窗口会获取焦点，请勿同时进行需要持续键鼠输入的工作。自动化通过不能替代真实官网串流、输入、音频和后台行为验证。

## 图标与打包

```powershell
npm run icons
npm run package
npm run package:installer   # 可选：需要本机安装 Inno Setup 6
```

`icons` 从 `src/ui/assets/cloud.svg` 生成 PNG 与多尺寸 ICO。图标为纯黑线条、透明背景、断开的云形轮廓。

打包脚本建立仅含 `src/`、LICENSE 和最小清单的临时目录，再调用 Electron Packager。检查 ASAR 白名单后附公开文档、截图和第三方许可，不包含个人浏览器资料、开发工具或研究记录。

`config/electron-checksums.json` 固定 Windows x64 运行时 ZIP 的官方 SHA-256，缓存也必须通过校验。更新 Electron 时一起从官方 Release 核对版本与摘要，不关闭校验来处理网络问题。

- `app/CloudGameHub-win32-x64/`：便携程序目录。
- `dist/CloudGameHub-0.3.3-win-x64.zip`：下载包。
- `dist/CloudGameHub-0.3.3-setup.exe`：Inno Setup 安装包（可选产物，需本机 `ISCC.exe`）。
- `dist/SHA256SUMS.txt`：下载校验（包含已产出的全部文件）。
- `dist/package-audit.json`：版本与白名单审计摘要。

安装包只是用 Inno Setup 把 `app/CloudGameHub-win32-x64/` 包一层：脚本在 `installer/CloudGameHub.iss`，`scripts/package-installer.js` 负责查找 `ISCC.exe`（可用环境变量 `INNO_SETUP` 指定路径）、传入版本号并追加 SHA-256。它使用英文安装向导；每次运行都显示安装目录页（`DisableDirPage=no`），首次安装默认为当前用户的 `%LOCALAPPDATA%\Programs\CloudGameHub`（`PrivilegesRequired=lowest`，不弹 UAC）；覆盖更新时若上次安装目录仍然存在，则默认沿用上次目录（`UsePreviousAppDir=yes`），若旧记录目录已不存在或被删除则由 `[Code]` 自动回落到当前用户默认目录，也可随时点击 `Browse…` 改选其他目录。不写注册表启动项；卸载默认保留 `%APPDATA%/CloudGameHub` 里的列表和登录资料。找不到 Inno Setup 时脚本会明确报错，不影响便携 ZIP 的构建。

打包覆盖同名本机产物，先关闭该目录中的旧 EXE。当前未签名；签名版由维护者配置自己的证书，不在仓库存放密钥。

## GitHub

`build.yml` 在 Windows 上测试和构建，保留 Actions artifact。推送 `v*` 标签时，`release.yml` 构建并创建草稿、预发布 Release，不自动公开。维护者核对版本、SHA-256 和说明后再发布。

公开提交包括源码、测试、构建脚本、公开文档和匿名截图。运行资料、`output/`、`app/`、`dist/` 被忽略；ZIP 作为 Release 附件上传，不提交到 Git 历史。
