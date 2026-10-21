# 依赖与许可

| 组件 | 版本 | 用途 | 许可 |
| --- | --- | --- | --- |
| Electron | 45.0.0 | 随发行包提供的 Windows / Chromium 运行时 | MIT 及上游组件许可 |
| @electron/packager | 20.3.0 | 开发时构建便携目录 | BSD-2-Clause |
| Node.js | 开发使用 24 | 用户无需安装 | Node.js 项目许可 |
| npm | 传递依赖由 lockfile 固定 | 开发时安装 | 各包许可 |

没有 npm 生产依赖、开发服务器、单独 WebView2 运行时或云端后端。Electron 内嵌的 Node.js/Chromium 与开发机 Node.js 独立，内核版本以打包审计为准。

发行目录保留 Electron 的 `LICENSE`、`LICENSES.chromium.html` 及上游附带的 notices。本项目 MIT 许可证附为 `LICENSE.app.txt`，ASAR 中也含 LICENSE。官网网页、游戏图标及截图资源归各自权利人，不随包缓存账号资源或游戏内容。

维护者应跟进 Electron 安全更新、重新构建，并复验生命周期及真实官网行为。锁定依赖不等于永久安全，npm 审计也不能覆盖所有 Chromium 风险。当前通过下载完整新版目录更新。

运行时来源：[Electron 45.0.0 官方发布](https://github.com/electron/electron/releases/tag/v45.0.0)。构建固定该 Release 的 Windows x64 ZIP 摘要，见 `config/electron-checksums.json`。
