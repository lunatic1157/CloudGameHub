# CloudGameHub 项目状态

最后更新：2026-12-15

- **源码基线**：`v0.3.0` 发布提交 `76f0a9f` + `main` 上的安装器返修（不改版本号）；`package.json` 版本 0.3.0
- **当前阶段**：`0.3.0 — 已发布；安装器返修待验收`
- **当前活动里程碑单**：[0.3.0 安装器目录页返修](milestones/0.3.0-installer-fix.md) — 待验收
- **已发布**：[CloudGameHub v0.3.0](https://github.com/lunatic1157/CloudGameHub/releases/tag/v0.3.0)（Pre-release；安装包已于 2026-12-15 返修重传）
- **设计输入**：用户反馈 F-009 / D-015（安装器目录页返修）
- **当前交接单**：无

## 有效入口

- 产品范围与版本顺序：[PRODUCT_PLAN_v01.md](PRODUCT_PLAN_v01.md)
- 已拍板结论：[DECISIONS.md](DECISIONS.md)
- 用户反馈与处置：[FEEDBACK.md](FEEDBACK.md)
- 版本与备份：`main`；`origin` → GitHub；`backup-h` → `H:/03_Archives/git-backups/CloudGameHub.git`

## 里程碑

| 里程碑 | 状态 | 设计/验收记录 |
| --- | --- | --- |
| 0.3.0-a 每网页游戏自己的快捷方式与启动参数路由 | 已验收（2026-12-15） | [0.3.0-a.md](milestones/0.3.0-a.md) |
| 0.3.0-b 首次使用说明、“安全与数据”与本机数据清理 | 已验收（2026-12-15） | [0.3.0-b.md](milestones/0.3.0-b.md) |
| 0.3.0 整版（0.3.0-a + 0.3.0-b） | 已验收并发布（v0.3.0，2026-12-15） | 见上两行；[v0.3.0 release notes](releases/v0.3.0.md) |
| 0.3.0 安装器目录页返修（不升版本号） | 待验收（2026-12-15） | [0.3.0-installer-fix.md](milestones/0.3.0-installer-fix.md) |
| 0.3.1 外观（token、深浅色、强调色） | 未开始 | — |
| 0.4.0 本地云游并轨（本地客户端入口） | 未开始 | — |
| 之后的质量与候选池 | 候选，不是承诺（见产品方案 §7） | — |

## 当前授权与边界

- 已授权并完成：2026-12-15 用户“做发布收口”授权修复 `audit:public` 白名单、升版本号到 0.3.0、补发布说明与公开文档、打包、打 `v0.3.0` 标签并推送 `origin`/`backup-h`。已发布 GitHub Pre-release。
- 新增授权：用户 2026-12-15 报告安装包没有路径页，经先告知原因与修复方案后说“继续”；按 D-015 返修安装器并替换已发布 setup 资产（不改 ZIP/版本号/标签）。
- **未授权**：0.3.1、0.4.0、后续改版本号或依赖。0.3.0 已发布不自动启动下一阶段。
- 下一步：用户重新下载 `CloudGameHub-0.3.0-setup.exe` 并确认“能看到并选择安装目录”；验收后再决定是否开始 0.3.1 设计。

## 阻塞 / 未决

- 暂无阻塞；0.3.0 已发布，安装器返修待用户验收。

## 更新记录（只记影响阶段或规则的）

- 2026-12-14：落盘产品方案 v01；建立项目管理入口（本页、`DECISIONS.md`、里程碑与交接模板）；回填新反馈处置；原始抓取移入 `output/`。源码未动。
- 2026-12-14：保留现有 Git 仓库与 GitHub `origin`，新增 H 盘 bare 备份远端 `backup-h`；主分支和现有版本标签已备份，不推 GitHub。
- 2026-12-14：用户指示启动 0.3.0 设计（只设计，未开工）。按产品方案建议先设计 0.3.0-a“每网页游戏自己的快捷方式与启动参数路由”；落盘给网页 Gemini 的设计任务书，更新授权边界与下一步。源码、配置、版本号未动。
- 2026-12-15：回收网页 Gemini 的 0.3.0-a 候选稿，对照 0.2.0 源码收敛为 [0.3.0-a 迷你设计单](milestones/0.3.0-a.md)，状态改为“待批准开工”，列 3 项待用户拍板。源码、配置、版本号未动。
- 2026-12-15：用户“按推荐，可以做”批准 0.3.0-a 设计单与 3 项推荐；记录 D-010，状态改为“施工中”，开始按白名单施工。
- 2026-12-15：0.3.0-a 施工完成：新增/修改按设计白名单，`npm test` 13/13、`npm run test:routing` 41 项多进程检查 PASS、既有 Electron 探针回归全部 PASS；交付剖面写入里程碑单，状态改为“待验收”。`npm run audit:public` 暴露既有白名单未含项目文档（非本单回归，未改该脚本）。未开始下一单。
- 2026-12-15：用户“可以通过，继续”验收通过 0.3.0-a（记录 D-011），状态改为 `0.3.0-a 已验收；0.3.0-b 待设计`；开始设计剩余两项。
- 2026-12-15：落盘 [0.3.0-b 迷你设计单](milestones/0.3.0-b.md)（首次使用说明 + 安全与数据；2 项待确认取舍），状态改为“待批准开工”。只写文档，源码未动。
- 2026-12-15：用户“按推荐”批准 0.3.0-b 设计单及两项推荐（记录 D-012）；状态改为“施工中”，开始按白名单实施。
- 2026-12-15：0.3.0-b 施工完成：`npm test` 14/14、`npm run test:trust` 40 项与 5 张截图 PASS，既有 7 组 Electron 回归（含 routing 41 项）全部 PASS；交付剖面已写，状态改为“待验收”。`npm run audit:public` 仍报既有文档白名单遗漏（未改该脚本）。未开始下一单。
- 2026-12-15：用户“通过”验收 0.3.0-b（记录 D-013）；0.3.0-a、0.3.0-b 均已验收，`CHANGELOG.md` 未发布 0.3.0 条目补入 0.3.0-b。0.3.0 尚未发版（版本号/打包/标签待用户另行决定），未开始 0.3.1。
- 2026-12-15：用户“做发布收口”后完成：修复 `audit:public` 白名单与文档本地链接；`package.json`/`package-lock.json` 升至 0.3.0；写 `docs/releases/v0.3.0.md`，更新 README/用户指南/安全/兼容/构建文档和 CHANGELOG；`npm test` 14/14、`test:trust` 40、`test:routing` 41 及既有回归全过，`audit:public` 通过；本地生成 ZIP 与 Inno Setup 安装包并核对校验值；提交 `76f0a9f`，打标签 `v0.3.0`，推送 `backup-h` 与 `origin`。GitHub Actions Windows build 与 Draft release 成功，已发布 Pre-release。未开始 0.3.1。
- 2026-12-15：用户报告 0.3.0 初始安装包没有路径选择页（F-009 / D-015）。先说明原因（旧 0.2.0 卸载记录指向不存在的 E 盘 CloudGameHub 目录；Inno Setup 默认 `DisableDirPage=auto` 隐藏目录页并沿用旧路径），经“继续，你应该先告知我”后返修 `installer/CloudGameHub.iss`（`DisableDirPage=no`、`UsePreviousAppDir=no`）。重制 setup（SHA-256 `05c73a0a93a442eba78c87f6fedce600a02f5f75807c883617d3529a03ef24f9`），替换 GitHub `v0.3.0` Release 的 setup、`SHA256SUMS.txt`、`package-audit.json` 并更新说明；ZIP、版本号、`v0.3.0` 标签未动。经 UI Automation 确认向导显示目录页和默认 `%LOCALAPPDATA%\Programs\CloudGameHub`；待用户重新下载验收。未开始 0.3.1。
