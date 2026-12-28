# ENCAP Test Runner — Euro NCAP ADAS 测试执行与数据梳理工作台

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

面向 ADAS 测试外包与试验场现场执行的 Windows 离线桌面工作台（Electron + React + TypeScript）。核心目标是**消除测试工程师记忆法规参数负担**，并在测试数据落地后**自动识别文件名、打勾归档、梳理多轮试验记录与生成交付报告**。

> **免责声明 / Disclaimer**：本项目为独立开源工具，与 Euro NCAP 官方无任何隶属或背书关系。由于版权保护，本仓库**不包含**任何 Euro NCAP 官方 PDF 文档及从中裁剪的示意图（`protocols/assets/` 已在 `.gitignore` 中排除）；应用在缺少示意图的情况下仍可正常运行全部矩阵、SOP 规则、命名、监听与报告导出功能。

## 核心功能

1. **整盘便携的项目元数据**：
   所有勾选记录、Run 状态、照片证据、环境台账与导出报告均保存在你选择的测试数据根目录下的 `.encap_project/` 文件夹中。外包团队测完后将整块移动硬盘交回，在另一台电脑上点击**“打开已有项目目录”**即可完整还原所有打勾状态与文件关联。
2. **标准文件名一键复制 + 目录实时监听自动打勾**：
   在**“用例执行台”**点击任意测试点，中间卡片展示 SOP、T0/TAEB 规则与边界容差，并自动生成递增 `R01`/`R02` 的标准文件名前缀。数采或视频文件保存到数据目录（含任意子文件夹）后自动打勾并按轮次聚合多文件（如 `.mf4` + `.csv` + `_cam.mp4`）。
3. **待认领文件队列与无损安全策略**：
   未按标准命名的现场数据自动进入**“待认领队列”**，支持多选同一趟次文件一键绑定（提供**“仅安全索引绑定”**与**“复制并重命名归档至 `_archived/` 且支持一键撤回”**两种无损策略，绝不破坏或删除原始采集文件）。
4. **测前准备核验与 30 分钟环境记录非阻塞提醒**：
   内置整车整备质量 + 200 kg 载荷（±1% 总重、±5% 轴荷分配、≥90% 油量）自动核验器、照片留存上传，以及非阻塞式每 30 分钟场地环境参数提醒横幅。
5. **一键导出交付报告**：
   一键导出包含 4 张工作表（总览统计、用例执行汇总、全部 Run 与文件明细、测前准备与环境日志）的 `.xlsx` Excel 报告及 UTF-8 `.csv` 文件索引。

## 内置双协议定义（JSON 可扩展架构）

- **2026 版 `Crash Avoidance – Frontal Collisions v1.2` (`2026FC`)**：覆盖 **27 个场景、912 个网格测试点**（含 Standard / Extended 范围标识、Corner Cases、日间与夜间工况、鲁棒性附加层）。
- **2023–2025 版 `AEB Car-to-Car Test Protocol v4.3.1` (`C2C431`)**：覆盖 **7 个车对车场景、192 个网格测试点**。
- 后续扩展 LSS（车道辅助）或 Low Speed（低速避撞）协议时，只需在 `protocols/` 目录下新增符合统一结构的协议 JSON 即可自动加载。

### 可选：本地配置场景示意图

如需在界面内显示场景示意图，请从官方渠道自行获取对应测试协议 PDF，并用本地脚本提取图片至 `protocols/assets/`（该目录已被 `.gitignore` 忽略，不会被误提交到 Git 仓库）：

```powershell
# 示例：提取 v4.3.1 场景示意图（需本机安装 poppler / pdftoppm）
.\scripts\prepare_assets.ps1 -V431PdfPath "你的本地路径\euro_ncap_aeb_c2c_test_protocol_v431.pdf"
```

## 开发、测试与打包

环境要求：Node.js 20+（Windows 推荐，开发/测试跨平台）。

```powershell
npm install            # 安装依赖
npm run typecheck      # 前后端 TypeScript 类型检查
npm test               # 运行 Vitest 自动化单元与端到端测试
npm run build          # 生成协议 JSON + 编译前端与 Electron 主进程
npm start              # 开发态启动桌面端
npm run dist:win       # 打包 Windows 独立单文件便携版 .exe（产物在 release/）
```

> **Windows + npm 11 提示**：如果 `npm install` 因安全策略跳过 `postinstall` 脚本导致缺少 `electron.exe` 或 `esbuild`，请手动执行：
> `node node_modules/esbuild/install.js` 和 `node node_modules/electron/install.js`。

## 开源协议

基于 [MIT License](LICENSE) 开源。
