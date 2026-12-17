# CloudGameHub 项目状态

最后更新：2026-12-18

- **源码基线**：已发布 `v0.3.3`（tag `3537b67`；`package.json` `0.3.3`）
- **当前阶段**：`v0.3.3 已发布 Pre-release（3537b67）；0.4.0 本地云游并轨未开始`
- **当前活动里程碑单**：无（[0.3.3-polish.md](milestones/0.3.3-polish.md) 已验收并随 v0.3.3 发布；下一单 `0.4.0` 未设计、未批准）
- **已发布**：[CloudGameHub v0.3.3](https://github.com/lunatic1157/CloudGameHub/releases/tag/v0.3.3)（Pre-release，2026-12-18；ZIP、setup、校验清单与审计已核对）；上一版 [CloudGameHub v0.3.2](https://github.com/lunatic1157/CloudGameHub/releases/tag/v0.3.2)（Pre-release，2026-12-16）
- **设计输入**：用户反馈 F-009 / D-015（安装器目录页返修，随 0.3.1 发布）；F-010（快捷方式首次显示返修，随 0.3.1 发布）；2026-12-16 新记录 F-011–F-013（F-013 已验收并随 0.3.2 发布）、F-014（快捷方式启动最小化后再双击右侧白屏；已复现修复，随 0.3.2 发布）、F-015（本地客户端受众判断与简化入口建议，待评估）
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
| 0.3.0 安装器目录页返修（原不升版本号） | 已验收并随 v0.3.1 发布（2026-12-16） | [0.3.0-installer-fix.md](milestones/0.3.0-installer-fix.md) |
| 0.3.0 F-010 快捷方式首次显示返修 | 已验收并随 v0.3.1 发布（2026-12-16） | [0.3.0-shortcut-refresh-fix.md](milestones/0.3.0-shortcut-refresh-fix.md) |
| 0.3.1 质量补丁（安装器 + F-010，不升外观功能） | 已发布（2026-12-16） | [v0.3.1 release notes](releases/v0.3.1.md) |
| F-013 任务栏图标返修 | 已验收并随 v0.3.2 发布（2026-12-16） | [f-013-taskbar-icon-fix.md](milestones/f-013-taskbar-icon-fix.md) |
| 0.3.2 质量补丁（F-014 白屏为主 + 防息屏） | 已验收并发布（v0.3.2，2026-12-16） | [0.3.2.md](milestones/0.3.2.md)；[v0.3.2 release notes](releases/v0.3.2.md) |
| 0.3.3-prep 探针排稳与代码整理 | 已验收（2026-12-18） | [0.3.3-prep.md](milestones/0.3.3-prep.md) |
| 0.3.3 外观（token、深浅色、强调色） | 已验收（2026-12-18） | [0.3.3.md](milestones/0.3.3.md) |
| 0.3.3-polish 静音开关、设置紧凑与崩溃恢复 | 已验收（2026-12-18，随 v0.3.3 发布） | [0.3.3-polish.md](milestones/0.3.3-polish.md) |
| 0.4.0 本地云游并轨（本地客户端入口） | 未开始 | — |
| 之后的质量与候选池 | 候选，不是承诺（见产品方案 §7） | — |

## 当前授权与边界

- 2026-12-15：用户授权完成 0.3.0 发布收口；随后按 D-015 返修安装器，按 D-016 施工、D-017 授权自验完成 F-010。相关改动与记录已纳入 `v0.3.1`。
- 2026-12-16：用户确认误把 0.3.0 安装版放进仓库根目录并授权“清理工作区……做补丁发布”（D-018）：删除 75 个仅安装产生的未跟踪文件后恢复 4 个被覆盖的已跟踪文件；工作区干净。旧 E 盘安装目录位于回收站未动（见下方环境备注）。
- 2026-12-16：发布 `v0.3.1` 补丁（发布提交 `049fc8a`，annotated tag `v0.3.1`，Pre-release）。`package.json`/锁文件升 0.3.1；补发布说明、CHANGELOG、README、使用/构建/兼容文档与产品方案编号（外观顺延 `0.3.2`）。全量测试、打包、实际安装验证与远端资产哈希核对通过；`main`、标签已推 `origin` 与 `backup-h`。
- **下一步授权边界**：`v0.3.3` 已发布收口（D-048）；等待用户决定是否启动 `0.4.0` 本地云游并轨设计或先做其他安排，未获批准前不开始新施工。
- 2026-12-16：用户要求为 F-013 任务栏图标问题制定修复计划，落盘 [f-013-taskbar-icon-fix.md](milestones/f-013-taskbar-icon-fix.md)；随后用户“修和测吧，解决这个问题”批准施工（D-022）。初版 `setAppDetails` 路线经隔离打包副本探针否决，改用主 AUMID `org.cloudgamehub.desktop.v2` + 每游戏快捷方式独立 `…v2.game.<uuid>`；同步 `installer/CloudGameHub.iss` 与两处测试断言。真实打包副本复验：旧 v1 快捷方式在时任务栏 Appid 为 v2、云朵图标；真实 UI 新建并启动乙的新快捷方式仍云朵。`npm test` 14/14、`test:routing`、`test:features` 及 integration/keyboard/persistence/ui/chrome/trust 全 PASS。状态改“待验收”，未升版、未打包/发布，等待用户验收。
- 2026-12-16：用户验收 F-013（“f13可以通过”），并确定下一质量补丁版本为 0.3.2、主项 F-014；让我从已记录项挑选可顺便做的小优化（D-023、D-024）。原 0.3.2 外观顺延为 0.3.3。本轮只记录与设计，不写业务代码。
- 2026-12-16：F-014 在隔离副本复现：最小化时 `contentView.getBounds()` 为 0×0，热启动定位先 `select()→layout()` 把视图写成 0×0，恢复后没有 `restore` 重排（Electron 45 恢复时不发 `resize`）；宿主机最小化被 layout 遍历时同样发生。落盘 [0.3.2 设计单](milestones/0.3.2.md)：两处加 `restore` 监听、`layout()` 对 0 面积窗口跳过 setBounds，不 reload；顺手优化只建议防息屏（`prevent-display-sleep`），其它已记录候选不纳入（D-025）。状态“待批准开工”，业务源码未动。
- 2026-12-16：用户“开工，可以做防息屏”批准 0.3.2 设计单全部范围（D-026）。状态改“施工中”，按白名单施工；仍不升版/打包/发布。
- 2026-12-16：0.3.2 施工完成：`src/main.js` 两处 layout 事件加 `restore`、`layout()` 对 0 面积内容区跳过 setBounds、`powerSaveBlocker` 改 `prevent-display-sleep`；`tests/routing-probe.js` 新增 F-014 场景（69 项检查，原 53 + 16），`tests/ui-probe.js` 补恢复后 bounds 断言（19 项）。`npm test` 14/14、routing 69、features 41、integration 39、keyboard 72、ui 19、chrome 14、persistence 4 阶段、trust 40 全部 PASS；第一次 routing 重跑在既有 ordinary-silent 场景曾 20 秒 command 超时，同代码随后两次全部 PASS，原因未定已如实记入设计单。状态改“待验收”，未升版、未打包/未发布（D-027）。
- 2026-12-16：用户“那你继续做，做到发布之前，让我可以安装你打包好的安装包自己试试”授权发布前准备（D-028）：版本/锁文件升 0.3.2，写 CHANGELOG 0.3.2 与 [v0.3.2 发布说明](releases/v0.3.2.md)，同步 README/USER_GUIDE/BUILD/COMPATIBILITY；最终源码全量测试再次全 PASS（routing 69、ui 19 等；`output/routing-2026-12-16T01-39-42-247Z`）；生成 `dist/CloudGameHub-0.3.2-win-x64.zip` 与 `dist/CloudGameHub-0.3.2-setup.exe`、SHA256SUMS、package-audit。未打 tag、未推 `origin`、未发布；安装包留待用户试装。
- 环境备注（2026-12-16）：旧 `E:\CloudGameHub` 已在 E 盘回收站（原桌面快捷方式仍指向它，未改动回收站）；已用 0.3.1 安装器装到默认用户程序目录作为验收。是否恢复旧目录或改快捷方式由用户决定。

## 阻塞 / 未决

- 无阻塞。0.3.2 已发布（F-014、F-013、防息屏均随版）；F-009/F-010/F-014 的未验证边界如实保留在各自记录中；F-011/F-012 已决定不写入说明；F-015 为产品意见待评估；`test:routing` 偶发超时的根因已于 2026-12-18 排查定位并写入 [0.3.3-prep.md](milestones/0.3.3-prep.md)，待批准修复；下一阶段 0.3.3 外观 / 0.4.0 本地云游未获批准。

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
- 2026-12-15：用户报告快捷方式创建成功后桌面暂显示一串英文字母的白图标、手动刷新恢复（F-010）。仅做只读定位与隔离复现，未授权返修：`src/main.js` 的 `createGameShortcut` 先在桌面目录写 `.cgh-<随机 UUID>.lnk`，校验后重命名且未通知 Shell 重新枚举，资源管理器可停留临时项；单次创建已复现，刷新恢复，便携 ZIP/打包目录/安装副本的 `app.asar` 相同，不是便携版专有。记录 F-010“待评估”，源码、配置、版本号、发布资产未动。
- 2026-12-15：用户问 F-010“那么打算怎么修”。落盘 [F-010 快捷方式首次显示返修设计单](milestones/0.3.0-shortcut-refresh-fix.md)：临时 `.lnk` 移到应用数据里的同卷 staging，校验后原子 rename 到最终名，不靠全局刷新；跨卷桌面单独兜底。隔离原型验证了 staging + 新生成 ICO 能直接显示正式名/图标，并对照了直接写与 `SHChangeNotify` 路线。状态改“待批准开工（仅设计）”，仍未授权写码；业务源码、配置、版本、发布资产未动。
- 2026-12-15：用户“批准”F-010 返修设计单，记录 D-016；状态改“施工中”，按白名单开工。
- 2026-12-15：F-010 施工完成并交付待验收：仅改 `src/main.js` 与 `tests/routing-probe.js` 及文档；暂存移出目标目录、同卷原子 rename、无同卷暂存时最终路径兜底。`npm test` 14/14、`test:routing` 53/53（新增 12）、features 41、integration 39、keyboard 72、ui 18、chrome 14、persistence 4 阶段、trust 40 全 PASS；真实资源管理器隔离复验未刷新直接显示正式名与图标。状态改“待验收”，未写 `CHANGELOG.md`、未升版/打包/发布，等待用户验收。
- 2026-12-15：用户“你如果能做到验收可以验收，不然就继续”授权按完成标准自验；主执行方复核通过并记 D-017，F-010 状态改“已验收”。补 `CHANGELOG.md`，按规则只提交 F-010 及验收记录并把 `main` 推至 `backup-h`；未推 `origin`、未升版/打包/发布、未启动下一单，工作区既有其他未提交修改保持原样。
- 2026-12-16：用户确认误把 0.3.0 安装版装到仓库根目录并授权清理、制作补丁发布。仅删除安装产生的 75 个未跟踪文件（清单在 `output/cleanup-install-overlap-20261216/`），从 HEAD 恢复被覆盖的 4 个已跟踪文件；清理后 `git status` 干净。回收站核对到原 E 盘安装及更早的 zip 目录，未修改或恢复回收站。
- 2026-12-16：完成 `v0.3.1` 补丁发布。版本字段/发布文档/路线图编号更新（D-018）；`npm test` 14/14、`test:routing` 53/53、features 41、integration 39、keyboard 72、ui 18、chrome 14、persistence 4 阶段、trust 40 全 PASS；`audit:public` 通过；本地重建 ZIP/setup 并成功安装到默认用户目录。发布提交 `049fc8a`，标签 `v0.3.1`，`origin`/`backup-h` 已同步；Actions runs `49588226926`、`49588226887`、`49588226725` 成功，`CloudGameHub v0.3.1` 已发布 Pre-release。远端 ZIP SHA-256 `0dfd50e1…86bb`、setup SHA-256 `50065ccd…6843` 与下载重算和发布校验一致，远端包内为 0.3.1 且含 staging 修复。安装向导实际显示 `Select Destination Location` 并以 `%LOCALAPPDATA%\Programs\CloudGameHub` 完成安装，旧失效安装记录不挡页面。
- 2026-12-16：完成 `v0.3.2` 质量补丁发布。用户试装后“发布吧”验收通过（D-029）；验收提交 `14bd7a8`，annotated tag `v0.3.2`，已推 `origin` / `backup-h`。Actions：Draft Windows release `49697592874`、Windows build `49697592912`（main）与 `49697592920`（v0.3.2）均 success。草案 Release 核对后发布为 Pre-release（publishedAt 2026-12-16T02:04:40Z）：远端 ZIP 160,339,984 字节 SHA-256 `e643ace2…38e1f`、setup 117,671,119 字节 SHA-256 `90831bf7…5475`，下载重算与 SHA256SUMS、package-audit 一致；ZIP 内 app.asar 为 0.3.2 且含 F-014/restore、0 面积保护、prevent-display-sleep 改动。本地 `dist` 候选（含用户试装的 setup）哈希与 CI 重建资产不同（见 0.3.2 里程碑 §5–§6）。0.3.3 外观 / 0.4.0 本地云游未开始。
- 2026-12-18：完成 `0.3.3-prep` 施工并交付待验收（D-033）：拆出 `src/updater.js`、`src/shortcuts.js`、共用 `tests/probe-ipc.js` 并格式化 `src/ui/style.css`；`npm test` 15/15、`test:routing` 连续 3 轮各 69 项、其余 7 组全量探针全 PASS。状态改“待验收”，未升版、未打包。
- 2026-12-18：用户“通过，然后启动下一阶段”（D-034）验收 `0.3.3-prep` 并指示启动 `0.3.3 外观` 设计。
- 2026-12-18：`0.3.3 外观` 施工完成并交付待验收（D-037）：新增 `src/theme.js` 单一主题解析、接入 `Store`/`preload`/`main` 多窗口与 `style.css` 双层语义变量及设置外观区；`npm test` 18/18、`test:chrome` 49 项、`test:ui` 23 项及全部既有探针全 PASS。状态改“待验收”，未升版、未打包。
- 2026-12-18：用户“我觉得可以”（D-038）验收通过 `0.3.3 外观`；已提交 `main` 并推至 `backup-h`，未升版/打包/发版。
- 2026-12-18：完成 `0.3.3-polish`（静音开关与状态徽标、设置一屏紧凑布局、`render-process-gone` 本地崩溃恢复）施工与全量验证（`npm test` 18/18、`features` 50 项、`ui` 25 项及全部既有探针 PASS，状态改“待验收”，D-041）；未升版、未打包、未提交。
- 2026-12-18：按用户“做到发布之前，让我可以用安装包亲自安了试一下”（D-042）完成 `0.3.3` 发布前准备：版本号升 `0.3.3`，更新 `CHANGELOG.md`、[v0.3.3 发布说明](releases/v0.3.3.md) 与使用/构建/兼容文档；复跑 `npm test` 18/18、`test:ui` 25 项、`audit:public` 与 `git diff --check`；打包产出 `dist/CloudGameHub-0.3.3-win-x64.zip`、`dist/CloudGameHub-0.3.3-setup.exe` 与校验文件并核对内部 `app.asar` 与 `ProductVersion`。未执行安装器、未提交打标、未推 `origin`。
- 2026-12-18：用户试装后反馈 F-016（侧栏选中图标左竖线）与 F-017（悬停强调色圆点变白/变黑）并“确认”修改（D-043、D-044）：已移除 `src/ui/style.css` 的 `.game-item.active::before`、将全局规则限定为 `button:not(.swatch):hover/active`，并在 `tests/ui-probe.js` 新增 3 项断言（28 项 PASS，`output/ui-1797530825408`）；同步复跑 `npm test` 18/18、`test:chrome` 49 项（`output/chrome-1797530843568`）与 `audit:public`，重新生成候选 ZIP 与安装包并核对 `app.asar` 及哈希一致。未执行安装、未打标或发布。
- 2026-12-18：按用户确认（D-046）修复 F-018：更新 `installer/CloudGameHub.iss` 为 `UsePreviousAppDir=yes` + `DisableDirPage=no` + `[Code] InitializeWizard` 目录存在性兜底，同步 `docs/BUILD.md`、`docs/USER_GUIDE.md`、`docs/releases/v0.3.3.md`、`CHANGELOG.md`；重打 `dist/CloudGameHub-0.3.3-win-x64.zip` 与 `dist/CloudGameHub-0.3.3-setup.exe` 并核对校验文件，通过 UI Automation 实测新向导 `Select Destination Location` 自动预填上次在册有效目录（未点安装）。未打标或发布。
- 2026-12-18：按用户反馈修复主按钮悬停变白回归（D-047）：`src/ui/style.css` 改用 `button:where(:not(.swatch)):hover/active`；`tests/ui-probe.js` 扩至 29 项（含 `#launch` 悬停对比 `--accent-hover`，`output/ui-1797532297942`）；`npm test` 18/18、`test:chrome` 49 项（`output/chrome-1797532355090`）、`audit:public` 与重打 ZIP/安装包哈希及 `app.asar` 校验均通过。未打标或发布。
- 2026-12-18：完成 `v0.3.3` 发布收口（D-048）。验收发布提交 `3537b67`，annotated tag `v0.3.3` 已推 `backup-h` 与 `origin`；Actions `50129190757`（Draft Windows release）、`50129190531` 与 `50129190474`（Windows build）均 `success`。草案 Release 核对后已发布为 Pre-release（`publishedAt: 2026-12-17T18:46:54Z`），远端 ZIP（160,351,278 字节 SHA-256 `35e2871c…df0`）与 setup（117,662,672 字节 SHA-256 `c2e50631…84b`）与 `SHA256SUMS.txt`、`package-audit.json` 一致。`0.4.0` 本地云游并轨仍未开始。
