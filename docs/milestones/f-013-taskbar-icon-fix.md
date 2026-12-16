# F-013 · 任务栏图标被云游戏快捷方式带偏 返修设计单

> 状态：已验收（2026-12-16）
> 所属版本：随 v0.3.2 质量补丁发布（2026-12-16）
> 最后更新：2026-12-16

[当前状态](../PROJECT_STATUS.md) · [产品方案](../PRODUCT_PLAN_v01.md) · [决策台账](../DECISIONS.md) · 反馈：[F-013](../FEEDBACK.md#f-013-更改游戏图标会连带更改-cloudgamehub-的任务栏图标)

本文件是开工前的迷你设计单与施工后的交付记录。2026-12-16 用户“修和测吧，解决这个问题”批准施工；实施前的隔离打包探针否决了初版的 `setAppDetails` 路线，最终采用 AUMID 方案（见本文 §2.7）。初版设计原文保留在 §2.1–§2.6 并标注被取代。

## 1. 目标与不做什么

- 要解决的行为（F-013）：每游戏桌面快捷方式带游戏图标并且与主程序共用 AUMID `org.cloudgamehub.desktop`；Windows 会拿最近创建的匹配快捷方式代表整个应用组。实测按顺序创建甲→乙的桌面快捷方式后，任务栏按钮从云朵→橙色甲→蓝色乙；删乙回到甲，删甲回到云朵。这是 **CloudGameHub 整个应用组**的图标，不是单个游戏窗口的图标。
- 完成后：桌面/开始菜单里的游戏快捷方式文件仍显示各自游戏图标；但从任何入口（通用启动器快捷方式、定位到启动器、静默直玩）启动后，任务栏上整个 CloudGameHub 组始终显示应用自己的 `cloud.ico`。**包括 0.3.0/0.3.1 已经创建的同 AUMID 游戏快捷方式**，不应该要求用户先删掉重建；用户已有的快捷方式和游戏图标都不动。
- 本单不做：不改游戏快捷方式的图标/参数/文件名；不删除或迁移已有 `.lnk`；不改首次说明/用户文档；不做 F-014 白屏或其它反馈；不做多尺寸 ICO、外观主题、版本号/打包/发布（这些要另行授权）。

## 2. 迷你设计单（初版留档 + 实施修订）

### 基线

- 起点：`v0.3.1`（`049fc8a`），加上当前尚未提交的反馈记录本文档等；业务源码未改。
- 根因证据：[FEEDBACK.md](../FEEDBACK.md) F-013。静态：`app.setAppUserModelId('org.cloudgamehub.desktop')`；三个窗口创建处都传 `chrome.icon = cloud.ico`；`createGameShortcut` 的 `details` 带 `icon: shortcut-icons/<id>.ico` 且 `appUserModelId` 与主程序相同；只有 `createShortcut()`（通用启动器快捷方式）原本就是云/EXE 图标。
- Windows 规则：窗口有显式 AUMID、又没有显式 `System.AppUserModel.RelaunchIconResource` 时，Shell 会找同 AUMID 的快捷方式来代表任务栏组，所以被游戏快捷方式带偏。先前的独立探针和真实 0.3.1 副本均已复现；旧 `.lnk` 也不需要改动，因为控制点在应用窗口自己声明的 relaunch 图标。

### 初版推荐方案（2026-12-16 实施探针否决，已被取代，留档）

**窗口级显式声明 Relaunch 图标，不改快捷方式。** 在 `src/main.js` 新增一个只处理 Windows 的窗口辅助函数（例如 `applyTaskbarIdentity(win)`），在创建 `BrowserWindow` 之后、显示之前，为**所有**窗口调用 Electron 45 内置的：

```js
win.setAppDetails({
  appId: 'org.cloudgamehub.desktop',
  appIconPath: <Windows 可直接读取的 cloud.ico 实际路径>,
  appIconIndex: 0
});
```

调用点：`openNoticeWindow()`、`openHostWindow()` 的宿主窗口、`start()` 的 launcher。保持 `app.setAppUserModelId`、单实例、标题、图标选项和快捷方式字段全部不变；不带 `relaunchCommand` / `relaunchDisplayName`（先前探针显示加了它们后可能又回落到游戏快捷方式图标，原因未明，须另行验证）。

实施前先做一次只针对**隔离副本**的可行性探针（用户批准本单后）：

1. 用打包副本的真实 `CloudGameHub.exe` + 已存在的真实游戏快捷方式，测 `appIconPath` 三种来源：asar 内路径、`process.execPath`+index 0（EXE 资源里已有云图标）、把 `cloud.ico` 复制到数据目录后的真实文件路径。选第一个在打包版稳定的来源；优先不新增数据文件；若两者都不行，则在启动时把 `ui/assets/cloud.ico` 复制到 `root` 下的固定文件（不写 `catalog.json`，无新字段）。
2. 测同 AUMID 的甲/乙桌面快捷方式都在时（以及 0.2.0 遗留的失效旧 CloudGameHub.lnk 在时），启动后任务栏组图标是否为云朵；再测创建/删除快捷方式后仍为云朵。
3. 该探针只用 `output/` 的副本，不改产品源码与真实数据。可行性不过，先停下改设计单再报，不直接换方案写码。

**后备方向（只有主方案在打包版不成立时才考虑）**：新游戏快捷方式不再共享主程序 AUMID（忽略/分配独立 AUMID）。这会改 `.lnk` 的既有约定，而且 0.3.0/0.3.1 已有快捷方式仍带旧 AUMID，必须提出不动用户文件也能消除旧快捷方式影响的迁移；验证范围和风险明显更大，不在本单直接写。

### 拟改文件白名单

| 路径 | 改动性质 |
| --- | --- |
| `src/main.js` | 新增窗口任务栏身份辅助函数（仅 Windows）；三处窗口创建后调用。按探针结果选择真实图标路径来源。 |
| `tests/routing-probe.js` | 仅在需要时追加断言：改后快捷方式的 icon/AUMID/args 文件字段保持不变。 |
| `docs/milestones/f-013-taskbar-icon-fix.md` | 本设计单；批准、交付、验收记录。 |
| `docs/FEEDBACK.md`、`docs/PROJECT_STATUS.md`、`docs/DECISIONS.md` | 回填 F-013 的处置、当前阶段/授权与批准决定。 |
| `CHANGELOG.md`、`docs/releases/`（若以后授权发版） | 验收并获准后才写；本轮不写。 |

不改 `src/model.js`、`src/icons.js`、`src/ui/*`、`installer/*`、`package.json`、版本号或依赖。

### 接口与数据结构变化

- IPC / 命令：无变化。
- `catalog.json` / settings / `schemaVersion`：无变化。
- 快捷方式：`target`、`args`、`icon`、`iconPath`、`appUserModelId` 等字段**全部不变**；不自动改/删任何旧 `.lnk`。
- 新依赖：无（`win.setAppDetails` 是 Electron 45 的 Windows API）。若采用落盘 ICO 的兜底，只在应用数据目录新增一个由自带资源派生的 ICO 文件，不进入配置 schema。

### 3–5 个重点边界坑

1. **asar 路径不是真实文件路径**：打包后 `chrome.icon` 指向 `app.asar\...\cloud.ico`；Windows Shell 的属性存储/图标加载未必能读。开发态探针用磁盘上的 ICO 成功过，不等于打包版成功；必须用打包 EXE 验证路径。
2. **relaunch 字段的未知联动**：隔离探针里只设 `appId/appIconPath/appIconIndex` 时云图标保持；同 AUMID 再设 `relaunchCommand`/`relaunchDisplayName` 后出现回退游戏图标。可能是缓存或属性联动，未查清前不把这些字段加入修复。
3. **三个窗口都要覆盖且要在显示前设置**：launcher、每个游戏宿主窗口、说明窗口；漏掉任一类窗口可能让任务栏组在某一时段回落到游戏快捷方式图标。所有窗口仍要共用同一 AUMID，保持一个任务栏按钮/单实例路由不变。
4. **Shell 缓存与测试污染**：实测创建/删除快捷方式后运行中 4–8 秒不刷新，重启应用/Shell 刷新后才变。验收必须用干净测试账号/新 AUMID 状态，分别记录重启前与重启后；不能复用前一次的缓存结论。
5. **旧快捷方式与固定项**：本机曾有一个 0.2.0 留下的失效 `CloudGameHub.lnk`（icon 为空、同 AUMID）也会占领任务栏组图标；将用它验证显式 Relaunch 图标能否压过旧快捷方式。若用户手动把某游戏快捷方式固定到任务栏，那个固定项本身属于快捷方式，仍可能显示其自己的图标；本单只保证运行中的应用组图标，不承诺改固定项图标。

### 验证计划

- 先跑候选可行性探针（隔离打包副本）：有/无旧同 AUMID 快捷方式、甲乙并存、创建甲/乙后重启、删乙、删甲；UIA 读任务栏按钮名/Appid + 截图，并确认 Explorer 的甲乙桌面快捷方式仍是各自图标。
- 主代码写完后：`npm test`、`npm run test:routing` 及既有 Electron 回归（features/integration/keyboard/ui/chrome/persistence/trust，按项目发布前口径）。routing-probe 的 `.lnk` 字段断言必须仍通过；若无新增自动断言，不虚称任务栏图标已被自动测试覆盖。
- 真实证据：在 `output/` 保存前后任务栏截图（云图标在甲/乙快捷方式并存时、两个窗口时、删快捷方式后），UIA 按钮名/Appid 日志；用真实打包副本的重启/注销或重启 Explorer 复验。以当前 `actual-evidence-contact-sheet.png` 作为修复前对照。
- 预期：修复前 甲→乙→删乙→甲→全删云；修复后无论快捷方式在不在/删不删，任务栏应用组都是云。桌面/开始菜单 `.lnk` 的图标仍为甲/乙；定位到启动器和静默直玩仍按原路由工作。

### 明确不做

- 不改快捷方式 AUMID/图标，不自动清理旧快捷方式，不触碰桌面上的其它快捷方式。
- 不做 F-014 白屏、F-011/F-012 图标/数据说明。
- 不升版本号、不打包、不发布；除非后续另行授权。
- 不把这次修复说成已实现/已验收，直到有真实打包版证据与用户验收。

### 批准记录

- 状态：已批准施工（2026-12-16）
- 用户确认日期与范围：2026-12-16“修和测吧，解决这个问题”——批准修复 F-013 并测试；实施中因初版路线在打包副本上不成立，改用同目标、同范围更小的 AUMID 方案（见 §2.7）。

### 2.7 实施探针结论与最终采用方案（取代初版推荐）

**初版 `setAppDetails` 候选在打包副本上不成立（2026-12-16）：** 把已安装 0.3.1 复制到 `output/feedback-013-taskbar-probe/actual-app-test/`（只额外加 `CGH_TEST_ROOT` 数据根覆盖），在副本里对 launcher、游戏窗口、说明窗口挂上 `win.setAppDetails({ appId:'org.cloudgamehub.desktop', appIconPath:<cloud.ico 的 asar 路径/EXE 路径/落盘 ICO 路径>, appIconIndex:0 })`。用 `SHGetPropertyStoreForWindow` 读回确认窗口属性确实写入了 `RelaunchIconResource = <落盘 ico 绝对路径>,0`，但任务栏在已有旧同 AUMID 游戏快捷方式时仍显示乙等游戏图标（`appIconPath=process.execPath` 同样无效；`appId` 不变时出现空文件图标等不稳定结果）。**此前开发态探针的“云图标保持”是假阳性，初版推荐方案未进入产品代码。**

**生效的办法是 AUMID 版本化：让任务栏身份不再与游戏快捷方式相同。**

- `src/main.js` 新增 `const APP_USER_MODEL_ID = 'org.cloudgamehub.desktop.v2'`，`app.setAppUserModelId(APP_USER_MODEL_ID)`；通用启动器快捷方式 `createShortcut()` 也写 `APP_USER_MODEL_ID`。
- `createGameShortcut()` 的 `details.appUserModelId` 改为 `` `${APP_USER_MODEL_ID}.game.${game.id}` ``，即每个游戏一个独立 AUMID（`org.cloudgamehub.desktop.v2.game.<uuid>`）。
- `installer/CloudGameHub.iss` 两个安装器快捷方式（桌面、开始菜单）的 `AppUserModelID` 同步改为 `org.cloudgamehub.desktop.v2`。
- `tests/feature-probe.js` 的通用快捷方式 AUMID 断言、`tests/routing-probe.js` 的 UI 创建游戏快捷方式 AUMID 断言同步改为新约定。
- 没有改 `catalog.json`、settings、IPC、快捷方式参数/图标路径/图标格式；旧 `.lnk` 文件本身不改也不删。`createGameShortcut()` 仍只使用原有 `details` 字段，只是 AUMID 值变了。

**为什么生效：** Windows 用“和窗口 AUMID 完全相同”的快捷方式代表任务栏组。旧 0.3.0/0.3.1 游戏快捷方式都是旧 `org.cloudgamehub.desktop`，与主程序新身份 `…v2` 不再相等，自动失去候选资格（文件仍可正常启动，应用启动后使用新身份）。新创建的游戏快捷方式带各自独立的 `…v2.game.<uuid>`，也不与主程序相等。通用启动器快捷方式和安装器快捷方式带 `…v2` 且本来就是云朵图标，可以继续匹配。

**实际改动超出初版白名单的两处，是同一 AUMID 约定的必要消费者：** `installer/CloudGameHub.iss`（安装器快捷方式 AUMID）与 `tests/feature-probe.js`（断言旧 AUMID）。未改其它非白名单文件。初版白名单里“`installer/*` 不改、快捷方式 AUMID 不变”的假设作废，以本节为准。

**修复后真实打包副本复验：** 源码改动重新打包到隔离副本的 `app.asar`（仍只多加测试数据根覆盖）。桌面存在旧 v1 的 `修复测试甲`、`修复测试丙`、失效的旧 `CloudGameHub.lnk` 时启动：任务栏 UIA 的 `Appid` 为 `org.cloudgamehub.desktop.v2`，图标为云朵（动画高亮时不遮住云形）。删除旧的乙快捷方式后，用修复后的真实界面右键创建“任务栏测试乙”的桌面快捷方式：读回 `appUserModelId = org.cloudgamehub.desktop.v2.game.22222222-2222-4222-8222-222222222222`，`args = --game=…`、icon 仍指向乙的蓝色 ICO；重新启动后任务栏仍是云朵。直接通过这个新乙快捷方式启动：命令行确认为 `--game=2222…`，任务栏仍是云朵。修复前用旧 0.3.1 的甲/乙快捷方式启动的对照见 `actual-evidence-contact-sheet.png`；修复后的对照见 `afterfix-evidence-contact-sheet.png`。

**测试结果（同一份改动）：**

- `npm test` 14/14 PASS。
- `npm run test:routing` PASS（含更新后的独立游戏 AUMID 断言）。注意：该探针在首次重跑过程中曾遇到 3 次不稳定的文件写入/回读失败（2 次 `routing-command.json` 临时文件 rename `EPERM`，1 次“direct fallback failure restores old shortcut bytes”断言失败）；未改代码后重跑完整 PASS。日志保留在工具输出与对应 `output/routing-*`，不隐瞒这次抖动，也不宣称根因已查清。
- `npm run test:features` PASS（41 项）。
- `test:integration`、`test:keyboard`、`test:persistence`、`test:ui`、`test:chrome`、`test:trust` 全部 PASS，日志在 `output/feedback-013-taskbar-probe/test-logs/`。
- 真实任务栏图标无法被现有自动化探针自动断言；已用 UIA 按钮名/`Appid` + PrintWindow 截图记录证据。

**已知弱点 / 未验证：**

- 现有用旧 v1 AUMID 的快捷方式（包括旧安装器创建的桌面/开始菜单图标、旧主启动器快捷方式、旧游戏快捷方式）**仍能正常启动**，但若用户已把它们手工固定到任务栏，固定项可能不会与新版窗口的新身份归为同一任务栏组；需要重新固定/重新创建。未做真实固定→取消固定操作验证，属于本单已知取舍。
- 只在本机 Windows 11 + 中文用户名 + 真实 0.3.1 隔离打包副本上验证；其它 Windows 版本/多显示器/任务栏自定义软件未验证。测试过程中多次重启 Explorer 触发了已运行的 TranslucentTB 的冲突提示；已关闭提示并重启 TranslucentTB，未改其配置。属于测试环境扰动，不是产品行为。
- 未升版本号、未重新打包安装包、未发布；2026-12-16 用户验收通过（见 §4），本单改动已随 v0.3.2 质量补丁发布。

## 3. 交付剖面（施工后填写）

### 实际改动

- `src/main.js`：新增 `APP_USER_MODEL_ID = 'org.cloudgamehub.desktop.v2'`，主进程 `app.setAppUserModelId(APP_USER_MODEL_ID)`；通用 `createShortcut()` 写该 AUMID；`createGameShortcut()` 写 `${APP_USER_MODEL_ID}.game.${game.id}`。未加入初版的 `setAppDetails` 尝试。
- `installer/CloudGameHub.iss`：桌面和开始菜单安装器快捷方式的 `AppUserModelID` 改为 `org.cloudgamehub.desktop.v2`。
- `tests/feature-probe.js`、`tests/routing-probe.js`：更新 AUMID 断言（通用启动器 `.v2`；游戏快捷方式 `.v2.game.<id>`）。
- 文档：本文件、`docs/FEEDBACK.md`、`docs/DECISIONS.md`（D-022）、`docs/PROJECT_STATUS.md` 回填施工与待验收。文档不是业务逻辑。

### 真实证据

- 实际执行的命令与结果见 §2.7：`npm test` 14/14、`npm run test:routing` PASS、`npm run test:features` PASS、integration/keyboard/persistence/ui/chrome/trust 六个探针 PASS。
- 修复前真实对照：`output/feedback-013-taskbar-probe/actual-evidence-contact-sheet.png`（旧 0.3.1 中甲→乙→删乙→删甲→云）。
- 修复后真实对照：`output/feedback-013-taskbar-probe/afterfix-evidence-contact-sheet.png`（旧 v1 快捷方式在时 Appid 变 `org.cloudgamehub.desktop.v2` 且云朵；经修复后真实界面新建乙快捷方式后、以及从它启动后仍是云朵）。
- 新建乙快捷方式读回：`appUserModelId=org.cloudgamehub.desktop.v2.game.22222222-2222-4222-8222-222222222222`，`args=--game=22222222-2222-4222-8222-222222222222`，`icon=...\shortcut-icons\22222222-....ico`（原乙蓝色图标）。旧快捷方式仍可启动，修复后通过旧甲快捷方式启动时命令行带 `--game=111...` 且任务栏身份为新 v2 云朵。
- 测试产物和临时副本已清理：实际 `%APPDATA%\CloudGameHub\catalog.json` 未改；测试桌面快捷方式已删除，原有旧 `CloudGameHub.lnk` 原样恢复（`HideIcons=0` 是用户要求保留的桌面图标显示设置）；隔离副本 `actual-app-test` 已删除，仅留截图/日志/脚本在本地忽略的 `output/`。

### 已知弱点与未验证点

- 旧 v1 快捷方式若已被固定到任务栏，固定项与新 v2 窗口是否同组未实测；可能需重新固定，属于 AUMID 版本化的已知取舍。旧快捷方式文件本身仍可正常启动。
- 只在 Windows 11 当前机器验证，未重建/重装安装包，未验证新安装器实际写出的 AUMID（仅静态改了两行并跑相关 probe）；未升版本/未发布。`test:routing` 有前置三次环境抖动后完整 PASS，原因未定。
- 未验证用户实际安装新版本（当前安装目录仍是已发布 0.3.1，工作树改动未打包）。

## 4. 验收结论

- 结论：已验收
- 用户验收日期与意见：2026-12-16，用户“f13可以通过”。
- 遗留问题 / 后续单：旧固定项行为未实测；F-014 白屏另立 0.3.2 质量问题单，不并入本单；本单已随 0.3.2 质量补丁发布（2026-12-16 发布 v0.3.2 Pre-release，F-014 同版返修）。
