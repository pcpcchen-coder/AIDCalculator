# AIDCalculator — NVIDIA DSX AI Factory 配置產生平台（v2.2）

以 **NVIDIA DSX 架構**為主軸的 AI 工廠（AI Factory）配置產生平台。輸入規模目標（GPU 數／IT MW／POD 數），即產生符合 DSX 要求的完整配置：NVL72 IT 平台、MaxLPS 動態功率、800 VDC 供電鏈、閉環液冷＋乾冷卻器（近零水耗）、DSX POD 模組化部署、DSX Flex 電網互動（BESS＋可削減負載），並輸出 **12 項 DSX 合規檢查清單**。

v2 保留 v1 的 **DCGen 傳統模式**（arXiv:2604.09616 式 1–19）作為對照基準。全站 UI 為繁體中文／简体中文／English 三語。

## DSX 支柱對應

| NVIDIA DSX 要求 | 本平台實作 |
|---|---|
| **DSX Reference Design** | IT 平台世代：GB300 NVL72（132/142 kW Max-Q/P）、Vera Rubin NVL72（190/230 kW）；規模檢核 100 MW–數 GW |
| **DSX MaxLPS** | Max-Q／Max-P 功率模式、0–40% 動態功率餘裕（同電力增佈 GPU）、tokens/MW 指標 |
| **DSX Flex** | BESS 容量規劃（DoD/效率）、可削減負載比例、電網事件模擬（降載深度×時長→BESS 續航→token 損失） |
| **NVIDIA 800 VDC** | 415 VAC vs 800 VDC 供電鏈（級聯效率、端到端損耗、45% 銅用量節省） |
| **DSX 冷卻（Reference Design）** | 100% 液冷、45°C 供液、閉環乾冷卻器（近零水耗）、依環境溫度判定 trim 補冷、每日節水量（對照冷卻水塔基準；NVIDIA：2 GW 省 5,400 萬升/日） |
| **DSX POD** | 部署模式：傳統自建／混合／DSX POD（504 GPU/pod 整數化、現場約 14 天部署） |
| **DSX Ready** | 設備型錄標記 DSX Ready 資格（Vertiv CoolChip 2300、LG 2.6 MW CDU、LiquidStack GigaModular 14 MW、Hitachi/LGES/Tesla BESS 等） |
| **DSX Sim / Air / OS / Exchange** | 合規檢查清單項目＋文件指引（docs/DSX.md） |

## 功能總覽

| 頁面 | 路由 | 功能 |
|---|---|---|
| 總覽 | `/` | 平台簡介、型錄統計、DSX v2 入口 |
| **DSX 產生器（v2）** | `/dsx` | DSX 表單 → KPI 卡（設施 MW/PUE/WUE/tokens-per-MW/節水量/BESS/銅節省）、IT 配置、供電鏈級聯圖、冷卻 BOM（DSX Ready 標記）、Flex 模擬、12 項合規清單；情境儲存/載入/刪除、JSON 匯出 |
| **Sim 模擬（v2.2）** | `/sim` | 時序共模擬：供電（SST 800V→電網→BESS）× 冷卻 × 工作負載（WFQ＋checkpoint dip 錯峰）× 電網（TOU/需量/弱饋線）× λ 最佳化；匯入 DSX Air topology、BGP clos 檢查、**const-optimal 三件套**操作點、UV 保護、Jain/slowdown/ramp10 KPI；結論對齊協同模擬報告（動態 RL 未超越常數版） |
| 配置產生器（傳統模式） | `/generator` | DCGen 式 1–19：IT＋冷卻＋配電 BOM、情境比較、JSON/CSV 匯出 |
| 資料庫管理 | `/catalog` | 設備型錄 CRUD（137+ 筆，含 DSX Ready 設備）、台達焦點、來源外鏈 |
| 參數管理 | `/parameters` | 全域參數行內調整（含 10 個 `dsx_*` 參數）、稽核紀錄 |
| 算法管理 | `/algorithms` | 內建算法註冊表＋自訂公式（安全求值器） |
| 模型說明 | `/docs` | DCGen 方法論＋NVIDIA DSX 架構章節、資料來源聲明 |
| 配置圖工作室 | `/layout` | 拖放版面、2D/3D 配置圖 |

## 技術棧

- **前端**：React 19 + TypeScript + Vite 7 + Tailwind CSS 3.4 + shadcn/ui + Framer Motion + Recharts + Three.js
- **後端**：Hono + tRPC 11 + Drizzle ORM + MySQL（啟動時自動建表＋種子，`api/ensureDb.ts`，含欄位漂移防護與增量種子）
- **DSX 引擎**：`api/engine/dsx.ts`（IT/冷卻/供電/Flex/合規）；共享型別 `contracts/dsx.ts`
- **DCGen 引擎（傳統模式）**：`api/engine/dcgen.ts`

## 快速開始

```bash
npm install
cp .env.example .env   # 填入 DATABASE_URL、APP_ID、APP_SECRET
npm run dev            # http://localhost:3000（首次啟動自動建表＋種子）
```

正式建置：`npm run build && npm start`。

## 文件

| 文件 | 說明 |
|---|---|
| [docs/DSX.md](docs/DSX.md) | **v2 核心**：DSX 架構對應、引擎公式、KPI 定義、資料來源 |
| [docs/SIM.md](docs/SIM.md) | **v2.1**：Sim 模擬（系統邊界、子系統模型、控制策略、KPI、範例一結果） |
| [docs/MODEL.md](docs/MODEL.md) | DCGen 式 1–19 數學模型（傳統模式） |
| [docs/API.md](docs/API.md) | tRPC API（含 `dsx.*` 端點） |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | 設備型錄來源 |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | 部署與環境變數 |
| [docs/USER_MANUAL.md](docs/USER_MANUAL.md) | 操作說明書 |
| [CHANGELOG.md](CHANGELOG.md) | 版本紀錄 |

## 資料來源聲明

DSX 相關數值取自 NVIDIA 官方（nvidia.com/dsx、docs.nvidia.com/dsx、NVIDIA Newsroom 2026-10）與 DSX Ready 設備原廠公開規格（Vertiv datasheet SL-80607、Trane/LiquidStack、Hitachi Energy、LG、Tesla）；平台僅供研究與規劃演示，正式設計請以原廠最新文件為準。
