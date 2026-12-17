# CHANGELOG

## v2.0 — 2026-12-17（NVIDIA DSX 架構改版）

### 新增

- **DSX 產生器（`/dsx`）**：以 NVIDIA DSX 架構為主軸的 AI 工廠配置產生
  - IT 平台世代：GB300 NVL72（132/142 kW Max-Q/P）、Vera Rubin NVL72（190/230 kW）
  - 規模目標：GPU 數／IT MW／POD 數；DSX POD 模式以 504 GPU/pod 整數化
  - DSX MaxLPS：Max-Q／Max-P 功率模式、0–40% 動態功率餘裕、tokens/MW 指標
  - 供電鏈：415 VAC vs NVIDIA 800 VDC（級聯效率、端到端損耗、45% 銅節省、併網容量）
  - DSX 冷卻：100% 液冷、45°C 供液、閉環乾冷卻器（近零水耗）、環境溫度判定 trim 補冷、每日節水量與 WUE
  - DSX Flex：BESS 容量（DoD/效率）、可削減負載、電網事件模擬（降載→BESS 續航→token 損失）
  - 12 項 DSX 合規檢查清單（pass/warn/fail/info）
  - 情境儲存／載入／刪除（`dsx_designs` 表）、JSON 匯出
- **DSX Ready 設備**（10 筆，`equipment.dsx_ready` 旗標）：Vertiv CoolChip 2300、LG 2.6 MW CDU、LiquidStack GigaModular 14 MW、Hitachi Energy/LGES/Tesla BESS、800 VDC 整流櫃與母線槽、Trane Giga 乾冷卻器
- **DSX 參數**（10 個 `dsx_*`，參數管理頁可調）：供液溫度、趨近溫度、WUE 基準、BESS DoD/效率等
- **文件**：`docs/DSX.md`（架構對應＋公式＋來源）、README 重寫、Docs 頁新增「NVIDIA DSX（v2）」章節
- 首頁新增 DSX v2 入口卡；品牌更新為 AIDCalculator；三語字典新增 dsx 群組

### 保留

- DCGen 傳統模式（`/generator`，arXiv:2604.09616 式 1–19）、型錄/參數/算法管理、Layout Studio

### 技術

- 新增 `contracts/dsx.ts`、`api/engine/dsx.ts`、`api/routers/dsx.ts`、`db/seed-dsx.ts`
- ensureDb：欄位漂移防護新增 `dsx_ready`；增量種子含 DSX 設備與參數
- tRPC 新增 `dsx.*` 六個端點（詳 docs/API.md）

## v1.5.3 — 2026-08-18

- DB 初始化重試＋錯誤鏈＋`/api/health` TCP 探測；配置圖工作室；三語介面；型錄擴充（台達全系列）
